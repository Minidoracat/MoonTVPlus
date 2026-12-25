import { createHash } from 'crypto';

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { readMangaProbeCache } from '@/lib/manga-probe-cache.server';
import {
  isAdultMangaSource,
  toMangaSourceProbeSummary,
  type MangaSourceEgress,
  type MangaSourceProbeSummary,
} from '@/lib/manga.types';
import { getSuwayomiConfig, suwayomiClient } from '@/lib/suwayomi.client';

import { getMangaViewer, mangaErrorResponse } from '../_utils';

/** BCP-47 樣式的語言標籤；用來擋掉會被當成快取 key 的任意字串 */
const LANG_PATTERN = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const viewer = await getMangaViewer(request);
  if (viewer instanceof NextResponse) return viewer;

  try {
    const rawLang = new URL(request.url).searchParams.get('lang');
    // lang 會進 getSources 的快取 key，必須先驗格式：
    // 否則可用 ?lang=<隨機字串> 迴圈灌爆快取並讓每次都 miss 打上游
    if (rawLang !== null && !LANG_PATTERN.test(rawLang)) {
      return NextResponse.json({ error: 'lang 参数格式无效' }, { status: 400 });
    }
    /*
     * 政策不可信時不可列出全部來源：降級設定的 sourceIds 是空陣列，
     * getSources() 會回傳所有來源，等於把管理員刻意隱藏的（含 NSFW）源名
     * 洩漏到 picker UI。列表端點跟著授權邊界一起 fail closed。
     */
    await suwayomiClient.assertPolicyKnown();
    /*
     * 預設語言只有一個來源：resolveSuwayomiConfig 的 defaultLang
     * （它是 `DB 的 SuwayomiConfig.DefaultLang || env || 'zh'`）。
     *
     * 先前這裡自己寫 `process.env.SUWAYOMI_DEFAULT_LANG || 'zh'`，**跳過 DB**，
     * 而預設搜尋走的 getSearchSources 用的是 resolved.defaultLang（DB 覆蓋 env）
     * —— 兩邊的優先序相反。管理員在面板把 DefaultLang 改成 zh-Hant 而 env
     * 沒設時，這個清單會列出 zh 的 50 顆給 multi-picker，但使用者不勾選任何
     * 來源時預設搜尋只查 zh-Hant 的 2 顆：清單與實際搜尋範圍不一致。
     * 兩邊恰好相同時看不出來，那正是它一直沒被發現的原因。
     */
    const config = await getSuwayomiConfig();
    const lang = rawLang || config.defaultLang;
    // 出口屬於基礎設施資訊，只給管理員（cookie 的 role 有簽章，middleware 驗過）
    const role = getAuthInfoFromCookie(request)?.role;
    const isAdmin = role === 'owner' || role === 'admin';
    const [allSources, probeCache, egressMap] = await Promise.all([
      suwayomiClient.getSources(lang),
      readMangaProbeCache(),
      // 只是附加資訊：讀不到（沒部署分流、舊版 Suwayomi）就不顯示，不能拖垮列表
      isAdmin
        ? suwayomiClient
            .getSourceEgressForAdmin()
            .catch(() => new Map<string, MangaSourceEgress>())
        : null,
    ]);
    // 成人源只給 shown；探測摘要與出口都以這份清單為準，藏起來的來源不留痕跡
    const sources =
      viewer.adult === 'shown'
        ? allSources
        : allSources.filter((source) => !isAdultMangaSource(source));
    // maxSources = 單次搜尋實際查詢的來源上限，前端用來提示多選超限
    //
    // policyVersion = 兩份來源清單的短 hash。前端用它當 sessionStorage
    // 快取 key 的一部分：政策一變（管理員停用來源）舊快取就全部自然失效，
    // 不會再把已停用來源的結果重播出來。
    const policyVersion = createHash('sha256')
      .update(
        JSON.stringify([
          [...config.sourceIds].sort(),
          [...config.disabledSourceIds].sort(),
        ])
      )
      .digest('hex')
      .slice(0, 12);

    // 只對「這位使用者看得到的來源」附上探測摘要與出口 —— sources 已經套過
    // 允許清單，用它當來源比對就不會洩漏被停用來源的存在。
    // 摘要不含錯誤訊息（見 toMangaSourceProbeSummary 的說明）。
    const probe: Record<string, MangaSourceProbeSummary> = {};
    const egress: Record<string, MangaSourceEgress['route']> | undefined =
      egressMap ? {} : undefined;
    for (const source of sources) {
      const entry = probeCache.entries[source.id];
      if (entry) probe[source.id] = toMangaSourceProbeSummary(entry);
      const route = egressMap?.get(source.id)?.route;
      if (egress && route) egress[source.id] = route;
    }

    return NextResponse.json({
      sources,
      adult: viewer.adult,
      maxSources: config.maxSources,
      policyVersion,
      probe,
      probedAt: probeCache.testedAt || null,
      // 非管理員是 undefined，JSON 序列化時整個欄位不出現
      egress,
    });
  } catch (error) {
    return mangaErrorResponse(error);
  }
}

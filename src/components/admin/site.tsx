'use client';

import {
  Cat,
  ChartColumn,
  ChevronDown,
  Copy,
  Film,
  House,
  Magnet,
  MessageSquareText,
  Search,
  Settings,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import type { AdminConfig } from '@/lib/admin.types';
import { useBangumiProxyScript } from '@/hooks/useBangumiProxyScript';

import {
  Btn,
  confirmBox,
  Fold,
  List,
  SaveBar,
  Sec,
  Split,
  Sw,
  toast,
} from '@/components/ui';

import { AdminHead } from './frame';
import { bind, Choice, Full, Out, useDraft } from './kit';
import type { RegistrationSettings } from './registration';

/** 只有這一頁的欄位。註冊、去廣告、求片存在同一段，但各有自己的頁 */
export type SiteSettings = Required<
  Omit<
    AdminConfig['SiteConfig'],
    | keyof RegistrationSettings
    | 'CustomAdFilterCode'
    | 'CustomAdFilterVersion'
    | 'EnableMovieRequest'
    | 'MovieRequestCooldown'
  >
>;

interface PartProps {
  site: SiteSettings;
  set: (patch: Partial<SiteSettings>) => void;
}

const PROXY = 'http://127.0.0.1:7890';

function Basic({ site, set }: PartProps) {
  const f = bind(site, set);
  return (
    <>
      <div className='ui-aa-form'>
        {f.text('SiteName', '網站名稱', {
          hint: '顯示在左上角和瀏覽器分頁',
        })}
        {f.pick(
          'LocalSettingsSyncMode',
          '在多台裝置同步個人設定',
          [
            { value: 'off', label: '關閉' },
            { value: 'manual', label: '手動' },
            { value: 'auto', label: '自動' },
          ],
          '手動：每個人的設定頁會多出「備份設定」，要自己按。自動：打開網站就換成最新的一份。關閉：各裝置分開'
        )}
        <Full>
          {f.area('Announcement', '公告', { rows: 3, hint: '留空就不顯示' })}
        </Full>
      </div>
      <div className='ui-aa-gap'>
        {f.choice('AnnouncementDisplayMode', '公告什麼時候出現', [
          { value: 'once', label: '每個人看過一次就不再出現' },
          { value: 'every', label: '每次打開網站都顯示' },
        ])}
      </div>
      <div className='ui-aa-gap'>
        <Choice
          title='沒選過語言的人看到（自己選過的不受影響）'
          label='沒選過語言的人看到'
          value={site.DefaultLanguage ?? 'browser'}
          options={[
            {
              value: 'browser',
              label: '跟著瀏覽器',
              sub: '瀏覽器設成簡體就用簡體，其他用繁體',
            },
            { value: 'traditional', label: '繁體中文' },
            {
              value: 'simplified',
              label: <span translate='no'>简体中文</span>,
            },
          ]}
          onChange={(DefaultLanguage) => set({ DefaultLanguage })}
        />
      </div>
    </>
  );
}

/** 公用線路是別人免費提供的，選了就附上對方的網頁 */
function Thanks({ line }: { line: string }) {
  let href = '';
  if (line === 'cors-proxy-zwei') href = 'https://github.com/bestzwei';
  if (line.startsWith('cmliussss-cdn')) href = 'https://github.com/cmliu';
  if (!href) return null;
  return (
    <p className='ui-aa-tip'>
      <Out href={href}>這條公用線路是誰提供的</Out>
    </p>
  );
}

function Douban({ site, set }: PartProps) {
  const f = bind(site, set);
  const own = {
    placeholder: 'https://proxy.example.com/fetch?url=',
    type: 'url',
  };
  const toggleComments = async (on: boolean) => {
    if (
      on &&
      !(await confirmBox({
        title: '顯示豆瓣短評？',
        text: '短評是從豆瓣網頁抓來的，不是官方提供的功能。只適合自己和家人用，後果要自己負責。',
        yes: '我知道了，打開',
      }))
    ) {
      return;
    }
    set({ EnableComments: on });
  };
  return (
    <>
      <div className='ui-aa-cols'>
        <div>
          {f.choice('DoubanProxyType', '片名、評分、分類怎麼拿', [
            { value: 'direct', label: '直接連', sub: '由伺服器連豆瓣' },
            {
              value: 'cmliussss-cdn-tencent',
              label: '公用線路一',
              sub: '走騰訊雲，目前最穩',
            },
            {
              value: 'cmliussss-cdn-ali',
              label: '公用線路二',
              sub: '走阿里雲',
            },
            {
              value: 'cors-proxy-zwei',
              label: '公用線路三',
              sub: '走一般轉送服務',
            },
            { value: 'custom', label: '自己的線路', sub: '選了會出現網址欄' },
          ])}
          <Thanks line={site.DoubanProxyType} />
          {site.DoubanProxyType === 'custom' && (
            <div className='ui-aa-gap'>
              {f.text('DoubanProxy', '自己的資料線路網址', {
                ...own,
                hint: '豆瓣原本的網址會接在後面',
              })}
            </div>
          )}
        </div>
        <div>
          {f.choice('DoubanImageProxyType', '海報圖片怎麼拿', [
            {
              value: 'server',
              label: '經由伺服器',
              sub: '最不挑瀏覽器，比較耗流量',
            },
            {
              value: 'cmliussss-cdn-tencent',
              label: '公用線路一',
              sub: '走騰訊雲',
            },
            {
              value: 'cmliussss-cdn-ali',
              label: '公用線路二',
              sub: '走阿里雲',
            },
            {
              value: 'direct',
              label: '直接連',
              sub: '瀏覽器可能要裝外掛才看得到',
            },
            {
              value: 'img3',
              label: '豆瓣官方圖片線路',
              sub: '瀏覽器可能要裝外掛才看得到',
            },
            { value: 'custom', label: '自己的線路', sub: '選了會出現網址欄' },
          ])}
          <Thanks line={site.DoubanImageProxyType} />
          {site.DoubanImageProxyType === 'custom' && (
            <div className='ui-aa-gap'>
              {f.text('DoubanImageProxy', '自己的圖片線路網址', {
                ...own,
                hint: '圖片原本的網址會接在後面',
              })}
            </div>
          )}
        </div>
      </div>
      <div className='ui-aa-gap'>
        <List title='詳情頁'>
          <Sw
            name='顯示豆瓣短評與相似推薦'
            sub='短評是從豆瓣網頁抓來的，打開前會先提醒風險'
            checked={site.EnableComments}
            onChange={(on) => void toggleComments(on)}
          />
        </List>
      </div>
    </>
  );
}

function Home({ site, set }: PartProps) {
  const f = bind(site, set);
  return (
    <>
      <div className='ui-aa-form'>
        {f.pick(
          'BannerDataSource',
          '首頁大圖',
          [
            { value: 'Douban', label: '豆瓣' },
            { value: 'TMDB', label: 'TMDB' },
            { value: 'TX', label: '騰訊影片' },
          ],
          '大圖用哪裡的影片'
        )}
        {f.pick(
          'RecommendationDataSource',
          '詳情頁的相似推薦',
          [
            { value: 'Mixed', label: '混合' },
            { value: 'Douban', label: '豆瓣' },
            { value: 'TMDB', label: 'TMDB' },
          ],
          '混合：有豆瓣資料就用豆瓣，沒有就用 TMDB'
        )}
      </div>
      <Sec title='TMDB'>
        {f.secret('TMDBApiKey', 'TMDB 金鑰', {
          hint: '填了首頁會出現「即將上映」。有好幾把就用逗號隔開，會輪流用',
        })}
        <p className='ui-aa-tip'>
          <Out href='https://www.themoviedb.org/settings/api'>
            到 TMDB 申請金鑰
          </Out>
        </p>
        <div className='ui-aa-gap'>
          <Fold title='連不上 TMDB 時' sub='代理、反向代理、圖片網址'>
            <div className='ui-aa-form'>
              <Full>
                {f.text('TMDBProxy', 'TMDB 系統代理', { placeholder: PROXY })}
              </Full>
              <Full>
                {f.text('TMDBReverseProxy', 'TMDB 反向代理網址', {
                  placeholder: 'https://tmdb.example.com',
                  hint: '填了就改連這裡，不連 TMDB 官方',
                })}
              </Full>
              <Full>
                {f.text('TMDBImageBaseUrl', 'TMDB 圖片網址', {
                  placeholder: 'https://image.tmdb.org',
                  hint: '使用者自己沒設時用這個',
                })}
              </Full>
            </div>
          </Fold>
        </div>
      </Sec>
    </>
  );
}

function Searching({ site, set }: PartProps) {
  const f = bind(site, set);
  return (
    <>
      <List>
        {f.sw(
          'FluidSearch',
          '找到一個就先顯示一個',
          '關掉會等全部來源找完才顯示。原名：流式搜尋'
        )}
        <Sw
          name='過濾成人內容'
          sub='搜尋結果和動漫時刻表會拿掉成人影片。原名：禁用黃色過濾器'
          checked={!site.DisableYellowFilter}
          onChange={(on) => set({ DisableYellowFilter: !on })}
        />
      </List>
      <div className='ui-aa-gap ui-aa-form'>
        {f.num('SearchDownstreamMaxPage', '每個來源最多找幾頁', {
          min: 1,
          hint: '越多結果越齊，也越慢',
        })}
        {f.num('SiteInterfaceCacheTime', '搜尋結果保留幾秒', {
          min: 1,
          hint: '這段時間內再找同一部片，不用重連來源。原名：站點介面快取時間',
        })}
      </div>
    </>
  );
}

function Danmaku({ site, set }: PartProps) {
  const f = bind(site, set);
  return (
    <>
      <div className='ui-aa-cols'>
        <div>
          {f.choice('DanmakuSourceType', '彈幕從哪裡來', [
            {
              value: 'builtin',
              label: '內建的彈幕',
              sub: '大家共用，人多時可能載入不到',
            },
            { value: 'custom', label: '自己架的彈幕', sub: '要填網址和密碼' },
          ])}
        </div>
        <div>
          <List title='預設值'>
            {f.sw(
              'DanmakuAutoLoadDefault',
              '打開影片就載入彈幕',
              '新使用者的預設值，每個人可以自己改'
            )}
          </List>
        </div>
      </div>
      {site.DanmakuSourceType !== 'builtin' && (
        <>
          <div className='ui-aa-gap ui-aa-form'>
            {f.text('DanmakuApiBase', '彈幕網址', {
              placeholder: 'http://localhost:9321',
            })}
            {f.text('DanmakuApiToken', '彈幕密碼', {
              placeholder: '87654321',
              hint: '也叫 Token，沒改過就是 87654321',
            })}
          </div>
          <p className='ui-aa-tip'>
            <Out href='https://github.com/huangxd-/danmu_api.git'>
              怎麼自己架彈幕
            </Out>
          </p>
        </>
      )}
    </>
  );
}

function Anime({ site, set }: PartProps) {
  const f = bind(site, set);
  const script = useBangumiProxyScript();
  const copy = async () => {
    try {
      if (await script.copyScript()) toast('已經複製');
    } catch {
      toast('沒有複製成功，等一下再試一次', { bad: true });
    }
  };
  return (
    <>
      <div className='ui-aa-cols'>
        <div>
          {f.choice('BangumiDataSource', '動漫資料怎麼拿（新使用者的預設值）', [
            { value: 'direct', label: '直接連', sub: '瀏覽器連 Bangumi' },
            {
              value: 'server-proxy',
              label: '經由伺服器',
              sub: '用下面「經由伺服器時」的設定',
            },
            {
              value: 'sakura',
              label: '鏡像站',
              sub: '直接連不上時試這個',
            },
            {
              value: 'custom-baseurl',
              label: '自己的線路',
              sub: '選了會出現網址欄',
            },
          ])}
          {site.BangumiDataSource === 'custom-baseurl' && (
            <div className='ui-aa-gap ui-aa-form'>
              <Full>
                {f.text('BangumiCustomBaseUrl', '自己的資料網址', {
                  placeholder: 'https://bangumi.example.com',
                  hint: '留空就連官方',
                })}
              </Full>
              <Full>
                {f.text('BangumiCustomImageBaseUrl', '自己的圖片網址', {
                  placeholder: 'https://bangumi.example.com',
                  hint: '只填開頭，後面會自動接上。留空就用原本的圖片網址',
                })}
              </Full>
            </div>
          )}
        </div>
        <div>
          {f.choice('AnimeScheduleDataSource', '更新時刻表用哪裡的資料', [
            { value: 'anilist', label: 'AniList', sub: '預設' },
            { value: 'auto', label: '自動' },
            { value: 'bangumi', label: 'Bangumi 加 LiveChart' },
            { value: 'yuc', label: '長門番堂' },
          ])}
          <p className='ui-dim ui-aa-tip'>
            只影響時刻表，不影響首頁的「今天更新」。
          </p>
        </div>
      </div>
      <div className='ui-aa-gap ui-stack'>
        <Fold title='經由伺服器時' sub='兩個網址、兩個代理'>
          <div className='ui-aa-form'>
            {f.text('BangumiApiBaseUrl', 'Bangumi 資料網址', {
              placeholder: 'https://api.bgm.tv',
              hint: '時刻表也用這個',
            })}
            {f.text('BangumiImageBaseUrl', 'Bangumi 圖片網址', {
              placeholder: 'https://proxy.example.com',
              hint: '圖片原本的網址會接在後面。留空就用原本的圖片網址',
            })}
            {f.text('BangumiProxy', 'Bangumi 系統代理', {
              placeholder: PROXY,
              hint: '用 Cloudflare 架站時無效',
            })}
            {f.text('LiveChartProxy', 'LiveChart 系統代理', {
              placeholder: PROXY,
              hint: '留空就直接連',
            })}
          </div>
        </Fold>
        {/* 打開才去讀程式，所以要接得到 onToggle */}
        <details className='ui-fold' onToggle={script.handleToggle}>
          <summary>
            <span className='ui-li-t'>
              <b>自己架一條 Bangumi 線路</b>
              <small>Cloudflare Workers 程式</small>
            </span>
            <ChevronDown className='ui-ic' aria-hidden />
          </summary>
          <div className='ui-fold-b'>
            <p className='ui-dim'>
              把這段程式貼到 Cloudflare
              Workers，部署後的網址填到上面的資料網址和圖片網址。
            </p>
            <pre className='ui-aa-pre-t' translate='no'>
              {script.preview}
            </pre>
            <div>
              <Btn icon={Copy} onClick={() => void copy()}>
                複製程式
              </Btn>
            </div>
          </div>
        </details>
      </div>
    </>
  );
}

function Pan({ site, set }: PartProps) {
  const f = bind(site, set);
  return (
    <>
      <Sec title='網盤搜尋'>
        <div className='ui-aa-form'>
          <Full>
            {f.text('PansouApiUrl', 'Pansou 網址', {
              placeholder: 'http://localhost:8888',
              hint: (
                <>
                  詳情頁的「網盤」靠它找，留空就不能用。
                  <Out href='https://github.com/fish2018/pansou'>
                    怎麼架 Pansou
                  </Out>
                </>
              ),
            })}
          </Full>
          {f.text('PansouUsername', '帳號（選填）', {
            placeholder: '有設登入才要填',
            autoComplete: 'off',
          })}
          {f.secret('PansouPassword', '密碼（選填）', {
            placeholder: '有設登入才要填',
          })}
          <Full>
            {f.text('PansouKeywordBlocklist', '不要出現的字（選填）', {
              placeholder: '例：預告，花絮',
              hint: '結果裡有這些字就拿掉，用逗號隔開',
            })}
          </Full>
        </div>
      </Sec>
      <Sec title='磁力搜尋'>
        {f.text('MagnetProxy', '磁力搜尋的系統代理', {
          placeholder: PROXY,
          hint: '磁力網站常常連不上，通常要填。用 Cloudflare 架站時無效',
        })}
        <div className='ui-aa-gap'>
          <Fold title='改用別的網址' sub='有自己的反向代理才要填，共 4 個網站'>
            <div className='ui-aa-form'>
              {f.text('MagnetMikanReverseProxy', 'Mikan', {
                placeholder: 'https://mikan.example.com',
              })}
              {f.text('MagnetDmhyReverseProxy', '動漫花園', {
                placeholder: 'https://dmhy.example.com',
              })}
              {f.text('MagnetAcgripReverseProxy', 'ACG.RIP', {
                placeholder: 'https://acgrip.example.com',
              })}
              {f.text('MagnetNyaaReverseProxy', 'Nyaa', {
                placeholder: 'https://nyaa.example.com',
              })}
            </div>
          </Fold>
        </div>
      </Sec>
    </>
  );
}

function Stats({ site, set }: PartProps) {
  const f = bind(site, set);
  const provider = site.AnalyticsProvider ?? 'umami';
  return (
    <>
      <List>
        {f.sw('AnalyticsEnabled', '統計網站流量', '會在每一頁加上統計程式')}
      </List>
      {site.AnalyticsEnabled && (
        <div className='ui-aa-gap ui-aa-cols'>
          <Choice
            title='用哪個服務'
            value={provider}
            options={[
              { value: 'umami', label: 'Umami', sub: '自己架，免費' },
              {
                value: 'google',
                label: 'Google Analytics',
                sub: '要填評估 ID（G- 開頭）',
              },
              {
                value: 'clarity',
                label: 'Microsoft Clarity',
                sub: '要填專案 ID',
              },
              { value: 'custom', label: '其他', sub: '貼上整段統計程式碼' },
            ]}
            onChange={(AnalyticsProvider) => set({ AnalyticsProvider })}
          />
          <div className='ui-aa-lt'>
            <div className='ui-aa-form'>
              {provider === 'umami' && (
                <Full>
                  {f.text('AnalyticsScriptUrl', '程式網址', {
                    placeholder: 'https://umami.example.com/script.js',
                    hint: 'Umami 給的 script.js 完整網址',
                  })}
                </Full>
              )}
              <Full>
                {provider === 'umami' &&
                  f.text('AnalyticsWebsiteId', '網站 ID', {
                    placeholder: '12345678-abcd-efgh-ijkl-1234567890ab',
                    hint: '在 Umami 新增網站後會拿到',
                  })}
                {provider === 'google' &&
                  f.text('AnalyticsWebsiteId', '評估 ID', {
                    placeholder: 'G-XXXXXXXXXX',
                    hint: '在 Google Analytics 的「資料串流」裡',
                  })}
                {provider === 'clarity' &&
                  f.text('AnalyticsWebsiteId', '專案 ID', {
                    placeholder: 'abc1234567',
                    hint: '在 Microsoft Clarity 的專案設定裡',
                  })}
                {provider === 'custom' &&
                  f.area('AnalyticsCustomScript', '統計程式碼', {
                    rows: 8,
                    spellCheck: false,
                    hint: '整段貼上，會加進每一頁的 <head>',
                  })}
              </Full>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const PARTS = [
  { value: '', label: '基本', icon: Settings, Body: Basic },
  { value: 'douban', label: '豆瓣', icon: Film, Body: Douban, wide: true },
  { value: 'home', label: '首頁與推薦', icon: House, Body: Home },
  { value: 'search', label: '搜尋', icon: Search, Body: Searching },
  {
    value: 'danmaku',
    label: '彈幕',
    icon: MessageSquareText,
    Body: Danmaku,
    wide: true,
  },
  { value: 'anime', label: '動漫', icon: Cat, Body: Anime, wide: true },
  { value: 'pan', label: '網盤與磁力', icon: Magnet, Body: Pan },
  {
    value: 'stats',
    label: '流量統計',
    icon: ChartColumn,
    Body: Stats,
    wide: true,
  },
];

/** 網站設定：八段，各自儲存。只送改過的，別人剛在別段存的才不會被蓋回去 */
export function SiteForm({
  saved,
  onSave,
}: {
  saved: SiteSettings;
  onSave: (patch: Partial<SiteSettings>, settle: () => void) => Promise<void>;
}) {
  const p = useSearchParams().get('p');
  const { Body, wide, value } =
    PARTS.find((part) => part.value === p) ?? PARTS[0];
  const { draft, set, changes, changed, reset, settle } = useDraft(
    saved,
    value
  );
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const whole = (number: number) => Number.isInteger(number) && number >= 1;
    if (!whole(draft.SearchDownstreamMaxPage)) {
      toast('「每個來源最多找幾頁」要填 1 以上的整數', { bad: true });
      return;
    }
    if (!whole(draft.SiteInterfaceCacheTime)) {
      toast('「搜尋結果保留幾秒」要填 1 以上的整數', { bad: true });
      return;
    }
    setBusy(true);
    await onSave(
      Object.fromEntries(
        Object.entries(draft).filter(([key]) =>
          changed(key as keyof SiteSettings)
        )
      ),
      settle
    );
    setBusy(false);
  };
  return (
    <>
      <AdminHead />
      <Split
        label='網站設定的分段'
        value={value}
        items={PARTS.map((part) => ({
          value: part.value,
          label: part.label,
          icon: part.icon,
          href: part.value ? `/admin?s=site&p=${part.value}` : '/admin?s=site',
        }))}
      >
        <div className={wide ? undefined : 'ui-aa-solo'}>
          <Body site={draft} set={set} />
          <SaveBar
            changes={changes}
            busy={busy}
            onSave={save}
            onReset={reset}
          />
        </div>
      </Split>
    </>
  );
}

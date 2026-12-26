import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getAvailableApiSites } from '@/lib/config';
import { searchFromApi } from '@/lib/downstream';
import { canSeeAdultVideo } from '@/lib/permissions';
import {
  executeSavedSourceScript,
  listEnabledSourceScripts,
  normalizeScriptSearchResults,
  normalizeScriptSources,
} from '@/lib/source-script';
import { isListed } from '@/lib/yellow';

export const runtime = 'nodejs';

// OrionTV 兼容接口
export async function GET(request: NextRequest) {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');
  const resourceId = searchParams.get('resourceId');

  if (!query || !resourceId) {
    return NextResponse.json({
      result: null,
      error: '缺少必要参数: q 或 resourceId',
    });
  }

  const seesAdult = await canSeeAdultVideo(authInfo.username);
  const apiSites = await getAvailableApiSites(authInfo.username);

  try {
    const enabledScripts = await listEnabledSourceScripts();
    const matchedScript = enabledScripts.find((item) => item.key === resourceId);
    if (matchedScript) {
      const sourcesExecution = await executeSavedSourceScript({
        key: matchedScript.key,
        hook: 'getSources',
        payload: {},
      });
      const sources = normalizeScriptSources(sourcesExecution.result);
      const scriptResults = await Promise.all(
        sources.map(async (source) => {
          const execution = await executeSavedSourceScript({
            key: matchedScript.key,
            hook: 'search',
            payload: {
              keyword: query,
              page: 1,
              sourceId: source.id,
            },
          });

          return normalizeScriptSearchResults({
            scriptKey: matchedScript.key,
            scriptName: matchedScript.name,
            sourceId: source.id,
            sourceName: source.name,
            result: execution.result,
          });
        })
      );

      const result = scriptResults
        .flat()
        .filter((r) => r.title === query && isListed(r.type_name, seesAdult));

      if (result.length === 0) {
        return NextResponse.json(
          {
            error: '未找到结果',
            result: null,
          },
          { status: 404 }
        );
      }

      return NextResponse.json(
        { results: result },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    // 根据 resourceId 查找对应的 API 站点
    const targetSite = apiSites.find((site) => site.key === resourceId);
    if (!targetSite) {
      return NextResponse.json(
        {
          error: `未找到指定的视频源: ${resourceId}`,
          result: null,
        },
        { status: 404 }
      );
    }

    const results = await searchFromApi(targetSite, query);
    const result = results.filter(
      (r) => r.title === query && isListed(r.type_name, seesAdult)
    );

    if (result.length === 0) {
      return NextResponse.json(
        {
          error: '未找到结果',
          result: null,
        },
        { status: 404 }
      );
    } else {
      return NextResponse.json(
        { results: result },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }
  } catch (error) {
    return NextResponse.json(
      {
        error: '搜索失败',
        result: null,
      },
      { status: 500 }
    );
  }
}

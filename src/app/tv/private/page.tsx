'use client';

import { CornerUpLeft, Film, Folder } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { goBack } from '@/lib/layers';
import { base58Encode } from '@/lib/utils';

import { useTVKeys } from '@/components/tv/keys';
import TVCard from '@/components/tv/TVCard';
import TVLayout from '@/components/tv/TVLayout';
import { tvBlanks } from '@/components/tv/TVRow';
import { TVChip, TVHead, TVNone } from '@/components/tv/ui';
import { Act } from '@/components/ui';

type Source = 'openlist' | 'emby' | 'xiaoya';
const SOURCES: { id: Source; label: string; flag: string }[] = [
  { id: 'openlist', label: 'OpenList', flag: 'OPENLIST_ENABLED' },
  { id: 'emby', label: 'Emby', flag: 'EMBY_ENABLED' },
  { id: 'xiaoya', label: '小雅', flag: 'XIAOYA_ENABLED' },
];

interface Video {
  id: string;
  title: string;
  poster?: string;
  year?: string;
  rating?: number;
  voteAverage?: number;
}
interface Entry {
  name: string;
  path: string;
}
interface Emby {
  key: string;
  name: string;
}
interface Listing {
  list?: Video[];
  total?: number;
  folders?: Entry[];
  files?: Entry[];
}

const getJson = async <T,>(url: string, signal: AbortSignal): Promise<T> => {
  const response = await fetch(url, { signal });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(`${response.status}`);
  return data;
};

/** 人在哪一層都寫在網址裡，返回才回得到原本那一層、原本那一格 */
const libraryHref = (params: Record<string, string>) =>
  `/tv/private?${new URLSearchParams(params)}`;

/** 換影庫只改網址，不換頁：整頁重來的話焦點會離開剛按的那一顆 */
const showLibrary = (params: Record<string, string>) =>
  window.history.replaceState(null, '', libraryHref(params));

const detailHref = (params: Record<string, string>) =>
  `/tv/detail?${new URLSearchParams(params)}`;

export default function TVPrivatePage() {
  const router = useRouter();
  const search = useSearchParams();
  const path = search.get('path') || '/';
  const [enabled, setEnabled] = useState<Source[] | null>(null);
  const [embys, setEmbys] = useState<Emby[] | null>(null);
  /** 拿回來的是哪一個網址的，換影庫時不會先看到上一個的片 */
  const [found, setFound] = useState<{ url: string; data: Listing } | null>(
    null
  );
  /** 哪一個影庫拿不到；記名字，換到別的影庫才不會還說失敗 */
  const [failedAt, setFailedAt] = useState('');
  const [round, setRound] = useState(0);

  const from = enabled?.find((id) => id === search.get('from')) ?? enabled?.[0];
  const emby =
    embys?.find(({ key }) => key === search.get('key')) ?? embys?.[0];
  const url =
    from === 'openlist'
      ? '/api/openlist/list?page=1&pageSize=40'
      : from === 'xiaoya'
      ? `/api/xiaoya/browse?path=${encodeURIComponent(path)}`
      : from === 'emby' && emby
      ? `/api/emby/list?page=1&pageSize=40&embyKey=${encodeURIComponent(
          emby.key
        )}&sortBy=DateCreated&sortOrder=Descending`
      : '';
  const failed = failedAt !== '' && failedAt === (url || from);

  useEffect(() => {
    if (!getAuthInfoFromBrowserCookie()) {
      router.replace('/tv/login?redirect=/tv/private');
      return;
    }
    // src/app/layout.tsx 寫進網頁的站台設定
    const { RUNTIME_CONFIG: config = {} } = window as {
      RUNTIME_CONFIG?: Record<string, unknown>;
    };
    setEnabled(SOURCES.filter(({ flag }) => config[flag]).map(({ id }) => id));
  }, [router]);

  useEffect(() => {
    if (from !== 'emby' || embys) return undefined;
    const stop = new AbortController();
    setFailedAt('');
    getJson<{ sources?: Emby[] }>('/api/emby/sources', stop.signal)
      .then(({ sources }) => setEmbys(sources ?? []))
      .catch(() => {
        if (!stop.signal.aborted) setFailedAt(from);
      });
    return () => stop.abort();
  }, [from, embys, round]);

  useEffect(() => {
    if (!url) return undefined;
    const stop = new AbortController();
    setFailedAt('');
    getJson<Listing>(url, stop.signal)
      .then((data) => setFound({ url, data }))
      .catch(() => {
        if (!stop.signal.aborted) setFailedAt(url);
      });
    return () => stop.abort();
  }, [url, round]);

  const parts = path.split('/').filter(Boolean);
  const folder = parts[parts.length - 1];
  const goUp = () =>
    goBack(
      router,
      libraryHref({
        from: 'xiaoya',
        path: `/${parts.slice(0, -1).join('/')}`,
      })
    );
  useTVKeys((key) => {
    if (key !== 'back' || !folder) return false;
    goUp();
    return true;
  });

  if (enabled?.length === 0) {
    return (
      <TVLayout>
        <TVNone
          title='還沒有私人影庫'
          text='請站長在後台打開 OpenList、Emby 或小雅，這裡就會出現片子。'
          search
        />
      </TVLayout>
    );
  }

  const data = found?.url === url ? found.data : null;
  const empty = from === 'emby' && embys?.length === 0;
  const videos = data?.list ?? [];
  const folders = data?.folders ?? [];
  const files = data?.files ?? [];
  const label = SOURCES.find(({ id }) => id === from)?.label ?? '';
  const count = data?.total ?? videos.length;

  return (
    <TVLayout key={path} ready={Boolean(data) || failed || empty}>
      <div className='ui-tv-chips ui-tv-lib' data-tv-row>
        {SOURCES.filter(({ id }) => enabled?.includes(id)).map(
          ({ id, label: name }) => (
            <TVChip
              key={id}
              data-tv-key={id}
              on={id === from}
              onClick={() => showLibrary({ from: id })}
            >
              {name}
            </TVChip>
          )
        )}
        {from === 'emby' && embys && embys.length > 1 && (
          <>
            <span className='ui-tv-note'>影庫</span>
            {embys.map(({ key, name }) => (
              <TVChip
                key={key}
                data-tv-key={key}
                on={key === emby?.key}
                onClick={() => showLibrary({ from, key })}
              >
                {name}
              </TVChip>
            ))}
          </>
        )}
        {videos.length > 0 && (
          <span className='ui-tv-note ui-tv-end' role='status'>
            {count > videos.length
              ? `共 ${count} 部，先列 ${videos.length} 部`
              : `${count} 部`}
          </span>
        )}
      </div>

      {failed && (
        <TVNone
          title={`拿不到${label}的片子`}
          text='看看影庫的主機有沒有開，再按重新整理。'
          onRetry={() => setRound((value) => value + 1)}
        />
      )}
      {!failed && !data && !empty && (
        <div className='ui-tv-grid' role='status' aria-label='正在拿片子'>
          {tvBlanks(12)}
        </div>
      )}
      {!failed && (empty || (data && from !== 'xiaoya' && !videos.length)) && (
        <TVNone
          title='這個影庫還沒有片子'
          text='放進影片、站長重新掃描過，這裡就會出現。'
          onRetry={() => {
            if (empty) setEmbys(null);
            setRound((value) => value + 1);
          }}
        />
      )}
      {!failed && videos.length > 0 && (
        <div className='ui-tv-grid' data-tv-row data-tv-first>
          {videos.map((video) => {
            const score = video.rating || video.voteAverage;
            return (
              <TVCard
                key={video.id}
                item={{ ...video, rate: score ? score.toFixed(1) : '' }}
                href={detailHref({
                  source:
                    from === 'emby' && emby && (embys?.length ?? 0) > 1
                      ? `emby:${emby.key}`
                      : from ?? '',
                  id: video.id,
                  title: video.title,
                })}
              />
            );
          })}
        </div>
      )}
      {!failed && data && from === 'xiaoya' && (
        <>
          <TVHead
            right={
              <span className='ui-tv-note'>
                {['在 小雅', ...parts.slice(0, -1), '裡面'].join('　')}
              </span>
            }
          >
            {folder ?? '全部'}
          </TVHead>
          {(folder || folders.length > 0) && (
            <div className='ui-tv-fo'>
              {folder && (
                <Act className='ui-tv-w' onClick={goUp}>
                  <CornerUpLeft className='ui-ic' aria-hidden />
                  <span>回上一層</span>
                </Act>
              )}
              {folders.map((entry, at) => (
                <Act
                  key={entry.path}
                  data-tv-first={at ? undefined : true}
                  data-tv-key={entry.path}
                  className='ui-tv-w'
                  href={libraryHref({ from: 'xiaoya', path: entry.path })}
                >
                  <Folder className='ui-ic' aria-hidden />
                  <span>{entry.name}</span>
                </Act>
              ))}
            </div>
          )}
          {files.length > 0 && (
            <>
              <TVHead>影片</TVHead>
              <div className='ui-tv-fo' data-tv-first>
                {files.map((entry) => (
                  <Act
                    key={entry.path}
                    data-tv-key={entry.path}
                    className='ui-tv-w'
                    href={detailHref({
                      source: 'xiaoya',
                      id: base58Encode(path),
                      fileName: entry.name,
                      title:
                        (folder ?? '')
                          .replace(/\s*\(\d{4}\)\s*\{tmdb-\d+\}$/i, '')
                          .trim() || entry.name,
                    })}
                  >
                    <Film className='ui-ic' aria-hidden />
                    <span>{entry.name}</span>
                  </Act>
                ))}
              </div>
            </>
          )}
          {!folders.length && !files.length && (
            <p className='ui-tv-note' role='status'>
              這個資料夾裡沒有影片，按返回回上一層。
            </p>
          )}
        </>
      )}
    </TVLayout>
  );
}

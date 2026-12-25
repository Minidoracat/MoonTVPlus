import { BellPlus, Bot, Clapperboard } from 'lucide-react';
import dynamic from 'next/dynamic';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import type { FilmInfo } from '@/hooks/useFilmMine';

import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import LazyPanelFallback from '@/components/LazyPanelFallback';
import TrailerPickerDialog from '@/components/TrailerPickerDialog';
import { Li, toast } from '@/components/ui';

import { trailerHref, useTrailers } from './trailers';

const AIChatPanel = dynamic(() => import('@/components/AIChatPanel'), {
  loading: LazyPanelFallback,
});
const AnimeSubscribeModal = dynamic(
  () => import('@/components/AnimeSubscribeModal'),
  { loading: LazyPanelFallback }
);

export type Extra = 'trailers' | 'ai' | 'follow';

const ROWS = {
  trailers: {
    icon: Clapperboard,
    name: '看預告片',
    sub: '在新分頁打開影片網站',
  },
  ai: { icon: Bot, name: '問 AI 這部片', sub: '劇情、演員，或找類似的片' },
  follow: {
    icon: BellPlus,
    name: '有新集數自動下載',
    sub: '只有站長和管理員看得到',
  },
};

/** 卡片選單和詳情「更多」都有的一列；站上沒開或這個人不能用就不畫 */
export function ExtraRow({
  kind,
  isAnime,
  onPick,
}: {
  kind: Extra;
  isAnime?: boolean;
  onPick: (kind: Extra) => void;
}) {
  const { AI_ENABLED, AI_ENABLE_VIDEOCARD_ENTRY } = window.RUNTIME_CONFIG ?? {};
  if (kind === 'ai' && !(AI_ENABLED && AI_ENABLE_VIDEOCARD_ENTRY)) return null;
  if (kind === 'follow') {
    const role = getAuthInfoFromBrowserCookie()?.role;
    if (!isAnime || (role !== 'admin' && role !== 'owner')) return null;
  }
  return <Li {...ROWS[kind]} onClick={() => onPick(kind)} />;
}

function Trailers({ film, onClose }: { film: FilmInfo; onClose: () => void }) {
  const { videos, failed, retry } = useTrailers(film);
  return (
    <TrailerPickerDialog
      isOpen
      title={film.title}
      videos={videos ?? []}
      loading={!videos}
      error={failed ? '資料站現在連不上，影片還是可以播。' : null}
      onClose={onClose}
      onRetry={retry}
      onSelect={(video) =>
        window.open(trailerHref(video), '_blank', 'noopener,noreferrer')
      }
    />
  );
}

/**
 * 上面那幾列打開的面板。關掉後留著（open=false），AI 還在回答時才不會斷。
 */
export function ExtraPanel({
  kind,
  open,
  film,
  currentEpisode,
  onClose,
}: {
  kind: Extra;
  open: boolean;
  film: FilmInfo;
  currentEpisode?: number;
  onClose: () => void;
}) {
  if (kind === 'trailers') {
    return open ? <Trailers film={film} onClose={onClose} /> : null;
  }
  const hello: string | undefined =
    window.RUNTIME_CONFIG?.AI_DEFAULT_MESSAGE_WITH_VIDEO;
  return (
    <LazyPanelBoundary>
      {kind === 'ai' ? (
        <AIChatPanel
          isOpen={open}
          onClose={onClose}
          context={{
            title: film.title,
            year: film.year,
            douban_id: film.doubanId,
            tmdb_id: film.tmdbId,
            type: film.type as 'movie' | 'tv',
            currentEpisode,
          }}
          welcomeMessage={
            hello?.replace('{title}', film.title) ||
            `想知道《${film.title}》的什麼？劇情、演員、評價都可以問。`
          }
        />
      ) : (
        <AnimeSubscribeModal
          isOpen={open}
          onClose={onClose}
          initialTitle={film.title}
          initialLastEpisode={currentEpisode ?? 0}
          onSuccess={() => toast('加好了，有新集數會自動下載')}
        />
      )}
    </LazyPanelBoundary>
  );
}

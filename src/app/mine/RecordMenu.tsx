'use client';

import {
  BellPlus,
  Bot,
  Clapperboard,
  ExternalLink,
  Heart,
  HeartOff,
  Info,
  Trash2,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { saveFavorite } from '@/lib/db.client';
import {
  goPlay,
  playHref,
  recordProgress,
  recordTarget,
} from '@/lib/play-link';
import type { TMDBVideoItem } from '@/lib/tmdb.client';
import type { SavedFavorite, SavedRecord } from '@/hooks/useMine';

import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import TrailerPickerDialog from '@/components/TrailerPickerDialog';
import { Li, List, Sheet, toast } from '@/components/ui';

import { removeFavorites, removeRecords } from './mine-data';

const DetailPanel = dynamic(() => import('@/components/DetailPanel'));
const AIChatPanel = dynamic(() => import('@/components/AIChatPanel'));
const AnimeSubscribeModal = dynamic(
  () => import('@/components/AnimeSubscribeModal')
);

/** 一筆紀錄的「更多」，和從裡面打開的詳情、預告片、問 AI、追番訂閱 */
export default function RecordMenu({
  record,
  name,
  favorite,
  inRoom,
  open,
  onClose,
}: {
  record: SavedRecord;
  name: string;
  /** 這部片收藏了才有 */
  favorite?: SavedFavorite;
  inRoom: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [panel, setPanel] = useState<'detail' | 'trailer' | 'ai' | 'follow'>();
  const [answering, setAnswering] = useState(false);
  const [trailers, setTrailers] = useState<TMDBVideoItem[] | null>(null);
  const [trailerError, setTrailerError] = useState<string | null>(null);

  const target = recordTarget(record.key, record);
  const { source, id } = target;
  const href = playHref(target, inRoom);
  const { episode, left } = recordProgress(record);
  const series = record.total_episodes > 1;
  const type = series ? 'tv' : 'movie';
  const film = record.origin !== 'live' && source !== 'directplay';
  const config = window.RUNTIME_CONFIG;
  const role = getAuthInfoFromBrowserCookie()?.role;

  const show = (next: typeof panel) => {
    onClose();
    setPanel(next);
  };
  const close = () => setPanel(undefined);

  const loadTrailers = async () => {
    setTrailers(null);
    setTrailerError(null);
    try {
      const params = new URLSearchParams({ type, title: record.title });
      if (record.year) params.set('year', record.year);
      const response = await fetch(`/api/tmdb/videos?${params}`);
      const { videos, error } = await response.json();
      if (!response.ok) throw new Error(error);
      setTrailers(videos ?? []);
    } catch {
      setTrailerError('預告片讀不到，等一下再試一次');
    }
  };

  const toggleFavorite = async () => {
    onClose();
    if (favorite) {
      await removeFavorites([favorite]);
      return;
    }
    const { source_name, year, cover, total_episodes, search_title } = record;
    try {
      await saveFavorite(source ?? '', id ?? '', {
        title: record.title,
        source_name,
        year,
        cover,
        total_episodes,
        save_time: Date.now(),
        search_title: search_title ?? '',
        origin: record.origin,
        is_adult: record.is_adult,
      });
      toast('已加入收藏');
    } catch {
      // 資料層已經跳出提示
    }
  };

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={name}
        sub={
          <>
            <span className='ui-num'>
              {[episode, left].filter(Boolean).join('　')}
            </span>
            {record.source_name && '　'}
            {record.source_name}
          </>
        }
      >
        <List>
          {film && (
            <Li icon={Info} name='看詳情' onClick={() => show('detail')} />
          )}
          <Li
            icon={favorite ? HeartOff : Heart}
            name={favorite ? '取消收藏' : '加入收藏'}
            sub={!favorite && series && '有新集數會通知你'}
            right=''
            onClick={toggleFavorite}
          />
          {film && (
            <Li
              icon={Clapperboard}
              name='看預告片'
              onClick={() => {
                show('trailer');
                void loadTrailers();
              }}
            />
          )}
          {film && config?.AI_ENABLED && config.AI_ENABLE_VIDEOCARD_ENTRY && (
            <Li icon={Bot} name='問 AI 這部片' onClick={() => show('ai')} />
          )}
          <Li
            icon={ExternalLink}
            name='在新分頁播放'
            right=''
            href={href}
            newTab
            onClick={onClose}
          />
          {film &&
            record.is_anime &&
            (role === 'owner' || role === 'admin') && (
              <Li
                icon={BellPlus}
                name='追番訂閱'
                sub='有新集數就自動下載，只有站長和管理員看得到'
                onClick={() => show('follow')}
              />
            )}
          <Li
            icon={Trash2}
            name='移除這筆紀錄'
            className='ui-fb-red'
            right=''
            onClick={() => {
              onClose();
              void removeRecords([record]);
            }}
          />
        </List>
      </Sheet>
      <TrailerPickerDialog
        isOpen={panel === 'trailer'}
        title={record.title}
        videos={trailers ?? []}
        loading={!trailers && !trailerError}
        error={trailerError}
        onClose={close}
        onRetry={() => void loadTrailers()}
        onSelect={(video) => {
          window.open(
            `https://www.youtube.com/watch?v=${video.key}`,
            '_blank',
            'noopener,noreferrer'
          );
        }}
      />
      <LazyPanelBoundary>
        {panel === 'detail' && (
          <DetailPanel
            isOpen
            onClose={close}
            title={record.title}
            poster={record.cover}
            year={record.year}
            type={type}
            currentEpisode={record.index}
            episodes={record.total_episodes}
            source={source}
            sourceId={id}
            sourceName={record.source_name}
            isAdult={record.is_adult}
            onPlay={() => goPlay(router, href)}
            playLabel='接著播'
          />
        )}
        {/* 關掉時 AI 還在回答就先留著，再打開看得到完整的回答 */}
        {(panel === 'ai' || answering) && (
          <AIChatPanel
            isOpen={panel === 'ai'}
            onClose={close}
            onStreamingChange={setAnswering}
            context={{
              title: record.title,
              year: record.year,
              type,
              currentEpisode: record.index,
            }}
            welcomeMessage={(
              config?.AI_DEFAULT_MESSAGE_WITH_VIDEO ||
              '想多了解《{title}》嗎？劇情、演員、評價都可以問我。'
            ).replace('{title}', record.title)}
          />
        )}
        {panel === 'follow' && (
          <AnimeSubscribeModal
            isOpen
            onClose={close}
            initialTitle={record.title}
            initialLastEpisode={record.index}
            onSuccess={() => toast('加好了，有新集數會自動下載')}
          />
        )}
      </LazyPanelBoundary>
    </>
  );
}

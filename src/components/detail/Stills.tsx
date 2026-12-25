import { ChevronRight, ImageOff, RotateCw } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { getTMDBImageUrl } from '@/lib/tmdb-image-base';

import ImageViewer from '@/components/ImageViewer';
import {
  Act,
  Btn,
  Empty,
  Note,
  Pic,
  Rail,
  Sec,
  Sel,
  Sheet,
  Skel,
  Tabs,
} from '@/components/ui';

import { type Episode, type Stills, useEpisodeStills } from './useTmdb';

const PAGE = 60;

const big = (path: string) => getTMDBImageUrl(path, 'original');

interface Viewing {
  images: string[];
  at: string;
  alt: string;
}

/** 一格一格的圖，按任一張就放大，再左右滑看同一批的其他張 */
function Grid({
  paths,
  poster,
  first = PAGE,
  onView,
}: {
  paths: string[];
  poster?: boolean;
  /** 一開始放幾張 */
  first?: number;
  onView: (viewing: Viewing) => void;
}) {
  const [count, setCount] = useState(first);
  const alt = poster ? '海報' : '劇照';
  const images = paths.map(big);
  return (
    <>
      <div className={poster ? 'ui-grid' : 'ui-fa-ph'}>
        {paths.slice(0, count).map((path, index) => (
          <Act
            key={path}
            className={poster ? 'ui-fa-pb' : 'ui-rc'}
            aria-label={`看大張的${alt}，第 ${index + 1} 張`}
            onClick={() => onView({ images, at: images[index], alt })}
          >
            <Pic
              kind={poster ? 'p' : 'b'}
              src={getTMDBImageUrl(path, poster ? 'w342' : 'w500')}
            />
          </Act>
        ))}
      </div>
      {paths.length > count && (
        <Btn className='ui-fa-wide' onClick={() => setCount(count + PAGE)}>
          看更多，還有 {paths.length - count} 張
        </Btn>
      )}
    </>
  );
}

function EpisodeStills({
  tvId,
  season,
  episode,
  onView,
}: {
  tvId: number;
  season: number;
  episode: Episode;
  onView: (viewing: Viewing) => void;
}) {
  const { paths, failed, retry } = useEpisodeStills(tvId, season, episode);
  if (failed) {
    return (
      <Note
        kind='bad'
        title='這一集的劇照載不出來'
        acts={
          <Btn sm icon={RotateCw} onClick={retry}>
            再試一次
          </Btn>
        }
      >
        TMDB 現在連不上，過一下再試。
      </Note>
    );
  }
  if (!paths) return <Skel kind='b' count={6} />;
  if (!paths.length) {
    return <Empty icon={ImageOff} title='這一集還沒有劇照' />;
  }
  return <Grid paths={paths} onView={onView} />;
}

type Tab = 'all' | 'stills' | 'posters' | 'now' | 'other';

function Gallery({
  title,
  stills,
  tvId,
  season,
  episodes,
  current,
  onClose,
  onView,
}: {
  title: string;
  stills: Stills;
  tvId?: number;
  season?: number;
  episodes: Episode[];
  current?: number;
  onClose: () => void;
  onView: (viewing: Viewing) => void;
}) {
  const [tab, setTab] = useState<Tab>('all');
  const [picked, setPicked] = useState(episodes[0]?.episode_number);
  const { backdrops, posters } = stills;
  const now = episodes.find((item) => item.episode_number === current);
  const no = tab === 'now' ? current : picked;
  const episode = episodes.find((item) => item.episode_number === no);

  const items: { value: Tab; label: ReactNode; show: boolean }[] = [
    {
      value: 'all',
      label: '全部',
      show: backdrops.length > 0 && posters.length > 0,
    },
    { value: 'stills', label: '劇照', show: backdrops.length > 0 },
    { value: 'posters', label: '海報', show: posters.length > 0 },
    { value: 'now', label: `第 ${current} 集`, show: !!now },
    {
      value: 'other',
      label: now ? '其他集' : '每一集',
      show: episodes.length > (now ? 1 : 0),
    },
  ];
  const tabs = items.filter((item) => item.show);
  const at = tabs.some((item) => item.value === tab) ? tab : tabs[0]?.value;
  const all = at === 'all';

  return (
    <Sheet
      open
      onClose={onClose}
      title='劇照和海報'
      sub={title}
      className='ui-fa-sheet'
    >
      <Tabs
        items={tabs}
        value={at}
        onChange={setTab}
        label={`${title}的劇照和海報`}
      />
      {(all || at === 'stills') && (
        <Sec title='劇照'>
          <Grid
            key={at}
            paths={backdrops}
            first={all ? 12 : PAGE}
            onView={onView}
          />
        </Sec>
      )}
      {(all || at === 'posters') && (
        <Sec title='海報'>
          <Grid
            key={at}
            poster
            paths={posters}
            first={all ? 12 : PAGE}
            onView={onView}
          />
        </Sec>
      )}
      {(at === 'now' || at === 'other') &&
        tvId &&
        season !== undefined &&
        episode && (
          <Sec
            title={
              <>
                第 <span className='ui-num'>{no}</span> 集的劇照
              </>
            }
            extra={
              at === 'other' && (
                <Sel
                  label='看哪一集'
                  value={String(picked)}
                  options={episodes
                    .filter((item) => !now || item !== now)
                    .map((item) => ({
                      value: String(item.episode_number),
                      label: `第 ${item.episode_number} 集`,
                    }))}
                  onChange={(value) => setPicked(Number(value))}
                />
              )
            }
          >
            <EpisodeStills
              key={no}
              tvId={tvId}
              season={season}
              episode={episode}
              onView={onView}
            />
          </Sec>
        )}
    </Sheet>
  );
}

/** 詳情裡「劇照和海報」那一段，連同全部圖片的面板和放大 */
export default function StillsSection({
  title,
  stills,
  tvId,
  season,
  episodes,
  current,
}: {
  title: string;
  stills: Stills;
  tvId?: number;
  season?: number;
  episodes: Episode[];
  current?: number;
}) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const { backdrops, posters } = stills;
  const total = backdrops.length + posters.length;
  if (!total) return null;
  const poster = !backdrops.length;
  const paths = poster ? posters : backdrops;
  const images = paths.map(big);
  const alt = poster ? '海報' : '劇照';
  return (
    <>
      <Sec
        title='劇照和海報'
        extra={
          <Act className='ui-see' onClick={() => setOpen(true)}>
            <span className='ui-num'>全部 {total} 張</span>
            <ChevronRight className='ui-ic' aria-hidden />
          </Act>
        }
      >
        <Rail>
          {paths.slice(0, 10).map((path, index) => (
            <Act
              key={path}
              className={poster ? 'ui-pc' : 'ui-rc'}
              aria-label={`看大張的${alt}，第 ${index + 1} 張`}
              onClick={() => setViewing({ images, at: images[index], alt })}
            >
              <Pic
                kind={poster ? 'p' : 'b'}
                src={getTMDBImageUrl(path, poster ? 'w342' : 'w500')}
              />
            </Act>
          ))}
        </Rail>
      </Sec>
      {open && (
        <Gallery
          title={title}
          stills={stills}
          tvId={tvId}
          season={season}
          episodes={episodes}
          current={current}
          onClose={() => setOpen(false)}
          onView={setViewing}
        />
      )}
      <ImageViewer
        isOpen={!!viewing}
        onClose={() => setViewing(null)}
        imageUrl={viewing?.at ?? ''}
        images={viewing?.images}
        alt={viewing?.alt}
      />
    </>
  );
}

'use client';

import { Info, Play } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  goPlay,
  playHref,
  recordProgress,
  recordTarget,
} from '@/lib/play-link';
import type { SavedRecord } from '@/hooks/useMine';

import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import LazyPanelFallback from '@/components/LazyPanelFallback';
import { Act, Bar, Btn, Pic, Rail, Resume, Sec } from '@/components/ui';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

const DetailPanel = dynamic(() => import('@/components/DetailPanel'), {
  loading: LazyPanelFallback,
});

/** 最上面那一塊還在讀的時候 */
export function HeroSkel() {
  return (
    <div className='ui-hero ui-sk' role='status' aria-label='載入中'>
      <div className='ui-hero-c'>
        <span className='ui-im ui-b' />
        <div className='ui-tx'>
          <i />
          <i />
        </div>
      </div>
      <div className='ui-rail ui-hero-more'>
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className='ui-rc'>
            <span className='ui-im ui-b' />
            <span className='ui-tx'>
              <i />
              <i />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 接著看：上次看到一半的放最大，按一下直接播 */
export default function ContinueWatching({
  records,
}: {
  /** 還在讀的時候是 null */
  records: SavedRecord[] | null;
}) {
  const router = useRouter();
  const inRoom = Boolean(useWatchRoomContextSafe()?.currentRoom);
  const [showDetail, setShowDetail] = useState(false);

  const cards = (records ?? []).slice(0, 11).map((record) => {
    const target = recordTarget(record.key, record);
    const { episode, left, progress } = recordProgress(record);
    return {
      record,
      target,
      progress,
      episode,
      left,
      href: playHref(target, inRoom),
      flag: record.new_episodes ? `多了 ${record.new_episodes} 集` : undefined,
    };
  });
  const [now, ...rest] = cards;

  return (
    <Sec title='接著看' more='/mine' moreText='收藏與紀錄'>
      {now ? (
        <div className='ui-hero'>
          <div className='ui-hero-c'>
            <Act
              href={now.href}
              aria-label={`接著播${now.record.title}${now.episode}`}
            >
              <Pic src={now.record.cover} kind='b' eager>
                {now.flag && <em className='ui-flag'>{now.flag}</em>}
                <span className='ui-go ui-say'>
                  <Play className='ui-ic' aria-hidden />
                  接著播
                </span>
              </Pic>
            </Act>
            <Bar value={now.progress} label='已看進度' />
            <div className='ui-hero-t'>
              <Act href={now.href}>
                <h3>{now.record.title}</h3>
                <p className='ui-num'>
                  {now.episode && <span>{now.episode}</span>}{' '}
                  <span className='ui-dim'>{now.left}</span>
                </p>
              </Act>
              <Btn icon={Info} onClick={() => setShowDetail(true)}>
                詳情
              </Btn>
            </div>
          </div>
          {rest.length > 0 && (
            <Rail className='ui-hero-more'>
              {rest.map((card) => (
                <Resume
                  key={card.record.key}
                  href={card.href}
                  name={card.record.title}
                  src={card.record.cover}
                  progress={card.progress}
                  flag={card.flag}
                  meta={
                    <>
                      {card.episode && (
                        <span className='ui-num'>{card.episode}</span>
                      )}
                      <span className='ui-num'>{card.left}</span>
                    </>
                  }
                />
              ))}
            </Rail>
          )}
        </div>
      ) : (
        <HeroSkel />
      )}
      {showDetail && now && (
        <LazyPanelBoundary>
          <DetailPanel
            isOpen
            onClose={() => setShowDetail(false)}
            title={now.record.title}
            poster={now.record.cover}
            year={now.record.year}
            type={now.record.total_episodes > 1 ? 'tv' : 'movie'}
            currentEpisode={now.record.index}
            source={now.target.source}
            sourceId={now.target.id}
            onPlay={() => goPlay(router, now.href)}
            playLabel='接著播'
          />
        </LazyPanelBoundary>
      )}
    </Sec>
  );
}

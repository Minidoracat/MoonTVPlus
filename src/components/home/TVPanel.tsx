'use client';

import { ListVideo, Tv } from 'lucide-react';
import { useEffect } from 'react';

import '@/styles/ui/play.css';

import { splitKey } from '@/lib/film';
import { playHref } from '@/lib/play-link';
import { isSpecialSourceKey } from '@/lib/special-source.client';
import { useCastTV } from '@/hooks/useCastTV';
import type { PlayingTV } from '@/hooks/useOnTV';

import CastRemote from '@/components/play/CastRemote';
import { Li, List, Sheet } from '@/components/ui';

/** 首頁的遙控：和播放頁同一個，換集、換來源要有片子的資料，所以連過去 */
export default function TVPanel({
  isOpen,
  tv,
  onClose,
}: {
  isOpen: boolean;
  tv: PlayingTV;
  onClose: () => void;
}) {
  const remote = useCastTV({
    open: false,
    getMedia: () => null,
    onSend: () => undefined,
  });
  const { casting, attach } = remote;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 打開時接上那一次就好，之後它自己會問
  useEffect(() => attach(tv, ''), []);

  const over = casting?.phase === 'over';
  // 停了、播完了、換了一部：回首頁看那張卡
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 只看有沒有結束
  useEffect(() => void (over && onClose()), [over]);

  const now = casting?.now;
  const title = now?.hidden ? '電視使用中' : now?.title ?? '';
  const film = splitKey(now?.key ?? '');
  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      title={title}
      sub={[now?.episode, now?.by && `${now.by} 投的`]
        .filter(Boolean)
        .join('，')}
    >
      {casting && !over && (
        <CastRemote
          tv={remote}
          casting={casting}
          finished={false}
          moving={false}
          problem=''
          onRetry={onClose}
          onHere={onClose}
        />
      )}
      <List className='ui-ot-l'>
        {now?.key && (
          <Li
            icon={ListVideo}
            name='換集、換來源'
            sub='到播放頁，電視會繼續播'
            href={`${playHref({ ...film, title })}&tv=${tv.id}${
              isSpecialSourceKey(film.source) ? '&special=1' : ''
            }`}
          />
        )}
        {!tv.owner && (
          <Li
            icon={Tv}
            name='我的電視'
            sub='誰可以用、登出電視'
            href='/account/tv'
          />
        )}
      </List>
    </Sheet>
  );
}

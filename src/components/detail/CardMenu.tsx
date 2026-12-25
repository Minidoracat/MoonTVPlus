import { ExternalLink, Heart, Info, Play, Search, Trash2 } from 'lucide-react';

import type { PlayRecord } from '@/lib/db.client';
import {
  type PlayTarget,
  playHref,
  recordProgress,
  recordTarget,
  resumeSpot,
} from '@/lib/play-link';
import { type FilmInfo, removeRecord, useFilmMine } from '@/hooks/useFilmMine';

import { Li, List, Sheet } from '@/components/ui';

import { type Extra, ExtraRow } from './extras';

/** 主按鈕寫的字：看過的寫從第幾集接著看 */
export const playText = (record?: PlayRecord) => {
  if (!record) return '播放';
  const { done, index } = resumeSpot(record);
  if (done && index < record.index) return '再看一次';
  return record.total_episodes > 1 ? `從第 ${index + 1} 集接著看` : '接著看';
};

/** 「看到 8 分，還有 16 分鐘」 */
export const playedText = (record: PlayRecord) => {
  const { left } = recordProgress(record);
  const at = `看到 ${Math.max(1, Math.floor(record.play_time / 60))} 分`;
  return left.startsWith('還有') ? `${at}，${left}` : left;
};

/** 長按、右鍵、「更多」打開的卡片選單 */
export default function CardMenu({
  film,
  name,
  sub,
  target,
  inRoom,
  live,
  upcoming,
  invalid,
  hasDetail,
  isAnime,
  onClose,
  onPlay,
  onDetail,
  onExtra,
  onRemoved,
  onBeforeNavigate,
}: {
  film: FilmInfo;
  /** 畫面上的片名；換過片的和 film.title 不一樣 */
  name: string;
  sub?: string;
  target: PlayTarget;
  inRoom: boolean;
  live: boolean;
  upcoming: boolean;
  invalid: boolean;
  hasDetail: boolean;
  isAnime: boolean;
  onClose: () => void;
  onPlay: (target: PlayTarget) => void;
  onDetail: () => void;
  onExtra: (kind: Extra) => void;
  onRemoved?: () => void;
  onBeforeNavigate?: () => void;
}) {
  const { record, favorited, canFavorite, toggleFavorite } = useFilmMine(film);
  const resume = record && !live && !invalid ? record : undefined;
  const to = resume ? recordTarget(resume.key, resume) : target;
  let play = { icon: Play, name: playText(resume), sub: '' };
  if (resume) play.sub = playedText(resume);
  if (live) play = { icon: Play, name: '看直播', sub: '' };
  if (invalid) {
    play = {
      icon: Search,
      name: '重新找這部片',
      sub: '原來的來源沒有這部片了',
    };
  }
  return (
    <Sheet open onClose={onClose} title={name} sub={sub}>
      <List>
        {!upcoming && <Li {...play} onClick={() => onPlay(to)} />}
        {hasDetail && (
          <Li
            icon={Info}
            name='看詳情'
            sub='簡介、集數、演員和短評'
            onClick={onDetail}
          />
        )}
        {canFavorite && (
          <Li
            icon={Heart}
            className={favorited ? 'ui-fa-hf' : undefined}
            name={favorited ? '取消收藏' : '收藏'}
            sub={
              favorited
                ? '已經在「收藏」裡'
                : film.source && !live
                ? '有新集數會提醒你'
                : '之後在「收藏」找得到'
            }
            disabled={favorited === undefined}
            onClick={() => {
              onClose();
              void toggleFavorite();
            }}
          />
        )}
      </List>
      <List>
        {hasDetail && <ExtraRow kind='trailers' onPick={onExtra} />}
        {!upcoming && (
          <Li
            icon={ExternalLink}
            name={live ? '在新分頁看' : '在新分頁播放'}
            sub='這一頁會留著'
            href={playHref(to, inRoom)}
            newTab
            onClick={() => {
              onBeforeNavigate?.();
              onClose();
            }}
          />
        )}
        <ExtraRow kind='ai' onPick={onExtra} />
        {!live && <ExtraRow kind='follow' isAnime={isAnime} onPick={onExtra} />}
      </List>
      {record && (
        <List>
          <Li
            className='ui-fa-del'
            icon={Trash2}
            name='移除這筆紀錄'
            sub='會忘記看到哪裡，收藏還在'
            onClick={() => {
              onClose();
              void removeRecord(record, onRemoved);
            }}
          />
        </List>
      )}
    </Sheet>
  );
}

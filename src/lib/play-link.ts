import type { PlayRecord } from './db.client';
import { isDuanjuVerticalDisabled } from './duanju.client';
import { isWatched } from './episode-progress';
import { splitKey } from './film';
import { isTooShort } from './playback-auto-next';
import { appendSpecialSourceParam } from './special-source.client';
import { resolveEpisodeIndexForLine } from './tvbox-bridge.shared';

export interface PlayTarget {
  title: string;
  /** 沒有來源和代號就照片名去找 */
  source?: string;
  id?: string;
  year?: string;
  type?: string;
  /** 搜尋時用的片名 */
  query?: string;
  /** 同一部片有好幾個來源，先挑最快的 */
  prefer?: boolean;
  origin?: 'vod' | 'live';
  line?: string;
  isDuanju?: boolean;
}

/** 播放頁的網址。inRoom：觀影室裡的短劇走一般播放頁，直式播放頁不能同步 */
export const playHref = (target: PlayTarget, inRoom = false) => {
  const { title, source, id, year, type, query, prefer, line } = target;
  if (target.origin === 'live' && source && id) {
    return `/live?source=${source.replace('live_', '')}&id=${id.replace(
      'live_',
      ''
    )}`;
  }
  const found = source && id;
  const params = new URLSearchParams();
  if (found) {
    params.set('source', source);
    params.set('id', id);
  }
  params.set('title', title.trim());
  if (year) params.set('year', year);
  if (type) params.set('stype', type);
  if (prefer) params.set('prefer', 'true');
  if (query) params.set('stitle', query.trim());
  if (found && line && source.startsWith('tvbox:')) params.set('line', line);
  const vertical =
    found && target.isDuanju && !inRoom && !isDuanjuVerticalDisabled();
  return appendSpecialSourceParam(
    `${vertical ? '/duanju/play' : '/play'}?${params}`
  );
};

/** 去播放。已經在播放頁時要整頁重開，播放器才會換片 */
export const goPlay = (
  router: { push: (href: string) => void },
  href: string
) => {
  if (window.location.pathname === href.split('?')[0]) {
    window.location.href = `${href}&_reload=${Date.now()}`;
  } else {
    router.push(href);
  }
};

export const recordTarget = (key: string, record: PlayRecord): PlayTarget => ({
  ...splitKey(key),
  title: record.title,
  year: record.year,
  query: record.search_title,
  type: record.total_episodes > 1 ? 'tv' : '',
  origin: record.origin,
  line: record.line,
  isDuanju: record.is_duanju,
});

/**
 * 看到哪裡的說法，首頁、紀錄、介紹頁、搜尋結果都用這一份。
 * 例：{ episode: '第 8 集', left: '還有 33 分鐘', progress: 0.27 }
 */
export const recordProgress = (record: PlayRecord) => {
  const { play_time: at, total_time: total } = record;
  const progress = total > 0 ? Math.min(1, at / total) : 0;
  let left = `看到 ${Math.max(1, Math.floor(at / 60))} 分鐘`;
  if (total > 0) {
    // 來源這次只給了廣告的話，播完那幾十秒不算看完這一集
    const done =
      isWatched(at, total) && (record.is_duanju || !isTooShort(total));
    left = done ? '看完了' : `還有 ${Math.ceil((total - at) / 60)} 分鐘`;
  }
  return {
    episode: record.total_episodes > 1 ? `第 ${record.index} 集` : '',
    left: record.origin === 'live' ? '直播' : left,
    progress: record.origin === 'live' ? 0 : progress,
  };
};

/**
 * 再打開看過的片，從第幾集（0 起算）、第幾秒開始。
 * 看完的接下一集；沒有下一集就從頭，不要一打開就停在片尾。
 */
export const resumeSpot = (
  record: PlayRecord,
  total = record.total_episodes
) => {
  const done = recordProgress(record).left === '看完了';
  const more = done && record.index < total;
  return {
    done,
    index: more ? record.index : record.index - 1,
    at: isWatched(record.play_time, record.total_time) ? 0 : record.play_time,
  };
};

/** 看到哪裡 */
export interface Spot {
  /** 第幾集，從 0 起算 */
  index: number;
  /** 第幾秒 */
  at: number;
}

/**
 * 打開一個來源或一條線路時從哪裡播。這裡沒有那一集時先播最後一集，
 * kept 是原本看到哪裡：不能被蓋掉，換到別的來源時還要從那裡接著播。
 */
export const landOn = (count: number, spot: Spot) => {
  const index = resolveEpisodeIndexForLine(count, spot.index);
  const kept = index === spot.index ? null : spot;
  return { index, kept, startTime: kept || spot.at <= 1 ? 0 : spot.at };
};

export const fewerText = (count: number, index: number) =>
  `這裡只有 ${count} 集，先播第 ${index + 1} 集`;

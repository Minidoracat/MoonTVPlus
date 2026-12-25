'use client';

import { useEffect, useRef, useState } from 'react';

import {
  convertDanmakuFormat,
  getDanmakuById,
  getEpisodes,
  initDanmakuModule,
  searchAnime,
} from '@/lib/danmaku/api';

const LANES = 8;
const SPAWN_GRACE = 0.6;
const SEEK_WINDOW = 8;
const MAX_ITEMS = 3000;
const LOOK_KEY = 'tv_danmaku_settings';

export interface DanmakuLook {
  /** 1920 寬畫面上的 px */
  fontSize: number;
  /** 佔畫面上方幾 % */
  displayArea: number;
  /** 0.25 到 1 */
  opacity: number;
}

export type DanmakuState = 'loading' | 'ready' | 'none' | 'error';

const DEFAULT_LOOK: DanmakuLook = {
  fontSize: 30,
  displayArea: 42,
  opacity: 0.75,
};

export const loadDanmakuLook = (): DanmakuLook => {
  if (typeof window === 'undefined') return DEFAULT_LOOK;
  try {
    const saved = JSON.parse(localStorage.getItem(LOOK_KEY) ?? '{}');
    const pick = (field: keyof DanmakuLook) =>
      typeof saved[field] === 'number' ? saved[field] : DEFAULT_LOOK[field];
    return {
      fontSize: pick('fontSize'),
      displayArea: pick('displayArea'),
      opacity: pick('opacity'),
    };
  } catch {
    return DEFAULT_LOOK;
  }
};

export const saveDanmakuLook = (look: DanmakuLook) =>
  localStorage.setItem(LOOK_KEY, JSON.stringify(look));

interface Item {
  id: string;
  text: string;
  time: number;
  color: string;
  duration: number;
  lane: number;
}

/** 彈幕。關掉彈幕就是不要掛這個元件 */
export default function TVDanmaku({
  title,
  searchTitle,
  episodeIndex,
  current,
  playing,
  look,
  onState,
}: {
  title: string;
  searchTitle: string;
  episodeIndex: number;
  /** 現在播到第幾秒 */
  current: number;
  playing: boolean;
  look: DanmakuLook;
  onState: (state: DanmakuState) => void;
}) {
  const [items, setItems] = useState<
    Array<{ text: string; time: number; color: string }>
  >([]);
  const [shown, setShown] = useState<Item[]>([]);
  const spawned = useRef(new Set<string>());
  const lastTime = useRef(0);
  const now = useRef(current);
  now.current = current;
  const report = useRef(onState);
  report.current = onState;

  useEffect(() => {
    initDanmakuModule();
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setItems([]);
      setShown([]);
      spawned.current.clear();
      report.current('loading');
      const { animes } = await searchAnime(searchTitle);
      const anime = animes?.[0];
      if (!alive) return;
      if (!anime?.animeId) {
        report.current('none');
        return;
      }
      const { bangumi } = await getEpisodes(anime.animeId);
      if (!alive) return;
      const episodes = bangumi?.episodes ?? [];
      const episode = episodes[Math.min(episodeIndex, episodes.length - 1)];
      if (!episode?.episodeId) {
        report.current('none');
        return;
      }
      const comments = await getDanmakuById(
        episode.episodeId,
        title,
        episodeIndex,
        undefined,
        {
          animeId: anime.animeId,
          animeTitle: anime.animeTitle,
          episodeTitle: episode.episodeTitle,
          searchKeyword: searchTitle,
        }
      );
      const list = await convertDanmakuFormat(comments);
      if (!alive) return;
      // 往前算一段，拿到的時候畫面上就會有字
      lastTime.current = Math.max(0, now.current - SEEK_WINDOW - 1);
      setItems(list.slice(0, MAX_ITEMS));
      report.current(list.length ? 'ready' : 'none');
    };
    load().catch(() => {
      if (alive) report.current('error');
    });
    return () => {
      alive = false;
    };
  }, [title, searchTitle, episodeIndex]);

  useEffect(() => {
    if (!items.length) return;
    const previous = lastTime.current;
    const jumped = current < previous - 1 || current - previous > 2;
    const span = jumped
      ? SEEK_WINDOW
      : Math.max(SPAWN_GRACE, current - previous + 0.2);
    if (jumped) spawned.current.clear();
    const next: Item[] = [];
    for (let i = 0; i < items.length && next.length < LANES; i += 1) {
      const { text, time, color } = items[i];
      const delta = jumped ? Math.abs(time - current) : current - time;
      if (delta < 0 || delta > span) continue;
      const id = `${i}-${time}-${text}`;
      if (spawned.current.has(id)) continue;
      spawned.current.add(id);
      next.push({
        id,
        text,
        time,
        color,
        duration: Math.max(6, 12 - Math.min(6, text.length / 6)),
        lane: i % LANES,
      });
    }
    if (jumped) setShown(next);
    else if (next.length) setShown((old) => [...old, ...next]);
    lastTime.current = current;
  }, [items, current]);

  return (
    <div
      className='ui-tv-dm'
      style={{ height: `${look.displayArea}%`, opacity: look.opacity }}
      aria-hidden
    >
      {shown.map((item) => (
        <span
          key={item.id}
          onAnimationEnd={() =>
            setShown((old) => old.filter((other) => other.id !== item.id))
          }
          style={{
            top: `${item.lane * 12}%`,
            color: item.color || undefined,
            fontSize: `${look.fontSize / 16}rem`,
            animationDuration: `${item.duration}s`,
            animationPlayState: playing ? 'running' : 'paused',
          }}
        >
          {item.text}
        </span>
      ))}
    </div>
  );
}

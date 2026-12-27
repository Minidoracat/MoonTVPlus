import { useEffect, useRef, useState } from 'react';

import type { CastMedia, CastNow, CastOrder, CastTV } from '@/lib/tv-cast';

import { confirmBox, toast } from '@/components/ui';

/** 電視沒開時，伺服器把影片留多久（tv-cast-hub.js 的 WAIT_MS） */
const WAIT_MS = 60_000;
const LOOK_MS = 2_000;
/** 伺服器等電視 5 秒，這裡要更久 */
const REPLY_MS = 8_000;
/** 斷線超過這麼久，就不當它還在播 */
export const LOST_MS = 60_000;

/** 這一頁投出去的那一次 */
export interface Casting {
  tv: string;
  name: string;
  /** 哪一次投放，同 CastMedia.id */
  id: string;
  /** 投的是頁面上的哪一集：來源、影片、集數、線路 */
  spot: string;
  /** waiting：等電視打開；on：電視在播；over：電視停了、播完了，或改播別的 */
  phase: 'waiting' | 'on' | 'over';
  sentAt: number;
  online: boolean;
  /** waiting 時還沒有 */
  now: CastNow | null;
  /** now 是什麼時候的（performance.now） */
  nowAt: number;
  /** over 時為什麼停；空的是播完或在電視上按了返回 */
  why: string;
}

/** 電視現在播到第幾秒 */
export const castAt = ({
  now,
  nowAt,
  phase,
}: Pick<Casting, 'now' | 'nowAt' | 'phase'>) => {
  if (!now) return 0;
  const gone =
    phase === 'on' && now.status === 'playing'
      ? ((performance.now() - nowAt) / 1000) * now.speed
      : 0;
  return Math.min(now.at + gone, now.duration || Infinity);
};

export interface CastRemote {
  /** null：還沒問到 */
  tvs: CastTV[] | null;
  casting: Casting | null;
  error: string;
  busy: boolean;
  fail: (error: string) => void;
  /** 投到選的那一台 */
  cast: (tv: CastTV) => Promise<string>;
  /** 頁面上換了集、換了來源，或要再投一次：送到同一台。回電視收下的是哪一集，沒收是空的 */
  follow: () => Promise<string>;
  order: (set: Omit<CastOrder, 'stop'>) => void;
  stop: () => void;
  /** 打開頁面時，電視正在播這部片的話接手遙控；spot 是播到的那一集 */
  attach: (tv: CastTV, spot: string) => void;
  /** 電視自己接到下一集，頁面也跟過去了 */
  sync: (spot: string) => void;
  leave: () => void;
}

interface Reply {
  /** HTTP 狀態；連不上是空的 */
  code?: number;
  status?: string;
  error?: string;
  tv?: CastTV;
  tvs?: CastTV[];
}

/** 連不上網站、等太久是空物件 */
export const askTV = async (method: string, body?: object): Promise<Reply> => {
  const late = new AbortController();
  const timer = window.setTimeout(() => late.abort(), REPLY_MS);
  try {
    const response = await fetch('/api/tv-cast', {
      method,
      signal: late.signal,
      ...(body && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    return { ...(await response.json()), code: response.status };
  } catch {
    return {};
  } finally {
    window.clearTimeout(timer);
  }
};

export const OFFLINE = '電視沒有回應，看一下 MoonTV 是不是還開著。';

/** 投到電視和遙控。一個播放頁一份，選電視的面板和遙控畫面都看這裡 */
export function useCastTV(options: {
  /** 選電視的面板開著 */
  open: boolean;
  /** 送出那一刻才拿，秒數才是現在的。電視讀不到這個來源就是 null */
  getMedia: () => {
    spot: string;
    media: Omit<CastMedia, 'id' | 'replaces'>;
  } | null;
  /** 要送了，這裡先停下來。本來在播的話回傳怎麼接著播，問了又說不換時用 */
  onSend: () => (() => void) | void;
}): CastRemote {
  const [tvs, setTvs] = useState<CastTV[] | null>(null);
  const [casting, setCasting] = useState<Casting | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = useRef(options);
  latest.current = options;
  const mine = useRef<Casting | null>(null);
  /** 送過幾次東西、還有幾次沒回來。問狀態的途中送過東西，問到的就是舊的 */
  const sent = useRef(0);
  const flying = useRef(0);
  const looking = useRef(false);
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const wanted = useRef(0);
  /** 還沒送的遙控，和它要給的那一次投放 */
  const queue = useRef<{ id: string; set: CastOrder } | null>(null);
  const flushing = useRef(false);

  const keep = (next: Casting | null) => {
    mine.current = next;
    setCasting(next);
  };

  const send = async (method: string, body: object) => {
    sent.current += 1;
    flying.current += 1;
    const reply = await askTV(method, body);
    flying.current -= 1;
    return reply;
  };

  /** 用電視最新的狀態更新 */
  const take = (tv?: CastTV) => {
    const was = mine.current;
    if (!was) return;
    if (tv?.now?.id === was.id) {
      const { now, online } = tv;
      // 連不上時按了停止：那份是斷線前的，等它連回來再說
      if (was.phase === 'over' && !online) return;
      const nowAt = performance.now() - tv.ago;
      const next = {
        ...was,
        phase: 'on' as const,
        online,
        now,
        nowAt,
        why: '',
      };
      // 斷線以後不知道播到哪，停在最後知道的地方
      if (online) keep(next);
      else if (was.online || was.phase !== 'on') {
        keep({
          ...next,
          now: { ...now, at: castAt(next), status: 'buffering' },
        });
      }
    } else if (was.phase === 'on') {
      if (!tv?.online) {
        if (!tv && performance.now() - was.nowAt > LOST_MS) {
          // 主人收回授權，或電視登出了
          const now = was.now && { ...was.now, at: castAt(was) };
          keep({ ...was, phase: 'over', now, why: `找不到「${was.name}」了` });
        } else if (was.online && was.now) {
          // 網站剛重啟，電視還沒連回來
          const now = { ...was.now, at: castAt(was) };
          keep({ ...was, online: false, now: { ...now, status: 'buffering' } });
        }
        return;
      }
      const ended = tv.ended?.id === was.id ? tv.ended : null;
      keep({
        ...was,
        phase: 'over',
        now: ended ?? (was.now && { ...was.now, at: castAt(was) }),
        why: tv.now ? `電視改播「${tv.now.title}」了` : '',
      });
    } else if (was.phase === 'over') {
      // 手機剛解鎖還連不上就先當成停了，連上才知道電視自己播到後面哪一集
      const ended = tv?.ended?.id === was.id ? tv.ended : null;
      if (
        ended &&
        (ended.index !== was.now?.index ||
          ended.at !== was.now.at ||
          ended.finished !== was.now.finished)
      ) {
        const why = tv?.now ? `電視改播「${tv.now.title}」了` : '';
        keep({ ...was, now: ended, why });
      }
    } else if (was.phase === 'waiting') {
      const answer = tv?.last?.id === was.id ? tv.last : undefined;
      if (answer?.status === 'playing' && tv?.now === undefined) {
        keep(null);
        toast('已經送到電視。電視上的 MoonTV 更新後，才能在這裡遙控');
      } else if (answer?.status === 'playing') {
        // 一開始播就在電視上按了返回
        const now = tv?.ended?.id === was.id ? tv.ended : null;
        keep({ ...was, phase: 'over', now });
      } else if (answer || Date.now() - was.sentAt > WAIT_MS) {
        const why = answer
          ? answer.error || '請再試一次。'
          : '等了 1 分鐘，電視還是沒有回應。';
        keep(null);
        if (latest.current.open) setError(why);
        else toast(`沒有投到電視：${why}`, { bad: true });
      }
    }
  };

  /** follow：接著正在播的（或剛播完的）那次投放 */
  const post = async (
    tv: Pick<CastTV, 'id' | 'name'> & Partial<CastTV>,
    follow: boolean
  ) => {
    let got = latest.current.getMedia();
    if (!got) {
      setError('這個來源的影片電視讀不到，換一個來源再投。');
      return '';
    }
    const { spot } = got;
    const { key } = got.media;
    const was = mine.current;
    const again =
      was?.phase === 'waiting' && was.tv === tv.id && was.spot === spot;
    const id = again ? was.id : `${Date.now()}-${Math.random()}`;
    const replaces = follow && was?.phase === 'on' ? was.id : '';
    // 電視在播別的要先問。這裡照名單先看一次；名單可能是幾秒前的，網站還會再擋一次
    let { now: playing } = tv;
    // 關掉很久的電視，留著的是關掉前的
    if (
      (!tv.online && (tv.ago ?? 0) > LOST_MS) ||
      playing?.id === id ||
      (key && playing?.key === key && !playing.by)
    ) {
      playing = null;
    }
    let over = '';
    let reply: Reply;
    let resume: (() => void) | void = undefined;
    do {
      if (playing) {
        const { hidden, by, title, episode } = playing;
        const film = hidden
          ? '別的片'
          : `「${title}${episode && ` ${episode}`}」`;
        const yes = await confirmBox({
          title: '換掉電視上正在播的片？',
          text: `${
            by ? `${by} 正在看` : '電視正在播'
          }${film}，看到哪裡會先存好。`,
          no: '先不要',
          yes: '換成這部',
        });
        // 問的時候這裡還在播：秒數要重拿，也可能自己接到下一集了
        got = latest.current.getMedia();
        if (!yes || got?.spot !== spot) {
          setBusy(false);
          resume?.();
          if (yes) setError('剛剛換了一集，請再投一次。');
          return '';
        }
        over = playing.id;
      }
      resume = latest.current.onSend() ?? resume;
      setBusy(true);
      setError('');
      reply = await send('POST', {
        id: tv.id,
        over,
        media: { ...got.media, id, replaces },
      });
      playing = reply.tv?.now;
    } while (reply.status === 'busy' && playing);
    setBusy(false);
    const next: Casting = {
      tv: tv.id,
      name: tv.name,
      id,
      spot,
      phase: 'waiting',
      sentAt: Date.now(),
      online: true,
      now: null,
      nowAt: 0,
      why: '',
    };
    if (reply.status === 'playing' || reply.status === 'waiting') {
      if (follow && was && reply.status === 'waiting') {
        const why = '打開電視上的 MoonTV，1 分鐘內會自動開始播';
        keep({ ...was, id, spot, phase: 'over', why });
      } else {
        keep(next);
        take(reply.tv);
      }
      return spot;
    }
    if (reply.status === 'missing') {
      setError('找不到這台電視，請在電視上重新打開 MoonTV。');
    } else if (reply.status === 'offline') setError(OFFLINE);
    else if (reply.status) setError(reply.error || '請再試一次。');
    else setError(reply.error || '連不上網站，檢查網路後再試一次。');
    return '';
  };

  /** 投放和停止一件一件來，後面又有新的就跳過沒送的：連著換好幾集，只送最後那一集 */
  const inTurn = (run: () => Promise<string>) => {
    wanted.current += 1;
    const ticket = wanted.current;
    const done = turn.current.then(() =>
      ticket === wanted.current ? run() : ''
    );
    turn.current = done.catch(() => undefined);
    return done;
  };

  const stop = async () => {
    const was = mine.current;
    if (was?.phase !== 'on') return '';
    let status: string | undefined = 'offline';
    if (was.online) {
      setBusy(true);
      const set: CastOrder = { stop: true };
      const reply = await send('PATCH', { id: was.tv, cast: was.id, set });
      setBusy(false);
      take(reply.tv);
      status = reply.status;
    }
    if (mine.current?.phase !== 'on') return '';
    if (status === 'offline') {
      const now = was.now && { ...was.now, at: castAt(was) };
      keep({ ...was, phase: 'over', now, why: '連不上電視' });
    } else toast(OFFLINE, { bad: true });
    return '';
  };

  const flush = async () => {
    flushing.current = true;
    while (queue.current) {
      const { id, set } = queue.current;
      queue.current = null;
      // 已經換到別集了，給上一集的就不要了
      if (mine.current?.id !== id) break;
      const reply = await send('PATCH', { id: mine.current.tv, cast: id, set });
      // 又按了別的，等那個也送到再看結果，畫面才不會跳回去；已經停止的，這是停止前的
      if (
        queue.current ||
        mine.current?.id !== id ||
        mine.current.phase !== 'on'
      ) {
        continue;
      }
      take(reply.tv);
      if (reply.status !== 'ok') toast(reply.error || OFFLINE, { bad: true });
    }
    flushing.current = false;
  };

  const look = async () => {
    if (looking.current || flying.current) return;
    if (document.visibilityState !== 'visible') return;
    const before = sent.current;
    looking.current = true;
    const reply = await askTV('GET');
    looking.current = false;
    if (sent.current !== before) return;
    if (reply.tvs) {
      // 面板關著時不留名單，下次打開才不會照舊的自動送
      if (latest.current.open) setTvs(reply.tvs);
      take(reply.tvs.find((tv) => tv.id === mine.current?.tv));
    } else {
      take();
      if (!mine.current) {
        setTvs((now) => now ?? []);
        setError(reply.error || '連不上網站，檢查網路後再試一次。');
      }
    }
  };
  const lookNow = useRef(look);
  lookNow.current = look;

  const { open } = options;
  useEffect(() => {
    setTvs(null);
    if (!open) return;
    setError('');
    void lookNow.current();
  }, [open]);

  const live = open || casting !== null;
  useEffect(() => {
    if (!live) return undefined;
    const run = () => void lookNow.current();
    run();
    const timer = window.setInterval(run, LOOK_MS);
    document.addEventListener('visibilitychange', run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, [live]);

  return {
    tvs,
    casting,
    error,
    busy,
    fail: setError,
    cast: (tv) => inTurn(() => post(tv, false)),
    follow: () =>
      inTurn(async () => {
        const was = mine.current;
        return was ? post({ id: was.tv, name: was.name }, true) : '';
      }),
    order: (set) => {
      const was = mine.current;
      if (was?.phase !== 'on' || !was.now) return;
      const { paused, ...rest } = set;
      const now = { ...was.now, at: castAt(was), ...rest };
      if (paused) now.status = 'paused';
      else if (paused === false) {
        now.status = now.status === 'error' ? 'buffering' : 'playing';
      }
      keep({ ...was, now, nowAt: performance.now() });
      const more = queue.current?.id === was.id ? queue.current.set : {};
      const { index } = was.now;
      queue.current = {
        id: was.id,
        set: { ...more, ...set, ...(set.at !== undefined && { index }) },
      };
      if (!flushing.current) void flush();
    },
    stop: () => {
      queue.current = null;
      void inTurn(stop);
    },
    attach: ({ id, name, online, now, ago }, spot) => {
      if (!now) return;
      keep({
        tv: id,
        name,
        id: now.id,
        spot,
        phase: 'on',
        sentAt: 0,
        online,
        now,
        nowAt: performance.now() - ago,
        why: '',
      });
    },
    sync: (spot) => {
      if (mine.current) keep({ ...mine.current, spot });
    },
    leave: () => keep(null),
  };
}

/** 剛斷線不到 1 分鐘的也算在播 */
export const isPlaying = ({ now, online, ago }: CastTV) =>
  Boolean(now) && (online || ago < LOST_MS);

/**
 * 正在播這部片的電視。查不到就當沒有，不要擋住這裡播。
 * 別人投的不接手，自己可能只是剛好也在看這部；從首頁的遙控過來才算（網址帶 tv）
 */
export const findCastTV = async (key: string) => {
  const { tvs } = await askTV('GET');
  const wanted = new URLSearchParams(window.location.search).get('tv');
  return tvs?.find(
    (tv) =>
      isPlaying(tv) && tv.now?.key === key && (!tv.now.by || tv.id === wanted)
  );
};

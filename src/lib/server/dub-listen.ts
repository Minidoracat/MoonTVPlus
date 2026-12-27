import { createHash } from 'crypto';
import 'server-only';

import { readAllBounded } from '@/lib/bounded-read';
import { db } from '@/lib/db';
import { type Heard, pickClip, pickVariant, verdict } from '@/lib/dub-clips';
import { fetchVodUpstream } from '@/lib/server/vod-proxy-fetch';

/** 依序聽片中的這幾處，避開片頭片尾；多半兩三段就確定 */
const SPOTS = [0.35, 0.55, 0.2, 0.45, 0.65, 0.27, 0.75];
const MAX_PLAYLIST = 4 * 1024 * 1024;
/** 小服務一次最多收 32 MB */
const MAX_CLIP = 30 * 1024 * 1024;
/** 一個來源從頭到尾最多花這麼久 */
const LISTEN_MS = 120_000;
const MAX_AT_ONCE = 2;
/** 排隊的超過這麼多就先不收；每個打開的清單只會送兩個 */
const MAX_WAITING = 10;
/** 聽過卻聽不出來的，隔這麼久才再聽 */
const UNSURE_MS = 30 * 86_400_000;
/** 片源抓不到，隔這麼久才再試 */
const BROKEN_MS = 10 * 60_000;

const grab = async (url: string, limit: number, quit: AbortSignal) => {
  quit.throwIfAborted();
  const found = await fetchVodUpstream(url, { cache: 'no-store' });
  if (!found.ok) throw new Error(found.reason);
  const { response } = found;
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }
  const data = await readAllBounded(
    response.body.pipeThrough(new TransformStream(), { signal: quit }),
    limit
  );
  if (!data) throw new Error('太大');
  return { data, url: found.url };
};

const grabPlaylist = async (url: string, quit: AbortSignal) => {
  const { data, url: base } = await grab(url, MAX_PLAYLIST, quit);
  return { text: data.toString('utf8'), base };
};

const detect = async (
  clip: Buffer,
  quit: AbortSignal
): Promise<Heard | null> => {
  const response = await fetch(`${process.env.DUB_LISTENER_URL}/detect`, {
    method: 'POST',
    body: new Uint8Array(clip),
    cache: 'no-store',
    signal: quit,
  });
  // 422：這一段解不出聲音，換一段聽
  if (response.status === 422) return null;
  if (!response.ok) throw new Error(`聽聲音的服務回 ${response.status}`);
  return response.json();
};

/** 回傳語言代碼；null 是聽過了但聽不出來；片源抓不到會丟錯 */
const listen = async (url: string): Promise<string | null> => {
  const quit = AbortSignal.timeout(LISTEN_MS);
  // 有幾家片源常在剛連上時就斷線，再試一次
  let list = await grabPlaylist(url, quit).catch(() => grabPlaylist(url, quit));
  const variant = pickVariant(list.text, list.base);
  if (variant) list = await grabPlaylist(variant, quit);

  const heard: Heard[] = [];
  const used = new Set<string>();
  let problem: unknown;
  for (const spot of SPOTS) {
    const clip = pickClip(list.text, list.base, spot);
    // 很短的影片會一直挑到同一段，只能算一次
    if (!clip.length || used.has(clip[0])) continue;
    used.add(clip[0]);
    try {
      const parts: Buffer[] = [];
      let left = MAX_CLIP;
      for (const segment of clip) {
        const { data } = await grab(segment, left, quit);
        parts.push(data);
        left -= data.length;
      }
      const one = await detect(Buffer.concat(parts), quit);
      if (one) heard.push(one);
    } catch (error) {
      problem = error;
    }
    const lang = verdict(heard);
    if (lang) return lang;
  }
  if (problem) throw problem;
  return null;
};

const running = new Map<string, Promise<string | null | undefined>>();
const broken = new Map<string, number>();
const queue: (() => void)[] = [];
let busy = 0;

const inTurn = async <T>(work: () => Promise<T>) => {
  if (busy >= MAX_AT_ONCE) await new Promise<void>((go) => queue.push(go));
  else busy += 1;
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else busy -= 1;
  }
};

export const canListen = () => Boolean(process.env.DUB_LISTENER_URL);

/** 這個影片檔在說哪種語言；聽過就記住。聽不出來是 null，現在抓不到是 undefined */
export const hearDub = async (
  url: string
): Promise<string | null | undefined> => {
  const key = `dub:${createHash('sha1').update(url).digest('hex')}`;
  const saved = await db.getGlobalValue(key);
  if (saved) {
    const { lang, at } = JSON.parse(saved) as {
      lang: string | null;
      at: number;
    };
    if (lang || Date.now() - at < UNSURE_MS) return lang;
  }
  if (Date.now() - (broken.get(key) ?? 0) < BROKEN_MS) return undefined;

  const same = running.get(key);
  if (same) return same;
  if (queue.length >= MAX_WAITING) return undefined;
  const work = inTurn(() => listen(url))
    .then(
      async (lang) => {
        await db.setGlobalValue(key, JSON.stringify({ lang, at: Date.now() }));
        return lang;
      },
      (error: Error) => {
        // eslint-disable-next-line no-console
        console.warn('[dub] 聽不到這個片源:', url.slice(0, 80), error.message);
        if (broken.size > 1000) broken.clear();
        broken.set(key, Date.now());
        return undefined;
      }
    )
    .finally(() => running.delete(key));
  running.set(key, work);
  return work;
};

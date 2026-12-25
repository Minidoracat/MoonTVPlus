import { spaced } from '@/lib/film';
import { playHref } from '@/lib/play-link';
import type { Notification } from '@/lib/types';

export interface Notice {
  /** 清單的標題：片名、書名；沒有就用通知自己的標題 */
  name: string;
  /** 發生什麼事 */
  what: string;
  /** 帳號頁只有一行，名字和事情寫在一起 */
  line: string;
  /** 按了去哪裡；沒有就只能看 */
  href?: string;
  cover?: string;
}

/**
 * 資料庫裡的通知換成看得懂的一句話和要去的網址。
 * 推播點了去哪裡在 web-push.ts 的 getNotificationClickUrl，新增型別時兩邊都要加。
 */
export const noticeOf = (
  { type, title, message, metadata }: Notification,
  isAdmin: boolean
): Notice => {
  const meta = (metadata ?? {}) as Record<string, unknown>;
  const text = (key: string) => String(meta[key] ?? '');
  const quoted = message.match(/《(.+?)》/)?.[1];

  if (type === 'favorite_update' && meta.source && meta.id) {
    const name = text('title') || quoted || title;
    const more = Number(meta.new_episodes) - Number(meta.old_episodes);
    return {
      name,
      what: `更新到第 ${text('new_episodes')} 集，多了 ${more} 集`,
      line: `${name}多了 ${more} 集`,
      href: playHref({ title: name, source: text('source'), id: text('id') }),
    };
  }

  if (type === 'manga_update' && meta.sourceId && meta.mangaId) {
    const name = text('title') || quoted || title;
    const more = message.match(/新增 (\d+) 话/)?.[1];
    const params = new URLSearchParams({
      mangaId: text('mangaId'),
      sourceId: text('sourceId'),
      title: text('title'),
      cover: text('cover'),
      sourceName: text('sourceName'),
    });
    return {
      name,
      what: `漫畫更新到${text('latestChapterName') || '最新一話'}${
        more ? `，多了 ${more} 話` : ''
      }`,
      line: `${name}${more ? `多了 ${more} 話` : '更新了'}`,
      href: `/manga/detail?${params}`,
      cover: text('cover'),
    };
  }

  if (type === 'movie_request') {
    const [, who, joined, name = title, people] =
      message.match(/^(.+?) (?:(也想看)|求片)：(.+?)(?: \((\d+)人\))?$/) ?? [];
    const one = who && spaced(who).trimStart();
    let what = message;
    if (one) {
      what = joined
        ? `${one}也想看，現在有 ${people} 個人`
        : `${one}想看這部${isAdmin ? '，等你處理' : ''}`;
    }
    return {
      name,
      what,
      line: one ? `${one}想看「${name}」` : message,
      href: isAdmin ? '/admin?s=request' : '/movie-request',
    };
  }

  if (type === 'request_fulfilled') {
    const name = quoted || title;
    return {
      name,
      what: '你求的片可以看了',
      line: `你求的「${name}」可以看了`,
      href:
        meta.source && meta.id
          ? playHref({ title: name, source: text('source'), id: text('id') })
          : '/movie-request',
    };
  }

  if (type === 'anime_subscription_update') {
    const name = text('subscriptionTitle') || quoted || title;
    const episodes = Array.isArray(meta.episodes)
      ? `第 ${meta.episodes.join('、')} 集`
      : '新的集數';
    return {
      name,
      what: `${episodes}下載好了，在私人影庫`,
      line: `${name}${episodes}下載好了`,
      href: '/private-library',
    };
  }

  return { name: title, what: message, line: title };
};

const two = (value: number) => String(value).padStart(2, '0');

/** 今天 18:20、昨天 21:40、11/29 20:00、2025/11/29 */
export const when = (time: number | string, now = new Date()) => {
  const at = new Date(time);
  const clock = `${two(at.getHours())}:${two(at.getMinutes())}`;
  const day = `${two(at.getMonth() + 1)}/${two(at.getDate())}`;
  if (at.toDateString() === now.toDateString()) return `今天 ${clock}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) return `昨天 ${clock}`;
  return at.getFullYear() === now.getFullYear()
    ? `${day} ${clock}`
    : `${at.getFullYear()}/${day}`;
};

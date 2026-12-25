import {
  type LucideIcon,
  BookImage,
  BookOpen,
  Bot,
  Cast,
  Cat,
  Clover,
  Download,
  Film,
  FolderOpen,
  GalleryVerticalEnd,
  Heart,
  House,
  LayoutGrid,
  Link,
  ListVideo,
  MessageSquarePlus,
  MonitorPlay,
  Music,
  Radio,
  Settings,
  ShieldCheck,
  Sparkles,
  Tags,
  Tv,
  Users,
} from 'lucide-react';
import { useMemo } from 'react';

import { useSite } from '../SiteProvider';
import { useWatchRoomContextSafe } from '../WatchRoomProvider';

export interface NavItem {
  key: string;
  href: string;
  icon: LucideIcon;
  label: string;
  /** 「更多」頁上的一句說明 */
  sub: string;
}

const item = (
  key: string,
  href: string,
  icon: LucideIcon,
  label: string,
  sub = ''
): NavItem => ({ key, href, icon, label, sub });

/** 全站的去處只寫在這裡：底部五格、左側選單、「更多」頁都從這裡拿 */
const ITEMS = {
  home: item('home', '/', House, '首頁'),
  movie: item('movie', '/douban?type=movie', Film, '電影'),
  tv: item('tv', '/douban?type=tv', Tv, '劇集'),
  anime: item('anime', '/douban?type=anime', Cat, '動漫'),
  show: item('show', '/douban?type=show', Clover, '綜藝'),
  more: item('more', '/more', LayoutGrid, '更多'),
  duanju: item('duanju', '/duanju', GalleryVerticalEnd, '短劇'),
  live: item('live', '/live', Radio, '直播'),
  manga: item('manga', '/manga', BookImage, '漫畫'),
  books: item('books', '/books', BookOpen, '電子書'),
  music: item('music', '/music', Music, '音樂'),
  mine: item('mine', '/mine', Heart, '收藏與紀錄', '收藏的片，還有看到哪一集'),
  library: item(
    'library',
    '/private-library',
    FolderOpen,
    '私人影庫',
    '家裡硬碟和 Emby 裡的片'
  ),
  downloads: item(
    'downloads',
    '/downloads',
    Download,
    '下載',
    '存下來的片，網路慢也不卡'
  ),
  room: item('room', '/watch-room', Users, '觀影室', '和家人同步看同一部片'),
  ai: item('ai', '/ai', Bot, 'AI 問片', '說劇情或演員，幫你找片名'),
  sources: item(
    'sources',
    '/source-search',
    ListVideo,
    '按來源逛片',
    '挑一個來源，看它有哪些片'
  ),
  direct: item(
    'direct',
    '/direct-play',
    Link,
    '貼網址播放',
    '貼上影片網址直接看'
  ),
  request: item(
    'request',
    '/movie-request',
    MessageSquarePlus,
    '求片',
    '找不到的片，請站長加進來'
  ),
  webLive: item('webLive', '/web-live', Cast, '網路直播', '看網路主播開的直播'),
  recommend: item(
    'recommend',
    '/advanced-recommendation',
    Sparkles,
    '進階推薦',
    '各來源自己整理的推薦片單'
  ),
  custom: item(
    'custom',
    '/douban?type=custom',
    Tags,
    '自訂片單',
    '站長另外排好的片單'
  ),
  tvWeb: item(
    'tvWeb',
    '/account/tv',
    MonitorPlay,
    '電視版',
    '用客廳電視看，手機可以當遙控器'
  ),
  settings: item(
    'settings',
    '/settings',
    Settings,
    '設定',
    '字的大小、播放、彈幕、下載'
  ),
  admin: item('admin', '/admin', ShieldCheck, '後台', '管理來源和家人的帳號'),
};

/** 手機底部固定五格 */
export const BOTTOM = [
  ITEMS.home,
  ITEMS.movie,
  ITEMS.tv,
  ITEMS.anime,
  ITEMS.more,
];

/** 這個站、這個人看得到的入口，照選單的分組排好 */
export const useNav = () => {
  const { features } = useSite();
  const room = useWatchRoomContextSafe()?.isEnabled;
  return useMemo(() => {
    const {
      home,
      movie,
      tv,
      anime,
      show,
      duanju,
      live,
      manga,
      books,
      music,
      mine,
      library,
      downloads,
      ai,
      sources,
      direct,
      request,
      webLive,
      recommend,
      custom,
      tvWeb,
      settings,
      admin,
    } = ITEMS;
    const pick = (...items: (NavItem | false | undefined)[]) =>
      items.filter((entry): entry is NavItem => Boolean(entry));
    return {
      home,
      watch: pick(movie, tv, anime, show, duanju, features.live && live),
      read: pick(
        features.manga && manga,
        features.books && books,
        features.music && music
      ),
      mine: pick(mine, features.library && library, downloads),
      find: pick(
        room && ITEMS.room,
        features.ai && ai,
        sources,
        direct,
        features.request && request
      ),
      browse: pick(
        features.webLive && webLive,
        features.recommend && recommend,
        features.custom && custom
      ),
      other: pick(features.tv && tvWeb),
      settings,
      admin: features.admin ? admin : undefined,
    };
  }, [features, room]);
};

/** 目前網址屬於哪一項 */
export const activeKey = (pathname: string, type: string | null) => {
  if (pathname === '/' || pathname === '/search') return 'home';
  if (pathname === '/douban') return type || 'movie';
  return (
    Object.values(ITEMS).find(
      ({ href }) =>
        href !== '/' &&
        !href.includes('?') &&
        (pathname === href || pathname.startsWith(`${href}/`))
    )?.key ?? pathname.split('/')[1]
  );
};

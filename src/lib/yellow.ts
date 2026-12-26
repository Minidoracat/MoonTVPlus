import type { MangaAdultView } from './manga.types';

export const yellowWords = [
  '伦理片',
  '福利',
  '里番动漫',
  '门事件',
  '萝莉少女',
  '制服诱惑',
  '国产传媒',
  'cosplay',
  '黑丝诱惑',
  '无码',
  '日本无码',
  '有码',
  '日本有码',
  'SWAG',
  '网红主播',
  '色情片',
  '同性片',
  '福利视频',
  '福利片',
  '写真热舞',
  '倫理片',
  '理论片',
  '韩国伦理',
  '港台三级',
  '电影解说',
  '伦理',
  '日本伦理',
];

/** 名單裡的電影解說只是順便濾掉的雜項，不是成人內容 */
const RECAP = '电影解说';

/** 來源寫的分類是不是成人內容 */
export const isAdultType = (typeName?: string) =>
  yellowWords.some((word) => word !== RECAP && typeName?.includes(word));

/** 搜尋和分類清單列不列：電影解說誰都不列，成人內容看帳號 */
export const isListed = (typeName: string | undefined, seesAdult: boolean) =>
  !typeName?.includes(RECAP) && (seesAdult || !isAdultType(typeName));

/**
 * 這個帳號看不看得到成人內容，以及有沒有開安全模式。漫畫和影片共用這一個開關。
 * 站長一律開放；其他人（含管理員）要管理員在使用者列表逐一開放，沒開就是 none。
 */
export const adultViewOf = (
  username: string,
  info: {
    banned?: boolean;
    mangaAdult?: boolean;
    mangaSafeMode?: boolean;
  } | null
): MangaAdultView => {
  const isOwner = username === process.env.USERNAME;
  if (!isOwner && (!info || info.banned || info.mangaAdult !== true)) {
    return 'none';
  }
  return info?.mangaSafeMode ? 'hidden' : 'shown';
};

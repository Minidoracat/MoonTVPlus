/** 來源的配音：從片名、檔名讀得出來的，以及一筆來源裡放了幾種配音 */

import type { SearchResult } from './types';

/**
 * 語言代碼（zh、yue、en…），來源寫「原声」的是 orig。
 * 「中文版」不算，用聽的：抽 19 個有 18 個是國語，1 個是日語。
 */
const WORDS: [string, string][] = [
  ['国语|國語|普通话|普通話|国配|國配|中配|台配|中文配音', 'zh'],
  ['粤语|粵語|粤配|粵配', 'yue'],
  ['英语|英語', 'en'],
  ['日语|日語', 'ja'],
  ['韩语|韓語', 'ko'],
  ['原声|原聲|原音', 'orig'],
];
const NAMES: Record<string, string> = {
  zh: '國語',
  yue: '粵語',
  en: '英語',
  ja: '日語',
  ko: '韓語',
  orig: '原音',
};

/** 片名最後面的配音：「国语」「(普通话版)」「 英语版」 */
const TAIL = new RegExp(
  `[\\s\\-_·:：/]*([(（[【]?)\\s*(${WORDS.map(([words]) => words).join(
    '|'
  )})(?:配音)?(版?)\\s*[)）\\]】]?$`
);

const dubIn = (text = '') => {
  const found = WORDS.filter(([words]) => new RegExp(words).test(text));
  // 「国语/粤语」寫了兩種，不知道播出來是哪一種
  return found.length === 1 ? found[0][1] : undefined;
};

/** 把片名和後面寫的配音分開；不像配音的整個留著 */
export const splitDub = (title = ''): { title: string; dub?: string } => {
  const [tail, bracket, word, version] = title.match(TAIL) ?? [];
  if (!tail) return { title };
  const rest = title.slice(0, -tail.length).trim();
  const dub = dubIn(word);
  // 直接接在後面的「英语」可能是片名：《疯狂英语》
  const sure = bracket || version || dub === 'zh' || dub === 'yue';
  return rest.length >= (sure ? 1 : 3) ? { title: rest, dub } : { title };
};

/** 播不了要推薦別的來源時用：國語、粵語才分開看，英語、原音和沒寫的都當原音 */
export const isOtherVoice = (one?: string, other?: string) => {
  const voice = (dub?: string) => (dub === 'zh' || dub === 'yue' ? dub : '');
  return voice(one) !== voice(other);
};

/** 片名寫的配音和要找的不一樣：列出來給人選，不自動換過去 */
export const isOtherDub = (item: { title: string }, title: string) =>
  splitDub(item.title).dub !== splitDub(title).dub;

export const dubLabel = (dub: string) =>
  NAMES[dub] ??
  new Intl.DisplayNames(['zh-Hant'], { type: 'language' })
    .of(dub)
    ?.replace(/文$/, '語') ??
  dub;

/** 檔名是第幾集、或不是正片；「1080P」「3D」不是集數 */
const EPISODE = /第.+[集话話期]|^\s*(?:EP?)?\d{1,3}(?![\dpkd])|预告|花絮/i;

/** 檔案不是一集一集，是同一部電影的不同配音：HD中字、HD国语 */
export const isDubSet = (titles: string[] = []) =>
  titles.length <= 6 &&
  !titles.some((text) => EPISODE.test(text)) &&
  new Set(titles.map(dubIn)).size > 1;

/** 正在看第二種配音，換到只有一個檔的來源就播那一個，不是少了第二集 */
export const sameFile = (count: number, index: number, playing?: string[]) =>
  count === 1 && isDubSet(playing) ? 0 : index;

export interface Play {
  /** 換過去要播第幾個檔（0 起算）；沒寫就是同一集 */
  file?: number;
  dub?: string;
  /** 拿來聽是哪種語言的影片網址；已經知道、或不用聽的沒有 */
  listen?: string;
}

/** 一筆來源在清單上是幾列：同一部電影的每種配音各一列，其他的一列 */
export const playsOf = (
  item: Pick<SearchResult, 'title'> & Partial<SearchResult>,
  /** 現在看第幾個檔 */
  at: number,
  /** 現在這個來源的檔名 */
  playing?: string[]
): Play[] => {
  const titles = item.episodes_titles ?? [];
  const episodes = item.episodes ?? [];
  const named = splitDub(item.title).dub;
  // 線路自己有一份檔案，換線路就對不上
  if (item.lines?.length) return [{ dub: named }];
  const hear = (file: number) =>
    // 國產片聽了也是國語
    /国产|大陆|内地/.test(`${item.type_name} ${item.class}`) ||
    !/^https?:.+\.m3u8/i.test(episodes[file] ?? '')
      ? undefined
      : episodes[file];

  if (titles.length === episodes.length && isDubSet(titles)) {
    return titles.map((text, file) => {
      const dub = dubIn(text);
      return { file, dub, listen: dub ? undefined : hear(file) };
    });
  }
  const last = episodes.length - 1;
  const dub = dubIn(titles[Math.min(at, last)]) ?? named;
  return [
    {
      file: last === 0 && isDubSet(playing) ? 0 : undefined,
      dub,
      // 影集聽第一集就好
      listen: dub ? undefined : hear(0),
    },
  ];
};

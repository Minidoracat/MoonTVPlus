'use client';

import { X } from 'lucide-react';
import { useState } from 'react';

import {
  type Option,
  Btn,
  Chip,
  ScrollRow,
  Sel,
  Sheet,
  Tabs,
} from '@/components/ui';

export type PickKey =
  | 'only'
  | 'genre'
  | 'region'
  | 'year'
  | 'platform'
  | 'episodes'
  | 'sort';

/** 選了哪些條件；沒選的不放。值是資料站認得的字，不能改 */
export type Picks = Partial<Record<PickKey, string>>;

interface Group {
  key: PickKey;
  name: string;
  options: Option<string>[];
  /** 面板先列幾個，其餘收在「更多」 */
  first: number;
  /** 沒選的時候怎麼寫 */
  none?: string;
}

export interface FilterSet {
  /** 例：電影 */
  name: string;
  /** 豆瓣的榜單自己只分這一種，選了還留在同一個榜單 */
  only?: Group;
  /** 從全部裡面找時能選的 */
  groups: Group[];
}

/** 少數幾個要換個說法，其餘照原文 */
const SHOWN: Record<string, string> = {
  中国大陆: '中國',
  中国香港: '香港',
  中国台湾: '台灣',
  意大利: '義大利',
  澳大利亚: '澳洲',
};

/**
 * 畫面上直接寫繁體，不等瀏覽器轉：主機先送出簡體的話會閃一下，
 * React 接手時字又被改過，整塊會丟掉重畫
 */
const TRADITIONAL = new Map(
  '剧劇 爱愛 动動 悬懸 惊驚 险險 乐樂 历歷 战戰 争爭 传傳 记記 侠俠 灾災 难難 纪紀 录錄 装裝 脱脫 愈癒 恋戀 运運 励勵 恶惡 后後 宫宮 儿兒 画畫 华華 语語 欧歐 韩韓 国國 罗羅 尔爾 兰蘭 麦麥 腾騰 讯訊 视視 频頻 优優 艺藝 卫衛'
    .split(' ')
    .map((pair) => [pair[0], pair[1]] as const)
);
const options = (values: string) =>
  values.split(' ').map((value) => ({
    value,
    label:
      SHOWN[value] ??
      Array.from(value, (char) => TRADITIONAL.get(char) ?? char).join(''),
  }));

const year = new Date().getFullYear();
const decade = year - (year % 10);
const YEARS = [
  ...Array.from({ length: year - decade + 1 }, (_, index) => ({
    value: String(year - index),
    label: String(year - index),
  })),
  ...Array.from({ length: (decade - 1960) / 10 + 1 }, (_, index) => {
    const start = decade - index * 10;
    return {
      value: `${start}年代`,
      label: `${start < 2000 ? start - 1900 : start} 年代`,
    };
  }),
  { value: '更早', label: '更早' },
];

const REST =
  '中国大陆 美国 英国 法国 德国 意大利 西班牙 泰国 印度 俄罗斯 加拿大 澳大利亚 爱尔兰 瑞典 丹麦 巴西';
const REGIONS = `华语 欧美 韩国 日本 中国台湾 中国香港 ${REST}`;
const TV_REGIONS = `华语 欧美 韩国 日本 中国台湾 中国香港 国外 ${REST}`;
const TV_PLATFORMS =
  'Netflix 腾讯视频 爱奇艺 优酷 湖南卫视 HBO BBC NHK CBS NBC tvN';

const groups = (
  genres: string,
  regions: string,
  platforms = '',
  date = '上映時間'
): Group[] => [
  { key: 'genre', name: '類型', options: options(genres), first: 9 },
  { key: 'region', name: '地區', options: options(regions), first: 6 },
  { key: 'year', name: '年代', options: YEARS, first: 5 },
  ...(platforms
    ? [
        {
          key: 'platform',
          name: '平台',
          options: options(platforms),
          first: 4,
        } as const,
      ]
    : []),
  {
    key: 'sort',
    name: '排序',
    options: [
      { value: 'U', label: '近期熱度' },
      { value: 'R', label: date },
      { value: 'S', label: '高分優先' },
    ],
    first: 3,
    none: '綜合',
  },
];

const only = (name: string, list: Option<string>[]): Group => ({
  key: 'only',
  name,
  options: list,
  first: list.length,
});

/** 來源的分類幾乎都只寫「动画」，類型看片名和標籤裡有沒有這些詞 */
const ADULT: FilterSet = {
  name: '里番',
  groups: [
    {
      key: 'genre',
      name: '類型',
      first: 10,
      options: [
        { value: '人妻 熟女 妻子 主妇 太太 寡妇', label: '人妻' },
        { value: 'NTR 寝取 绿帽 出轨 偷情', label: 'NTR' },
        { value: '巨乳 爆乳', label: '巨乳' },
        { value: '纯爱 恋爱 恋人 爱情', label: '純愛' },
        {
          value: '奇幻 魔法 魔物 魔王 异世界 精灵 勇者 恶魔 骑士 公主 女神',
          label: '奇幻',
        },
        { value: '后宫', label: '後宮' },
        { value: '百合 女同', label: '百合' },
        { value: '女仆 管家', label: '女僕' },
        { value: '职场 公司 上司 秘书 护士 医院', label: '職場' },
        { value: '巫女 忍者 女忍 修女', label: '巫女、忍者' },
      ],
    },
    {
      key: 'year',
      name: '年代',
      options: YEARS.filter(({ value }) => parseInt(value) >= 2000),
      first: 5,
    },
    {
      key: 'episodes',
      name: '集數',
      options: [
        { value: '1', label: '只有 1 集' },
        { value: '2', label: '2 集' },
        { value: '3', label: '3 集以上' },
      ],
      first: 3,
    },
    {
      key: 'sort',
      name: '排序',
      options: [
        { value: 'hits', label: '最多人看' },
        { value: 'year', label: '年份新到舊' },
      ],
      first: 2,
      none: '最近更新',
    },
  ],
};

/** 每一類能選的不一樣，照豆瓣有的；里番照來源有的 */
export const FILTERS: Record<string, FilterSet> = {
  movie: {
    name: '電影',
    only: only('地區', options('华语 欧美 韩国 日本')),
    groups: groups(
      '喜剧 爱情 动作 科幻 悬疑 犯罪 惊悚 冒险 音乐 历史 奇幻 恐怖 战争 传记 歌舞 武侠 情色 灾难 西部 纪录片 短片',
      REGIONS,
      // 豆瓣的電影幾乎不標中國的平台，選了會是空的
      'Netflix HBO BBC NHK CBS NBC'
    ),
  },
  tv: {
    name: '劇集',
    only: only('只看', [
      { value: 'tv_domestic', label: '國產' },
      { value: 'tv_american', label: '歐美' },
      { value: 'tv_japanese', label: '日本' },
      { value: 'tv_korean', label: '韓國' },
      { value: 'tv_animation', label: '動漫' },
      { value: 'tv_documentary', label: '紀錄片' },
    ]),
    groups: groups(
      '喜剧 爱情 悬疑 武侠 古装 家庭 犯罪 科幻 恐怖 历史 战争 动作 冒险 传记 剧情 奇幻 惊悚 灾难 歌舞 音乐',
      TV_REGIONS,
      TV_PLATFORMS,
      '首播時間'
    ),
  },
  show: {
    name: '綜藝',
    only: only('地區', [
      { value: 'show_domestic', label: '國內' },
      { value: 'show_foreign', label: '國外' },
    ]),
    groups: groups(
      '真人秀 脱口秀 音乐 歌舞',
      TV_REGIONS,
      TV_PLATFORMS,
      '首播時間'
    ),
  },
  series: {
    name: '番劇',
    groups: groups(
      '治愈 恋爱 科幻 悬疑 魔幻 运动 励志 历史 恶搞 黑色幽默 歌舞 人性 后宫 国漫 情色',
      TV_REGIONS,
      TV_PLATFORMS
    ),
  },
  film: {
    name: '劇場版',
    groups: groups(
      '治愈 恋爱 科幻 悬疑 魔幻 运动 励志 历史 恶搞 黑色幽默 歌舞 人性 后宫 爱情 青春 儿童 动物 传记 定格动画 美国动画 二次元 情色',
      REGIONS
    ),
  },
  adult: ADULT,
};

/** 選了的條件，連名稱一起列出來 */
export const picked = (set: FilterSet, picks: Picks) =>
  [...(set.only ? [set.only] : []), ...set.groups].flatMap(
    ({ key, options: list }) => {
      const found = list.find(({ value }) => value === picks[key]);
      return found ? [{ key, label: found.label }] : [];
    }
  );

function Off({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type='button'
      className='ui-chip ui-on ui-fa-x'
      aria-label={`拿掉「${label}」`}
      onClick={onClick}
    >
      <span>{label}</span>
      <X className='ui-ic' aria-hidden />
    </button>
  );
}

interface FilterProps {
  set: FilterSet;
  picks: Picks;
  /** 現在看的是榜單，不是「全部」 */
  ranked: boolean;
}

/** 電腦攤開的篩選，和手機列出「選了什麼」的那一排 */
export function FilterBar({
  set,
  picks,
  ranked,
  onPick,
  onClear,
  onMore,
}: FilterProps & {
  /** 不給 value 就是拿掉 */
  onPick: (key: PickKey, value?: string) => void;
  onClear: () => void;
  onMore: () => void;
}) {
  const [genre, ...others] = set.groups;
  const on = picked(set, picks);
  const clear = on.length > 0 && (
    <Btn kind='q' onClick={onClear}>
      全部清除
    </Btn>
  );
  const drop = ({ key, label }: { key: PickKey; label: string }) => (
    <Off key={key} label={label} onClick={() => onPick(key)} />
  );
  return (
    <>
      <div className='ui-fa-f'>
        <div className='ui-row' role='group' aria-label='類型'>
          <Chip on={!picks.genre} onClick={() => onPick('genre')}>
            全部類型
          </Chip>
          {genre.options
            .filter(({ value }, index) => index < 11 || value === picks.genre)
            .map(({ value, label }) => (
              <Chip
                key={value}
                on={value === picks.genre}
                onClick={() => onPick('genre', value)}
              >
                {label}
              </Chip>
            ))}
          {genre.options.length > 11 && (
            <Btn kind='q' onClick={onMore}>
              更多類型
            </Btn>
          )}
        </div>
        <div className='ui-row'>
          {[...(ranked && set.only ? [set.only] : []), ...others].map(
            ({ key, name, options: list, none = '全部' }) => {
              const chosen = on.find((item) => item.key === key);
              return chosen ? (
                drop(chosen)
              ) : (
                <Sel
                  key={key}
                  label={key === 'only' ? '這個榜單只看' : name}
                  value=''
                  options={[{ value: '', label: none }, ...list]}
                  onChange={(value) => onPick(key, value)}
                />
              );
            }
          )}
          {clear}
        </div>
      </div>
      {on.length > 0 && (
        <ScrollRow className='ui-fa-on ui-only-m'>
          {on.map(drop)}
          {clear}
        </ScrollRow>
      )}
    </>
  );
}

function Choices({
  group: { name, options: list, first, none = '全部' },
  value,
  onChange,
}: {
  group: Group;
  value?: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = list.filter(
    (option, index) => open || index < first || option.value === value
  );
  return (
    <section className='ui-fa-g'>
      <h3>{name}</h3>
      <div className='ui-row' role='group' aria-label={name}>
        <Chip on={!value} onClick={() => onChange('')}>
          {none}
        </Chip>
        {shown.map((option) => (
          <Chip
            key={option.value}
            on={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </Chip>
        ))}
        {shown.length < list.length && (
          <Chip onClick={() => setOpen(true)}>
            更多 {list.length - shown.length} 個
          </Chip>
        )}
      </div>
    </section>
  );
}

/** 一次選好幾個條件的面板 */
export function FilterSheet({
  set,
  picks,
  ranked,
  onApply,
  onClose,
}: FilterProps & {
  /** inList：只在這個榜單裡找 */
  onApply: (picks: Picks, inList: boolean) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(picks);
  const [scope, setScope] = useState<'list' | 'all'>(
    picks.only ? 'list' : 'all'
  );
  const inList = Boolean(ranked && set.only && scope === 'list');
  const shown = inList && set.only ? [set.only] : set.groups;
  const chosen = shown.flatMap(({ key }) =>
    draft[key] ? [[key, draft[key]]] : []
  );
  const whole = inList ? '看整個榜單' : `看全部${set.name}`;

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={`篩選${set.name}`}
      foot={
        <>
          <Btn onClick={() => setDraft({})}>全部清除</Btn>
          <Btn
            kind='p'
            onClick={() => onApply(Object.fromEntries(chosen) as Picks, inList)}
          >
            {chosen.length ? `套用 ${chosen.length} 個條件` : whole}
          </Btn>
        </>
      }
    >
      {ranked && set.only && (
        <div className='ui-fa-wh'>
          <Tabs
            seg
            label='從哪裡找'
            value={scope}
            onChange={setScope}
            items={[
              { value: 'list', label: '這個榜單' },
              { value: 'all', label: `全部${set.name}` },
            ]}
          />
          <p className='ui-dim'>
            {inList
              ? '只留下榜單裡符合的，先後照榜單。'
              : `從全部${set.name}裡找，可以選好幾個條件。`}
          </p>
        </div>
      )}
      {shown.map((group) => (
        <Choices
          key={group.key}
          group={group}
          value={draft[group.key]}
          onChange={(value) => setDraft({ ...draft, [group.key]: value })}
        />
      ))}
    </Sheet>
  );
}

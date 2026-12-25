/**
 * 全站配色清單。每個人在「帳號」或「設定」自己選，後台設沒選過的人看到哪一套。
 *
 * 要加新顏色：在 PALETTES 加一筆；要用新字型就先加進 src/app/fonts.ts。
 * palettes.test.ts 會檢查深淺兩色每一組字和底的對比，看不清楚的配色過不了測試。
 */

export interface PaletteTokens {
  /** 頁面底色；bgTop 是最上面那段（手機頂欄同色） */
  bg: string;
  bgTop: string;
  /** 卡片、清單、面板的底 */
  surface: string;
  surface2: string;
  /** line 是分隔線，edge 是按得到的東西的框 */
  line: string;
  edge: string;
  ink: string;
  ink2: string;
  /** 主要按鈕與「現在在這裡」 */
  accent: string;
  onAccent: string;
  accentText: string;
  accentSoft: string;
  onSoft: string;
  /** 看到哪裡的進度 */
  progress: string;
  danger: string;
  onDanger: string;
  dangerText: string;
  okText: string;
  warnText: string;
  shadow: string;
}

export interface Palette {
  /** 會存進每個人的瀏覽器，定了就不要改 */
  id: string;
  name: string;
  note: string;
  font: 'plex' | 'figtree' | 'atkinson' | 'inter';
  radius: {
    poster: number;
    card: number;
    control: number;
    sheet: number;
    chip: number;
  };
  /** 海報要不要白底卡片、分頁是膠囊還是底線、分區標題粗細 */
  look: {
    poster: 'plain' | 'card';
    tabs: 'pill' | 'line';
    heading: 'bold' | 'large';
  };
  light: PaletteTokens;
  dark: PaletteTokens;
}

export const DEFAULT_PALETTE_ID = 'sea';

export const PALETTES: Palette[] = [
  {
    id: 'sea',
    name: '海青與金',
    note: '按鈕是海青色，看到哪裡用金色標',
    font: 'plex',
    radius: {
      poster: 6,
      card: 12,
      control: 10,
      sheet: 18,
      chip: 10,
    },
    look: {
      poster: 'plain',
      tabs: 'pill',
      heading: 'bold',
    },
    light: {
      bg: '#f4f4f3',
      bgTop: '#f4f4f3',
      surface: '#ffffff',
      surface2: '#e6e8e7',
      line: '#d9dbda',
      edge: '#6f7577',
      ink: '#151718',
      ink2: '#4b5154',
      accent: '#0a5f73',
      onAccent: '#ffffff',
      accentText: '#095365',
      accentSoft: '#c9e6ec',
      onSoft: '#063643',
      progress: '#c2690a',
      danger: '#c0272d',
      onDanger: '#ffffff',
      dangerText: '#ad1f28',
      okText: '#1a6938',
      warnText: '#755000',
      shadow: '0 1px 2px rgba(20,21,24,.06), 0 4px 12px rgba(20,21,24,.05)',
    },
    dark: {
      bg: '#131312',
      bgTop: '#131312',
      surface: '#1d1d1b',
      surface2: '#292926',
      line: '#34332f',
      edge: '#837f77',
      ink: '#f1efe9',
      ink2: '#bcb7ae',
      accent: '#55c3d1',
      onAccent: '#06202a',
      accentText: '#6fd1df',
      accentSoft: '#17464f',
      onSoft: '#caf0f6',
      progress: '#eeab3a',
      danger: '#d0312f',
      onDanger: '#ffffff',
      dangerText: '#f58f8d',
      okText: '#74d696',
      warnText: '#e9cc74',
      shadow: '0 2px 6px rgba(0,0,0,.45), 0 12px 28px rgba(0,0,0,.35)',
    },
  },
  {
    id: 'moon',
    name: '月白與夜藍',
    note: '白底配深藍，晚上看片很柔和',
    font: 'figtree',
    radius: {
      poster: 6,
      card: 12,
      control: 22,
      sheet: 28,
      chip: 999,
    },
    look: {
      poster: 'plain',
      tabs: 'pill',
      heading: 'large',
    },
    light: {
      bg: '#ffffff',
      bgTop: '#ffffff',
      surface: '#f0f5f3',
      surface2: '#e1eae7',
      line: '#d6e1de',
      edge: '#6b7f84',
      ink: '#0e2229',
      ink2: '#43575d',
      accent: '#0c5263',
      onAccent: '#ffffff',
      accentText: '#0c5263',
      accentSoft: '#c9e4e9',
      onSoft: '#083b48',
      progress: '#a97200',
      danger: '#c4262b',
      onDanger: '#ffffff',
      dangerText: '#b01e24',
      okText: '#1c6b3a',
      warnText: '#9a4300',
      shadow: '0 14px 30px -18px rgba(14, 34, 41, 0.28)',
    },
    dark: {
      bg: '#11222a',
      bgTop: '#182e38',
      surface: '#1b323c',
      surface2: '#264350',
      line: '#2f4c58',
      edge: '#7e98a1',
      ink: '#eff5f3',
      ink2: '#b3c5ca',
      accent: '#a8dbe6',
      onAccent: '#0a2a34',
      accentText: '#a8dbe6',
      accentSoft: '#1f5a6a',
      onSoft: '#e0f5f9',
      progress: '#ffd45c',
      danger: '#f4756b',
      onDanger: '#2c0504',
      dangerText: '#ffa39b',
      okText: '#93d9a6',
      warnText: '#ffb07c',
      shadow:
        'inset 0 1px 0 rgba(239, 245, 243, 0.07), 0 18px 40px -18px rgba(3, 10, 13, 0.75)',
    },
  },
  {
    id: 'plum',
    name: '桑紫',
    note: '按鈕是桑紫色，進度用青色標',
    font: 'atkinson',
    radius: {
      poster: 3,
      card: 12,
      control: 8,
      sheet: 20,
      chip: 6,
    },
    look: {
      poster: 'plain',
      tabs: 'line',
      heading: 'bold',
    },
    light: {
      bg: '#f7f5f7',
      bgTop: '#f7f5f7',
      surface: '#ffffff',
      surface2: '#eeeaf0',
      line: '#dcd6de',
      edge: '#7f7482',
      ink: '#251e28',
      ink2: '#5d5361',
      accent: '#704076',
      onAccent: '#ffffff',
      accentText: '#66326d',
      accentSoft: '#efdef1',
      onSoft: '#522359',
      progress: '#006e75',
      danger: '#ac2540',
      onDanger: '#ffffff',
      dangerText: '#9e2139',
      okText: '#326123',
      warnText: '#814900',
      shadow: '0 2px 6px rgba(43, 23, 47, 0.08)',
    },
    dark: {
      bg: '#211c24',
      bgTop: '#211c24',
      surface: '#2c2630',
      surface2: '#39313d',
      line: '#4c4350',
      edge: '#a094a5',
      ink: '#f3edf4',
      ink2: '#c4b9c8',
      accent: '#d7abdc',
      onAccent: '#321737',
      accentText: '#e3bce7',
      accentSoft: '#4a3350',
      onSoft: '#f1d7f3',
      progress: '#73c8ca',
      danger: '#ffa2ae',
      onDanger: '#450816',
      dangerText: '#ffafb8',
      okText: '#a9d696',
      warnText: '#f0c17b',
      shadow: '0 3px 8px rgba(10, 5, 13, 0.24)',
    },
  },
  {
    id: 'green',
    name: '原本的綠',
    note: '延續以前的綠色和白底卡片',
    font: 'inter',
    radius: {
      poster: 8,
      card: 12,
      control: 10,
      sheet: 20,
      chip: 999,
    },
    look: {
      poster: 'card',
      tabs: 'pill',
      heading: 'bold',
    },
    light: {
      bg: '#f1f6ee',
      bgTop: '#edf3ea',
      surface: '#ffffff',
      surface2: '#e6ede2',
      line: '#d5ddd0',
      edge: '#6b7280',
      ink: '#111827',
      ink2: '#4b5563',
      accent: '#147a3a',
      onAccent: '#ffffff',
      accentText: '#147a3a',
      accentSoft: '#dcfce7',
      onSoft: '#14532d',
      progress: '#15803d',
      danger: '#b91c1c',
      onDanger: '#ffffff',
      dangerText: '#b91c1c',
      okText: '#166534',
      warnText: '#92400e',
      shadow: '0 1px 3px rgba(0,0,0,.10)',
    },
    dark: {
      bg: '#0b0f14',
      bgTop: '#10151b',
      surface: '#171d25',
      surface2: '#212934',
      line: '#2b3542',
      edge: '#758291',
      ink: '#f3f4f6',
      ink2: '#a8b3bf',
      accent: '#4ade80',
      onAccent: '#052e16',
      accentText: '#4ade80',
      accentSoft: '#123524',
      onSoft: '#86efac',
      progress: '#4ade80',
      danger: '#f87171',
      onDanger: '#2a0606',
      dangerText: '#fca5a5',
      okText: '#86efac',
      warnText: '#fcd34d',
      shadow: '0 1px 3px rgba(0,0,0,.4)',
    },
  },
];

export const getPalette = (id?: string | null): Palette =>
  PALETTES.find((palette) => palette.id === id) ?? PALETTES[0];

const vars = (tokens: PaletteTokens) =>
  Object.entries(tokens)
    .map(([key, value]) => `--${key}:${value}`)
    .join(';');

/** 全部配色的 CSS。--theme-primary 是舊畫面（載入動畫、評分徽章、短劇）在用的名字 */
export const paletteCss = () =>
  PALETTES.map(({ id, font, radius, light, dark }) => {
    const shape = `--num:var(--font-${font});--r-poster:${radius.poster}px;--r-card:${radius.card}px;--r-ctl:${radius.control}px;--r-sheet:${radius.sheet}px;--r-chip:${radius.chip}px;--onDark:${dark.progress};--theme-primary:var(--accent);--theme-primary-hover:var(--accentText)`;
    return `:root[data-t=${id}]{${shape};${vars(
      light
    )}}:root[data-t=${id}].dark{${vars(dark)}}`;
  }).join('');

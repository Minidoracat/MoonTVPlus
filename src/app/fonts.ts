import localFont from 'next/font/local';

// 每套配色配一種英數字型，中文一律用系統字。只有預設那套先載，其他選到才下載。
// 字型檔放在專案裡：Google Fonts 有時回的網址沒有副檔名，next/font/google 會讓整站建不起來
const plex = localFont({
  src: './fonts/ibm-plex-sans.woff2',
  weight: '400 700',
  variable: '--font-plex',
  display: 'swap',
});
const figtree = localFont({
  src: './fonts/figtree.woff2',
  weight: '300 900',
  variable: '--font-figtree',
  display: 'swap',
  preload: false,
});
const atkinson = localFont({
  src: [
    { path: './fonts/atkinson-400.woff2', weight: '400' },
    { path: './fonts/atkinson-700.woff2', weight: '700' },
  ],
  variable: '--font-atkinson',
  display: 'swap',
  preload: false,
});
const inter = localFont({
  src: './fonts/inter.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
  preload: false,
});

export const fontVariables = [plex, figtree, atkinson, inter]
  .map((font) => font.variable)
  .join(' ');

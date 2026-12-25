import {
  Atkinson_Hyperlegible,
  Figtree,
  IBM_Plex_Sans,
  Inter,
} from 'next/font/google';

// 每套配色配一種英數字型，中文一律用系統字。只有預設那套先載，其他選到才下載
const plex = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex',
  display: 'swap',
});
const figtree = Figtree({
  subsets: ['latin'],
  variable: '--font-figtree',
  display: 'swap',
  preload: false,
});
const atkinson = Atkinson_Hyperlegible({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-atkinson',
  display: 'swap',
  preload: false,
});
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
  preload: false,
});

export const fontVariables = [plex, figtree, atkinson, inter]
  .map((font) => font.variable)
  .join(' ');

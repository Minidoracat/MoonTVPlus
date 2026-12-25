import { getPalette, PALETTES } from '@/styles/palettes';

/** 配色與字的大小：伺服器和瀏覽器都用得到的部分（狀態與切換在 appearance.ts） */
export const PALETTE_KEY = 'uiPalette';
export const TEXT_SIZE_KEY = 'uiTextSize';
export const SIDEBAR_KEY = 'sidebarCollapsed';
/** 字特大時，視窗比這窄就先收起左側選單，內容才放得下 */
export const SIDEBAR_MIN_WIDTH = 1250;

export const lookOf = (id: string) => {
  const { poster, tabs, heading } = getPalette(id).look;
  return { poster, tabs, heading };
};

/** <html> 上的屬性；伺服器先照全站預設畫，下面的腳本在第一次繪製前換成這個人選的 */
export const paletteAttributes = (id: string) => {
  const look = lookOf(id);
  return {
    'data-t': getPalette(id).id,
    'data-poster': look.poster,
    'data-tabs': look.tabs,
    'data-heading': look.heading,
  };
};

/** 電視版的字是照客廳距離定的，不跟著字的大小放大 */
export const appearanceBootScript = `(function(){var P=${JSON.stringify(
  Object.fromEntries(PALETTES.map(({ id }) => [id, lookOf(id)]))
)},d=document.documentElement.dataset,t,s,c;try{t=localStorage.getItem('${PALETTE_KEY}');s=localStorage.getItem('${TEXT_SIZE_KEY}');c=localStorage.getItem('${SIDEBAR_KEY}')}catch(e){}if(t&&P[t]){d.t=t;d.poster=P[t].poster;d.tabs=P[t].tabs;d.heading=P[t].heading}if((s==='l'||s==='xl')&&!/^\\/tv(\\/|$)/.test(location.pathname))d.size=s;if(c?c==='true':s==='xl'&&innerWidth<${SIDEBAR_MIN_WIDTH})d.sidebarCollapsed='true'})()`;

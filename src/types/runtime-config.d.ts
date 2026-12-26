/** 根版面寫進頁面的站台設定（src/app/layout.tsx 的 runtimeConfig） */
interface Window {
  RUNTIME_CONFIG?: {
    EnableComments?: boolean;
    RecommendationDataSource?: string;
    /** 這個帳號看不看得到成人內容，見 src/lib/manga.types.ts 的 MangaAdultView */
    ADULT_VIEW?: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any;
  };
}

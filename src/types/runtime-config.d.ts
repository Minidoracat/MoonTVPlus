/** 根版面寫進頁面的站台設定（src/app/layout.tsx 的 runtimeConfig） */
interface Window {
  RUNTIME_CONFIG?: {
    EnableComments?: boolean;
    RecommendationDataSource?: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any;
  };
}

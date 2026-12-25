# 客製功能清單

> 本 fork 的客製功能總覽。每節列出該功能「新增的檔案」與「修改的上游檔案及區塊」，
> 供未來合併上游（`git merge upstream/main`）解衝突時對照：衝突發生在下列區塊時，
> 原則是 **保留本清單描述的客製區塊 + 接受上游的其他改動**。
>
> 所有客製 commit 統一使用 `feat(custom):` 前綴，可用 `git log --grep="(custom)"` 列出。

合併衝突先看本檔，不要只看 `docs/local-customizations.md`。PWA 五檔與繁中／別名同等優先。

**衝突熱檔（先留客製區塊，再吃上游其餘改動）**

| 檔案 | 必留客製 |
|---|---|
| `src/app/play/page.tsx` | iOS PWA PiP／`disablePictureInPicture`、PWA 全螢幕走 `fullscreenWeb = true`（第 6 節）、廣告誤跳集（短劇例外見第 6 節，v227 起不能只看 `duanju=1`）、豆瓣失敗 TMDB 補資料；同時留鴻蒙 HLS、`crossOrigin` |
| `src/app/web-live/page.tsx` | PWA Safari fallback |
| `src/app/globals.css` | PWA／mobile 控制列 safe-area |
| `src/lib/ios-pwa.ts` | 整檔本地 |
| `src/components/PwaSafariPrompt.tsx` | 整檔本地 |
| `src/components/SearchPageClient.tsx`、`src/app/api/search/route.ts`、`src/app/api/search/ws/route.ts` | alias／人物模式；`privateOnly` 不送 alias。上游 v226.1 把搜尋頁本體從 `src/app/search/page.tsx` 搬到 `SearchPageClient.tsx`（`/search` 與 `/under` 共用，page 只剩 `<Suspense>` 包裝）；搜尋網址一律走 `buildSearchUrl`，前綴用 `searchBase`，不可寫死 `/search` |
| `src/app/api/search/ws/route.ts`（TVBox 桥接） | 上游 v227.1 的 `runTVBoxBridgeSearch` 段落用 `allResults` 並自己發 complete；本 fork 改成累加 `totalResultsCount` + `maybeEmitComplete()`（git 不會標成衝突，要自己看） |
| `src/components/UserMenu.tsx` | 繁中開關、三地片名（恢復預設 = 開） |
| `src/app/layout.tsx` | `<TraditionalChineseProvider />`、`<ActivityLogger />` |
| `src/components/VideoCard.tsx` | 點擊先開詳情（`DetailPanel` 的 `onPlay`／`playLabel`、`LazyPanelBoundary`）；Netflix 榜單 `#rank` 徽章在左上，與上游 v226 右上評分徽章（flag／medal）並存 |
| `src/components/VideoCard.tsx`（v227.1 起） | 播放與點擊分成 `handlePlay`／`handleClick`：上游加在 `handleClick` 的網址參數（`savedLineParam`）放 `handlePlay`，擋點擊的判斷（`isInvalidFavorite`、`isUpcoming`）放 `handleClick` |
| `src/components/Toast.tsx` | 第 15 節的 `role`、錯誤不自動消失、隱藏後 `pointer-events-none`、關閉鈕名稱；v227.1 起上游改成 `createPortal` 到 body，兩者並存 |
| `src/components/BangumiScheduleTimeline.tsx` | `pickPoster` 先取 `common`，`large` 最後 |
| `src/components/DetailPanel.tsx` | `type` 不設預設值；`tmdbId && type` 時直接 `applyTmdbResult` 查詳情，其餘才走上游搜尋＋`pickBestTmdbResult`；`applyTmdbResult` 的 `mediaType` 退回 `'movie'`；TMDB 失敗改用豆瓣片名查（`fetchDoubanDataByTitle`）；播放鈕（兩個錯誤區塊也要放 `{playButton}`，查不到詳情時仍可播，`DetailPanel.test.tsx` 守著） |
| `src/components/media/MediaShell.tsx` | 上游 v226 電子書庫外殼：`<LanguageToggle />` 掛在 `<ThemeToggle />` 前、根層 `min-h-dvh` |
| `getTMDBImageUrl` | 本 fork 從 `src/lib/tmdb-image-base.ts` 匯出；上游新檔若從 `@/lib/tmdb.search` 引入要改路徑 |
| `src/app/douban/page.tsx`、`src/components/DoubanSelector.tsx` | Netflix／TMDB 榜；同時留時刻表 |
| `next.config.js` | **不要**把 server `opencc-js` alias 成 identity；`next-pwa` 的 `runtimeCaching`（`/api/` 一律 NetworkOnly）與上游 `publicExcludes` 並存 |
| `docker-compose.yml` | 保留 `moontv-shared`（MoonTV 建立、Suwayomi 以 external 加入）與 core 的 `networks` |
| `src/app/api/douban-comments/route.ts` | 整檔改寫：先讀 Kvrocks 落地，不足才爬；存儲不支援時 `passthrough` 直連 |
| `src/lib/douban-anti-crawler.ts` | 頂部豆瓣請求閘門（`throughGate`／`localResponse`／`markRateLimited`／`isDoubanBlocked`）；`fetchDoubanWithVerification` 薄包裝 + `fetchDoubanOnce`；每個 fetch 的 `AbortSignal.timeout` |
| `src/lib/redis-base.db.ts`、`src/lib/types.ts` | `dc:*` 短評落地方法與 `IStorage` 可選方法／`DoubanComment*` 型別 |
| `src/app/api/cron/[password]/route.ts` | `refreshRecordAndFavorites` 末尾的 `prewarmDoubanComments` |
| `src/app/api/douban-recommendations/route.ts` | `!response.ok` 時轉發 `Retry-After` |
| `jest.config.js` | `moduleNameMapper` 的 `^cheerio/slim$`、`^opencc-js/t2cn$`（jest 27 不認 exports 子路徑） |
| `src/app/manga/**`、`src/components/manga/**`、`src/components/MangaCard.tsx` | **整組保留本 fork 實作**。上游 v226 的「美化漫画展馆」改版（`components/media/*`、刪 `MangaCard`）與本 fork 漫畫客製大面積重疊，合併時漫畫檔一律取 ours；上游的頁碼跳轉／末頁指示由本 fork 閱讀器的 range 滑桿與 `isLastPageVisible` 涵蓋。上游 media 元件只用在電子書庫。上游 v227.1 的漫畫聚合搜索（同名合併、多源切換）沒有採用，本 fork 另有自己的同名合併（第 20 節），合併時刪掉 `src/components/manga/MangaSearchCard.tsx`、`MangaSearchScope.tsx`、`src/lib/manga-search.ts`、`src/app/api/manga/chapters/route.ts`；下次出現 modify/delete 衝突時照樣刪。那支 `chapters` 路由沒有 `getMangaViewer`／`adult`，留著會繞過第 19 節的成人源權限 |
| `src/app/manga/page.tsx` | 捲動只讀寫 `document.body.scrollTop`；瀏覽狀態在 layout effect cleanup 存；`appendUniqueMangas`；`pickDefaultMangaSourceId`；卡片 href 用 `buildMangaDetailHref`；picker 的 `egress`；推荐類型的本日／本周／本月（`findMangaHotWindows`／`matchMangaHotWindow`） |
| `src/app/manga/detail/page.tsx`、`src/app/manga/read/page.tsx` | `orderMangaChapters`、章節分批與 `prefetch={false}`、`MangaChapterOrderToggle`、`useOverlayFocus`；同目錄 `loading.tsx` 不可刪；閱讀器雙擊放大、第一頁問上一話、`startPage=last`、下一話遇到單行本先問（`getMangaVolumeSkipTarget`）；詳情頁讀到一半的那一話續讀、「继续阅读」為主按鈕 |
| `src/app/manga/search/page.tsx`、`src/app/manga/shelf/page.tsx`、`src/components/manga/MangaHistoryCard.tsx`、`src/components/manga/MangaLayout.tsx` | 詳情連結一律 `buildMangaDetailHref`；搜尋頁同名合併與書架「看各来源」（第 20 節）；MangaLayout 的 skip link 與源管理 `useOverlayFocus` |
| `src/components/RouteScrollReset.tsx` | 上游 v226 把重設擴到 `/books`；本 fork 的 `/manga` 有 `MANGA_BROWSE_STATE_KEY` 時不重設（交給瀏覽狀態還原） |
| `src/lib/suwayomi.client.ts` | `chapterPagesCache`；`uploadDate` 轉數字；詳情 `sourceName` 退回伺服器來源名；列表與摘要查 `latestUploadedChapter { id pageCount }` 產生 `singleChapter`；`getSourceEgressForAdmin` |
| `src/components/MangaCard.tsx` | 上游 v226 已刪，本 fork 保留：`block`、`showSource`／`meta`／`progress`；hover 只給 `(hover:hover)`、動畫 `motion-safe:` |
| `src/components/ProxyImage.tsx` | `<img>` 的 `loading`／`decoding` 寫在 `{...props}` 與 `src` 前面（Safari 才會懶載入，見第 17 節） |
| `src/lib/db.client.ts` | 閱讀紀錄 POST 的 `keepalive`（第 13 節）；`handleDatabaseOperationFailure` 遇網路錯誤改顯示「网络连接中断，同步失败」（第 17 節） |
| `src/app/music/MusicClient.tsx`（⚠ 上游 v226 剛改版，高頻衝突） | 第 15、16 節全部：頂欄「首页」連結、播放控制的 `aria-label`、封面縮圖改 `<button>`、大播放器／播放列表 `role="dialog"` + `useOverlayFocus` + Esc + 背景 `inert`（`useLayoutEffect`，含常駐側欄）、`reportPlaybackFailure`／`playIntentRef`、`togglePlay` 遇 `audio.error` 重新 `playSong`、原生直立音量滑桿、HQ 鈕淺色配色、迷你播放器右側控制 `hidden sm:flex`；`SIDEBAR_PINNED_KEY`／`toggleSidebar`／`sidebarDocked`（內容區與迷你播放器讓出 15rem）；Media Session（`mediaSessionRef`、metadata、playbackState） |
| `src/components/music/MusicSidebarDrawer.tsx` | 導覽項目改 `next/link`、`role="dialog"`、Esc、`useOverlayFocus`；`variant='docked'` 常駐版（不搶焦點、點導覽不收）；沒有 `onNavigate` prop |
| `src/components/music/tokens.ts`、`src/components/music/SleeveCard.tsx` | `MUSIC_FACE_TONES` 6 色套面（依名次輪替，順序有算過）、`MUSIC_MENU_ITEM` 的 `dark:text-music-night-ink`、`MUSIC_SIDEBAR_DOCKED` |
| `src/app/music/music.css` | 檔尾 `prefers-reduced-motion: reduce` 區塊 |
| `src/lib/d1.db.ts`、`src/lib/postgres.db.ts`、`migrations/006_manga.sql`、`migrations/postgres/006_manga.sql` | 漫畫書架 `update_time`／`favorite` 欄位（`d8def654`）。上游 v227 拿掉啟動時的 `ensureMangaShelfColumns`、改由 migration 補欄位，本 fork 的兩欄搬到 `migrations/015_custom_manga_shelf_columns.sql` 與 `migrations/postgres/015_custom_manga_shelf_columns.sql`（獨立成檔，上游之後的 015 檔名不同、不衝突） |
| 頂部安全區 `--safe-top`（上游 v227 `globals.css`） | 上游把 header／內容區的 `env(safe-area-inset-top)` 換成 `var(--safe-top)`（只在 standalone 才留空）。本 fork 漫畫模組（`MangaLayout`、閱讀器、`MangaZoomViewer`）header 與內容區一致沿用 `env()`，沒跟進；音樂頁 `<main>` 跟上游 header 用 `var(--safe-top)`，`MUSIC_SIDEBAR_DOCKED` 只在 ≥1024px 出現、仍是 `env()` |
| `src/lib/suwayomi.client.ts`、`src/app/api/manga/**`、`src/app/api/cron/[password]/route.ts`、`src/app/api/notifications/route.ts`、`src/app/api/admin/user/route.ts`、`src/app/admin/page.tsx`、`src/app/layout.tsx`、使用者存儲（`types.ts`、`db.ts`、`user-cache.ts`、`redis-base.db.ts`、`d1.db.ts`、`postgres.db.ts`） | 成人漫畫源權限與安全模式（第 19 節）：Suwayomi 每個對外方法都帶 `adult`，`assertSourceAllowed` 是唯一關卡；路由一律 `getMangaViewer`；使用者欄位 `mangaAdult`／`mangaSafeMode`；`setMangaAdult` 動作與「成人漫画」欄；`RUNTIME_CONFIG.MANGA_ADULT` |

## 1. 全站繁體中文介面

簡體 → 台灣正體（OpenCC `cn→twp`，含台灣用語轉換）的全站即時轉換，
涵蓋靜態 UI 與動態內容（豆瓣資料、搜尋結果、彈窗等）。未手動設定時依瀏覽器
系統語系（zh-TW / zh-HK / zh-MO / zh-Hant）自動啟用；手動設定永遠優先。

**新增檔案（零衝突風險）**
- `src/lib/opencc-client.ts` — 共用 OpenCC 轉換器單例
- `src/components/TraditionalChineseProvider.tsx` — DOM 轉換核心（TreeWalker 初掃 + MutationObserver 持續轉換）、語系偵測、設定讀寫 helper

**修改的上游檔案**
- `src/app/layout.tsx` — import + `<TraditionalChineseProvider />` 掛載（2 行，位於 `<TokenRefreshManager />` 之後）

**必守**：`TraditionalChineseProvider` 的屬性轉換要記住自己寫入的值（`lastWrittenAttrs`），跟文字節點的 `lastWritten` 一樣。
OpenCC twp 不是冪等的（`算法`→`演算法`，再轉一次又多一個「演」），少了這道檢查，寫入觸發 observer 後會在 microtask 裡無限迴圈：
標題含「演算法」的漫畫卡片一出現，iPhone 上整頁變黑、點什麼都沒反應（`TraditionalChineseProvider.test.tsx` 守著）。
`opencc-client.ts` 另把三條會再包住原詞的台灣用語（演算法、虛擬機器、真實模式）收回，避免顯示成「演演算法」。

## 2. 語系快速切換按鈕與設定開關

右上角「简/繁」圓形按鈕（樣式仿 `ThemeToggle`），與設定面板「繁体中文界面」
開關雙向同步（透過 `interfaceTraditionalChineseChanged` 自訂事件）。

**新增檔案**
- `src/components/LanguageToggle.tsx`

**修改的上游檔案**
- `src/components/PageLayout.tsx`、`src/components/MobileHeader.tsx`、
  `src/app/login/page.tsx`、`src/app/register/page.tsx`、`src/app/oidc-register/page.tsx`、
  `src/components/manga/MangaLayout.tsx`、`src/components/media/MediaShell.tsx`（電子書庫外殼，v226 起取代 `BooksLayout` 的頂欄）
  — 各加 1 行 import + 在 `<ThemeToggle />` 旁掛 `<LanguageToggle />`（auth 頁外層 div 加 `flex items-center gap-2`）
- `src/components/UserMenu.tsx`（⚠ 上游高頻改動檔，最大衝突點）：
  - import `TraditionalChineseProvider` 的 helpers
  - state `interfaceTraditionalChinese` + 載入邏輯 + 事件同步 useEffect
  - handler `handleInterfaceTraditionalChineseToggle`（連動開啟「搜索繁体转简体」）
  - 通用設置區「繁体中文界面」開關 UI（位於「搜索繁体转简体」之後）
  - 恢復默認：`removeItem(TRADITIONAL_CHINESE_STORAGE_KEY)`（回到自動偵測）

## 3. 三地片名別名搜尋

搜尋時透過豆瓣（`subject_suggest` 定位 → rexxar subject 詳情取「又名」）把
中港台不同譯名展開為多關鍵詞一併查詢資源站（如 刺激1995 ↔ 肖申克的救赎 ↔ 月黑高飞）。
解析失敗 4 秒降級、失敗負快取 5 分鐘、成功快取 24 小時；關鍵詞對單站串行查詢避免觸發 WAF。

**新增檔案**
- `src/lib/title-alias.ts` — 別名解析 + `searchFromApiWithQueries`（多關鍵詞去重合併；**不修改** `searchFromApi` 本身）

**修改的上游檔案**
- `src/app/api/search/route.ts` — `alias=1` 參數、`queriesPromise` 並行解析、回應加 `aliases` 欄位、改呼叫 `searchFromApiWithQueries`。v225 起 `privateOnly=1` 時強制跳過別名解析（別名只 fan-out 公開 CMS）。
- `src/app/api/search/ws/route.ts` — 同上 + SSE `aliases` 事件；完成事件必須走本地 `maybeEmitComplete()`（設 `streamClosed`），不可退回上游分散的 `maybeComplete`。
- `src/components/SearchPageClient.tsx`（v226.1 前在 `src/app/search/page.tsx`）— 請求帶 `&alias=1`、`searchAliases` state/ref、
  `titleContainsQuery` 精確搜尋過濾接受別名命中、`SearchCachePayload` 加選用 `aliases` 欄位；
  片名/人物模式切換與上游「高级」面板、`privateOnly=1` 並存。只搜私人影庫時不送 alias。
  `/under`（特殊源入口）同樣有片名/人物切換與 alias，請求另帶 `special=1`、只搜特殊源；`src/app/search/page.test.tsx` 經 page 包裝測這個元件
- `src/components/UserMenu.tsx` — 通用設置區「三地片名搜索」開關（state / 載入 / handler / UI / 重置）

## 4. 點選影片先開詳情

- `src/components/VideoCard.tsx` — 非 live 的 `handleClick` 開 `DetailPanel`，海報 `pointerEvents: none` 交給外層。
  合上游時保留此行為，同時接受圖片層 `overflow-hidden rounded-lg`（避免來源角標被裁切）。

## 5. Netflix / TMDB 熱門與官方 Top 10

- 新增：`src/app/api/netflix/top10/route.ts`、`src/lib/netflix-top10.ts`、`src/app/api/tmdb/hot/route.ts`
- `src/components/DoubanSelector.tsx` — `NETFLIX_PRIMARY` / `TMDB_HOT_PRIMARY`；v225 再加 `viewMode=grid|schedule`
- `src/app/douban/page.tsx` — Netflix 官方周榜卡片走 TMDB 路徑；時刻表與 loadError/pending 空狀態並存
- `src/lib/tmdb.client.ts` — 保留 `getTMDBHotList` / `fetchTMDBHot`，接受上游 `safeFetch` 與可設定圖片域名

## 6. 播放器客製

### iOS PWA 控制列與 PiP fallback

- 功能 commit：`3b8509cc Improve iOS PWA player controls`
- PWA 全螢幕（`e92d8972`）：自訂全螢幕鈕在 PWA 一律 `artPlayerRef.current.fullscreenWeb = true`，靠 ArtPlayer `autoOrientation` 直向自動轉橫，並經 `hideNavigation={isWebFullscreen}` 收起頂欄與底部導覽。
  上游 v227（`9775637b`）把這裡改成在播放器容器加 `.ios-pwa-immersive`，合併時**不採用**：它不轉屏，而且 `hideNavigation` 只跟 `fullscreenWeb` 連動，
  直向時 `MobileHeader` 與底部導覽蓋在播放器上、全螢幕鈕被擋（2026-10-31 iPhone 13 模擬實測）。上游的 `isImmersiveFullscreen` 等 helper 與 `.ios-pwa-immersive` 樣式原樣留著不用，下次合併少一處衝突
- Safari 網頁模式可 PiP；iOS 加到主畫面的 PWA 不支援 programmatic PiP，改顯示「用 Safari 開啟／分享／複製連結」
- PWA／mobile 控制列 safe-area，避免右下角全螢幕鈕被圓角擋住

**檔案（衝突時優先留本地，再整合上游）**
- `src/lib/ios-pwa.ts`
- `src/components/PwaSafariPrompt.tsx`
- `src/app/play/page.tsx` — `disablePictureInPicture: !supportsProgrammaticPiP`、`<PwaSafariPrompt />`
- `src/app/web-live/page.tsx`
- `src/app/globals.css`

**同步後必查**
- `/play` Safari 網頁模式 PiP 可用
- `/play` iOS PWA 不顯示會報錯的 PiP 鈕，有 Safari fallback
- `/web-live` 同樣套用 PWA fallback
- 手機 PWA 右下角全螢幕鈕可點；按下後直向自動轉橫、頂欄與底部導覽收起，再按一次能退出

### 廣告誤跳集

- `src/lib/playback-auto-next.ts`；短劇例外：網址 `duanju=1`（舊連結）或 `isDuanjuTypeName(detail.type_name || detail.class)`（與播放記錄 `is_duanju` 同一套判斷）。
  上游 v227 起卡片不再帶 `duanju=1`，短劇預設走 `/duanju/play`；只有關掉竖屏模式、在觀影室或從短劇頁按「普通播放」才回 `/play`
- v225 同時保留上游鴻蒙原生 HLS／`crossOrigin: 'anonymous'`

## 7. 其他必須鎖住

- `scripts/init-turso.js`：未設 USERNAME/PASSWORD 時拒絕建立 owner
- Cloudflare：不要在 `next.config.js` 的 `isEdgeBuild` 区块把 `opencc-js` alias 成 identity（该区块对 client 也生效，会弄坏繁中）。
  若真要压 Worker 体量，只准 `isEdgeBuild && isServer`，并接受 title-alias 跨字形在 CF 上退化。
  2026-08-27 `localstorage` CF build：`.open-next/server-functions/default/handler.mjs` gzip 3.40MB；字典不在 handler，而在 sibling server chunks（`㑯 㑔` 可命中，约 2×1.1MB）。来源是 title-alias 服务端动态 import，不是弹幕模块。本机部署是 Docker＋Kvrocks；若上 CF 需再验整包体积。

## 8. 豆瓣短評本地落地

- 新增：`src/lib/douban-comments.ts`（解析、`ensureDoubanComments`、`prewarmDoubanComments`）、`src/lib/douban-comments.test.ts`（閘門 3／存儲 3／狀態機與路由 13，共 19 案）、`jest.node-fetch-env.js`（jest 27 缺 fetch globals 的測試環境；`jest-environment-node@27.5.1` 已列 devDependency）
- 目的：按需爬、本地翻頁；同一頁只向豆瓣要一次，之後翻頁不出網；累積去重、重抓時更新 votes；被擋時仍有資料可看。
- Kvrocks key（僅 Redis 系後端，SQL／localstorage 走 `passthrough` 直連，語義同舊實作）：
  - `dc:<doubanId>:items` hash，commentId → JSON，重抓 upsert（先寫 items 再 ZADD，任一步中斷重試不重加、不改序）
  - `dc:<doubanId>:list` zset，score = 插入序號、member = commentId，前端 `start` 是這裡的 rank；`count` 一律取 ZCARD
  - `dc:<doubanId>:meta` hash：`nextStart`（對豆瓣的 offset 游標）、`exhausted`、`retryAfter`、`fetchedAt`、`total`、`count`
- 抓取規則：
  - 距上次成功抓取超過 7 天、且開首頁時 → 回豆瓣 `start=0` 合併；抓到「後頁」則清掉舊的 `exhausted`
  - 單次請求最多翻 2 頁；同一片的請求串行，後到者等前者結束後按自己的 `needCount` 再判斷
  - 游標：滿頁 `nextStart += 20`；不滿的尾頁只 `+= 實際條數`，避免整段跳過新增評論。`sort=new_score` 會隨投票重排，offset 不是精確接續：重疊由 id 去重吸收；被重排跳過的中段評論不會自動補回，只有浮上首頁前 20 的會在 7 天刷新時補入
  - 200 且有 `#comments` 容器但 0 則 = 合法空頁（成功、`exhausted`；首頁無「後頁」亦視為到底）；沒有 `#comments` 的 0 則（登入牆／改版）= 失敗（冷卻中不罰）
  - 403／404／非短評頁 → 該片 `retryAfter` 12 小時；超時／網路／5xx → 1 小時；全域冷卻中或閘門飽和 → 不罰該片
  - 從未成功抓過且被拒 → API 回 503／冷卻中 429，一律帶 `Retry-After`（冷卻剩餘秒數／該片罰期剩餘秒數／閘門飽和 30s）；已有本地資料則降級只回本地
- 閘門（`douban-anti-crawler.ts`，短評與推薦共用）：請求含 PoW 整段串行，下一個從上一個結束起算 1.5s＋抖動；
  任一豆瓣回應 429（含 cookie 分支、驗證流程）→ 全域冷卻 15 分鐘，期間回合成 429，排隊中的也不出網；
  佇列超過 8 個 → 直接回合成 503；每次出網 15s 超時。合成回應帶 `Retry-After` 與 `X-Douban-Gate`（調用方據此不罰該片；兩個 API 都會轉發 `Retry-After`）。
- 預熱：cron 收藏刷新結束後（獨立 try/catch），用已取得詳情的 `douban_id` 最多預熱 3 部（跳過已有資料或仍在 `retryAfter` 內的），遇拒即停；受 `EnableComments` 控制。
- 已知天花板：閘門與同片串行都是單進程記憶體（多 instance 需搬進存儲）；每片不設保留上限；後台「資料遷移」匯出不含 `dc:*`，只有整庫備份涵蓋。
- 實測（2026-09-07，肖申克 1292052）：首次 2.7–3.3s（含 PoW）→ 本地 10–20ms；豆瓣本體匿名 `start=200` 回 403（本 API 的 `start` 是本地 rank，不會 403）。
- 實測（2026-09-07，`isCommentsPage` 依據）：有評論頁（1292052 `start=0`）`#comments`=1；合法空頁（畢業短片 35632994，「看过(39)」，`start=40`）→ 200、`#comments`=1、0 則、無 `a.next`、內文「还没有人写过短评」。豆瓣改版時先查這個選擇器。

## 9. 漫畫模組：iOS 返回、載入與資訊清晰度

- 新增：`src/app/manga/loading.tsx`、`src/app/manga/detail/loading.tsx`（同時是詳情頁抓資料時的骨架）、`src/app/manga/read/loading.tsx`、`src/components/manga/MangaChapterOrderToggle.tsx`、`src/hooks/useOverlayFocus.ts`
- 修改上游：`src/app/manga/{page,detail/page,read/page,search/page,shelf/page}.tsx`、`src/components/{MangaCard,CapsuleSwitch}.tsx`、`src/components/manga/{MangaLayout,MangaHistoryCard}.tsx`、`src/lib/suwayomi.client.ts`；
  本 fork 檔案：`src/lib/{manga-reader,manga-browse-state,manga-source-groups}.ts`、`src/components/manga/{MangaSourcePicker,MangaSourceSheet,MangaSourceMultiPicker,MangaFilterGroupChips}.tsx`
- 必守（合併上游或重寫時不可退回）：
  - 捲動容器是 `body`，存／還原只讀寫 `document.body.scrollTop`。對根捲動寫非 0（`window.scrollTo(0, y)`、`documentElement.scrollTop = y`）在 iOS 27 PWA 會把到不了的位置交給原生捲動層，整頁能捲卻點不動
  - 漫畫連結一律用 `URLSearchParams` 組（`buildMangaDetailHref`／`buildMangaReadHref`）。Next 14.2 預取時 `searchParams.delete('_rsc')` 會把查詢字串重新序列化（空白 → `+`、括號 → `%28`），`encodeURIComponent` 拼的網址與點擊時的快取 key 對不上：預取全部白做、點下去要等伺服器完整回應、loading 也出不來
  - loading boundary 要放在被導覽到的那一段（`detail/`、`read/`）；只放 `app/manga/loading.tsx` 對 `/manga` → `/manga/detail` 不起作用
  - 章節順序走 `orderMangaChapters`：Suwayomi 回的清單即來源順序（舊到新）。有話數的章節逆向不超過一成就照它，特別篇（`chapterNumber -1`）與名稱尾數被誤判的話數都留在原位；真的亂序才退回話數 → `uploadDate` → id
  - 詳情章節每批 120 話、章節連結 `prefetch={false}`；閱讀器章節面板 `content-visibility:auto`
  - `getChapterPages` 的 `chapterPagesCache`：30 分鐘、64 筆、併發合併、空清單不快取、命中仍跑 `assertSourceAllowed`
  - 推荐：分頁用 `appendUniqueMangas` 去重（整頁重複就停止翻頁）；沒帶來源時 `pickDefaultMangaSourceId`（最近選過 → 熱門測試正常的一般源 → 混合源）；離開列表在 layout effect cleanup 存瀏覽狀態，還原捲動要等分類載入完成
  - `useOverlayFocus(..., { modal: true })` 只給蓋住整個畫面、portal 到 body 的層（源管理、換源 sheet）；閱讀器面板不設 inert，header 開關要保持可按
- 介面：章節預設最早在前（`moontv_manga_chapter_order`）；推荐卡片不重複來源與類型徽章，分行顯示「最新：… · 共 N 話」「看到：…」「作者：… · 狀態」；
  觸控裝置不套 hover 位移，選取類 hover 只給 `(hover:hover)`；`prefers-reduced-motion` 時停用卡片位移／縮放與未讀徽章動畫
- 載入進度：`MangaLoadingStatus`（跑動進度條＋已等待秒數，8 秒後註明來源慢）用在 `app/manga/{loading,detail/loading,read/loading}.tsx` 與閱讀器取頁面時；
  同一標籤在路由 loading 與頁面骨架交接時沿用起點，秒數不歸零。閱讀器每頁用 `MangaPageImage`，圖片載好前顯示「第 N 頁載入中」（只在目前頁附近轉圈）
- 換源 sheet：觸控裝置開啟時焦點放對話框本身、不聚焦搜尋框（會跳鍵盤擋住清單）；`(hover: hover) and (pointer: fine)` 的桌面維持直接聚焦搜尋框
- 單本頁數：只有一話的作品標「單本 · N 頁」。頁數要 Suwayomi 抓過一次頁面清單才有，
  卡片進到畫面附近時由 `useMangaChapterSummaryQueue` 打 `/api/manga/pages`（同時 2 本、後進先出、排隊上限 12）；抓過後 Suwayomi 記住，之後列表直接帶出
- 實測（2026-10-02，production build、iPhone 13 模擬、CPU 4× 降速）：點卡片到出現骨架 ~975ms → 106–121ms（網路延遲 400ms）；開始閱讀 1606ms → 115ms；
  武炼巅峰（3875 話）詳情 ready 1.9–2.6s → 0.40s、TBT 1.5–1.9s → 48–59ms、往下捲觸發的 RSC 預取 124 → 0

## 10. 站長操作紀錄（owner 專用）

- 新增：`src/components/ActivityLogger.tsx`、`src/lib/activity-log.ts`（事件型別與正規化，含 `activity-log.test.ts`）、`src/app/api/activity-log/route.ts`；
  修改上游：`src/app/layout.tsx` 在 `<TopProgressBar />` 後掛 `<ActivityLogger />`
- 目的：回報「點了沒反應」「頁面卡住」時，有實際操作序列可查，不必靠重現
- 只記錄站長（cookie `role === 'owner'`）；監聽一律 capture／passive、從不 `preventDefault`，不影響頁面行為
- 事件（每筆都有 `t` 時間、`sid` 分頁 session、`path`）：
  - `session`：UA、視窗寬高、`dpr`、`standalone`（是否以 PWA 開啟）
  - `nav`：`from` → `path`
  - `tap`：座標、`sy`（`body.scrollTop`）、`wy`（`window.scrollY`）、元素 `tag`／`name`（aria-label 或文字前 40 字）、`href`、`interactive`、`clicked`。
    按下到放開位移 ≤ 10px、≤ 800ms 才算一次 tap；`clicked: false` 表示 700ms 內 click 沒到 document（iOS 整頁點不動就是這個樣子）
  - `vis`：切到背景／回前景；`error`：前端錯誤與未處理的 Promise rejection
- 送出：每 10 秒或滿 50 筆批次 POST；切背景、關頁改用 `sendBeacon`；單次最多 100 筆，佇列上限 500
- 儲存：Kvrocks list `activity_log:<站長帳號>`，最新在前，保留 20000 筆；非 Redis 系存儲回 501，前端就停止記錄
- 讀取（owner／admin，讀的都是站長的紀錄）：`/api/activity-log?limit=500`（JSON，`limit` 最多 5000）；加 `&format=jsonl` 改為一行一筆
- 清空：`redis-cli -u "$KVROCKS_URL" DEL activity_log:<站長帳號>`。用 owner 帳號跑自動化測試後要清，以免混進真實紀錄

## 11. 漫畫源出口標示（WARP／直連）

- 新增：`src/lib/manga-source-egress.test.ts`；修改上游：`src/lib/manga.types.ts`（`MANGA_EGRESS_META_KEY`、`MangaSourceEgress`、`parseMangaSourceEgress`）、
  `src/lib/suwayomi.client.ts`（`getSourceEgressForAdmin`）；本 fork 檔案：`src/app/api/admin/manga-sources/route.ts`（GET 附 `egress`）、`src/components/manga/MangaSourceManagerPanel.tsx`（`EgressBadge`）
- 資料來源：主機上的 Suwayomi 分流（`~/github/Suwayomi-Server-docker/egress/warp_route.py`，systemd `suwayomi-warp-route.timer`）每次更新路由後，
  把每個來源的出口寫進 Suwayomi source meta `moontv.egress`（JSON：`route`、`hosts[{host, route, directMs, warpMs}]`、`warpDown`、`updatedAt`）。MoonTVPlus 只讀不寫
- 統計範圍是來源 `homeUrl` 的主站網域（含子網域）。圖片放在其他網域的 CDN 從分流只看得到主機、對應不到來源，不列入
- 面板在語言旁顯示「WARP」「直連」「混合 WARP n/m」，WARP 不通時顯示「直連（WARP 不通）」；滑鼠停留列出每個主機的路由與最近一次測速
- 只給管理員（源管理面板與下一條的 picker）：出口主機屬於基礎設施資訊，一般使用者的 `/api/manga/sources` 不帶這個欄位。讀 meta 失敗時列表照常顯示、只是沒有標示
- 推荐頁換源 picker（`src/components/manga/MangaSourcePicker.tsx` 的 `egress` prop）在延遲旁顯示「WARP」「直连」「混合」，只有管理員看得到：
  `src/app/api/manga/sources/route.ts` 依 cookie `role`（owner／admin）才讀 `getSourceEgressForAdmin`，回應的 `egress` 只含已套允許清單的來源，一般使用者不呼叫也不帶欄位；`src/app/manga/page.tsx` 轉交給 picker

## 12. 漫畫近期熱門（本日／本週／本月）

- 新增：`src/lib/manga-hot-window.ts`（`findMangaHotWindows`、`matchMangaHotWindow`）、`src/lib/manga-hot-window.test.ts`；修改：`src/app/manga/page.tsx`（推荐類型在「热门」「最新」之間插入可用的時間窗）
- Suwayomi 沒有近期熱門，改從各來源自帶的 select／sort／group_select 推：選項名稱像「日排行／本週／今天／過去 24 小時」的就是時間窗，依 filter 順序取第一個命中的控制項
- 選項本身沒有熱門字眼、且整個下拉只有時間（禁漫天堂「今天／这周／本月」）時，再配同群組（找不到就其他下拉）第一個熱門類選項（排行、熱門、人氣、點擊、瀏覽…）；「三日內／七日內」這類更新時間篩選不算
- 目前有時間窗的來源：漫画柜、MyComic、禁漫天堂、哔咔漫画、Hanime1.me、Komiic、瓜子漫画、再漫画、嗶哩漫畫
- 時間窗只存在 `filterSelections`（走 SEARCH）：跟著既有瀏覽狀態還原，不進網址；filter 恰好等於某個時間窗時 capsule 亮該時間窗，多選其他條件就改回顯示「已套用本源分类」提示

## 13. 漫畫閱讀器：雙擊放大、第一頁問上一話、即時進度

- 新增：`src/components/manga/MangaZoomViewer.tsx`；修改：`src/app/manga/read/page.tsx`、`src/app/manga/detail/page.tsx`、`src/components/manga/MangaHistoryCard.tsx`、
  `src/lib/manga-reader.ts`（`getPreviousMangaChapter`、`isMangaChapterInProgress`、`isMangaDoubleTap`、`getMangaZoomLayout`；`buildMangaReadHref` 的 `startAt: 'first' | 'last' | 'resume'`）、`src/lib/db.client.ts`（閱讀紀錄 POST 加 `keepalive`）
- 雙擊放大：圖上單擊要等 300ms 雙擊時間窗才切換控制列；雙擊在全螢幕捲動層放大 2.5 倍，點到的位置留在手指下，用原生捲動拖曳；再雙擊、關閉鈕或 Esc 縮回原位。
  不在原頁面 transform —— 直式的捲動容器是 body（見第 9 節的 iOS 根捲動問題），頁碼追蹤也不受影響。
  閱讀區與每張圖都要 `touch-action: manipulation`：關掉瀏覽器自己的雙擊縮放，而 touch-action 只算到最近的捲動容器（每頁外框、水平容器）
- 第一頁再往前：直式捲在最上面、其他模式在第一頁時，按上一頁／←／PageUp，或直式往下拉、水平往右滑超過 72px，就問要不要回上一話。
  「上一话」帶 `startPage=last` 從最後一頁接著往回看，另有「从上一话第 1 页开始」；確定是第一話就不問
- 即時進度：翻頁後 2 秒內寫入閱讀紀錄（原本 10 秒），切背景／離開時照舊立刻寫，POST 用 `keepalive` 讓 iOS 凍結頁面時也送得出去。
  詳情頁有紀錄時「继续阅读」是主按鈕、「从第一话开始」次要；章節列表中讀到一半（還沒到最後一頁）的那一話點下去續讀，其他話與讀完的照舊從第 1 頁

## 14. 音樂：lxserver 部署（MoonTV 無程式改動；lxserver fork 有本機修改）

- lxserver 在 `~/github/lxserver`（`docker compose up -d --build`，用 `Dockerfile.local`：依賴分層快取，只改原始碼約十幾秒；上游 Dockerfile 每次都重跑 `apk add`，此主機的 Alpine 鏡像要 10–15 分鐘），加入 `moontv-shared`；MoonTV 後台音樂設定 `BaseUrl = http://lxserver:9527`、Token 留空（MoonTV 不帶 `x-user-name`，lxserver 以公開使用者 `open` 用 `data/users/source/_open` 的音源）
- 埠只綁 `127.0.0.1:9527`：lxserver 的 `/api/music/*` 不受 Web 播放器密碼保護，不可改綁 LAN
- 播放連結靠第三方音源腳本（來源 `pdone/lx-music-source`，混淆過，灰色地帶，會失效）。2026-10-04 逐一實測（以音檔總大小 > 1MB 判定真音檔）：
  - 只有 `Huibq_lxmusic源` 可用，且只有網易雲（wy）與酷我（kw）拿得到完整 320k 音檔；QQ／酷狗／咪咕回 158KB 佔位音檔（換 3 首歌結果相同）
  - 野花、独家音源 v4／v6、六音、长青、幻音、ikun、野草、聚合 CF、全豆要：失敗或只有佔位檔。野花與独家音源 v4 是原本匯入的，保留檔案但停用；其餘已刪
  - Huibq 會封 IP：2026-10-05 連續送約 200 個解析請求（逐首驗證歌單），前 16 首成功後回 `音源日志：block ip`，連原本可播的也失敗。不要批次驗證播放連結；需要抽查時一次幾首、隔開送
  - 被封後 lxserver 對外改走主機 WARP：compose 設 `PROXY_ALL_ENABLED`／`PROXY_ALL_ADDRESS=http://host.docker.internal:40000`。上游只讓 musicSdk 吃這個設定，音源腳本的 `lx.request`（needle）不吃；本機改 `src/server/userApi.ts` 的 `createLxRequest` 共用 `request.js` 的 `getRequestAgent`（TLS 通道）。不要改用 `HTTP(S)_PROXY`：needle 會對 https 網址送明文絕對 URI，被 Huibq 後端（`lxmusicapi.onrender.com`）301 無限轉址
  - 起臨時測試容器（`docker run`）不會讀 compose：要自己加 `-e PROXY_ALL_ENABLED=true -e PROXY_ALL_ADDRESS=http://host.docker.internal:40000 --add-host host.docker.internal:host-gateway`，否則直連已被封的主機 IP，解析一律 `block ip`。啟動紀錄要看到 `Music SDK Proxy: Enabled`
- 腳本失效時：在 lxserver 管理後台（`127.0.0.1:9527`）換源，或用 `POST /api/custom-source/import`（header `x-frontend-auth` = `.env` 的 `FRONTEND_PASSWORD`）匯入；新匯入預設停用，要再 `toggle`

## 15. 音樂播放器無障礙與操作改善（2026-10-05 better-interface 評估）

- 回主頁：頂欄右側常駐「首页」連結（原本要開抽屜滑到底）；抽屜項目改真連結，可中鍵開新分頁
- 播放失敗一定提示：音源取不到時跳錯誤 toast（留到使用者關閉）、播放鈕回到「播放」；只在使用者要求播放時提示（`playIntentRef`），打開頁面還原上一首失敗不吵。
  Chrome 觸發 audio `error` 前已把 `paused` 設回 true，不能用 `audio.paused` 判斷意圖。按播放時若 `audio.error` 存在就重新 `playSong`（重新解析），「稍後再試」才有效
- 鍵盤／讀屏：迷你與大播放器的上一首／播放／下一首、關閉鈕、進度與音量滑桿都有名稱；封面縮圖是按鈕；大播放器、播放列表、抽屜是 dialog（焦點移入、Esc 關閉、焦點還原、背景 inert）；歌詞行不再移除焦點框
- 背景 inert 用 `useLayoutEffect`：它的清理比所有 `useEffect` 早，`useOverlayFocus` 還焦點時按鈕已不是 inert（抽屜是子元件，passive effect 清理比父層早，換宣告順序沒用）
- 減少動態效果：`music.css` 停掉唱片旋轉、緩衝條紋、轉圈與過渡；歌詞自動捲動改瞬間
- 320px：迷你播放器右側（收藏、下載、循環、音量）窄於 `sm` 時收進大播放器，歌名不再被擠成 0 寬
- `Toast.tsx`（全站共用，約 12 個頁面／元件在用）：`role`（錯誤 `alert`、其他 `status`）、關閉鈕名稱；**錯誤不自動消失**，`duration` 只作用於成功與提示（呼叫端的錯誤 toast 已拿掉失效的 `duration`）；隱藏後 `pointer-events-none`，沒傳 `onClose` 的 toast 不會留下看不見的擋點擊層
- 未做（評估報告列為待辦）：小於 12px 的徽章字、`transition-all`、音樂頁沒有 `<h1>`、迷你播放器進度條只有 4px 高

## 16. 音樂：排行榜配色、常駐側欄、Media Session、CarPlay（2026-10-05）

- 排行榜套面：原本整版同一個焦糖色，改成 `MUSIC_FACE_TONES` 6 色深色漸層依名次輪替（日夜共用），字一律 `text-music-chip`。
  色相彼此差 40° 以上；2–5 欄格線相鄰兩張一定不同色、色相差 40° 以上（2 欄 50°）。實測榜名 7:1 以上、目錄號 5.4:1 以上
- 音源下拉：選項文字在暗色主題沒有 `dark:` 色，墨色壓在深底上看不見；`MUSIC_MENU_ITEM` 補 `dark:text-music-night-ink`
- 常駐側欄：寬度 ≥1024px 時漢堡鈕切換「固定在左側」，記在 `moontv_music_sidebar_pinned`；窄螢幕照舊開抽屜（不記）。
  常駐版不是 dialog：沒遮罩、不搶焦點、點導覽不收起；其他覆蓋層開著時一樣設 inert
- Media Session：鎖定畫面、耳機線控、CarPlay「正在播放」顯示歌名、歌手、專輯、封面，上一首／下一首可切歌。
  處理器只註冊一次、經 ref 取最新函式；`play`／`pause` 同時看 `isPlaying` 與 audio 本身（系統中斷不會改到 `isPlaying`）。
  **規格沒有歌詞欄位**，鎖定畫面與車機不會顯示歌詞
- CarPlay（網頁做不到，走原生 Subsonic App）：
  - lxserver 內建 Subsonic（`/rest`），用 `tailscale serve --bg --http=4533 --set-path=/rest http://127.0.0.1:9527/rest` 只開這一段給 tailnet（沒開 funnel）。要用主機名 `http://workspace-baota-1.taile8961b.ts.net:4533`，用 IP 會 404；拆掉：`tailscale serve --http=4533 off`
  - 根路徑 `/` 另外掛 `tailscale serve --bg --http=4533 --set-path=/ "text:lxserver Subsonic endpoint is at /rest"`：Amperfy 登入前會先 GET 伺服器網址本身，回 400 以上（401 除外）就直接「Login failed … 404」。
    文字處理器只回固定字串，`/api/music/*` 等其他路徑一樣碰不到 lxserver
  - iPhone 用 Amperfy（免費、開源、支援 CarPlay），後端選 Subsonic，帳號 `Minidoracat`，密碼是 `~/github/lxserver/data/users.json` 的 `password`（**不是** `.env` 的 `LX_USER_Minidoracat`，兩者不同）
  - Amperfy 要關「Auto-cache played tracks and download upcoming ones」（預設開，每首會預抓 3 首）、不要按 Download；只從歌單、收藏、搜尋播放，「歌手」頁與 Recent／Random Albums 進去的是 QQ 歌曲，只會播佔位檔
  - 周杰倫歌單已用 lxserver 網頁播放器 API 匯入 `Minidoracat`（`userlist_1791142166785`，190 首，原本是空的，備份在 `/root/backup/lxserver-Minidoracat-list-20261005-032918.json`）
  - lxserver 本機修改（`subsonic.ts`）：
    - 串流讀規格的 `maxBitRate`（原本只讀 `maxBitrate`，上限無效、每首都要 FLAC），上限 <1000 不給 FLAC；`format=mp3` 時也不給 FLAC，改給 320k MP3（Amperfy 串流與快取下載的預設都送 `format=mp3`）
    - XML 版 `getLyricsBySongId` 加 OpenSubsonic `lyricsList`；`getOpenSubsonicExtensions` 改宣告規格名 `songLyrics`、XML 改成規格的 `<openSubsonicExtensions name>` 結構（Amperfy 沒看到 `songLyrics` 就不抓歌詞）；`parseLrc` 濾掉 `[ti:…]` 等 LRC 標籤
  - 歌詞跳轉後不同步：Amperfy 用的 AudioStreaming 對 FLAC 依檔案大小等比例跳轉，播放進度會偏好幾秒（上游 [#133](https://github.com/dimitris-c/AudioStreaming/issues/133)，修正 PR [#141](https://github.com/dimitris-c/AudioStreaming/pull/141) 待合併）。
    MP3 320k 是固定位元率，不受影響。Amperfy 的串流與快取格式都要維持預設 MP3（選 RAW 就是 FLAC）；修正前已快取的歌是 FLAC，要在 Settings → Library 刪除快取
  - 不支援：`getIndexes`、`star`／`unstar`、`createPlaylist`／`deletePlaylist`、Podcast；搜尋只找已加入歌單的歌，且要簡體單一關鍵字

## 17. 圖片懶載入在 Safari 生效、網路失敗提示（2026-10-11）

- 修改上游：`src/components/ProxyImage.tsx`（`<img>` 的 `loading`、`decoding` 寫在 `{...props}` 與 `src` 前面）、`src/app/manga/read/page.tsx`（頁面清單與章節列表的網路失敗訊息、頁面清單失敗時的「重试」）、
  `src/lib/db.client.ts`（`handleDatabaseOperationFailure` 遇網路錯誤顯示「网络连接中断，同步失败」）；新增 `src/components/ProxyImage.test.tsx`
- 起因：包子漫畫把單行本夾在話中間（轉生成蜘蛛又怎樣！第76話 → 第11卷 174 頁 → 第77話）。WebKit 在寫入 `src` 的當下就決定要不要延後載入，React 18 依 props 順序寫屬性，
  `loading` 排在 `src` 後面時 iPhone 上所有 `loading="lazy"` 都無效：一進單行本就同時發出 174 張圖片請求（Suwayomi 第一次抓每秒約 2 張），
  換下一話的頁面清單與存進度請求卡了約 2 分鐘，最後顯示 Safari 原文 `Load failed` 與「資料庫操作失敗」
- 必守：`ProxyImage` 的 `loading` 要是 `<img>` 第一個寫入的屬性；`ProxyImage.test.tsx` 擋這個退回
- 副作用：全站 `ProxyImage` 在 iPhone 上也變成真正的懶載入，畫面外（含水平捲動列）的封面捲到才抓
- 實測（2026-10-11，Playwright WebKit 26.0、iPhone 13 模擬、水平模式、正式資料）：進第11卷 8 秒內，舊版請求 174/174 張圖（2.6 秒內全發），修正版 6 張（第 1–6 頁）；
  修正版從章節列表換第77話，頁面清單 0.3 秒、第一張圖 0.5 秒回來；頁面清單請求被中斷時顯示「网络连接中断，没能取得本话页面」與「重试」，恢復後按重試 0.6 秒出圖
- 測試注意：WebKit 的 `keepalive` fetch（閱讀紀錄 POST 都帶）與 `sendBeacon` 不經過 Playwright `route`，攔截擋不住寫入。
  用正式 kvrocks 跑會改到站長的 `u:<帳號>:manga:history` 與 `activity_log:<帳號>`（Kvrocks WAL `db/*.log` 留有最近寫入的原值可還原）。
  改用拋棄式 kvrocks：`docker run -d --name kvrocks-e2e --network moontvplus_default -p 127.0.0.1:6667:6666 apache/kvrocks:latest`，
  只複製 `admin:config`（`redis-cli -p 6666 --raw GET admin:config | head -c -1 | redis-cli -p 6667 -x SET admin:config`），
  e2e 容器帶 `-e KVROCKS_URL=redis://kvrocks-e2e:6666`，並 `docker network connect moontv-shared` 才連得到 Suwayomi

## 18. 下一話遇到夾在話中間的單行本先問（2026-10-11）

- 本 fork 檔案：`src/lib/manga-reader.ts`（`isMangaVolumeChapter`、`getMangaVolumeSkipTarget`，測試在 `manga-reader.test.ts`）；修改：`src/app/manga/read/page.tsx`（`askBeforeVolume`、單行本彈窗）
- 單行本判斷看名稱：「第11卷」「第 3 冊」「Vol.2」「单行本」；名稱同時寫了話數（「第11卷 第77話」「Vol.3 Ch.20」）是一般章節
- 只在「正在看話、下一個是單行本、後面還有話」時問：章末與讀完彈窗的「下一话」改開彈窗，選「跳到第N話」（主按鈕，跳過連續的單行本）、「看单行本」或「留在本话」，Suwayomi 知道頁數時顯示「共 N 页」。
  正在看單行本時照舊直接進下一個（連著看單行本不必每卷被問）；章節列表點選不問
- 實測（2026-10-11，WebKit 26.0、iPhone 13 模擬、水平模式、拋棄式 kvrocks）：第76話章末按「下一话：第11卷」跳出「第11卷（共 174 页）是单行本」，Esc 可關；選跳到第77話後第11卷的圖片請求 0 張；
  第11卷章末直接進第77話、第75話直接進第76話，都不問

## 19. 成人漫畫源權限與安全模式（2026-10-31）

- 新增：`src/components/manga/MangaSafeMode.tsx`、`src/app/api/manga/safe-mode/route.ts`、`src/lib/permissions.test.ts`、`migrations/016_manga_adult.sql`、`migrations/postgres/016_manga_adult.sql`；
  修改：`src/lib/manga.types.ts`（`MangaAdultView`、`isAdultSourceName`、`isAdultMangaSource`）、`src/lib/suwayomi-errors.ts`（`MangaSafeModeError`）、`src/lib/permissions.ts`（`getMangaAdultView`）、
  `src/lib/suwayomi.client.ts`（`adult` 參數、`getAdultSourceIds`）、`src/app/api/manga/_utils.ts`（`getMangaViewer`、`hideAdultRecords`、`rejectAdultRecord`）與其他漫畫路由、排程、通知、
  `src/app/api/admin/user/route.ts`、`src/app/admin/page.tsx`、`src/app/layout.tsx`、`src/app/manga/layout.tsx`、`src/lib/db.client.ts`、`src/lib/manga-source-groups.ts`、`src/components/manga/{MangaLayout,MangaSourceManagerPanel}.tsx`、
  `src/app/manga/{detail,read,shelf,history,search}/page.tsx`、使用者存儲（見上方衝突熱檔表）
- 成人源：Suwayomi 標 NSFW，或名稱含 23 個關鍵字之一（`ADULT_SOURCE_MARKERS`：禁漫、紳士、哔咔、wnacg…）。源管理面板的「成人」徽章與分類用同一個 `isAdultMangaSource`
- 誰看得到：預設看不到；站長（`USERNAME`）永遠看得到；其他人（含管理員）要在「用户管理」的「成人漫画」開關逐一開放（`setMangaAdult`，管理員改其他管理員要站長）
- 檢視狀態 `getMangaAdultView`：`none`（沒開放、被封禁、讀不到使用者資料）、`shown`、`hidden`（已開放且開著安全模式）。
  localstorage 模式一律 `shown`，沒有安全模式：前端不顯示盾牌，`PUT /api/manga/safe-mode` 回 400
- 伺服器端把關：沒開放的人拿到一般的「所选来源不可用或已被管理员停用」（403），看不出是成人源；安全模式拿到 403 `code: 'safe_mode'`，
  詳情／閱讀頁顯示「这部漫画在安全模式下不显示。」與「关闭安全模式」。來源清單、推薦、篩選、搜尋、詳情、章節、圖片代理、章節摘要全部經過 `assertSourceAllowed`
- 書架、歷史、漫畫更新通知在讀取時略過成人源（`hideAdultRecords` 對照 `getAdultSourceIds`，清單含被全站停用的源），資料不刪，開放或關掉安全模式後原樣回來；
  寫入成人源回 403。成人源 id 從沒取到過時書架／歷史回 503、通知藏起全部漫畫更新（寧可讀不到也不露出）
- 排程：沒開放或開著安全模式的人，成人源的書架項目整個略過，不抓詳情、不發通知、不寄信
- 安全模式：漫畫頂欄的盾牌按一下就開；關閉要在確認框按「关闭安全模式」（初始焦點在「取消」，Esc 關閉）。記在帳號（`mangaSafeMode`），所有裝置與排程一起生效；
  切換後清掉 `MANGA_BROWSE_STATE_KEY`、`MANGA_SEARCH_STATE_KEY` 並整頁重載
- 必守：盾牌狀態與詳情／閱讀頁標題由 `src/app/manga/layout.tsx`（server component）算好、用 `adultView` prop 傳給 `MangaLayout`，首屏就定、不閃也不跳動。
  改回掛載後才讀的話，安全模式下網址裡的書名會先顯示在頂欄。前端的書架與閱讀紀錄快取帶 `view`，狀態不同視為未命中
- 部署：D1／Postgres 要先跑 migration 016（`manga_adult`、`manga_safe_mode`），沒跑的話 `getUserListV2` 失敗、用戶列表變空
- 已知限制：同一部還沒快取的成人漫畫，`none` 與 `shown` 的人幾乎同時打開詳情或同一話時，共用的那一發依先到的人驗權，`shown` 的人可能拿到一次 403，重試即可
- 實測（2026-10-31，拋棄式 kvrocks＋正式 Suwayomi 的 50 個 zh 源：一般 20、混合 14、成人 16）：站長與已開放者看到 50 個源，未開放的使用者與管理員 34 個；
  開安全模式後 34 個，成人源的篩選、詳情、章節、圖片、章節摘要回 `safe_mode`，書架／歷史／通知只剩一般源，未讀數跟著減；排程只替站長產生成人漫畫更新通知，安全模式帳號的書架項目沒被處理；
  頁面上盾牌首屏 HTML 就帶 `aria-pressed`，320px 寬只剩圖示、不溢出

## 20. 漫畫搜尋同名合併、書架看各來源話數（2026-12-25）

- 新增：`src/lib/manga-title-key.ts`、`src/components/manga/MangaVersionSheet.tsx`、`src/app/api/manga/versions/route.ts`；
  修改：`src/app/manga/{search,shelf}/page.tsx`、`src/lib/manga-search-view.ts`（`groupResultsByTitle`、`sortMangaWorks`）、`src/lib/suwayomi.client.ts`（`findSameTitleManga`、`toMangaSearchItem`）、
  `src/components/manga/MangaSourceSheet.tsx`（來源搜尋與分類改成選用的 `filter`）、`src/lib/manga-reader.ts`（換源連結帶 `view=all`）、`src/lib/danmaku/traditional-to-simplified.ts`（改載 `opencc-js/t2cn`，字典相同、小很多）、`mocks/suwayomi/catalog.mjs`
- 搜尋頁三選一：「全部列出／同名合并／依来源」，預設同名合併，記在 `mangaSearchView`。從「换源」連結（`view=all`）進來時這一次固定全部列出，不改寫記住的排法
- 搜尋頁同名的定義是 `mangaTitleKey`（書架找其他來源較寬，見第 22 節）：不分簡繁、全半形、大小寫、空白與標點；卷數、季數、副標題、譯名不同不併；作者不同仍併，清單列出作者供分辨
- 卡片用書架裡的版本，沒有就用最先回應的；畫到畫面上之後整次搜尋不換（`leadKeysRef`），被來源篩選排除時才暫用剩下的第一個。相關度同分照到達順序，不用話數決勝，否則話數補到時卡片會換位置
- 封面右下角的按鈕開來源清單；打開才逐筆補查還沒有話數的版本（同時 4 筆，對齊伺服器 `FETCH_CHAPTERS_CONCURRENCY`），列的順序不動。書籤只收藏那一列，移出後再收藏回來保留最愛與進度；收藏的是別的版本時，卡片按鈕顯示「已收藏X版」並改成打開清單
- 書架「看各来源」查 `/api/manga/versions`：只讀 Suwayomi 自己存過的作品，不向來源網站搜尋，所以只列得出以前搜尋或瀏覽時出現過的版本；清單底部可改走完整搜尋。
  權限跟著 `getSources()` 的允許清單與成人源規則，資料庫裡有已停用來源的作品，不可省略這層過濾
- 實測（2026-12-25，正式 Suwayomi 約 3 萬筆作品、48 本書架書名）：每次查詢 70–250 ms，27 本找得到兩個以上來源，最多 22 個

## 21. 漫畫書架標示已失效的來源（2026-12-25）

- 新增：`src/app/api/manga/shelf/stale/route.ts`；
  修改：`src/lib/manga-shelf.ts`（`findStaleShelf`、`staleSubtitle`、`stale` 分頁）、`src/lib/suwayomi.client.ts`（`getChapterFetchTimes`）、`src/lib/db.client.ts`（`fetchStaleMangaShelf`）、
  `src/app/manga/shelf/page.tsx`、`src/components/MangaCard.tsx`（`invalid`）、`mocks/suwayomi/catalog.mjs`（ID `20002` 模擬被關閉的作品）
- 連續 3 天（`STALE_AFTER_MS`）讀不到章節的書：封面變暗寫「已失效」、話數那行改紅字「MM-DD 后读不到」，分頁列最後多「已失效（N）」；沒有失效的書就沒有這個分頁。卡片與其他按鈕照常可用，不自動移除也不換來源
- 依據是 Suwayomi 的 `chaptersLastFetchedAt`（只有成功才更新，每小時的書架檢查會推進它）。不寫進書架項目：項目會被瀏覽器整包存回，算出來的狀態會變成舊資料
- 和「書架上最近一次成功」比，不和現在比；最近一次成功也超過 3 天就整架不標，避免 Suwayomi 掛掉或排程停擺時全部誤標。剛收藏的書從收藏時間起算
- 查詢 ID 為空時不可送出：Suwayomi 把空的 `in` 當成沒有條件，會回傳整個資料庫
- 來源被管理員停用滿 3 天也會標：使用者確實讀不到，而查詢只回自己書架上的項目，沒有比書架 GET 多露出內容
- 已知限制：Suwayomi 只記成功、不記失敗。成人源的書在安全模式期間不檢查，關閉超過 3 天的安全模式後會先被標成失效，下一次每小時檢查成功就消失；排程停擺超過 3 天時，手動讀了其中一本也會讓其他本暫時被標
- 實測（2026-12-25，正式書架 48 本）：一次查詢約 0.06 秒，剛好標出來源已關閉的 3 本

## 22. 失效漫畫推薦其他來源（2026-12-25）

- 新增：`src/lib/manga-alternative.ts`；
  修改：`src/lib/manga-title-key.ts`（`mangaTitleNames`、`isSimilarMangaTitle`、`mangaTitleFragments`）、`src/lib/suwayomi.client.ts`（`findSameTitleManga` 多收 `excludeKey`、改回 `{versions, similar}`）、
  `src/app/api/manga/versions/route.ts`、`src/lib/db.client.ts`（`fetchMangaVersions`）、`src/app/manga/shelf/page.tsx`（`StaleCover`）、`src/components/MangaCard.tsx`、`src/components/manga/MangaVersionSheet.tsx`、`mocks/suwayomi/catalog.mjs`（支援巢狀 `or`／`and`）
- 失效的書在封面「已失效」下面多一顆「改看 來源 · N 话」，按了只打開那個來源的詳情頁，不改書架、不搬進度。找不到就和原本一樣
- 找書分兩層，只用在書架（推薦與「看各来源」清單），搜尋頁的合併仍只認 `mangaTitleKey`：
  1. 同名：拿掉括號註記（作者、漢化組、版本），再以 `|`、`/` 分開，任一個名字相同。第幾季、第幾話、上下集、外傳等註記不拿掉；拿掉後不到 3 個漢字／假名、總長也不到 8 的名字不算
  2. 一本同名的都沒有，才找書名相近的：連續 5 個漢字相同，且二字詞重疊一半以上。續集也會符合，所以標「可能是同一部」請使用者自己看封面確認
- 推薦前確認讀得到章節：6 小時內讀到過的直接採用，其餘照已知話數挑前 3 個當場問，取話數最多的。只看章節清單，不保證每張圖都在
- 不推薦原本那個來源，也不推薦同樣失效的；一次只找一本，避免整個來源倒掉時同時敲很多網站；離開頁面就停
- 實測（2026-12-25，正式 Suwayomi 29,973 筆作品、48 本書架書名）：一次查詢中位數約 0.15 秒、最慢 0.8 秒；完全同名 27 本找得到其他版本，放寬後 30 本，相近再多 2 本，逐筆看書名沒有認錯的

## 23. 一鍵換掉失效的漫畫（2026-12-25）

- 修改：`src/lib/manga-alternative.ts`（`planMangaShelfSwap`、`applyMangaShelfSwap`、`undoMangaShelfSwap`）、`src/lib/db.client.ts`（`fetchMangaShelfItem`）、
  `src/app/manga/shelf/page.tsx`、`src/app/manga/detail/page.tsx`
- 從失效的書按推薦、或從它的「看各来源」清單打開別的來源時，詳情頁的「加入书架」變成「换掉失效的那本」；換好後同一頁可以「复原」，離開就沒有了。沒有失效的書、從其他地方進來的詳情頁都和原本一樣
- 要換掉哪一本放在 `returnTo` 裡（`/manga/shelf?replace=<sourceId+mangaId>`）：它本來就會跟著進閱讀器再回來，所以先試讀再換也可以，不必改閱讀器
- 先存新的、成功才移出失效的。兩本都先等還在路上的收藏／移出做完，再直接問伺服器，不看瀏覽器快取：斷線時沒存成功的書會留在快取裡，當真的話會跳過儲存就刪掉舊的。失敗重試沿用第一次的快照，之後復原才會完全回到換之前；快照記著帳號，換了帳號就不寫
- `fetchWithAuth` 遇到非登入問題的 401 會照常回傳，書架的讀、存、刪另外檢查 `res.ok`（`fetchMangaShelfApi`），才不會沒存好就刪舊的
- 帶過去的：最愛、「已读 第 N 话」文字、書架位置（舊的排序時間寫進 `updateTime`，收藏時間用現在的，失效才會從換的那天起算）。不帶舊來源的章節 ID，也不自動對應話數：各來源切法不同（實例：讀到第 11 話，新來源第 3 話後直接是第 12 話；「第 05 卷」和第 5 話的編號都是 5）
- 新的早就在書架上時，它的進度不動，只在失效那本是最愛時補上最愛
- 已知限制：失效那本若還有未讀提示，換過去後歸零，會離開置頂區；和別本更新時間完全相同時，兩本前後可能互換。閱讀歷史的舊紀錄不動。每小時的書架檢查用開始時的書架整筆寫回，剛好同時移出的書可能又出現（「移出书架」本來就有同樣情況）；讀不到章節的書會跳過，但伺服器還留著舊章節快取時例外

## 24. 沒有推薦的失效漫畫自動去各來源找（2026-12-25）

- 修改：`src/lib/manga-alternative.ts`（`searchMangaAlternative`；`findMangaAlternative` 改回 `none`／`unconfirmed`）、`src/lib/manga-title-key.ts`（`mangaBareTitle`）、`src/app/manga/shelf/page.tsx`、
  `src/app/api/manga/shelf/stale/route.ts`（多回 `searched`、新增 POST）、`src/app/api/manga/sources/route.ts`（多回 `adult`）、`src/lib/db.client.ts`（`fetchStaleMangaShelf`）
- 第 22 節的推薦只看以前搜到過的作品。失效又沒有推薦的書，打開書架時在背景用現有的 `/api/manga/search` 去各來源搜尋；Suwayomi 會記住搜到的作品，所以搜完再照第 22 節查一次就有推薦，沒有另一套比對
- 封面「已失效」下面會寫「正在其他来源找…」，找完沒有就寫「其他来源也没有」。只推薦，不自動換書；已有推薦的（含「可能是同一部」）不搜
- 一次只找一本、一批 5 個來源，和推薦的查詢分開排，不擋其他書的推薦。離開書架或那本被移出書架，就不再查下一批（已送出的那批會跑完）
- 查的範圍和搜尋頁預設一樣：預設語言、看得到的啟用來源，最多到管理員設的上限；不含失效的那個來源
- 先搜拿掉括號註記的書名，沒有才搜完整書名：有的來源只認完整寫法（實例：前者找到 1 個來源，後者 2 個）。書名沒有註記就只搜一輪
- 每個關鍵字的整輪至少要有一個來源成功才算查完；搜尋途中斷線、來源全部失敗、拿不到來源清單或上限時，不寫「也没有」、也不記成找過。部分來源失敗是常態（實測 50 個來源固定有 10～12 個失敗或逾時），所以寫「也没有」時仍可能剛好漏掉
- 有同名作品但當下問不到讀不讀得到時，封面只寫「已失效」；搜尋已經做完，仍記成找過，否則永久讀不到的候選會讓每次打開書架都重搜
- 查完的書 7 天內不重搜，換裝置也算：記在伺服器的 `manga:alternative:searched:<帳號>`（`getGlobalValue`），每個帳號一份，不讓別人的操作影響自己，刪除帳號時一起刪（`src/lib/db.ts` 的 `deleteUserV2`）。每次打開書架仍會先查已知作品，所以自己搜到的隨時會變成推薦
- 安全模式開、關分開記（開著時只查得到一部分來源）；記錄時和開始搜尋時不同就不記
- 已知限制：兩台裝置或兩個書架分頁同時開著會各找一次；沿用第 22 節「只當場確認前 3 個」的規則，新找到的排在第 4 個以後就可能沒推薦

## 設定鍵一覽（localStorage）

| Key | 功能 | 預設 |
|---|---|---|
| `interfaceTraditionalChinese` | 繁體中文介面 | 無值時依系統語系自動判斷 |
| `crossRegionTitleSearch` | 三地片名搜尋 | `true`（未設或非 `'false'` 即開） |
| `searchTraditionalToSimplified` | 搜尋繁轉簡（上游既有，繁體介面啟用時連動開啟） | `false` |
| `moontv_manga_chapter_order` | 漫畫章節排序（詳情頁與閱讀器共用） | 無值＝最早在前；`newest` 時最新在前 |
| `mangaSearchView` | 漫畫搜尋結果排法：`all`／`merge`／`source` | 無值＝`merge`（同名合併） |
| `moontv_music_sidebar_pinned` | 音樂頁桌面常駐側欄（≥1024px） | 無值＝收起；`'1'` 固定顯示 |

## 上游同步流程

```bash
git fetch upstream
git merge --no-ff upstream/main   # 保留既有 v223/v224 merge boundary；rerere 已啟用
pnpm typecheck && pnpm test -- src/lib/title-alias.test.ts src/lib/search-title-match.test.ts src/components/DoubanSelector.test.ts src/lib/tmdb.client.test.ts src/lib/netflix-top10.test.ts src/lib/playback-auto-next.test.ts src/components/ProxyImage.test.tsx src/app/search/page.test.tsx --runInBand
```

本機有 `.open-next/`（CF build 產物，已 gitignore）時，上游 v227 的 `cloudflare-worker.ts` 會經 `allowJs` 把它拉進型別檢查，
`book-tts.ts`、`magnet-health.ts` 出現 `Buffer` 相關誤報。刪掉 `.open-next/` 或在乾淨 worktree 跑 `pnpm typecheck`；Docker build 不受影響（`.dockerignore` 已排除）。

用捷徑共用本 repo `node_modules` 的副本，重複跑 `next build` 前必須先 `rm -rf .next`：Next 清舊輸出時會跟著 `.next/standalone/node_modules` 的捷徑走，
把本 repo 的套件刪光（2026-12-25 實際發生）。復原：用 Node 24 跑 `pnpm install --frozen-lockfile`（Node 26 編不過 `better-sqlite3`）。


## 本機開發：用 host Node 取代每次 docker rebuild

`docker compose up -d --build moontvplus-core` 約需 190 秒。單純改 app 程式碼
不需要走這條 —— 本專案的容器就只是 `node:24-alpine` + `node start.js`（見
`Dockerfile`），沒有系統依賴，所以 app 本體可以直接在 host 上跑 `pnpm dev`
（HMR，存檔即生效）。

需要留在容器裡的只有兩個非 Node 的 daemon：**Suwayomi**（JVM）與
**Kvrocks**（C++/RocksDB）。

### 一次性設定

1. `docker-compose.yml` 已把 kvrocks 綁到 `127.0.0.1:6666`（只 loopback）。
2. host 需要能解析 compose 的服務名，加到 `/etc/hosts`：

   ```
   127.0.0.1 suwayomi moontvplus-kvrocks
   ```

   **為什麼需要**：admin 設定裡存的 `SuwayomiConfig.ServerURL` 是
   `http://suwayomi:4567`（容器內名稱），而 `resolveSuwayomiConfig()` 讓
   admin 設定**優先於環境變數**，所以光覆寫 `SUWAYOMI_URL` 無效。
   長期方案是把 admin 設定改成 `127.0.0.1:4567`；hosts 只是免改設定的權宜做法。
   少了這步，`/api/manga/*` 會回 500 `fetch failed`。

### 啟動

```bash
docker compose up -d moontvplus-kvrocks          # 只要 DB
PORT=3200 OFFLINE_DOWNLOAD_DIR=/tmp/moontv-dl pnpm dev
```

dev server 在 `:3200`，與 `:3100` 的 production 容器共用同一份 kvrocks 與
Suwayomi 資料，兩邊可並存。

### 仍然必須跑 docker build 的情況

| 情況 | 原因 |
|---|---|
| 改 `next.config.js` | 設定只在 build 時生效 |
| 驗證 service worker / PWA | `next.config.js` 在 `isDevelopment` 時直接 `return nextConfig`，**完全跳過 `withPWA`**。SW、`runtimeCaching`、`/api/` 的 `NetworkOnly` 規則在 dev 模式下不存在，只能用 production build 驗 |
| 依賴變更（`package.json` / lockfile） | 需重建 image layer |
| 發佈前最終驗證 | 確認 image 與 host 行為對等 |

其餘（API 授權與 403 邊界、UI 行為、GraphQL 互動）在 dev 模式驗證與
production 等價。

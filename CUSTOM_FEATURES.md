# 客製功能清單

> 本 fork 的客製功能總覽。每節列出該功能「新增的檔案」與「修改的上游檔案及區塊」，
> 供未來合併上游（`git merge upstream/main`）解衝突時對照：衝突發生在下列區塊時，
> 原則是 **保留本清單描述的客製區塊 + 接受上游的其他改動**。
>
> 所有客製 commit 統一使用 `feat(custom):` 前綴，可用 `git log --grep="(custom)"` 列出。

**總原則：整站畫面是本 fork 重寫的（第 25 節），上游的畫面改動一律不直接併。** 上游改了頁面、元件或樣式時取 ours，
再看它多了什麼功能，照第 25 節的寫法搬進現在的畫面；上游改到本 fork 已刪的元件（modify/delete 衝突）照樣刪。
上游的 API 與資料層（`src/app/api/`、`src/lib/`、`migrations/`）照常合併，下表列的區塊除外。

合併衝突先看本檔，不要只看 `docs/local-customizations.md`。PWA 五檔與繁中／別名同等優先。

**衝突熱檔（先留客製區塊，再吃上游其餘改動）**

| 檔案 | 必留客製 |
|---|---|
| `src/app/play/page.tsx` | iOS PWA PiP／`disablePictureInPicture`、PWA 全螢幕走 `fullscreenWeb = true`（第 6 節）、廣告誤跳集（短劇例外見第 6 節，v227 起不能只看 `duanju=1`）、豆瓣失敗 TMDB 補資料；哪些來源算同一部與找不到時的推薦走 `src/lib/film-title-match.ts`（第 5 節），不可換回上游的 `normalizeTitle`；換配音版與檔號走 `src/lib/dub.ts`（第 27 節）；同時留鴻蒙 HLS、`crossOrigin`。這個檔是上游的播放邏輯配新畫面：播放邏輯照常合併，按鈕與面板只留本 fork 的（`src/components/play/`） |
| `src/app/web-live/page.tsx`、`src/app/live/shared.tsx` | `disablePictureInPicture: !supportsProgrammaticPiP`；`<PwaSafariPrompt />` 掛在 `shared.tsx`，電視直播與網路直播共用 |
| `src/app/globals.css` | PWA／mobile 控制列 safe-area、`--safe-top`、評分徽章 `.mtv-rate`、`.mtv-load`。新介面的樣式都在 `src/styles/ui/`，不要寫回這裡 |
| `src/lib/ios-pwa.ts` | 整檔本地 |
| `src/components/PwaSafariPrompt.tsx` | 整檔本地 |
| `src/components/SearchPageClient.tsx`、`src/app/api/search/route.ts`、`src/app/api/search/ws/route.ts` | alias／人物模式；`privateOnly` 不送 alias。上游 v226.1 把搜尋頁本體從 `src/app/search/page.tsx` 搬到 `SearchPageClient.tsx`（`/search` 與 `/under` 共用，page 只剩 `<Suspense>` 包裝）；搜尋網址一律走 `buildSearchUrl`，前綴用 `searchBase`，別頁要連回來搜片名用 `searchHref`（`src/lib/special-source.client.ts`），不可寫死 `/search` |
| `src/app/api/search/ws/route.ts`（TVBox 桥接） | 上游 v227.1 的 `runTVBoxBridgeSearch` 段落用 `allResults` 並自己發 complete；本 fork 改成累加 `totalResultsCount` + `maybeEmitComplete()`（git 不會標成衝突，要自己看） |
| `src/components/settings/`（`settings.ts`、`SearchSettings.tsx`、`LookRows.tsx`） | 上游的設定面板 UserMenu 已刪，設定都在 `/settings`。上游多了本地設定時：一開始的值寫進 `buildDefaults`、開關放進對應的設定頁、要跟著帳號走的鍵加進 `src/lib/local-settings-sync.ts` 的 `LOCAL_SETTINGS_KEYS` |
| `src/app/layout.tsx` | 整個外框的掛載點，順序見第 25 節：`<TraditionalChineseProvider />`、`<ActivityLogger />`、`<SiteProvider>`、`<RootJobs />`、`<MusicHost />`、`<UiHost />`；`<head>` 的 `paletteCss()` 與 `appearanceBootScript`；`RUNTIME_CONFIG` 的 `DEFAULT_LANGUAGE`、`UI_PALETTE`、`ADULT_VIEW`、`DUB_LISTENER`（第 27 節） |
| `src/components/TopProgressBar.tsx` | 整檔本地。`router.push`／`router.replace` 都轉給 `src/lib/layers.ts` 的 `navigate`，做完或被取消時呼叫 `finishNavigation`。拿掉的話面板開著時換頁，返回鍵會多退或少退一頁 |
| `src/components/PageLayout.tsx`、`src/components/shell/` | 全站唯一的外框與導覽。上游在側欄、頂欄、底部導覽加的入口，一律改成在 `src/components/shell/nav.ts` 的 `ITEMS` 加一筆 |
| `src/components/VideoCard.tsx` | 點擊先開詳情（第 4 節）；`LazyPanelBoundary` 包住 `DetailPanel`；播放網址一律走 `src/lib/play-link.ts` 的 `playHref`／`goPlay`，上游加在卡片網址上的參數（例：TVBox 線路 `line`）放那裡；`isInvalid`、`isUpcoming` 只影響點了做什麼；榜單名次 `rank` 寫在圖上，評分改寫在字那行，沒有名次才用站長選的評分徽章（`RATE_BADGE_STYLE`：flag／medal／default） |
| `src/components/ui/overlay.tsx` | 取代上游的 Toast、ConfirmDialog、Drawer（第 15、25 節）。上游新程式若引入它們，改用 `toast`、`confirmBox`、`Sheet` |
| `src/components/film/AnimeWeek.tsx`、`src/app/douban/page.tsx` 的 `loadDay` | 動漫時刻表與單日清單；海報先取 `common`，`large` 最後（兩處順序要一樣）。時刻表一次只畫選的那一天，補中文名與成人過濾見第 5 節 |
| `src/components/DetailPanel.tsx`、`src/components/detail/load.ts` | `type` 不設預設值；`tmdbId && type` 時直接 `applyTmdbResult` 查詳情，其餘才走搜尋＋`pickBestTmdbResult`；`applyTmdbResult` 的 `mediaType` 退回 `'movie'`；TMDB 失敗改用豆瓣片名查（`fetchDoubanDataByTitle`）；播放鈕不等資料，查不到詳情時也在（`DetailPanel.test.tsx` 守著）；沒給 `onPlay` 就不放播放鈕 |
| `getTMDBImageUrl` | 本 fork 從 `src/lib/tmdb-image-base.ts` 匯出；上游新檔若從 `@/lib/tmdb.search` 引入要改路徑 |
| `src/app/douban/page.tsx`、`src/components/film/filters.tsx` | Netflix／TMDB 榜與時刻表是分頁（第 5 節）；篩選條件的值是豆瓣認得的簡體字，只能改畫面上的字 |
| `.github/workflows/docker-image.yml`、`docker-image-lite.yml` | 上游把映像檔寫死推到 `ghcr.io/mtvpls`，本 fork 沒權限會失敗；改用 `steps.lowercase.outputs.owner`（映像檔名稱不能有大寫），build、merge、cleanup-untagged 三處都要。`contents` 只給 `read`；拿掉 `pull_request` 觸發，否則還沒合併的 PR 會蓋掉 `latest` |
| `.github/workflows/docker-image-dev.yml` | 只能手動執行。一律推到 `moontvplus-dev2`（上游在 `main` 執行會用只有 amd64 的版本蓋掉正式的 `latest`）；`name` 和 `docker-image.yml` 不同名，否則兩支互相取消；擁有者名稱轉小寫 |
| `.github/workflows/cloudflare-deploy.yml`、`edgeone-deploy.yml` | Cloudflare 的設定改由 `scripts/cloudflare-env.mjs` 寫入：上游把密鑰直接寫進 shell，值裡有 `$`、引號會壞掉，又把整份 `wrangler.toml` 印進公開紀錄；`wrangler deploy` 自己也會印值，要先用 `add-mask` 遮；上游新增的變數，該檔的 `keys` 和 workflow 的 `env` 都要加，不可改用 `toJSON(secrets)`（GitHub 會當成惡意程式攔下）。D1 更新與 EdgeOne 部署失敗要讓流程失敗，不可退回 `\|\| echo` 或沒有 `pipefail` 的 `tee` |
| `next.config.js` | **不要**把 server `opencc-js` alias 成 identity；`next-pwa` 的 `runtimeCaching`（`/api/` 一律 NetworkOnly）與上游 `publicExcludes` 並存；`next-pwa` 的 `register: false`；`headers()` 給外站內容轉交網址加的 `sandbox`（後兩項見第 25 節） |
| `server.js`、`src/worker/watch-room-hub.ts`、`cloudflare-worker.ts`、`src/lib/watch-room-socket.ts` | 觀影室連線先驗登入、密碼與房主憑證不送出去；前兩個檔各有一份同樣的規則，要改一起改（第 25 節） |
| `src/lib/server/playback-token.ts`、`src/lib/server/proxy-m3u8.ts`、`src/app/api/proxy-m3u8/` | 投到電視用的通行碼綁一台裝置（`sub`），登出就失效；兩支路由帶這種通行碼時先過 `limitDevice`；電視的清單去廣告時 `keepBreaks`；清單裡的相對網址用轉址後的 `response.url` 算（第 26 節） |
| `Dockerfile`、`Dockerfile.lite` | 多複製 `src/lib/tv-cast-hub.js`，少了網站起不來（第 26 節） |
| `src/middleware.ts` | matcher 排除 `offline`；`/api/auth/qr/` 除了 `confirm` 免登入；`isTVModePath` 的電視配對網址 |
| `src/app/api/auth/qr/confirm/route.ts`、`src/app/api/auth/qr/status/route.ts` | 掃碼登入的電視拿自己的一份登入，上游是整份手機的 cookie（電視登出會連手機一起登出）。電視的身分只能來自 `getAuthInfoFromCookie`，直接讀 cookie 可以塞假的站長身分；發之前先用 `verifyRefreshToken` 確認手機還沒被登出 |
| `src/app/admin/page.tsx`、`src/components/admin/` | 後台是一頁一個設定，清單只寫在 `src/components/admin/frame.tsx`；加設定要同時在 `src/components/admin/find-index.ts` 補一列，「找設定」才找得到 |
| `src/app/api/books/sources/route.ts` | 只回 `id`、`name`、`type`、`capabilities`，用挑的不用刪的；帳密、網址、抓取規則不送到瀏覽器（第 25 節） |
| `docker-compose.yml` | 保留 `moontv-shared`（MoonTV 建立、Suwayomi 以 external 加入）與 core 的 `networks`；聽配音的 `moontvplus-dub`、internal 網路 `moontv-dub`、core 的 `DUB_LISTENER_URL`（第 27 節） |
| `src/app/api/douban-comments/route.ts` | 整檔改寫：先讀 Kvrocks 落地，不足才爬；存儲不支援時 `passthrough` 直連 |
| `src/lib/douban-anti-crawler.ts` | 頂部豆瓣請求閘門（`throughGate`／`localResponse`／`markRateLimited`／`isDoubanBlocked`）；`fetchDoubanWithVerification` 薄包裝 + `fetchDoubanOnce`；每個 fetch 的 `AbortSignal.timeout` |
| `src/lib/redis-base.db.ts`、`src/lib/types.ts` | `dc:*` 短評落地方法與 `IStorage` 可選方法／`DoubanComment*` 型別 |
| `src/app/api/cron/[password]/route.ts` | `refreshRecordAndFavorites` 末尾的 `prewarmDoubanComments` |
| `src/app/api/douban-recommendations/route.ts` | `!response.ok` 時轉發 `Retry-After` |
| `jest.config.js` | `moduleNameMapper` 的 `^cheerio/slim$`、`^opencc-js/t2cn$`（jest 27 不認 exports 子路徑） |
| `src/app/manga/**`、`src/components/manga/**` | **整組保留本 fork 實作**。上游 v226 的「美化漫画展馆」改版與本 fork 漫畫客製大面積重疊，合併時漫畫檔一律取 ours；上游的頁碼跳轉／末頁指示由本 fork 閱讀器的 range 滑桿與 `isLastPageVisible` 涵蓋。上游 v226 加的 media 元件（電子書庫外殼）本 fork 沒有在用，整個資料夾已刪。上游 v227.1 的漫畫聚合搜索（同名合併、多源切換）沒有採用，本 fork 另有自己的同名合併（第 20 節），合併時刪掉 `src/components/manga/MangaSearchCard.tsx`、`MangaSearchScope.tsx`、`src/lib/manga-search.ts`、`src/app/api/manga/chapters/route.ts`；下次出現 modify/delete 衝突時照樣刪。那支 `chapters` 路由沒有 `getMangaViewer`／`adult`，留著會繞過第 19 節的成人源權限 |
| `src/app/manga/page.tsx` | 捲動只讀寫 `document.body.scrollTop`；瀏覽狀態在 layout effect cleanup 存；`appendUniqueMangas`；`pickDefaultMangaSourceId`；卡片 href 用 `buildMangaDetailHref`；榜單的本日／本週／本月（`findMangaHotWindows`／`matchMangaHotWindow`） |
| `src/app/manga/detail/page.tsx`、`src/app/manga/read/` | `orderMangaChapters`、章節分批與 `prefetch={false}`、`MangaChapterOrderToggle`；同目錄 `loading.tsx` 不可刪；閱讀器雙擊放大、第一頁問上一話、`startPage=last`、下一話遇到單行本先問（`getMangaVolumeSkipTarget`）；介紹頁讀到一半的那一話續讀、「接著讀」為主按鈕 |
| `src/app/manga/search/page.tsx`、`src/app/manga/shelf/page.tsx`、`src/app/manga/history/page.tsx` | 介紹頁連結一律 `buildMangaDetailHref`；搜尋頁同名合併與書架「換來源」（第 20 節） |
| `src/components/RouteScrollReset.tsx` | 上游 v226 把重設擴到 `/books`；本 fork 的 `/manga` 有 `MANGA_BROWSE_STATE_KEY` 時不重設（交給瀏覽狀態還原） |
| `src/lib/suwayomi.client.ts` | `chapterPagesCache`；`uploadDate` 轉數字；詳情 `sourceName` 退回伺服器來源名；列表與摘要查 `latestUploadedChapter { id pageCount }` 產生 `singleChapter`；`getSourceEgressForAdmin` |
| `src/components/ProxyImage.tsx` | `<img>` 的 `loading`／`decoding` 寫在 `{...props}` 與 `src` 前面（Safari 才會懶載入，見第 17 節） |
| `src/lib/db.client.ts` | 閱讀紀錄 POST 的 `keepalive`（第 13 節）；`handleDatabaseOperationFailure` 遇網路錯誤改顯示「网络连接中断，同步失败」（第 17 節） |
| `src/app/music/**`、`src/components/music/**`、`src/lib/music/**` | **整組保留本 fork 實作**（第 15、16 節）。上游的音樂頁本體 MusicClient 與它的樣式檔已刪，衝突時照樣刪；上游的新功能分別放進 `useMusicEngine.ts`（播放）、`src/lib/music/`（資料）與各頁。`src/app/api/music/` 照常合併 |
| `src/lib/d1.db.ts`、`src/lib/postgres.db.ts`、`migrations/006_manga.sql`、`migrations/postgres/006_manga.sql` | 漫畫書架 `update_time`／`favorite` 欄位（`d8def654`）。上游 v227 拿掉啟動時的 `ensureMangaShelfColumns`、改由 migration 補欄位，本 fork 的兩欄搬到 `migrations/015_custom_manga_shelf_columns.sql` 與 `migrations/postgres/015_custom_manga_shelf_columns.sql`（獨立成檔，上游之後的 015 檔名不同、不衝突） |
| 頂部安全區 `--safe-top`（`src/app/globals.css`） | 上游 v227 的寫法：只在 standalone 才留空。全站頂欄、漫畫與電子書都用 `var(--safe-top)`，新畫面不要直接寫 `env(safe-area-inset-top)`（一般瀏覽器會多一條空白）；播放頁全螢幕用自己的 `--pa-top` |
| `src/lib/suwayomi.client.ts`、`src/app/api/manga/**`、`src/app/api/cron/[password]/route.ts`、`src/app/api/notifications/route.ts`、`src/app/api/admin/user/route.ts`、`src/components/admin/users.tsx`、`src/app/layout.tsx`、使用者存儲（`types.ts`、`db.ts`、`user-cache.ts`、`redis-base.db.ts`、`d1.db.ts`、`postgres.db.ts`） | 成人內容權限與安全模式（第 19 節）：Suwayomi 每個對外方法都帶 `adult`，`assertSourceAllowed` 是唯一關卡；路由一律 `getMangaViewer`；使用者欄位 `mangaAdult`／`mangaSafeMode`；`setMangaAdult` 動作與「成人內容」開關；`RUNTIME_CONFIG` 的 `ADULT_VIEW` |
| `src/app/api/search/**`、`src/app/api/source-search/**`、`src/app/api/source-detail/route.ts`、`src/app/api/detail/route.ts`、`src/app/api/duanju/**`、`src/app/api/advanced-recommendation/videos/route.ts`、`src/lib/source-search-tvbox.server.ts`、`src/lib/yellow.ts`、`src/lib/config.ts`（`getAvailableApiSites`）、`src/lib/tvbox-bridge.server.ts`（`resolveTVBoxBridgeSites`）、`src/lib/downstream.ts` | 影片的成人內容看帳號，不看整站設定（第 19 節）。上游的 `DisableYellowFilter` 已拿掉：上游新程式若寫 `config.SiteConfig.DisableYellowFilter`＋`yellowWords`，改成 `isListed(type_name, await canSeeAdultVideo(username))`。`getDetailFromApi`（讀來源網頁的舊寫法，拿不到分類名）已刪，一律用 `getDetailFromApiV2` |

## 1. 全站繁體中文介面

簡體 → 台灣正體（OpenCC `cn→twp`，含台灣用語轉換）的全站即時轉換，
涵蓋動態內容（豆瓣資料、搜尋結果、伺服器訊息等）。新介面的字直接寫台灣繁體，選簡體時反過來把繁體轉成簡體。
語言的順序：使用者選過的 → 站長設的預設（`DefaultLanguage`）→ 瀏覽器語系（明確是簡體才用簡體，其他一律繁體）。

**新增檔案（零衝突風險）**
- `src/lib/opencc-client.ts` — 兩個方向共用的 OpenCC 轉換器（`getInterfaceConverter`），用到哪個方向才下載哪份詞典
- `src/components/TraditionalChineseProvider.tsx` — DOM 轉換核心（TreeWalker 初掃 + MutationObserver 持續轉換）、語系偵測、設定讀寫 helper

**修改的上游檔案**
- `src/app/layout.tsx` — import + `<TraditionalChineseProvider />` 掛載（2 行，位於 `<TokenRefreshManager />` 之後）

**必守**：`TraditionalChineseProvider` 的屬性轉換要記住自己寫入的值（`lastWrittenAttrs`），跟文字節點的 `lastWritten` 一樣。
OpenCC twp 不是冪等的（`算法`→`演算法`，再轉一次又多一個「演」），少了這道檢查，寫入觸發 observer 後會在 microtask 裡無限迴圈：
標題含「演算法」的漫畫卡片一出現，iPhone 上整頁變黑、點什麼都沒反應（`TraditionalChineseProvider.test.tsx` 守著）。
`opencc-client.ts` 的 `TRADITIONAL_FIXES` 另把三條會再包住原詞的台灣用語（演算法、虛擬機器、真實模式）收回，避免顯示成「演演算法」；
轉錯的詞也補在這裡，反方向補在 `SIMPLIFIED_FIXES`。不該轉的字（語言名稱、片名原文）加 `translate='no'`；輸入框的內容不轉。

## 2. 語系快速切換按鈕與設定開關

三個地方可以換，都呼叫 `src/components/TraditionalChineseProvider.tsx` 的 `setTraditionalChineseEnabled`：

- 電腦右上角：`src/components/PageLayout.tsx` 的 `TopButtons`，全站與後台共用
- 登入、註冊等進站頁：`src/app/login/frame.tsx`
- 設定 → 字和顏色（`/settings/look`）：`src/components/settings/LookRows.tsx` 的 `LanguageRow`，手機從這裡換

**必守**
- 只能經由 `setTraditionalChineseEnabled` 改：它會連動開啟「打繁體也找得到簡體片名」（`searchTraditionalToSimplified`），並發出 `interfaceTraditionalChineseChanged`
- 換語言是整頁重新整理：畫面上的字已經被改寫，沒有留原文可以換回去
- 設定的「恢復預設」不動介面語言

## 3. 三地片名別名搜尋

搜尋時透過豆瓣（`subject_suggest` 定位 → rexxar subject 詳情取「又名」）把
中港台不同譯名展開為多關鍵詞一併查詢資源站（如 刺激1995 ↔ 肖申克的救赎 ↔ 月黑高飞）。
解析失敗 4 秒降級、失敗負快取 5 分鐘、成功快取 24 小時；關鍵詞對單站串行查詢避免觸發 WAF。

**新增檔案**
- `src/lib/title-alias.ts` — 別名解析 + `searchFromApiWithQueries`（多關鍵詞去重合併；**不修改** `searchFromApi` 本身）

**修改的上游檔案**
- `src/app/api/search/route.ts` — `alias=1` 參數、`queriesPromise` 並行解析、回應加 `aliases` 欄位、改呼叫 `searchFromApiWithQueries`。v225 起 `privateOnly=1` 時強制跳過別名解析（別名只 fan-out 公開 CMS）。
- `src/app/api/search/ws/route.ts` — 同上 + SSE `aliases` 事件；完成事件必須走本地 `maybeEmitComplete()`（設 `streamClosed`），不可退回上游分散在各處的 maybeComplete。
- `src/components/SearchPageClient.tsx`（v226.1 前在 `src/app/search/page.tsx`）— 請求帶 `&alias=1`、`searchAliases` state/ref、
  `titleContainsQuery` 精確搜尋過濾接受別名命中、`SearchCachePayload` 加選用 `aliases` 欄位；
  片名／「找演員、導演」切換（`mode=person`）與 `privateOnly=1` 並存。只搜私人影庫時不送 alias。
  `/under`（特殊源入口）同樣有這個切換與 alias，請求另帶 `special=1`（`src/lib/special-source.client.ts`）、只搜特殊源；`src/app/search/page.test.tsx` 經 page 包裝測這個元件
- `src/components/settings/SearchSettings.tsx` — 「各地的片名一起找」開關（`crossRegionTitleSearch`）；一開始是開的，「恢復預設」也是回到開

## 4. 點選影片先開詳情

- `src/components/VideoCard.tsx` 的 `activate`：點卡片開 `DetailPanel`，要不要看由使用者在那裡決定。上游的卡片是點了直接播，合併時不可退回。
- 直接播的只有：接著看的橫卡（`horizontal`）、短劇、直播、貼網址播放。來源已經沒了的收藏改連到搜尋重新找（`src/app/mine/MineClient.tsx`）。
- 右鍵或長按開 `src/components/detail/CardMenu.tsx`；上游在卡片上加的小按鈕放進這個選單，不疊在海報上。
- 詳情的播放鈕要一直在，查不到資料時也一樣（`DetailPanel.test.tsx`）。
- 「換成正確的片」（`src/hooks/useTitleFix.ts`）：照片名找的卡片，換過之後播放和「看到哪裡」都認換過的那部（`fixedFilm`），收藏仍認原本那張卡。有來源、或好幾個來源合成一張的，播的還是原本那個檔案，只換海報和介紹。

## 5. Netflix / TMDB 熱門與官方 Top 10

- 新增：`src/app/api/netflix/top10/route.ts`、`src/lib/netflix-top10.ts`、`src/app/api/tmdb/hot/route.ts`
- `src/app/douban/page.tsx` 的 `KINDS`：電影、劇集各有 `netflix`、`tmdb` 分頁（`view=`），動漫是 `day`（單日）、`week`（時刻表）、`series`、`film`、`adult`（里番）；沒有 TMDB 金鑰時不顯示 `tmdb`
- 動漫的「里番」分頁：看得到成人內容、沒開安全模式的帳號才有（`SiteProvider` 的 `features.adult`），清單由 `GET /api/anime/adult` 給，伺服器會再認一次帳號。
  列的是一般來源的「里番动漫」分類（`src/lib/adult-shelf.ts` 的 `listAdultShelf`），好幾個來源都有就用片子最新的那個；點了直接播那個來源的片。
  整份清單抓回來記一小時，篩選（類型、年代、集數）和排序（最近更新、點閱數、年份）都在伺服器做：來源自己不能照點閱數排，分類也幾乎都只寫「动画」，類型是看片名有沒有那些詞（`filters.tsx` 的 `ADULT`）。來源的評分是系統亂填的，不能用
- Netflix 官方週榜（`src/lib/netflix.client.ts` 的 `fetchNetflixTop10`）的卡片走 TMDB 路徑、帶名次 `rank`；榜單還在準備（`pending`）時自動再問，不當成失敗
- 時刻表：`src/components/film/AnimeWeek.tsx`、`src/lib/anilist-schedule.client.ts`、`src/lib/anime-schedule-source.ts`
  - AniList 只有日文名。先對 Bangumi 本季番組表，對不到的才問 `POST /api/bangumi/names`（`src/lib/bangumi-names.server.ts`），只問正在看的那一天，結果只放記憶體。
    要同一年、名字整個一樣、只有一部才給編號（會拿去開介紹和認收藏）；只差副標的、只有別季對得上的，只借中文名（別季補「第 N 季」），不給編號
  - 時間由上往下排，排完一欄才換下一欄（CSS `columns`）；橫著排時直著看也由早到晚，會漏看旁邊那幾欄
  - 成人動畫（AniList `isAdult`）看帳號（第 19 節）：找來源時會濾掉的人，時刻表就不列
  - 寫「已播出／還沒播」，不寫「已更新」：時間是電視台的，不代表來源有了
- 找來源認片名（`src/lib/film-title-match.ts`）：一模一樣的優先（中文名後面多寫原文的也算），一個都沒有才認季數寫法（第7季＝第七季、Part 2＝第2部分），
  再沒有才認「第一季」有寫沒寫的，這種要兩邊都寫明同一年。片名後面只寫一個 2 的不當第二季。譯名不同的不自動播，放在「名字很像，是這部嗎？」讓人選。
  搜尋結果裡沒有對得上的不算找過，按「重新整理」要真的重找。電視版（`src/lib/tv-search.ts`）的配對是另一套，只共用季數寫法
- 每個來源都問過還是沒有同名的，才換別的譯名再找一次（`src/lib/search-again.ts`，播放頁和電視版共用，最多多等 12 秒）：先拿 `GET /api/search/names`
  （`title-alias.ts` 的 `findOtherNames`，Bangumi＋豆瓣；看得到成人內容的帳號在兩站都沒命中時，才補查 TMDB `include_adult=true` 且只認 `adult=true` 同年份唯一條目，不影響一般影片）給的名字對第一次的結果，伺服器搜尋時會順便問別名，多半已經在裡面；
  沒有才問片名裡最好認的那一段，再一個一個問那些名字，找到就停。開始播之後用來源寫的那個名字在背景再問一次，把其他來源補齊（`more`）。
  找到的會直接播，所以資料站上的名字要整個一樣、同一年、只有一部，太短的別名不用；這支不能和搜尋頁寬鬆的 `resolveTitleAliases` 合併。指定了來源的不跑
- 成人動畫的譯名每家不同，用名字常搜不到：TMDB 寫明是成人片的，同一支接口會直接翻來源的「里番动漫」分類比用字（`src/lib/adult-shelf.ts`），同一年、六成以上的字一樣、只有一部才算，放在 `films` 直接播。
  一般片不能走這條（會配到成人片）；特殊來源照舊不混進來；只翻最新 100 部
- 「名字很像」（`closeness`）：同一年、片名夠像或整個包在裡面的；來源把整部放在同一筆的（年份較早、超過 26 集、要找的只多寫第幾季或哪一篇）也列，圖上寫「整套 N 集」，點了開集數最多的那個來源
- `src/lib/tmdb.client.ts` — 保留 `getTMDBHotList` / `fetchTMDBHot`，接受上游 `safeFetch` 與可設定圖片域名

## 6. 播放器客製

### iOS PWA 控制列與 PiP fallback

- 功能 commit：`3b8509cc Improve iOS PWA player controls`
- PWA 全螢幕（`e92d8972`）：自訂全螢幕鈕在 PWA 一律 `artPlayerRef.current.fullscreenWeb = true`，靠 ArtPlayer `autoOrientation` 直向自動轉橫，並經 `hideNavigation={isWebFullscreen}` 收起頂欄與底部導覽。
  上游 v227（`9775637b`）把這裡改成在播放器容器加 `.ios-pwa-immersive`，合併時**不採用**：它不轉屏，而且 `hideNavigation` 只跟 `fullscreenWeb` 連動，
  直向時手機頂欄與底部導覽蓋在播放器上、全螢幕鈕被擋（2026-10-31 iPhone 13 模擬實測）。上游的 `isImmersiveFullscreen` 等 helper 與 `.ios-pwa-immersive` 樣式原樣留著不用，下次合併少一處衝突
- `hideNavigation` 只藏外框（`PageLayout` 的 `ui-full`），不能把內容拆掉重畫，播放器會斷；網頁全螢幕時 `useLayer(isWebFullscreen, …)` 讓返回鍵先退出全螢幕
- Safari 網頁模式可 PiP；iOS 加到主畫面的 PWA 不支援 programmatic PiP，按子母畫面改開「子母畫面要用 Safari 開」面板（用 Safari 打開、分享、複製網址）
- PWA／mobile 控制列 safe-area，避免右下角全螢幕鈕被圓角擋住

- `src/lib/server/vod-proxy-fetch.ts`、`src/app/api/proxy/vod/{m3u8,segment,key}/route.ts`：由伺服器抓 `https://` 碰到連線重設／TLS 錯誤／逾時時，自動退回同主機 `http://` 重試（重試前再過一次 SSRF 檢查），並優先從 `x-forwarded-proto`／`x-forwarded-host` 組合改寫後的代理網址；原本 HTTPS 正常的來源不受影響
- **瀏覽器直接抓不到影片時，播放頁自動改由伺服器轉播**（`play/page.tsx` 的 `relayVideo`，2026-12-28）：有些影片主機會挑連線的地方，在日本連不上、台灣的伺服器抓得到。
  這三支路由因此**不看來源有沒有開「代理模式」**（上游會擋，合併時別加回來），登入與 SSRF 檢查照舊；開著代理模式的來源一樣一開始就走伺服器。
  伺服器也抓不到時顯示直接抓那次的說明。短劇（`EpisodeSlide` 的 `proxyUrl`）和電視版網頁（`tv/play/page.tsx` 的 `relayRef`）也有；測速沒有，測的是直接連線

**檔案（衝突時優先留本地，再整合上游）**
- `src/lib/ios-pwa.ts`
- `src/components/PwaSafariPrompt.tsx`
- `src/app/play/page.tsx` — `disablePictureInPicture: !supportsProgrammaticPiP`、`<PwaSafariPrompt />`
- `src/app/web-live/page.tsx`、`src/app/live/shared.tsx`
- `src/app/globals.css`

**同步後必查**
- `/play` Safari 網頁模式 PiP 可用
- `/play` iOS PWA 不顯示會報錯的 PiP 鈕，有 Safari fallback
- `/web-live` 同樣套用 PWA fallback
- 手機 PWA 右下角全螢幕鈕可點；按下後直向自動轉橫、頂欄與底部導覽收起，再按一次能退出

### 網路直播的嗶哩嗶哩
`src/app/api/web-live/proxy/[filename]/route.ts` 認播放清單時不分大小寫，也看去掉參數的網址（2026-12-31）。
上游只認 `x-mpegURL`，嗶哩嗶哩的海外主機回小寫的 `x-mpegurl`，片段位址沒補成完整網址就播不出來。
實測 `live.bilibili.com/1231`：修正後 720p 連續播 22 秒，沒有掉格。測試：同資料夾的 `route.test.ts`

**貼網址播放認得嗶哩嗶哩直播間**（`src/lib/direct-play.ts`）：帶去 `/web-live?platform=bilibili&roomId=…`，後台要先打開網路直播。
直播頁因此用 `rooms.tsx` 的 `findRoom` 找房間，後台清單裡沒有的也能看；觀影室成員改照「平台＋房間號」跟房主，不看清單的 key。

直播轉播那一支（`web-live/proxy`）也擋內網網址，上游沒有擋，合併時別拿掉（見第 25 節「替人抓外面的網址要走 `fetchPublic`」）。
共用的 `src/lib/server/ssrf.ts` 補了上游漏掉的三種：Tailscale 的 `100.64.0.0/10`、`[::ffff:127.0.0.1]` 這種 IPv6 寫法、網域同時登記公開和內網位址（原本只看第一筆）。測試：`src/lib/server/ssrf.test.ts`

### 廣告誤跳集

- `src/lib/playback-auto-next.ts`；短劇例外：網址 `duanju=1`（舊連結）或 `isDuanjuTypeName(detail.type_name || detail.class)`（與播放記錄 `is_duanju` 同一套判斷）。
  上游 v227 起卡片不再帶 `duanju=1`，短劇預設走 `/duanju/play`；只有關掉直式播放（`disableDuanjuVertical`）、在觀影室（`playHref` 的 `inRoom`）或在短劇播放頁改用一般播放才回 `/play`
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

- 新增：`src/app/manga/loading.tsx`、`src/app/manga/detail/loading.tsx`、`src/app/manga/read/loading.tsx`、`src/components/manga/MangaChapterOrderToggle.tsx`、`src/hooks/useOverlayFocus.ts`
- 修改上游：`src/app/manga/{page,detail/page,read/page,search/page,shelf/page}.tsx`、`src/lib/suwayomi.client.ts`；
  本 fork 檔案：`src/lib/{manga-reader,manga-browse-state,manga-source-groups}.ts`、`src/components/manga/{MangaSourcePicker,MangaSourceMultiPicker,MangaFilterSheet,MangaChapterList}.tsx`
- 外框：推薦、書架、紀錄、搜尋共用 `src/components/manga/MangaFrame.tsx`；介紹頁是 `MangaDetailFrame.tsx`，路由 loading 與頁面抓資料時用同一個 `MangaDetailSkeleton`，兩段之間不會換骨架而閃一下
- 必守（合併上游或重寫時不可退回）：
  - 捲動容器是 `body`，存／還原只讀寫 `document.body.scrollTop`。對根捲動寫非 0（`window.scrollTo(0, y)`、`documentElement.scrollTop = y`）在 iOS 27 PWA 會把到不了的位置交給原生捲動層，整頁能捲卻點不動
  - 漫畫連結一律用 `URLSearchParams` 組（`buildMangaDetailHref`／`buildMangaReadHref`）。Next 14.2 預取時 `searchParams.delete('_rsc')` 會把查詢字串重新序列化（空白 → `+`、括號 → `%28`），`encodeURIComponent` 拼的網址與點擊時的快取 key 對不上：預取全部白做、點下去要等伺服器完整回應、loading 也出不來
  - loading boundary 要放在被導覽到的那一段（`detail/`、`read/`）；只放 `app/manga/loading.tsx` 對 `/manga` → `/manga/detail` 不起作用
  - 章節順序走 `orderMangaChapters`：Suwayomi 回的清單即來源順序（舊到新）。有話數的章節逆向不超過一成就照它，特別篇（`chapterNumber -1`）與名稱尾數被誤判的話數都留在原位；真的亂序才退回話數 → `uploadDate` → id
  - 章節清單（`MangaChapterList`，介紹頁與閱讀器共用）每批 120 話、連結 `prefetch={false}`；閱讀器的章節面板只畫目前這話附近的 120 話；每一列在 `src/styles/ui/manga.css` 設 `content-visibility: auto`
  - `getChapterPages` 的 `chapterPagesCache`：30 分鐘、64 筆、併發合併、空清單不快取、命中仍跑 `assertSourceAllowed`
  - 推薦頁：分頁用 `appendUniqueMangas` 去重（整頁重複就停止翻頁）；沒帶來源時 `pickDefaultMangaSourceId`（最近選過 → 熱門測試正常的一般源 → 混合源）；離開列表在 layout effect cleanup 存瀏覽狀態，還原捲動要等分類載入完成
  - `useOverlayFocus(..., { modal: true })` 只給蓋住整個畫面、portal 到 body 的層（`Sheet`、`Dialog`、`MangaZoomViewer`）；背景會變成 inert，按不到
- 介面：章節預設最早在前（`moontv_manga_chapter_order`）；hover 樣式一律寫在 `@media (hover: hover)` 裡，觸控裝置點過不會卡在 hover 的樣子
- 載入進度：`MangaLoadingStatus`（跑動進度條＋已等待秒數，8 秒後註明來源慢）用在介紹頁骨架與開章節的等待畫面（`src/app/manga/read/MangaReadStates.tsx` 的 `MangaReadWait`，路由 loading 與閱讀器共用）；
  同一標籤交接時沿用起點，秒數不歸零。閱讀器每頁用 `MangaPageImage`，圖片載好前顯示「第 N 頁載入中」（只在目前頁附近轉圈）
- 換來源的面板打開時，焦點在「關閉」、不進搜尋框：手機會跳鍵盤擋住清單
- 單本頁數：只有一話的作品標「單本　N 頁」。頁數要 Suwayomi 抓過一次頁面清單才有，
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
  `src/lib/suwayomi.client.ts`（`getSourceEgressForAdmin`）；本 fork 檔案：`src/app/api/admin/manga-sources/route.ts`（GET 附 `egress`）、`src/components/manga/MangaSourceManagerPanel.tsx`（`routeText`）
- 資料來源：主機上的 Suwayomi 分流（`~/github/Suwayomi-Server-docker/egress/warp_route.py`，systemd `suwayomi-warp-route.timer`）每次更新路由後，
  把每個來源的出口寫進 Suwayomi source meta `moontv.egress`（JSON：`route`、`hosts[{host, route, directMs, warpMs}]`、`warpDown`、`updatedAt`）。MoonTVPlus 只讀不寫
- 統計範圍是來源 `homeUrl` 的主站網域（含子網域）。圖片放在其他網域的 CDN 從分流只看得到主機、對應不到來源，不列入
- 在後台的「管理漫畫來源」（`/admin?s=manga&p=sources`）顯示「WARP」「直連」「混合（N 個主機）」，WARP 不通時顯示「直連（WARP 不通）」；按下去開面板，列出每個主機走哪條線路
- 只給管理員：出口主機屬於基礎設施資訊，一般使用者的 `/api/manga/sources` 不帶這個欄位。讀 meta 失敗時清單照常顯示、只寫「沒有資料」
- `src/app/api/manga/sources/route.ts` 依 cookie `role`（owner／admin）才讀 `getSourceEgressForAdmin`，回應的 `egress` 只含已套允許清單的來源，一般使用者不呼叫也不帶欄位。現在的推薦頁不顯示線路，這個欄位前端沒有用到

## 12. 漫畫近期熱門（本日／本週／本月）

- 新增：`src/lib/manga-hot-window.ts`（`findMangaHotWindows`、`matchMangaHotWindow`）、`src/lib/manga-hot-window.test.ts`；修改：`src/app/manga/page.tsx`（榜單分頁在「熱門」「最新」之間插入可用的時間窗）
- Suwayomi 沒有近期熱門，改從各來源自帶的 select／sort／group_select 推：選項名稱像「日排行／本週／今天／過去 24 小時」的就是時間窗，依 filter 順序取第一個命中的控制項
- 選項本身沒有熱門字眼、且整個下拉只有時間（禁漫天堂「今天／这周／本月」）時，再配同群組（找不到就其他下拉）第一個熱門類選項（排行、熱門、人氣、點擊、瀏覽…）；「三日內／七日內」這類更新時間篩選不算
- 目前有時間窗的來源：漫画柜、MyComic、禁漫天堂、哔咔漫画、Hanime1.me、Komiic、瓜子漫画、再漫画、嗶哩漫畫
- 時間窗只存在 `filterSelections`（走 SEARCH）：跟著既有瀏覽狀態還原，不進網址；filter 恰好等於某個時間窗時亮那個分頁，另外選了條件就列成可以拿掉的標籤

## 13. 漫畫閱讀器：雙擊放大、第一頁問上一話、即時進度

- 新增：`src/components/manga/MangaZoomViewer.tsx`；修改：`src/app/manga/read/page.tsx`、`src/app/manga/detail/page.tsx`、`src/app/manga/history/page.tsx`、
  `src/lib/manga-reader.ts`（`getPreviousMangaChapter`、`isMangaChapterInProgress`、`isMangaDoubleTap`、`getMangaZoomLayout`；`buildMangaReadHref` 的 `startAt: 'first' | 'last' | 'resume'`）、`src/lib/db.client.ts`（閱讀紀錄 POST 加 `keepalive`）
- 雙擊放大：圖上單擊（左右翻頁、中間開選單）要等 300ms 雙擊時間窗才生效；雙擊在全螢幕捲動層放大 2.5 倍，點到的位置留在手指下，用原生捲動拖曳；再雙擊、「縮回原本大小」、Esc 或返回鍵縮回原位。
  不在原頁面 transform —— 直式的捲動容器是 body（見第 9 節的 iOS 根捲動問題），頁碼追蹤也不受影響。
  閱讀區與每張圖都要 `touch-action: manipulation`：關掉瀏覽器自己的雙擊縮放，而 touch-action 只算到最近的捲動容器（每頁外框、水平容器）
- 第一頁再往前：直式捲在最上面、其他模式在第一頁時，按上一頁／←／PageUp，或直式往下拉、水平往右滑超過 72px，就問要不要回上一話。
  面板是 `src/app/manga/read/MangaReaderSheets.tsx` 的 `MangaPreviousSheet`：「回 X 最後一頁」帶 `startPage=last` 接著往回看，另有「從頭讀 X」；確定是第一話就不問
- 即時進度：翻頁後 2 秒內寫入閱讀紀錄（原本 10 秒），切背景／離開時照舊立刻寫，POST 用 `keepalive` 讓 iOS 凍結頁面時也送得出去。
  介紹頁有紀錄時「接著讀」是主按鈕，「從頭讀」在「更多」裡；章節列表中讀到一半（還沒到最後一頁）的那一話點下去續讀，其他話與讀完的照舊從第 1 頁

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

## 15. 音樂播放器：結構與必守（2026-12-25 重做）

- 播放器掛在整個網站的最外層（`src/components/music/MusicHost.tsx`，在 `src/app/layout.tsx`），換頁不會停。進音樂頁、或上次有歌沒關掉（`musicDock`）才載入；電視版不主動載入
- 結構：
  - `src/components/music/player/MusicPlayer.tsx`：全站唯一的 `<audio>`，不能搬進頁面，否則換頁就斷
  - `useMusicEngine.ts`：聲音、播放清單、進度、歌詞都在這裡，畫面只讀它；`useSound.ts` 是等化器與環境音；`logic.ts` 是可測的純邏輯（`logic.test.ts`）
  - 畫面：小播放列 `MusicDock.tsx`、播放頁 `MusicNow.tsx`、播放清單 `MusicQueue.tsx`、設定與選單 `panels.tsx`、音效 `SoundPanel.tsx`
  - 頁面在 `src/app/music/`，外框是 `src/components/music/MusicPage.tsx`；原本的抽屜與常駐側欄已經拿掉，導覽跟著全站
- 頁面要播歌只呼叫 `src/lib/music/actions.ts`（`playMusicSong`、`playMusicList`、`playMusicLater`、`openMusicPlayer`…），要知道現在在播什麼用 `src/lib/music/now-playing.ts` 的 `useMusic`；不要自己建 `<audio>`
- 按下去的當下就要呼叫播放，不能等網路回來才叫：手機瀏覽器會擋。還原上一首時不取音檔（`park`），所以打開頁面不出聲、來源失效也不會跳錯誤
- 播放失敗一定提示：小播放列寫「播不出來，按這裡看怎麼辦」，播放頁給「播下一首」與「再試一次」；打開頁面還原上一首不算。
  Chrome 觸發 audio `error` 前已把 `paused` 設回 true，不能用 `audio.paused` 判斷意圖，看引擎自己記的 `livePlaying`。`play()` 被拒絕時只處理 `NotAllowedError`（回到播放鈕），取不到音檔的由 `onError` 處理，兩邊都處理會提示兩次
- 換音質拿不到就自動換回原本那種並提示，不把正在聽的歌弄停
- 一次只有一個聲音：影片、聽書開始播時音樂要讓開（`src/lib/media-focus.ts`，加上監聽全頁 `<audio>`／`<video>` 的播放事件）；靜音的預覽不算
- 覆蓋層的焦點與背景 `inert` 都在 `src/hooks/useOverlayFocus.ts` 同一個清理裡，先拿掉 `inert` 再還焦點。順序反過來、或拆成兩個 effect，焦點會還到還不能按的按鈕上，等於不見
- 小播放列的高度由 `MusicDock.tsx` 量好寫進 `--dock-h`，貼在畫面底部的東西都要讓出來（第 25 節）
- 減少動態效果：`src/styles/ui/music.css` 停掉唱片旋轉，歌詞自動捲動改成瞬間（`controls.tsx` 的 `Lyrics`）；其他動畫只寫在 `prefers-reduced-motion: no-preference` 裡
- 提示（`src/components/ui/overlay.tsx` 的 `toast`，全站共用）：錯誤用 `role='alert'`、**不自動消失**，留到使用者關閉；其他用 `role='status'`，幾秒後消失；有「復原」的留到換頁。提示在面板打開時也要按得到（`data-toast` 不設 `inert`）

## 16. 音樂：排行榜配色、Media Session、CarPlay

- 排行榜封面：`src/components/music/Sleeve.tsx` 的 `ChartSleeve`，6 色依名次輪替（`src/styles/ui/music.css` 的 `.ui-mu-o0`～`.ui-mu-o5`，數量是 `src/lib/music/browse.ts` 的 `TONES`），不跟著網站配色變。
  榜名用白字，對六個底色都在 6.4:1 以上（照色碼算）；換色時要重算
- Media Session（`useMusicEngine.ts`）：鎖定畫面、耳機線控、CarPlay「正在播放」顯示歌名、歌手、專輯、封面，上一首／下一首可切歌。
  輪到音樂出聲時才註冊處理器，經 ref（`latest`）取最新函式；瀏覽器沒有的鍵會丟錯，每個都要包 try／catch；來電、拔耳機造成的暫停由 audio 的事件同步回畫面。
  關掉小播放列或被別的聲音搶走時清掉，鎖定畫面才不會留著舊歌名。**規格沒有歌詞欄位**，鎖定畫面與車機不會顯示歌詞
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

- 修改上游：`src/components/ProxyImage.tsx`（`<img>` 的 `loading`、`decoding` 寫在 `{...props}` 與 `src` 前面）、`src/app/manga/read/MangaReadStates.tsx`（`MangaReadFail`：頁面清單失敗時說原因、「再試一次」，下面列其他也有這一部的來源）、
  `src/lib/db.client.ts`（`handleDatabaseOperationFailure` 遇網路錯誤顯示「网络连接中断，同步失败」）；新增 `src/components/ProxyImage.test.tsx`
- 起因：包子漫畫把單行本夾在話中間（轉生成蜘蛛又怎樣！第76話 → 第11卷 174 頁 → 第77話）。WebKit 在寫入 `src` 的當下就決定要不要延後載入，React 18 依 props 順序寫屬性，
  `loading` 排在 `src` 後面時 iPhone 上所有 `loading="lazy"` 都無效：一進單行本就同時發出 174 張圖片請求（Suwayomi 第一次抓每秒約 2 張），
  換下一話的頁面清單與存進度請求卡了約 2 分鐘，最後顯示 Safari 原文 `Load failed` 與「資料庫操作失敗」
- 必守：`ProxyImage` 的 `loading` 要是 `<img>` 第一個寫入的屬性；`ProxyImage.test.tsx` 擋這個退回
- 副作用：全站 `ProxyImage` 在 iPhone 上也變成真正的懶載入，畫面外（含水平捲動列）的封面捲到才抓
- 實測（2026-10-11，Playwright WebKit 26.0、iPhone 13 模擬、水平模式、正式資料）：進第11卷 8 秒內，舊版請求 174/174 張圖（2.6 秒內全發），修正版 6 張（第 1–6 頁）；
  修正版從章節列表換第77話，頁面清單 0.3 秒、第一張圖 0.5 秒回來；頁面清單請求被中斷時顯示「网络连接中断，没能取得本话页面」與「重试」，恢復後按重試 0.6 秒出圖（現在的字是「網路斷了，圖沒有載下來。」與「再試一次」）
- 測試注意：WebKit 的 `keepalive` fetch（閱讀紀錄 POST 都帶）與 `sendBeacon` 不經過 Playwright `route`，攔截擋不住寫入。
  用正式 kvrocks 跑會改到站長的 `u:<帳號>:manga:history` 與 `activity_log:<帳號>`（Kvrocks WAL `db/*.log` 留有最近寫入的原值可還原）。
  改用拋棄式 kvrocks：`docker run -d --name kvrocks-e2e --network moontvplus_default -p 127.0.0.1:6667:6666 apache/kvrocks:latest`，
  只複製 `admin:config`（`redis-cli -p 6666 --raw GET admin:config | head -c -1 | redis-cli -p 6667 -x SET admin:config`），
  e2e 容器帶 `-e KVROCKS_URL=redis://kvrocks-e2e:6666`，並 `docker network connect moontv-shared` 才連得到 Suwayomi

## 18. 下一話遇到夾在話中間的單行本先問（2026-10-11）

- 本 fork 檔案：`src/lib/manga-reader.ts`（`isMangaVolumeChapter`、`getMangaVolumeSkipTarget`，測試在 `manga-reader.test.ts`）；修改：`src/app/manga/read/page.tsx`（`goNextChapter`）、`src/app/manga/read/MangaReaderSheets.tsx`（`MangaVolumeSheet`）
- 單行本判斷看名稱：「第11卷」「第 3 冊」「Vol.2」「单行本」；名稱同時寫了話數（「第11卷 第77話」「Vol.3 Ch.20」）是一般章節
- 只在「正在看話、下一個是單行本、後面還有話」時問：按下一話改開「下一個是單行本」面板，選「跳過，讀第 N 話」（主按鈕，跳過連續的單行本）、「看單行本」或「留在這一話」，Suwayomi 知道頁數時顯示「共 N 頁」。
  正在看單行本時照舊直接進下一個（連著看單行本不必每卷被問）；章節列表點選不問
- 實測（2026-10-11，WebKit 26.0、iPhone 13 模擬、水平模式、拋棄式 kvrocks）：第76話章末按「下一话：第11卷」跳出「第11卷（共 174 页）是单行本」，Esc 可關；選跳到第77話後第11卷的圖片請求 0 張；
  第11卷章末直接進第77話、第75話直接進第76話，都不問

## 19. 成人內容權限與安全模式（漫畫 2026-10-31、影片 2026-12-26）

- 新增：`src/components/manga/MangaSafeMode.tsx`、`src/app/api/user/safe-mode/route.ts`、`src/lib/safe-mode.client.ts`、`src/lib/permissions.test.ts`、`migrations/{016_manga_adult,017_adult_videos}.sql`、`migrations/postgres/{016_manga_adult,017_adult_videos}.sql`；
  修改：`src/lib/manga.types.ts`（`MangaAdultView`、`isAdultSourceName`、`isAdultMangaSource`）、`src/lib/suwayomi-errors.ts`（`MangaSafeModeError`）、`src/lib/permissions.ts`（`getMangaAdultView`）、
  `src/lib/suwayomi.client.ts`（`adult` 參數、`getAdultSourceIds`）、`src/app/api/manga/_utils.ts`（`getMangaViewer`、`hideAdultRecords`、`rejectAdultRecord`）與其他漫畫路由、排程、通知、
  `src/app/api/admin/user/route.ts`、`src/components/admin/users.tsx`、`src/app/layout.tsx`、`src/app/manga/layout.tsx`、`src/lib/db.client.ts`、`src/lib/manga-source-groups.ts`、`src/components/manga/MangaSourceManagerPanel.tsx`、`src/components/account/SafeModeRow.tsx`、
  `src/app/manga/{detail,read,shelf,history,search}/page.tsx`、使用者存儲（見上方衝突熱檔表）
- 成人源：Suwayomi 標 NSFW，或名稱含 23 個關鍵字之一（`ADULT_SOURCE_MARKERS`：禁漫、紳士、哔咔、wnacg…）。後台來源清單的「成人」標示與分類用同一個 `isAdultMangaSource`
- 誰看得到：預設看不到；站長（`USERNAME`）永遠看得到；其他人（含管理員）要在後台使用者的「成人內容」開關逐一開放（`setMangaAdult`，管理員改其他管理員要站長）。
  漫畫和影片同一個開關，欄位沿用 `mangaAdult`／`mangaSafeMode`，沒有改名
- 檢視狀態 `getMangaAdultView`：`none`（沒開放、被封禁、讀不到使用者資料）、`shown`、`hidden`（已開放且開著安全模式）。
  localstorage 模式漫畫一律 `shown`、影片看環境變數 `NEXT_PUBLIC_DISABLE_YELLOW_FILTER`，沒有安全模式：畫面上不給開關（`src/app/manga/layout.tsx` 傳 `none`），`PUT /api/user/safe-mode` 回 400
- 伺服器端把關：沒開放的人拿到一般的「所选来源不可用或已被管理员停用」（403），看不出是成人源；安全模式拿到 403 `code: 'safe_mode'`，
  介紹頁／閱讀器顯示「這部漫畫在安全模式下不顯示」（`MANGA_SAFE_MODE_MESSAGE`）與「關閉安全模式」。來源清單、推薦、篩選、搜尋、詳情、章節、圖片代理、章節摘要全部經過 `assertSourceAllowed`
- 書架、歷史、漫畫更新通知在讀取時略過成人源（`hideAdultRecords` 對照 `getAdultSourceIds`，清單含被全站停用的源），資料不刪，開放或關掉安全模式後原樣回來；
  寫入成人源回 403。成人源 id 從沒取到過時書架／歷史回 503、通知藏起全部漫畫更新（寧可讀不到也不露出）
- 排程：沒開放或開著安全模式的人，成人源的書架項目和成人影片的收藏整個略過，不抓詳情、不發通知、不寄信。查更新時看到成人分類、紀錄或收藏卻沒有標記的，順便補上 `is_adult`
- 影片：分類名對上 `yellow.ts` 的字就算成人（`isAdultType`）；「电影解说」也在那份字裡，但它只是雜項，誰都不列（`isListed`）、不算成人。
  搜尋、按來源逛片、短劇的分類和清單、進階推薦、TMDB 搜尋與詳情（`include_adult` 與 `adult` 標記）照帳號濾掉（`canSeeAdultVideo`），回應一律 `private, no-store`；首頁短劇推薦是大家共用的快取，成人內容一律不放。
  看不到的人拿著連結打開詳情回 403 `code: 'adult'`（`rejectAdultVideo`）。
  播放紀錄和收藏存一個可省略的 `is_adult`，讀清單時略過（`hideAdultVideos`）、不刪資料；瀏覽器裡的搜尋暫存用 `searchCacheKey`，換帳號或切換安全模式後不會讀到舊的
- 特殊來源（`SpecialSourceApis`，`/sp` 打開、`/under` 搜尋）整站都是成人片，分類名多半不在那份字裡，所以看來源、不看分類：
  看不到成人內容的帳號拿不到這些來源（`getAvailableApiSites`、`resolveTVBoxBridgeSites` 帶 `specialOnly` 時回空的），`/sp`、`/under` 和帶 `special=1` 的頁面回 404（`special-source.server.ts`），
  它們的紀錄、收藏、更新通知也一起藏。每台裝置自己的開關照舊，兩個都要開。localstorage 模式沒有帳號，只看裝置開關
- 影片的已知限制：`is_adult` 是 2026-12-26 才開始記的，更早的紀錄和收藏要等排程查過一次更新才藏得起來；來源沒有寫分類名就認不出來；觀影室清單會寫出片名；已經下載到裝置的不藏；
  TVBox 訂閱和 `cms-proxy` 照自己的 `yellowFilter`，不看帳號
- 安全模式：開關在書架與紀錄頁標題右邊（`MangaSafeModeButton`）、推薦頁的來源面板、首頁最上面和帳號頁（`SafeModeRow.tsx`，狀態由根版面放進 `SiteProvider` 的 `safeMode`，第一次畫就是對的）。開是按一下就生效，先在 `<html>` 標 `mgHide` 把內容藏起來、不等伺服器；關要先問一次。記在帳號（`mangaSafeMode`），所有裝置與排程一起生效；
  切換後清掉 `MANGA_BROWSE_STATE_KEY`、`MANGA_SEARCH_STATE_KEY` 並整頁重載
- 必守：檢視狀態由 `src/app/manga/layout.tsx`（server component）算好，經 `MangaAdultViewProvider` 傳下去（`useMangaAdultView`），首屏就定、不閃也不跳動。
  改回掛載後才讀的話，安全模式下網址裡的書名會先顯示在畫面上。介紹頁的標題固定寫「漫畫介紹」，閱讀器在安全模式下不寫書名，也是同一個理由。前端的書架與閱讀紀錄快取帶 `view`，狀態不同視為未命中
- 部署：D1／Postgres 要先跑 migration 016（`manga_adult`、`manga_safe_mode`），沒跑的話 `getUserListV2` 失敗、用戶列表變空；017（`is_adult`）沒跑的話播放紀錄和收藏存不進去
- 已知限制：同一部還沒快取的成人漫畫，`none` 與 `shown` 的人幾乎同時打開詳情或同一話時，共用的那一發依先到的人驗權，`shown` 的人可能拿到一次 403，重試即可
- 實測（2026-10-31，拋棄式 kvrocks＋正式 Suwayomi 的 50 個 zh 源：一般 20、混合 14、成人 16）：站長與已開放者看到 50 個源，未開放的使用者與管理員 34 個；
  開安全模式後 34 個，成人源的篩選、詳情、章節、圖片、章節摘要回 `safe_mode`，書架／歷史／通知只剩一般源，未讀數跟著減；排程只替站長產生成人漫畫更新通知，安全模式帳號的書架項目沒被處理；
  頁面上盾牌首屏 HTML 就帶 `aria-pressed`，320px 寬只剩圖示、不溢出（頂欄盾牌已由上面列的開關取代）

## 20. 漫畫搜尋同名合併、書架看各來源話數（2026-12-25）

- 新增：`src/lib/manga-title-key.ts`、`src/components/manga/MangaVersionSheet.tsx`、`src/app/api/manga/versions/route.ts`；
  修改：`src/app/manga/{search,shelf}/page.tsx`、`src/lib/manga-search-view.ts`（`groupResultsByTitle`、`sortMangaWorks`）、`src/lib/suwayomi.client.ts`（`findSameTitleManga`、`toMangaSearchItem`）、
  `src/components/manga/MangaSwapSheet.tsx`（書架、紀錄、介紹頁共用的「換來源」）、`src/lib/manga-reader.ts`（`buildMangaAlternateSearchHref` 帶 `view=all`）、`src/lib/danmaku/traditional-to-simplified.ts`（改載 `opencc-js/t2cn`，字典相同、小很多）、`mocks/suwayomi/catalog.mjs`
- 搜尋頁三選一：「同名合併／依來源／全部列出」，預設同名合併，記在 `mangaSearchView`。從「重新找全部來源」（`view=all`）進來時這一次固定全部列出，不改寫記住的排法
- 搜尋頁同名的定義是 `mangaTitleKey`（書架找其他來源較寬，見第 22 節）：不分簡繁、全半形、大小寫、空白與標點；卷數、季數、副標題、譯名不同不併；作者不同仍併，清單列出作者供分辨
- 卡片用書架裡的版本，沒有就用最先回應的；畫到畫面上之後整次搜尋不換（`leadKeysRef`），被來源篩選排除時才暫用剩下的第一個。相關度同分照到達順序，不用話數決勝，否則話數補到時卡片會換位置
- 卡片下面的「N 個來源」按鈕開來源清單（`MangaVersionSheet`）；打開才逐筆補查還沒有話數的版本（同時 4 筆，對齊伺服器 `FETCH_CHAPTERS_CONCURRENCY`），列的順序不動。「加入書架」只收那一列，移出後再加回來保留最愛與進度；書架上已有任何一個版本時，卡片標「已在書架」
- 書架「換來源」查 `/api/manga/versions`：只讀 Suwayomi 自己存過的作品，不向來源網站搜尋，所以只列得出以前搜尋或瀏覽時出現過的版本；清單底部的「重新找全部來源」改走完整搜尋。
  權限跟著 `getSources()` 的允許清單與成人源規則，資料庫裡有已停用來源的作品，不可省略這層過濾
- 實測（2026-12-25，正式 Suwayomi 約 3 萬筆作品、48 本書架書名）：每次查詢 70–250 ms，27 本找得到兩個以上來源，最多 22 個

## 21. 漫畫書架標示已失效的來源（2026-12-25）

- 新增：`src/app/api/manga/shelf/stale/route.ts`；
  修改：`src/lib/manga-shelf.ts`（`findStaleShelf`、`staleSubtitle`、`stale` 分頁）、`src/lib/suwayomi.client.ts`（`getChapterFetchTimes`）、`src/lib/db.client.ts`（`fetchStaleMangaShelf`）、
  `src/app/manga/shelf/page.tsx`、`mocks/suwayomi/catalog.mjs`（ID `20002` 模擬被關閉的作品）
- 連續 3 天（`STALE_AFTER_MS`）讀不到章節的書：話數那行改紅字「MM-DD 後讀不到」，分頁列最後多「連不上」；沒有失效的書就沒有這個分頁。書與其他按鈕照常可用，不自動移除也不換來源
- 依據是 Suwayomi 的 `chaptersLastFetchedAt`（只有成功才更新，每小時的書架檢查會推進它）。不寫進書架項目：項目會被瀏覽器整包存回，算出來的狀態會變成舊資料
- 和「書架上最近一次成功」比，不和現在比；最近一次成功也超過 3 天就整架不標，避免 Suwayomi 掛掉或排程停擺時全部誤標。剛收藏的書從收藏時間起算
- 查詢 ID 為空時不可送出：Suwayomi 把空的 `in` 當成沒有條件，會回傳整個資料庫
- 來源被管理員停用滿 3 天也會標：使用者確實讀不到，而查詢只回自己書架上的項目，沒有比書架 GET 多露出內容
- 已知限制：Suwayomi 只記成功、不記失敗。成人源的書在安全模式期間不檢查，關閉超過 3 天的安全模式後會先被標成失效，下一次每小時檢查成功就消失；排程停擺超過 3 天時，手動讀了其中一本也會讓其他本暫時被標
- 實測（2026-12-25，正式書架 48 本）：一次查詢約 0.06 秒，剛好標出來源已關閉的 3 本

## 22. 失效漫畫推薦其他來源（2026-12-25）

- 新增：`src/lib/manga-alternative.ts`；
  修改：`src/lib/manga-title-key.ts`（`mangaTitleNames`、`isSimilarMangaTitle`、`mangaTitleFragments`）、`src/lib/suwayomi.client.ts`（`findSameTitleManga` 多收 `excludeKey`、改回 `{versions, similar}`）、
  `src/app/api/manga/versions/route.ts`、`src/lib/db.client.ts`（`fetchMangaVersions`）、`src/app/manga/shelf/page.tsx`（`StaleHelp`）、`src/components/manga/MangaVersionSheet.tsx`、`mocks/suwayomi/catalog.mjs`（支援巢狀 `or`／`and`）
- 失效的書下面多一顆「改看<來源>　N 話」，按了只打開那個來源的介紹頁，不改書架、不搬進度
- 找書分兩層，只用在「換來源」清單與失效書的推薦，搜尋頁的合併仍只認 `mangaTitleKey`：
  1. 同名：拿掉括號註記（作者、漢化組、版本），再以 `|`、`/` 分開，任一個名字相同。第幾季、第幾話、上下集、外傳等註記不拿掉；拿掉後不到 3 個漢字／假名、總長也不到 8 的名字不算
  2. 一本同名的都沒有，才找書名相近的：連續 5 個漢字相同，且二字詞重疊一半以上。續集也會符合，所以標「可能是同一部」請使用者自己看封面確認
- 推薦前確認讀得到章節：6 小時內讀到過的直接採用，其餘照已知話數挑前 3 個當場問，取話數最多的。只看章節清單，不保證每張圖都在
- 不推薦原本那個來源，也不推薦同樣失效的；一次只找一本，避免整個來源倒掉時同時敲很多網站；離開頁面就停
- 實測（2026-12-25，正式 Suwayomi 29,973 筆作品、48 本書架書名）：一次查詢中位數約 0.15 秒、最慢 0.8 秒；完全同名 27 本找得到其他版本，放寬後 30 本，相近再多 2 本，逐筆看書名沒有認錯的

## 23. 一鍵換掉失效的漫畫（2026-12-25）

- 修改：`src/lib/manga-alternative.ts`（`planMangaShelfSwap`、`applyMangaShelfSwap`、`undoMangaShelfSwap`）、`src/lib/db.client.ts`（`fetchMangaShelfItem`）、
  `src/app/manga/shelf/page.tsx`、`src/app/manga/detail/page.tsx`
- 從失效的書按推薦、或從它的「換來源」清單打開別的來源時，介紹頁最上面多一塊「書架上的那本連不上了」與「書架換成這一本」；換好後的提示可以「復原」，離開這頁就沒有了。沒有失效的書、從其他地方進來的介紹頁都和原本一樣
- 要換掉哪一本放在 `returnTo` 裡（`/manga/shelf?replace=<sourceId+mangaId>`）：它本來就會跟著進閱讀器再回來，所以先試讀再換也可以，不必改閱讀器
- 先存新的、成功才移出失效的。兩本都先等還在路上的收藏／移出做完，再直接問伺服器，不看瀏覽器快取：斷線時沒存成功的書會留在快取裡，當真的話會跳過儲存就刪掉舊的。失敗重試沿用第一次的快照，之後復原才會完全回到換之前；快照記著帳號，換了帳號就不寫
- `fetchWithAuth` 遇到非登入問題的 401 會照常回傳，書架的讀、存、刪另外檢查 `res.ok`（`fetchMangaShelfApi`），才不會沒存好就刪舊的
- 帶過去的：最愛、讀到哪一話的文字、書架位置（舊的排序時間寫進 `updateTime`，收藏時間用現在的，失效才會從換的那天起算）。不帶舊來源的章節 ID，也不自動對應話數：各來源切法不同（實例：讀到第 11 話，新來源第 3 話後直接是第 12 話；「第 05 卷」和第 5 話的編號都是 5）
- 新的早就在書架上時，它的進度不動，只在失效那本是最愛時補上最愛
- 已知限制：失效那本若還有未讀提示，換過去後歸零，會離開置頂區；和別本更新時間完全相同時，兩本前後可能互換。閱讀歷史的舊紀錄不動。每小時的書架檢查用開始時的書架整筆寫回，剛好同時移出的書可能又出現（「移出書架」本來就有同樣情況）；讀不到章節的書會跳過，但伺服器還留著舊章節快取時例外

## 24. 沒有推薦的失效漫畫自動去各來源找（2026-12-25）

- 修改：`src/lib/manga-alternative.ts`（`searchMangaAlternative`；`findMangaAlternative` 改回 `none`／`unconfirmed`）、`src/lib/manga-title-key.ts`（`mangaBareTitle`）、`src/app/manga/shelf/page.tsx`、
  `src/app/api/manga/shelf/stale/route.ts`（多回 `searched`、新增 POST）、`src/app/api/manga/sources/route.ts`（多回 `adult`）、`src/lib/db.client.ts`（`fetchStaleMangaShelf`）
- 第 22 節的推薦只看以前搜到過的作品。失效又沒有推薦的書，打開書架時在背景用現有的 `/api/manga/search` 去各來源搜尋；Suwayomi 會記住搜到的作品，所以搜完再照第 22 節查一次就有推薦，沒有另一套比對
- 那本書下面會寫「正在其他來源找…」，找完沒有就寫「其他來源也沒有，書會先留著」。只推薦，不自動換書；已有推薦的（含「可能是同一部」）不搜
- 一次只找一本、一批 5 個來源，和推薦的查詢分開排，不擋其他書的推薦。離開書架或那本被移出書架，就不再查下一批（已送出的那批會跑完）
- 查的範圍和搜尋頁預設一樣：預設語言、看得到的啟用來源，最多到管理員設的上限；不含失效的那個來源
- 先搜拿掉括號註記的書名，沒有才搜完整書名：有的來源只認完整寫法（實例：前者找到 1 個來源，後者 2 個）。書名沒有註記就只搜一輪
- 每個關鍵字的整輪至少要有一個來源成功才算查完；搜尋途中斷線、來源全部失敗、拿不到來源清單或上限時，不寫「也沒有」、也不記成找過。部分來源失敗是常態（實測 50 個來源固定有 10～12 個失敗或逾時），所以寫「也沒有」時仍可能剛好漏掉
- 有同名作品但當下問不到讀不讀得到時，寫「現在問不到其他來源，書會先留著」；搜尋已經做完，仍記成找過，否則永久讀不到的候選會讓每次打開書架都重搜
- 查完的書 7 天內不重搜，換裝置也算：記在伺服器的 `manga:alternative:searched:<帳號>`（`getGlobalValue`），每個帳號一份，不讓別人的操作影響自己，刪除帳號時一起刪（`src/lib/db.ts` 的 `deleteUserV2`）。每次打開書架仍會先查已知作品，所以自己搜到的隨時會變成推薦
- 安全模式開、關分開記（開著時只查得到一部分來源）；記錄時和開始搜尋時不同就不記
- 已知限制：兩台裝置或兩個書架分頁同時開著會各找一次；沿用第 22 節「只當場確認前 3 個」的規則，新找到的排在第 4 個以後就可能沒推薦

## 25. 整站新介面（2026-12-25）

前台、電視版、後台都換成同一套畫面。這一節寫東西放在哪、加新功能要接哪裡、哪些事不能改回去。

### 結構

| 位置 | 管什麼 |
|---|---|
| `src/components/ui/` | 共用元件：`base.tsx`（`Btn`、`Act`、`Tabs`…）、`content.tsx`（`Sec`、`Poster`、`List`、`Empty`…）、`form.tsx`（`Sw`、`Field`、`Sel`…）、`overlay.tsx`（`Sheet`、`toast`、`confirmBox`、`askBox`）。新畫面先用這裡的，不要另外做一顆按鈕或一種面板 |
| `src/styles/ui/` | 樣式。`kit.css` 全站載入，其他一區一檔、由那一區引入。class 一律 `ui-` 開頭；顏色只用變數，換配色才會跟著變；手機和電腦的分界只有 `@media (min-width: 900px)` |
| `src/styles/palettes.ts`、`src/lib/appearance.ts`、`src/lib/appearance-boot.ts` | 配色與字的大小，畫面出現前就套好，不會先閃一次預設的 |
| `src/components/PageLayout.tsx` | 每一頁的外框：頂欄、左側選單、底部五格、返回 |
| `src/components/shell/` | `nav.ts` 是全站去處的唯一清單；`RootJobs.tsx` 是換頁也要一直在的小事（狀態列顏色、未讀通知、設定同步、離線頁） |
| `src/components/SiteProvider.tsx` | 站台開了哪些功能、這個人能不能用，伺服器算好才送出（`useSite`）。金鑰不能放進來：TMDB 只給有沒有填，不給金鑰本身 |
| `src/lib/layers.ts` | 返回鍵與面板（見下面必守） |
| `src/lib/play-link.ts`、`src/lib/play-panel.ts`、`src/lib/film.ts`、`src/lib/downloads.ts` | 播放網址、播放頁面板的資料、影片資料、下載，各頁共用 |
| `src/components/{film,home,detail,search,play,watch-room,music,manga,books,settings,account,admin,tv}/` | 各區自己的畫面 |
| `src/app/login/frame.tsx` | 登入、註冊、離線、出錯等頁的外框（`EntryFrame`） |

`src/app/layout.tsx` 的掛載順序：`TopProgressBar` → `ActivityLogger` → `RouteScrollReset` → `TokenRefreshManager` → `TraditionalChineseProvider` → `SiteProvider`（裡面是 `WatchRoomProvider`、`DownloadProvider`、各頁內容、`RootJobs`、`MusicHost`、`UiHost`）。
`MusicHost` 要用到站台功能與觀影室的狀態，不能搬到這兩層外面。

### 上游的畫面檔在這裡變成什麼

左邊是上游的元件名，本 fork 都已刪；衝突時照樣刪，要它的新功能就改右邊。完整清單用 `git diff --diff-filter=D --name-only $(git merge-base HEAD upstream/main) HEAD -- src` 查。

| 上游 | 現在 |
|---|---|
| UserMenu、PersonalCenterPanel、EmailSettingsPanel、DeviceManagementPanel | `src/components/settings/`、`src/app/account/`、`src/components/account/` |
| Sidebar、MobileHeader、MobileBottomNav、BackButton、ThemeToggle | `src/components/PageLayout.tsx`、`src/components/shell/nav.ts` |
| Toast、ConfirmDialog、Drawer、MobileActionSheet | `src/components/ui/overlay.tsx` |
| DoubanSelector、MultiLevelSelector、WeekdaySelector、CapsuleSwitch、BangumiScheduleTimeline | `src/app/douban/page.tsx`、`src/components/film/` |
| FavoritesPanel、PlayRecordsPanel | `src/app/mine/`（收藏與紀錄） |
| NotificationPanel、VersionPanel | `src/app/notifications/`、`src/app/account/about/` |
| UpdateNotification | 不要了：有新版不跳提示。舊頁面換頁向伺服器拿資料時，建置代號不同 Next 就整頁載入新版；上游有新版只在後台首頁、帳號頁和「關於」給站長、管理員看 |
| DownloadPanel、DownloadManagementPanel、OfflineDownloadPanel | `src/app/downloads/`、`src/components/DownloadBubble.tsx` |
| MusicClient 與 music 的其他舊元件 | `src/components/music/player/`、`src/app/music/` |
| BooksLayout、media 資料夾 | `src/components/books/BooksPage.tsx`、`src/app/books/` |
| 內建主題（舊的 themes.ts） | `src/styles/palettes.ts`；`src/app/api/theme/css/route.ts` 只剩站長自己寫的 CSS |
| 合併 class 的 cn | 已刪，上游新檔用到時改成 `clsx` |

### 加東西要改哪裡

- 配色：在 `src/styles/palettes.ts` 的 `PALETTES` 加一筆就好，設定與後台的選單會自己多一個。`id` 會存進每個人的瀏覽器，定了不要改。要用新字型先把檔案放進 `src/app/fonts/`、加進 `src/app/fonts.ts`。
  加完跑 `src/styles/palettes.test.ts`，它檢查深淺兩色每一組字和底的對比，看不清楚的過不了
- 新的一頁：外框用 `PageLayout`；去處在 `nav.ts` 的 `ITEMS` 加一筆，再放進 `useNav` 的分組，「更多」與左側選單才會出現。字直接寫台灣繁體
- 新的本地設定：`src/components/settings/settings.ts` 的 `buildDefaults` 寫一開始的值，要跟著帳號走再加進 `LOCAL_SETTINGS_KEYS`
- 新的後台設定：頁面登記在 `src/components/admin/frame.tsx`，並在 `src/components/admin/find-index.ts` 補一列，不補的話「找設定」找不到
- 上游新加的播放參數：放進 `src/lib/play-link.ts` 的 `playHref`，卡片、紀錄、詳情的播放連結都從那裡來。
  另外自己組網址的有觀影室（`src/components/watch-room/room.ts`、`src/hooks/usePlaySync.ts`）、推播（`src/lib/web-push.ts`）、貼網址（`src/lib/direct-play.ts`），要一起看

### 網址

面板以外的狀態都寫在網址上，重新整理、返回、分享才會停在同一個地方。

- `/mine` 是紀錄，`/mine?tab=fav` 是收藏；上游若又用面板開收藏或紀錄，改連到這裡
- `/settings` 與 `/settings/<頁>`：`look`、`play`、`lang`、`danmaku`、`home`、`down`、`mail`、`source`、`backup`；認不得的回 `/settings`
- `/account` 與 `/account/<頁>`：`profile`、`devices`、`password`、`tv`、`tv/remote`、`apps`、`about`
- `/admin?s=<代號>`：代號在 `src/components/admin/frame.tsx`，沒帶就是後台首頁；`p=` 是那一項的子頁，`at=` 直接跳到某一列，`/admin?s=find&q=` 是「找設定」
- `/douban?type=&view=`：`type` 是 `movie`、`tv`、`anime`、`show`、`custom`；`view` 是分頁，第一個分頁不帶；篩選條件各自一個參數（`src/components/film/filters.tsx`）
- `/search?q=&mode=person`、`/downloads?tab=server`、`/watch-room?room=`、`/tv-code`（手機幫電視登入）

### 必守

- **面板一律用 `Sheet`（或直接用 `useLayer`）**。打開時多放一筆瀏覽紀錄，手機的返回鍵才會只關面板、不離開那一頁。自己做的浮層按返回會整頁退掉
- **返回一律用 `goBack(router, 沒有上一頁時去哪)`**，不要直接 `router.back()`：從分享連結進來的人會被退出網站。`PageLayout` 給 `back` 就會走它
- **只改網址列、不換頁，用 `src/lib/layers.ts` 的 `replaceUrl`**。正要換到別頁時它會略過；直接改的話，路由器會以為那次換頁不要了。
  要自己呼叫 `history.replaceState` 時，第一個參數保留 `window.history.state`，要加欄位就展開它（例：`src/components/SearchPageClient.tsx`）
- `history.state` 裡的 `uiPage`（哪一頁）、`uiLayer`（開著幾層）、`uiInner`（前一筆是不是站內的頁）是返回鍵的依據，掉了就分不出是關面板還是離開。
  `layers.ts` 載入時會改寫 `history.replaceState`，替每次重寫補回這三個記號，不可拿掉
- `layers.ts` 的 `popstate` 監聽要比 Next 先掛上，所以寫在模組最外層，不能搬進元件；換頁由 `src/components/TopProgressBar.tsx` 通知它。
  「換好了沒有」看 `TopProgressBar` 和路由器同一批更新的次數，不能改用計時：載入比計時久的話，返回鍵會跳過一頁。改這兩個檔一定要跑 `src/lib/layers.test.tsx` 與 `src/lib/layers.reload.test.ts`
- **返回時捲回離開前的位置**：整站捲動的是 `document.body`，讀寫都用 `document.body.scrollTop`。`layers.ts` 替每一頁記住位置；自己管捲動的頁寫進它的 `OWN_SCROLL`，資料比較晚到的頁用 `scrollBack(top, ready)` 等到齊再捲。
  內容不夠長就等、使用者自己捲了就停，不要另外寫計時重試
- **貼在畫面底部的東西要讓出小播放列**：`bottom: calc(… + var(--dock-h, 0px) + env(safe-area-inset-bottom))`。`--dock-h` 由 `MusicDock.tsx` 量實際高度，沒在播是 `0px`；寫死數字的話，字放大或換行就會被蓋住。
  底部有儲存列（`.ui-savebar`）或開著面板時，提示改出現在最上面（`src/styles/ui/kit.css` 的 `.ui-toast`），才不會蓋住按鈕
- **電視版的字不跟著使用者的字級**：`/tv` 不套 `uiTextSize`，`src/styles/ui/tv.css` 讓根字級只跟畫面大小走（1920 寬時 1rem＝16px）。電視的版面全用 rem，套了放大字會整頁跑版
- **會改資料的接口不能用 GET**，後台的測試也算。登入的 cookie 是 `sameSite: 'lax'`，站長點到別人給的連結就會執行；`src/app/api/admin/reset/route.ts` 與 `src/app/api/admin/reload/route.ts` 上游是 GET，合併時不可退回
- **原樣轉交別站內容的網址要有 `sandbox`**：`next.config.js` 的 `headers()` 給圖片、影片、台標、音樂等轉交網址加 `Content-Security-Policy: sandbox` 與 `X-Content-Type-Options: nosniff`。
  影音那幾支（`proxy-m3u8`、`proxy/`、`web-live/proxy`、網盤、Emby、OpenList、音樂串流）只加 `sandbox`：來源常把影片標錯類型，加 `nosniff` 有些瀏覽器會不播。
  少了它，別站回一個網頁就會用本站的登入跑程式。新增這類路由要一起加進清單；電子書的檔案與圖由 `src/lib/server/book-fetch.ts` 的 `proxyHeaders` 加，連載章節的 HTML 先過 `src/app/books/read/chapter-html.ts`
- **替人抓外面的網址要走 `fetchPublic`**（`src/lib/server/public-fetch.ts`）：每次轉址都重新檢查是不是內網。上游只查第一個網址就讓 `fetch` 自己跟轉址，外站轉一次就能連進內網。
  用在 `proxy-m3u8`、`vod-proxy-fetch.ts`、`video-proxy`、`web-live/proxy`、AI 讀網頁、Legado 書源訂閱、`image-proxy`、`music/proxy`、`cms-proxy`、種子測活（`magnet-health.ts`，UDP 也查）與整條電視直播（`live-http.ts` 的 `fetchLive`、`proxy/key`、`proxy/logo`、`live/epg/download`）；
  合併時不可退回直接 `fetch`，漏掉哪一支 `src/lib/server/lan-guard.test.ts` 會紅。書庫有帳密要處理，另走 `fetchBookSource`；瀏覽器推播（`web-push.ts`）帶簽章，只查一次、不跟轉址。
  站長自己在後台填的片源、直播源、番組圖床用 `own` 帶進去，同一個網站（含埠號）可以在內網；TVBox 訂閱帶來的直播源是別人寫的，不算。`cms-proxy` 不用登入就能用，最不能少。
  `via` 帶 `safeFetch` 時一定要加 `forceNonKeepAlive: true`，不然它的重試會跳過檢查。設了番組、磁力、推播的代理時，這台也要查得到那個網域。
  `next.config.js` 的 `fallback` 要留 `dns: false`：推播會被包進瀏覽器端，少了它打包會失敗
- **後台的連線測試要驗管理員**：`admin/oidc-discover`、`openlist/check` 會連填進來的任意網址（自架的常在內網，不擋網址），上游只驗登入；用 `src/lib/permissions.ts` 的 `requireAdmin`
- **書庫的帳密不送到瀏覽器**：`src/app/api/books/sources/route.ts` 挑出要給的欄位再回傳，不是整包拿掉幾個，來源多了欄位才不會跟著漏出去。
  伺服器替書庫連線一律走 `fetchBookSource`，帳密只給和書庫同一個網站的網址
- **觀影室連線要驗登入**：`server.js` 的 `requireLogin` 拿 cookie 問 `/api/watch-room-auth`；Cloudflare 版在 `cloudflare-worker.ts` 先問過才放行。
  送給別人的房間資料一律經過 `publicRoom`、`sharedState`，密碼、房主憑證、影片與頻道的網址（可能帶訂閱帳密）都不能出去。這兩個函式在 `server.js` 和 `src/worker/watch-room-hub.ts` 各有一份，要改一起改（後者有測試）。
  改了 `server.js` 要重啟網站才生效；外接的觀影室伺服器不會跟著更新，要自己換
- **`next-pwa` 維持 `register: false`**。瀏覽器註冊的是 `public/push-sw.js`（推播、離線頁、已下載影片），由 `RootJobs.tsx` 註冊；改回自動註冊會多裝一份 `/sw.js`，兩份搶同一個網站。它只存 `/offline` 這一頁，不存登入後的內容
- **看到哪一集只照一份規則**：`src/lib/play-link.ts` 的 `recordProgress`、`resumeSpot`（看完接下一集；像廣告的短片不算看完，`isTooShort`）、`landOn`（換到集數不夠的線路時先播別集，不蓋掉原本看到哪裡）。
  卡片、選單、播放頁、電視版、短劇都從這裡來，不要各寫一份。跳片尾之前也要先問 `isTooShort`，不然來源只給廣告時會一路跳到最後一集
- **紀錄、收藏的代號用 `splitKey` 拆**（`src/lib/film.ts`）：影片編號裡可以有加號，`split('+')` 會寫到別部片
- **下載的資料庫版本維持 2**（`src/lib/download-db.ts`）：加高的話，換回舊版網站會整個打不開。選好的資料夾另外放在 `MoonTVPlus-dir`；每一筆下載記著自己存在哪個資料夾，換過位置的舊片才能播、能刪
- **後台存檔只送自己改的那一段**：`PATCH /api/admin/config`、`/api/admin/site` 會把收到的欄位併到資料庫現在的設定上。上游是 `POST` 送整份（`{ ...config, … }`），
  那是頁面打開時的舊快照，會把別的分頁、別人後來存的蓋回去，合併時要拿掉。`SiteConfig`、`OPDSConfig` 分給好幾頁存，伺服器多併一層；新的設定段若也分給不只一頁，要比照加。
  兩種送法不可併成一種：換版時還開著的舊頁送整份 `POST`，新版回 409 請他重新整理；新頁碰到舊版伺服器時，`PATCH` 沒人接，不會被當成整份、清掉整站設定
- **存設定一律走 `db.saveAdminConfig`**，不要直接呼叫 storage 的 `setAdminConfig`（上游的郵件、Telegram 是這樣寫的）。讀不到資料庫時 `getConfig()` 給的是臨時預設值，記號跟著它走、複製過也在，`saveAdminConfig` 看到就丟錯；存進去等於把整站設定清掉。
  這要靠各家資料庫「讀不到就丟錯、真的沒有才回空的」：上游的 D1、Postgres 是兩種都回空的，已改（`src/lib/sql.db.test.ts`）
- **記憶體裡的設定換內容、不換物件**（`src/lib/config.ts` 的 `setCachedConfig`）：抓頻道、掃影片庫會拿著同一個物件做好幾分鐘才存，換成新物件的話，它們會把舊的那份存回去。
  存失敗時 `saveAdminConfig` 會清掉記憶體，沒存成功的改動才不會跟著下一次存進去（`src/lib/config-save.test.ts`）
- **`server.js` 的 `net.setDefaultAutoSelectFamilyAttemptTimeout(1000)` 不可拿掉**：Node 24 連外時每個位址只等 250 毫秒，TMDB 常常要 300 毫秒，會變成「片庫連不上」
- **匯入的備份沒附漫畫或電子書時，先讀出來的書架要寫回去**（`src/app/api/admin/data_migration/import/route.ts`）。上游在這裡提早 `return`，結果是清空
- **一次只有一個聲音**：會出聲的新功能呼叫 `claimMediaFocus`，並用 `onMediaFocusLost` 讓開（`src/lib/media-focus.ts`）
- 站內連結用 `Act` 或 `<Link prefetch={false}>`：一頁上百個連結時，預取會先把伺服器塞滿
- **字型用專案裡的檔案（`next/font/local`），不要用 `next/font/google`**：Google 有時回沒有副檔名的網址，Next 14 會整站建不起來

## 26. 投到電視（2026-12-27）

播放頁的「投到電視」把這一集送到 Fire TV 上的 MoonTV App（另一個專案 `moontv-firetv`），從手機看到的地方接著播，
進度由電視寫回同一筆播放紀錄。投出去後播放器那一格換成電視的遙控：暫停、進度、上下集、畫質、倍速、音量、停止，
在頁面上換集、換來源就是換電視上的。原本的 AirPlay 留在播放器裡，叫「AirPlay」。

首頁最上面是「電視正在播」的卡片（`useOnTV`：在播每 5 秒問一次、沒播每 15 秒、不在前景不問），能直接暫停、停止、開遙控；
自己投的那一部這時從「接著看」拿掉。電視只登入主人一份，主人在「帳號 → 在電視上看」選讓誰用、用到什麼時候、隨時收回；
家人用自己的帳號投放和遙控，看到哪寫進家人的紀錄。電視在播別的時先問再換。

播完一集電視自己接下一集（App 0.6.0 起），手機鎖著也會。遙控的「電視設定」有「自動播下一集」開關，預設開，記在電視上，不分誰投的。
後面有哪些集在投放時一起送過去（`CastMedia.nexts`，最多 200 集）。

### 新增檔案

| 檔案 | 作用 |
|---|---|
| `src/lib/tv-cast-hub.js` | 在線的電視和它播到哪（`tv-cast:state`）。`server.js` 收連線、`/api/tv-cast` 送影片和遙控，共用 `globalThis` 上的同一份（和 `tv-remote-hub.js` 同一個做法） |
| `src/lib/tv-cast.ts` | 送過去的資料長什麼樣子；`castUrl` 從本站轉送的網址拆出片源網址，電視讀不到的回 `null` |
| `src/app/api/tv-cast/route.ts` | `GET` 列出自己的和別人授權的電視，`POST` 送影片，`PATCH` 遙控 |
| `src/app/api/tv-cast/share/route.ts` | 誰能用我的電視：讀、授權（改期限）、收回。存在 `tv_cast_share:<主人>` |
| `src/app/api/tv-cast/token/route.ts` | 電視拿 30 分鐘的播放通行碼 |
| `src/lib/server/tv-cast-policy.ts` | 誰能投、誰能用誰的電視，和給每個人看的樣子（`castTVFor`） |
| `src/components/admin/tv-cast.tsx` | 整站開關與停用的帳號，後台「網站 → 投到電視」 |
| `src/hooks/useOnTV.ts`、`src/components/home/OnTV.tsx`、`src/components/home/TVPanel.tsx` | 首頁的電視卡片和遙控面板 |
| `src/components/account/MyTVs.tsx` | 帳號頁：自己的電視（登出）、讓誰用 |
| `src/lib/server/device-limit.ts` | 每台電視最多同時 6 條、每分鐘 600 次，超過回 429 |
| `src/hooks/useCastTV.ts` | 這一頁投出去的那一次：送影片、遙控、每 2 秒問電視播到哪 |
| `src/components/play/CastRemote.tsx` | 蓋在播放器那一格的遙控，和電視的設定面板 |
| `src/components/play/CastSheet.tsx` | 選電視的面板；只有自己的一台就直接送，別人的要自己按 |

### 修改的上游檔案

`server.js`（`tv-cast:register`）、`src/app/page.tsx`（`<OnTV>`）、`src/app/account/tv/page.tsx`（`<MyTVs>`）、
`src/app/api/playrecords/route.ts`（帶 `ticket` 就寫給投的人）、`src/lib/db.ts`（刪帳號時刪授權名單）、
`src/lib/refresh-token.ts`（`revokeRefreshToken` 回傳有沒有成功）、`src/app/play/page.tsx`（工具列的按鈕、`playRecordBase`、`castMedia`、`onTV`、`attachTV`、`followTV`、`<CastRemote>`、`<CastSheet>`，投出去後 `saveCurrentPlayProgress` 不寫）、
`src/hooks/useMine.ts`（看得到頁面時每 15 秒再讀一次播放紀錄）、`src/lib/db.client.ts`（匯出 `keepMarks`；`getLatestPlayRecords` 讓播放頁一打開先問伺服器，這台手機的快取可能比電視寫的舊）、
`src/components/play/MoreSheet.tsx`、`src/components/play/PlayerBar.tsx`（AirPlay 改名），其餘見上面的衝突熱檔。

### 必守

- **只投電視不用登入就讀得到的網址**（`castUrl`）：電視的播放器不帶登入。網盤、小雅、OpenList 要等手機解出外部直鏈才投得出去，
  直鏈過期後電視不會換新的，要從手機再投一次。觀影室裡不顯示按鈕
- **電視的清單要留 `#EXT-X-DISCONTINUITY`**：剪掉廣告後片段的時間會跳，沒有這個標記，Fire TV 會停在同一格或整個卡死（2026-12-27 實測）。
  站長自己寫的去廣告規則把它拿掉的話，電視就會這樣
- **換通行碼要對資料庫驗**（`verifyRefreshToken`）：登入的簽章沒有包含裝置代號，只看 cookie 會被換成別台
- **投出去以後，手機的播放器收掉，也不寫進度**（`onTVRef`），離開頁面時也不寫，不然會用投出去那一刻的秒數蓋掉電視的。
  按「在這裡接著看」才用電視的秒數重建播放器
- **換來源的紀錄等電視真的換到那一集再搬**（`castMoveRef`，記著是哪一集的）：電視還在寫原本那一筆，
  先搬的話，沒換成就會把原本的紀錄刪掉
- **在網頁上換來源也一樣，播出來、第一次存進度時才搬**（`movingRef`、`saveSpot`）：新來源播不出來時，原本的紀錄和片頭片尾設定都還在，
  再換別的來源也從原本那一筆接。還沒搬的時候網址帶 `kept`，重新整理才找得回來
- **換來源、換線路都要拿號碼牌**（`switchRef`）：很慢的來源晚回來時，已經改選別的就不算數，也不能跳錯誤
- **播放頁看網址換來源的那段，要先確認 `searchParams` 跟得上網址列**：自己換來源時 `searchParams` 晚一步才更新，
  拿舊的去比會切回原本的來源、把接著播的秒數清掉
- **投放和停止排同一條隊，遙控記著要給哪一次投放**（`useCastTV.ts` 的 `inTurn`、`queue`）：換集還在路上就按停止，要停的是換過去的那一集。
  測試在 `src/hooks/useCastTV.test.tsx`
- **狀態只聽電視說的**（`tv-cast:state`），電視先送狀態再回「收到了」，所以拿到回覆時狀態已經是新的。
  `now` 是 `null` 代表沒在播，沒有這個欄位代表舊版 App、不能遙控
- **換集帶 `replaces`**：電視已經沒在播原本那一部就不收，不會過一陣子突然換片
- **電視自己接下一集，投放的 id 不變**，手機頁面靠 `now.index` 跟過去（`play/page.tsx` 的 `tv.sync`），不能再送一次，不然電視會從頭播。
  跳轉帶著是給第幾集的（`CastOrder.index`），集數不符電視不跳
- **`nexts` 遇到要先解出網址的那一集就停**（`castUrl` 回 `null`：網盤、小雅、OpenList、腳本來源），不能跳過它去播再後面的；
  那一集要在手機上按「在電視播下一集」。藏起來的集數跳過；不同配音的檔、先看別集時不排
- **家人投的每次接下一集前都問一次**：電視寫進度時網站回 `shared`，不是 `true`（收回、停用、連不上）就播完這一集停下來
- **換來源等資料時電視可能自己換集**，`handleSourceChange` 要等資料回來才讀現在是第幾集
- **先問再換要擋三層**：手機照名單先問；網站再比一次（`mustAsk`，問過的帶 `over`）；電視收到時比 `expect`，
  和網站以為的不同就不收（上一部剛送到、狀態還沒回來時會這樣）。從遙控過去換集、換來源算遙控，不問
- **授權每次都現查**（`canUseTVOf`）：到期、收回、停用馬上生效。記著對方帳號建立的時間（`since`），刪掉後有人用同名註冊的不算
- **家人投的進度靠 `ticket` 寫**：電視登入的是主人，只有網站簽的票能寫進別人的紀錄。票不對就回 403，不能退回去寫主人的。
  收回授權後，已經在播的那一部照樣寫給投的人
- **給手機看的電視一律過 `castTVFor`**：成人片（含特殊來源）別人只看到「電視使用中」，片名、來源都不能送出去；
  分不出來也當成是。先播別集時 `key` 是空的，看不出來源，所以送出前就判斷好放在 `adult`
- **接手別人投的片，自己原本的紀錄不能搬走**（`KeptSpot.from` 是 `null`），也不能把別人看到的秒數存進這台手機
- 電視代號是 `username` 和 `tokenId` 的雜湊，家人拿不到主人的 `tokenId`
- **電視連上了不等於送到**：`CastSheet` 等的是電視對這一次投放（`media.id`）的回答，放在清單的 `last`
- **名額要跟著 `request.signal` 還**（`device-limit.ts`）：還沒回應就斷線時，Next 不會讀也不會取消回應的內容
- `server.js` 收到 `tv-cast:register` 時電視不會要求回覆，登記不能寫在 `callback?.(…)` 的參數裡：沒有 callback 時參數不會執行

測試：`src/lib/tv-cast.test.ts`、`src/hooks/useCastTV.test.tsx`、`src/app/api/tv-cast/route.test.ts`、`src/lib/server/tv-playback.test.ts`。改了 `server.js` 或 `tv-cast-hub.js` 要重啟網站。

## 27. 換來源標出國語或原音（2026-12-27）

「換來源」清單的每一列標出這個來源在說國語、英語還是原音，國語的排在「可以換成」最前面，給小朋友找配音用。
片名或檔名寫了配音就照字標；沒寫的由 core 抓幾小段片段，送進 `moontvplus-dub` 容器聽（開源的 Whisper `tiny`，不用付費、聲音不離開這台），
聽過存進資料庫。以前「片名國語」「片名(普通話版)」因為片名對不上會被藏起來，現在也列進來。

### 新增檔案

| 檔案 | 作用 |
|---|---|
| `src/lib/dub.ts` | 從片名、檔名認配音（`splitDub`、`dubIn`）；`playsOf` 決定一筆來源在清單上是幾列、要聽哪個檔；`isDubSet` 認出「HD中字、HD國語」是同一部電影的兩種配音，不是兩集 |
| `src/lib/dub-clips.ts` | 從播放清單挑要抓的片段（`pickClip`）；把幾段的結果合成一個答案（`verdict`） |
| `src/lib/server/dub-listen.ts` | 抓片段、送去聽、排隊、記住結果（`dub:<網址的 sha1>`） |
| `src/app/api/dub/route.ts` | `POST { source, url }` → `{ lang }`；聽不出來是 `null`，現在抓不到回 503 |
| `src/hooks/useDubs.ts` | 清單打開時一次問兩個；`knownPlays`、`dubPlaying` 讓「換下一個來源」也用得到聽出來的結果 |
| `services/dub-listener/` | 聽聲音的容器：收一段 MPEG-TS，回語言和把握 |

### 修改的上游檔案

`src/app/play/page.tsx`（`isSameDub`、`orPicked`、`searchOtherNames`、`pickedFileRef`、`handleSourceChange` 的 `newFile`、播完不接 `isDubSet` 的下一個檔）、
`src/components/EpisodeSelector.tsx`、`src/app/layout.tsx`（`RUNTIME_CONFIG` 的 `DUB_LISTENER`）、`docker-compose.yml`、`.dockerignore`（`services/`）。
本 fork 自己的 `SourceList.tsx`、`next-source.ts`、`TVSources.tsx`、`loadDetail.ts`、`tv-search.ts`、`film-title-match.ts`（`otherDubs`）、`play-panel.ts` 也一起改了。

### 必守

- **不自動換成國語版**（使用者 2026-12-27 決定）：自動挑來源、「換下一個來源」只在同一種配音裡挑，要換配音得自己選。整站只找得到國語版時才直接播國語版
- **一筆來源放兩種配音時，檔號不是集數**：清單拆成兩列、各帶 `file`；播完一種不接著播另一種；換到只有一個檔的來源用 `sameFile`，不能說「少了第二集」
- **配音版要同一年才算同一部**（`otherDubs`）：兩邊都要寫年份。正在看「普通話版」時，別家的「國語」也要找得到
- **聽出來要有把握才標**：最多聽七段，把握 0.8 以上的段數要比其他語言加起來多兩段。英文版裡約 1% 的段落是插播的中文廣告，只聽一兩段會標錯；
  同一段聲音只算一次。聽不出來就不標，30 天後再聽
- **「現在抓不到」和「聽不出來」要分開**：前者回 503，前端不記住，10 分鐘後可以再試
- **檔名寫「中文版」不能直接當國語**：19 個實測有 18 個國語、1 個日語，所以用聽的。國產片不聽
- **聽聲音的容器不能連外**（`moontv-dub` 是 internal 網路），也不收網址；片段由 core 抓，走 `fetchVodUpstream` 擋掉內部網址
- 沒設 `DUB_LISTENER_URL` 就只照字標，不會報錯。加密、fMP4、`BYTERANGE` 的來源不聽；影集只聽第一集；TVBox 的來源只看片名；短劇頁沒接
- 清單開著、焦點停在裡面時不重排，電視遙控器選到一半才不會跳走；下次打開才把剛聽出來的國語排到前面

實測（2026-12-27）：42 個真實檔標出 32 個，和人工確認過的答案比對沒有標錯；沒標的是片源斷線 5、沒有音軌 2、聽不出來 2、404 1。
一部片的清單第一次約 80 秒內標完，之後直接讀記住的結果。粵語沒測過，可能被標成國語。

測試：`src/lib/dub.test.ts`、`src/lib/dub-clips.test.ts`、`src/components/play/next-source.test.ts`、`src/components/tv/loadDetail.test.ts`，
以及 `film-title-match`、`tv-search`、`play-panel`、`src/app/tv/play/play.test.tsx` 裡的配音情境。

## 28. 騰訊轉檔的影片在新版 Chrome、Edge 播不出來（2026-12-28）

騰訊的轉檔工具每 30 秒在畫面資料裡塞一個自家標記（SEI 5 號，內容 `tx-video`），標準規定至少 16 個位元組，它只有 8 個。
新版 Chrome、Edge 讀到就報 `PIPELINE_ERROR_DECODE … Failed to send video packet`，hls.js 一直重來，停在 0 秒。連線和檔案都沒問題，`ffmpeg` 直接解也沒有錯誤。

`src/lib/hls-sei-fix.ts` 的 `seiFixLoader` 接在 hls.js 的 `fLoader`，片段抓到後把這種標記改成沒有人用的編號，解碼器就會跳過。
`play/page.tsx`、`duanju/play/page.tsx`、`TVNativeVideo.tsx`、`offline/Saved.tsx` 的 `new Hls()` 都有帶；新增會播點播影片的 `new Hls()` 也要帶。
直播頁沒帶；AES 加密的片段在 loader 這一步還沒解密，改不到。Fire TV App 用自己的播放器，不經過這裡。
**`TVNativeVideo` 要先用 hls.js**：新版 Chrome 的 `canPlayType` 也說會播 HLS，照上游先問它的話會用瀏覽器內建的播放，去廣告和這個修正都沒作用（2026-12-28 在 Chrome 156 實測巧虎島播不出來）。

實測（2026-12-28，影視工廠《可愛巧虎島》）：第 1、50、101、201 集修正前停在 0 秒，修正後從頭播到尾沒有錯誤；第 301、399 集的標記合規，前後都正常。
測試：`src/lib/hls-sei-fix.test.ts`

## 設定鍵一覽（localStorage）

| Key | 功能 | 預設 |
|---|---|---|
| `interfaceTraditionalChinese` | 繁體中文介面 | 無值時看站長的預設，站長沒設再看瀏覽器語系 |
| `crossRegionTitleSearch` | 三地片名搜尋 | `true`（未設或非 `'false'` 即開） |
| `searchTraditionalToSimplified` | 搜尋繁轉簡（上游既有，換成繁體介面時連動開啟） | 跟著介面語言：繁體開、簡體關 |
| `uiPalette` | 配色（`src/styles/palettes.ts` 的 `id`） | 無值＝站長在後台選的那套，都沒選是 `sea` |
| `uiTextSize` | 字的大小：`l`／`xl`，電視版不套 | 無值＝標準 |
| `sidebarCollapsed` | 電腦左側選單收起來（上游既有） | 無值＝打開；字選 `xl` 且視窗窄於 1250px 時收起 |
| `moontv_manga_chapter_order` | 漫畫章節排序（詳情頁與閱讀器共用） | 無值＝最早在前；`newest` 時最新在前 |
| `mangaSearchView` | 漫畫搜尋結果排法：`all`／`merge`／`source` | 無值＝`merge`（同名合併） |
| `mangaSearchSources` | 漫畫搜尋上次勾的來源 | 無值＝全部 |
| `musicDock` | 下次打開網站還要出現小播放列；按「停止播放並關閉」就清掉 | 無值＝不出現 |
| `musicPlayState` | 音樂的音質、播放順序、音量（播放清單與進度存在帳號，不在這裡） | 無值＝用預設 |
| `musicShowSpectrum` | 音樂播放頁的音譜圖 | 無值＝不顯示；`'1'` 顯示 |
| `episodeShowRawNames` | 選集顯示來源給的原始檔名 | 無值＝整理過的集名 |
| `sourceSpeeds` | 「按來源逛片」測過的來源速度 | 無值＝沒測過 |
| `downloadsRemoved` | 按了刪除、還可以復原的下載 | 無值 |
| `tv_live_recent` | 電視版直播最近看的頻道 | 無值 |
| `moontv_local_settings_synced` | 上次和帳號對齊時的設定，用來認出這台改了還沒送出的 | 無值 |

sessionStorage（關掉分頁就沒了）：`watch_room_place`（在觀影室的哪裡，重新整理還接得回來）、`manga_safe_mode_result`（切換安全模式重新載入後要顯示的提示）。

## 上游同步流程

```bash
git fetch upstream
git merge --no-ff upstream/main   # 保留既有 v223/v224 merge boundary；rerere 已啟用
pnpm typecheck && pnpm test -- src/lib/title-alias.test.ts src/lib/search-title-match.test.ts src/lib/tmdb.client.test.ts src/lib/netflix-top10.test.ts src/lib/playback-auto-next.test.ts src/components/ProxyImage.test.tsx src/app/search/page.test.tsx --runInBand
# 新介面必跑：返回鍵與面板、連載章節過濾、觀影室登入與保密、配色對比、詳情的播放鈕、書庫帳密、找設定
pnpm test -- src/lib/layers.test.tsx src/lib/layers.reload.test.ts src/app/books/read/chapter-html.test.ts src/worker/watch-room-hub.test.ts src/styles/palettes.test.ts src/components/DetailPanel.test.tsx src/app/api/books/sources/route.test.ts src/lib/server/book-fetch.test.ts src/components/admin/find-index.test.ts src/components/TraditionalChineseProvider.test.tsx --runInBand
# 後台存檔、看到哪一集、下載
pnpm test -- src/app/api/admin/config/route.test.ts src/lib/config-save.test.ts src/lib/play-link.test.ts src/lib/film.test.ts src/lib/downloads.test.ts src/lib/sql.db.test.ts src/app/tv/play/play.test.tsx --runInBand
# 時刻表與找來源認片名
pnpm test -- src/lib/film-title-match.test.ts src/lib/tv-search.test.ts src/lib/bangumi-names.server.test.ts src/lib/anilist-schedule.client.test.ts src/components/film/AnimeWeek.test.tsx src/app/api/bangumi/names/route.test.ts --runInBand
# 換來源的國語、原音
pnpm test -- src/lib/dub.test.ts src/lib/dub-clips.test.ts src/lib/play-panel.test.ts src/components/play/next-source.test.ts src/components/tv/loadDetail.test.ts --runInBand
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
Suwayomi 資料，兩邊可並存。要連聽配音一起試，啟動時加 `DUB_LISTENER_URL=http://<moontvplus-dub 容器的 IP>:8000`。

### 仍然必須跑 docker build 的情況

| 情況 | 原因 |
|---|---|
| 改 `next.config.js` | 設定只在 build 時生效 |
| 驗證 service worker / PWA | `next.config.js` 在 `isDevelopment` 時直接 `return nextConfig`，**完全跳過 `withPWA`**。SW、`runtimeCaching`、`/api/` 的 `NetworkOnly` 規則在 dev 模式下不存在，只能用 production build 驗 |
| 依賴變更（`package.json` / lockfile） | 需重建 image layer |
| 發佈前最終驗證 | 確認 image 與 host 行為對等 |

其餘（API 授權與 403 邊界、UI 行為、GraphQL 互動）在 dev 模式驗證與
production 等價。

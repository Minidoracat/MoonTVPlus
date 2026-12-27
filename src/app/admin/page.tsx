'use client';

import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookImage,
  Cast,
  Check,
  CheckCircle,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CirclePause,
  Clapperboard,
  CloudDownload,
  Copy,
  Download,
  Ellipsis,
  Eraser,
  ExternalLink,
  EyeOff,
  FileCode,
  FileDown,
  FileUp,
  Film,
  Library,
  ListOrdered,
  LoaderCircle,
  Mail,
  MessageSquarePlus,
  Music,
  Play,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  ScrollText,
  Search,
  SearchX,
  Server,
  ShieldBan,
  Tags,
  Trash2,
  Tv,
  Upload,
  Video,
  WifiOff,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  AdminConfig,
  AdminConfigResult,
  OpenListExtraSource,
} from '@/lib/admin.types';
import { getAdminVideoSources } from '@/lib/admin-video-sources';
import { resolveAnimeScheduleDataSourceSetting } from '@/lib/anime-schedule-source';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { BookSource } from '@/lib/book.types';
import { replaceUrl } from '@/lib/layers';
import { type OpenCCConverter, getInterfaceConverter } from '@/lib/opencc-client';
import { MAIN_SOURCE_NAME } from '@/lib/openlist-sources';
import { isTVBoxBridgeSource } from '@/lib/tvbox-bridge.shared';
import { MovieRequest } from '@/lib/types';
import { getWebSearchProvider } from '@/lib/web-search-config';

import { when } from '@/components/account/notice';
import { RowsSkel } from '@/components/account/RowsSkel';
import { ConfigFileForm } from '@/components/admin/file';
import {
  AdminFrame,
  AdminHead,
  useAdminSection,
} from '@/components/admin/frame';
import { AdminHome } from '@/components/admin/home';
import {
  Agree,
  Cols,
  copyText,
  Detail,
  HOST_HINT,
  okToSave,
  Pick,
  postAdmin,
  reason,
  saveConfig,
  Secret,
  sendJson,
  Steps,
  TestRow,
  Unit,
  useChecks,
  useDraft,
  useEditing,
  useTask,
  useTest,
} from '@/components/admin/kit';
import {
  CATEGORY_TYPES,
  CategorySheet,
  LIVE_MODES,
  LiveSheet,
  WEB_LIVE_PLATFORMS,
  WebLiveSheet,
} from '@/components/admin/ListPanels';
import {
  type Disk,
  type DiskCheck,
  type DiskDraft,
  type DiskKey,
  DiskFold,
  NET_DISKS,
  NetDiskGuide,
} from '@/components/admin/NetDisks';
import { syncServerNames } from '@/components/admin/openlist-names';
import OpenListVideos from '@/components/admin/openlist-videos';
import {
  type RegistrationSettings,
  RegistrationForm,
} from '@/components/admin/registration';
import {
  Grip,
  More,
  Row,
  RowSw,
  SortTbl,
  useAdminRows,
  useOrder,
} from '@/components/admin/rows';
import { type SiteSettings, SiteForm } from '@/components/admin/site';
import { type ThemeSettings, ThemeForm } from '@/components/admin/theme';
import { TVCastPage } from '@/components/admin/tv-cast';
import { type AdminUser, UsersPage } from '@/components/admin/users';
import { useSourceCheck } from '@/components/admin/useSourceCheck';
import {
  CheckSheet,
  SourceSheet,
  SpecialSheet,
  WeightSheet,
} from '@/components/admin/VideoSourcePanels';
import AnimeSubscriptionComponent from '@/components/AnimeSubscriptionComponent';
import DataMigration from '@/components/DataMigration';
import MangaSourceManagerPanel from '@/components/manga/MangaSourceManagerPanel';
import OpenListPathInput, {
  openListLabel,
} from '@/components/OpenListPathInput';
import PageLayout from '@/components/PageLayout';
import TVBoxBridgeAdminComponent from '@/components/TVBoxBridgeAdminComponent';
import {
  Area,
  askBox,
  Badge,
  Bar,
  Btn,
  Chip,
  confirmBox,
  Empty,
  Field,
  Fold,
  Li,
  List,
  Note,
  Opts,
  Pic,
  Range,
  SaveBar,
  ScrollRow,
  Sec,
  Sel,
  Sheet,
  Split,
  Sw,
  Tabs,
  Tbl,
  toast,
} from '@/components/ui';

/** 用户及用户组共用同一份可用视频源列表。 */
const getPermissionSourceOptions = (config: AdminConfig | null) =>
  getAdminVideoSources(config).filter(
    (source) =>
      !isTVBoxBridgeSource(source.key) || config?.TVBoxBridgeConfig?.Enabled
  );

interface StandaloneSourceScript {
  id: string;
  key: string;
  name: string;
  description?: string;
  enabled: boolean;
  version: string;
  code: string;
  createdAt: number;
  updatedAt: number;
}

// 视频源数据类型
interface DataSource {
  name: string;
  key: string;
  api: string;
  detail?: string;
  disabled?: boolean;
  from: 'config' | 'custom';
  proxyMode?: boolean;
  weight?: number;
  special?: boolean;
}

// 直播源数据类型
interface LiveDataSource {
  name: string;
  key: string;
  url: string;
  ua?: string;
  epg?: string;
  channelNumber?: number;
  disabled?: boolean;
  from: 'config' | 'custom';
  proxyMode?: 'full' | 'm3u8-only' | 'direct'; // 代理模式
  tvbox?: NonNullable<AdminConfig['LiveConfig']>[number]['tvbox'];
}

// 自定义分类数据类型
type WebLiveRoom = NonNullable<AdminConfig['WebLiveConfig']>[number];

interface CustomCategory {
  name?: string;
  type: 'movie' | 'tv';
  query: string;
  disabled?: boolean;
  from: 'config' | 'custom';
}


// 用户配置组件
interface UserConfigProps {
  config: AdminConfig | null;
  role: 'owner' | 'admin' | null;
  refreshConfig: () => Promise<void>;
  usersV2: AdminUser[] | null;
  userListFailed: boolean;
  userPage: number;
  userTotalPages: number;
  userTotal: number;
  fetchUsersV2: (page: number, search?: string) => Promise<void>;
  userListLoading: boolean;
  userSearch: string;
  setUserSearch: (value: string) => void;
}

const UserConfig = ({
  config,
  role,
  refreshConfig,
  usersV2,
  userListFailed,
  userPage,
  userTotalPages,
  userTotal,
  fetchUsersV2,
  userListLoading,
  userSearch,
  setUserSearch,
}: UserConfigProps) => {
  const sources = useMemo(
    () =>
      getPermissionSourceOptions(config).map((source) => ({
        value: source.key,
        label: source.name,
        // 只寫網域，名稱差不多的來源才分得出來
        sub: source.api?.replace(/^\w+:\/\//, '').split('/')[0],
        disabled: source.disabled,
      })),
    [config]
  );
  // 還沒轉換的舊帳號存在設定裡，名單只能從那裡看
  const oldUsers = config?.UserConfig.Users ?? [];
  const legacy = oldUsers.some((user) => user.role !== 'owner');

  return (
    <UsersPage
      users={legacy ? oldUsers : usersV2}
      loading={userListLoading}
      failed={!legacy && userListFailed}
      page={userPage}
      totalPages={userTotalPages}
      total={userTotal}
      search={userSearch}
      onSearch={(text) => {
        setUserSearch(text);
        void fetchUsersV2(1, text);
      }}
      onPage={(page) => void fetchUsersV2(page)}
      groups={config?.UserConfig.Tags ?? []}
      sources={sources}
      act={(body) => sendJson('/api/admin/user', body)}
      reload={refreshConfig}
      owner={role === 'owner'}
      me={getAuthInfoFromBrowserCookie()?.username ?? null}
      legacy={legacy}
      onMigrate={async () => {
        await sendJson('/api/admin/migrate-users', {});
        await refreshConfig();
      }}
      oidcName={config?.SiteConfig.OIDCButtonText || '其他帳號'}
    />
  );
};

interface OpenListServer extends OpenListExtraSource {
  id: number;
  /** 資料夾路徑裡現在用的名稱，改名時要跟著換 */
  was: string;
  fresh?: boolean;
}

const OpenListServerFold = ({
  server,
  open,
  onChange,
  onRemove,
}: {
  server: OpenListServer;
  open: boolean;
  onChange: (patch: Partial<OpenListServer>) => void;
  onRemove: () => void;
}) => {
  const { name, url, username, password } = server;
  const test = useTest(
    JSON.stringify([url, username, password]),
    '連不上',
    HOST_HINT
  );
  const ready = !!url && !!username && !!password;
  return (
    <Fold
      title={name.trim() || '新的一台'}
      open={open}
      sub={
        <>
          {url.replace(/^https?:\/\//, '') || '還沒填網址'}
          {test.result && (
            <span className={test.result.ok ? 'ui-ok' : 'ui-bad-t'}>
              {test.result.ok ? '　已連上' : '　連不上'}
            </span>
          )}
        </>
      }
    >
      <div className='ui-ab-f ui-c2'>
        <Field
          label='名稱'
          hint={`不能和別台一樣，不能有 @，也不能叫「${MAIN_SOURCE_NAME}」`}
          value={name}
          autoFocus={server.fresh}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        <Field
          label='伺服器網址'
          type='url'
          placeholder='https://files.example.com'
          value={url}
          onChange={(event) => onChange({ url: event.target.value })}
        />
        <Field
          label='帳號'
          autoComplete='off'
          value={username}
          onChange={(event) => onChange({ username: event.target.value })}
        />
        <Secret
          label='密碼'
          value={password}
          onChange={(value) => onChange({ password: value })}
        />
      </div>
      <TestRow
        result={test.result}
        busy={test.busy}
        disabled={!ready}
        idleSub={ready ? undefined : '網址、帳號、密碼都填好再按'}
        onTest={() =>
          void test.run(async () => {
            await sendJson('/api/openlist/check', { url, username, password });
            return { title: '已連上', sub: '帳號可以登入' };
          })
        }
      />
      <div>
        <Btn sm kind='dt' icon={Trash2} onClick={onRemove}>
          移除這一台
        </Btn>
      </div>
    </Fold>
  );
};

/** 去掉前面的「伺服器名稱@」，看路徑有沒有填 */
const openListPathOf = (value: string) => value.replace(/^[^/@]+@/, '').trim();

// 私人影库配置组件
const OpenListConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.OpenListConfig;
  const { draft, set, changes, changed, reset, settle } = useDraft({
    enabled: saved?.Enabled || false,
    url: saved?.URL || '',
    username: saved?.Username || '',
    password: saved?.Password || '',
    folders:
      saved?.RootPaths || (saved?.RootPath ? [saved.RootPath] : ['/']),
    offline: saved?.OfflineDownloadPath || '/',
    servers: (saved?.ExtraSources || []).map(
      (source, id): OpenListServer => ({
        id,
        was: source.name || '',
        name: source.name || '',
        url: source.url || '',
        username: source.username || '',
        password: source.password || '',
      })
    ),
    rules: Object.entries(saved?.PathMeta || {}).map(([path, meta], id) => ({
      id,
      path,
      category: meta?.category || '',
      refresh14m: Boolean(meta?.refresh14m),
      proxyPlay: Boolean(meta?.proxyPlay),
      minutes: String(
        meta?.proxyCacheMinutes > 0 ? meta.proxyCacheMinutes : 60
      ),
      fresh: false,
    })),
    interval: String(saved?.ScanInterval || 0),
    mode: saved?.ScanMode || 'hybrid',
    original: saved?.DisableVideoPreview || false,
  });
  const { folders, servers, rules } = draft;
  const { busy, run } = useTask();
  const test = useTest(
    JSON.stringify([draft.url, draft.username, draft.password]),
    '連不上',
    HOST_HINT
  );
  const [sheet, setSheet] = useState<'servers' | 'rules' | null>(null);
  const [found, setFound] = useState<{ all: number; failed: number } | null>(
    null
  );

  const account = {
    url: draft.url,
    username: draft.username,
    password: draft.password,
  };
  const ready = !!draft.url && !!draft.username && !!draft.password;
  const sourceNames = Array.from(
    new Set([MAIN_SOURCE_NAME, ...servers.map((server) => server.was)])
  ).filter(Boolean);

  const scannable = Boolean(
    saved?.Enabled && saved.URL && saved.Username && saved.Password
  );
  useEffect(() => {
    if (!scannable) return;
    fetch('/api/openlist/list?page=1&pageSize=1&includeFailed=true')
      .then((response) => response.json())
      .then((data) =>
        setFound(
          data.success ? { all: data.allTotal, failed: data.failedTotal } : null
        )
      )
      .catch(() => {
        // 這裡只是順便寫有幾部，讀不到就不寫，點進去會說原因
      });
  }, [scannable]);

  const setFolder = (at: number, value: string) =>
    set({ folders: folders.map((item, index) => (index === at ? value : item)) });
  const setServer = (id: number, patch: Partial<OpenListServer>) =>
    set({
      servers: servers.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  const setRule = (id: number, patch: Partial<(typeof rules)[number]>) =>
    set({
      rules: rules.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  const nextId = (rows: { id: number }[]) =>
    Math.max(-1, ...rows.map((row) => row.id)) + 1;

  const removeServer = ({ id, was, name }: OpenListServer) => {
    const used = [...folders, draft.offline, ...rules.map((rule) => rule.path)];
    if (was && used.some((path) => path.startsWith(`${was}@`))) {
      toast(`還有資料夾放在「${name.trim() || was}」，先把那些資料夾換到別台`, {
        bad: true,
      });
      return;
    }
    set({ servers: servers.filter((item) => item.id !== id) });
  };

  const findProblem = ({
    folders,
    offline,
    servers,
    rules,
  }: typeof draft) => {
    if (draft.enabled && !ready) {
      return '要開放私人影庫，先填主要伺服器的網址、帳號和密碼';
    }
    if ([...folders, offline].some((path) => !openListPathOf(path))) {
      return '有資料夾的路徑沒填，放在最上層就填 /';
    }
    const names = servers.map((server) => server.name.trim());
    if (names.includes('')) return '有一台備用伺服器沒有名稱';
    const wrong = names.find(
      (name) => name.includes('@') || name === MAIN_SOURCE_NAME
    );
    if (wrong) return `備用伺服器不能叫「${wrong}」`;
    if (new Set(names).size < names.length) return '有兩台備用伺服器同名';
    const partial = servers.find(
      (server) => !server.url || !server.username || !server.password
    );
    if (draft.enabled && partial) {
      return `「${partial.name}」的網址、帳號和密碼要填完`;
    }
    const rulePaths = rules.map((rule) => rule.path.trim());
    if (rulePaths.some((path) => !openListPathOf(path))) {
      return '有一條資料夾規則沒填路徑';
    }
    if (new Set(rulePaths).size < rulePaths.length) {
      return '有兩條資料夾規則是同一個資料夾';
    }
    const interval = Number(draft.interval);
    if (interval !== 0 && !(interval >= 60)) {
      return '自動掃描最短 60 分鐘，不要自動掃描就填 0';
    }
    return '';
  };

  const handleSave = async () => {
    // 改名後沒關面板就直接按儲存，路徑也要一起換
    const next = syncServerNames(draft);
    const problem = findProblem(next);
    if (problem) {
      toast(problem, { bad: true });
      return;
    }
    if (!(await okToSave(changed('url'), test.result))) return;
    set(next);
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/openlist', {
        action: 'save',
        Enabled: draft.enabled,
        URL: draft.url,
        Username: draft.username,
        Password: draft.password,
        RootPaths: next.folders,
        ExtraSources: next.servers.map((server) => ({
          name: server.name.trim(),
          url: server.url.trim(),
          username: server.username.trim(),
          password: server.password,
        })),
        OfflineDownloadPath: next.offline,
        ScanInterval: Number(draft.interval),
        ScanMode: draft.mode,
        DisableVideoPreview: draft.original,
        PathMeta: Object.fromEntries(
          next.rules.map((rule) => {
            const minutes = Number(rule.minutes);
            return [
              rule.path.trim(),
              {
                category: rule.category.trim(),
                refresh14m: rule.refresh14m,
                proxyPlay: rule.proxyPlay,
                proxyCacheMinutes:
                  minutes > 0
                    ? Math.min(Math.max(Math.round(minutes), 1), 1440)
                    : 60,
              },
            ];
          })
        ),
      });
      settle(next);
      setSheet(null);
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const saveInSheet = (
    <Btn
      kind='p'
      wide
      busy={busy === 'save'}
      onClick={() => void handleSave()}
    >
      儲存
    </Btn>
  );

  return (
    <>
      <AdminHead sub='把 OpenList 裡的影片變成私人影庫' />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '一台已經放了影片的 OpenList。',
                '資料夾用片名命名，例如「夜航燈塔 (2026)」，才對得到海報和簡介。',
                <Fragment key='site'>
                  <Link className='ui-ab-l' href='/admin?s=site' prefetch={false}>
                    網站設定
                  </Link>
                  裡要先填好 TMDB 金鑰。
                </Fragment>,
              ]}
            </Steps>
            <List title='更多設定'>
              <Li
                icon={Server}
                name='備用伺服器'
                sub={servers.length ? `有 ${servers.length} 台` : '還沒有'}
                onClick={() => setSheet('servers')}
              />
              <Li
                icon={Route}
                name='資料夾規則'
                sub={
                  rules.length
                    ? `有 ${rules.length} 條，決定分類和播放方式`
                    : '還沒有，可以決定分類和播放方式'
                }
                onClick={() => setSheet('rules')}
              />
            </List>
            <Fold title='進階' sub='自動掃描、認片方式、畫質' open>
              <Unit
                label='每隔多久自動掃描'
                unit='分鐘'
                hint='填 0 就不自動掃描，最短 60 分鐘'
                min={0}
                value={draft.interval}
                onChange={(interval) => set({ interval })}
              />
              <h4 className='ui-lt'>怎麼認出是哪部片</h4>
              <Opts
                label='怎麼認出是哪部片'
                value={draft.mode}
                options={[
                  {
                    value: 'hybrid',
                    label: '都試試看',
                    sub: '建議用這個。先查種子資料庫，查不到再看名字',
                  },
                  {
                    value: 'torrent',
                    label: '種子資料庫',
                    sub: '只查種子資料庫，查不到就留著等你修正',
                  },
                  {
                    value: 'name',
                    label: '看名字',
                    sub: '只看資料夾名稱',
                  },
                ]}
                onChange={(mode) => set({ mode })}
              />
              <List>
                <Sw
                  name='直接播原始檔'
                  sub='不用 OpenList 的預覽畫質。畫質最好，也最吃網路'
                  checked={draft.original}
                  onChange={(original) => set({ original })}
                />
              </List>
            </Fold>
          </>
        }
      >
        <List>
          <Sw
            name='開放私人影庫'
            sub='關掉後看不到入口，也不會自動掃描'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
          <Li
            icon={Film}
            name='影片清單'
            sub={
              found
                ? `找到 ${found.all} 部${
                    found.failed ? `，${found.failed} 部還不知道是哪部片` : ''
                  }`
                : '看掃描到哪些片、修正認錯的片名'
            }
            href='/admin?s=openlist&p=list'
          />
        </List>
        <h3 className='ui-lt'>主要伺服器</h3>
        <div className='ui-ab-f'>
          <Field
            label='伺服器網址'
            type='url'
            placeholder='https://files.example.com'
            value={draft.url}
            onChange={(event) => set({ url: event.target.value })}
          />
        </div>
        <div className='ui-ab-f ui-c2'>
          <Field
            label='帳號'
            autoComplete='off'
            value={draft.username}
            onChange={(event) => set({ username: event.target.value })}
          />
          <Secret
            label='密碼'
            value={draft.password}
            onChange={(password) => set({ password })}
          />
        </div>
        <TestRow
          result={test.result}
          busy={test.busy}
          disabled={!ready}
          idleSub={ready ? undefined : '網址、帳號、密碼都填好再按'}
          onTest={() =>
            void test.run(async () => {
              await sendJson('/api/openlist/check', account);
              return { title: '已連上', sub: '帳號可以登入' };
            })
          }
        />
        <h3 className='ui-lt'>影片放在哪些資料夾</h3>
        <div className='ui-ab-f'>
          {folders.map((folder, index) => (
            <OpenListPathInput
              key={index}
              label={`第 ${index + 1} 個影片資料夾的路徑`}
              value={folder}
              sourceNames={sourceNames}
              onChange={(value) => setFolder(index, value)}
              last={
                <Btn
                  sm
                  kind='dt'
                  disabled={folders.length === 1}
                  aria-label={`移除第 ${index + 1} 個影片資料夾`}
                  onClick={() =>
                    set({ folders: folders.filter((_, at) => at !== index) })
                  }
                >
                  移除
                </Btn>
              }
            />
          ))}
          <div>
            <Btn
              sm
              icon={Plus}
              onClick={() => set({ folders: [...folders, ''] })}
            >
              再加一個資料夾
            </Btn>
          </div>
        </div>
        <h3 className='ui-lt'>離線下載存到</h3>
        <div className='ui-ab-f'>
          <OpenListPathInput
            label='離線下載的資料夾路徑'
            value={draft.offline}
            sourceNames={sourceNames}
            onChange={(offline) => set({ offline })}
          />
          <p className='ui-dim'>
            使用者按「存到私人影庫」時會先帶入這裡，當下還可以改。
          </p>
        </div>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>

      <Sheet
        open={sheet === 'servers'}
        onClose={() => {
          set(syncServerNames(draft));
          setSheet(null);
        }}
        title='備用伺服器'
        wide
        foot={saveInSheet}
      >
        <div className='ui-ab-b'>
          <p className='ui-dim'>
            影片分散在好幾台時用。加好以後，選資料夾時就能挑是哪一台。
          </p>
          {servers.map((server, index) => (
            <OpenListServerFold
              key={server.id}
              server={server}
              open={index === 0 || !!server.fresh}
              onChange={(patch) => setServer(server.id, patch)}
              onRemove={() => removeServer(server)}
            />
          ))}
          <div>
            <Btn
              sm
              icon={Plus}
              onClick={() =>
                set({
                  servers: [
                    ...servers,
                    {
                      id: nextId(servers),
                      was: '',
                      name: '',
                      url: '',
                      username: '',
                      password: '',
                      fresh: true,
                    },
                  ],
                })
              }
            >
              再加一台
            </Btn>
          </div>
        </div>
      </Sheet>

      <Sheet
        open={sheet === 'rules'}
        onClose={() => setSheet(null)}
        title='資料夾規則'
        wide
        foot={saveInSheet}
      >
        <div className='ui-ab-b'>
          <p className='ui-dim'>
            不同資料夾可以用不同的分類和播放方式。選「每一台」就是全部伺服器都套用。兩條都符合時，用路徑比較長的那條。
          </p>
          {rules.map((rule, index) => {
            const at = sourceNames.find((name) =>
              rule.path.startsWith(`${name}@`)
            );
            return (
              <Fold
                key={rule.id}
                open={index === 0 || rule.fresh}
                title={openListPathOf(rule.path) || '新的規則'}
                sub={
                  <>
                    {at ? openListLabel(at) : '每一台'}
                    {'　分類：'}
                    {rule.category || '沒有'}
                  </>
                }
              >
                <div className='ui-ab-f'>
                  <OpenListPathInput
                    every
                    label='規則套用的資料夾路徑'
                    placeholder='例如 /影片/電影'
                    autoFocus={rule.fresh}
                    value={rule.path}
                    sourceNames={sourceNames}
                    onChange={(path) => setRule(rule.id, { path })}
                  />
                  <Field
                    label='放到哪個分類'
                    hint='影庫裡會多一個這個名字的分類'
                    value={rule.category}
                    onChange={(event) =>
                      setRule(rule.id, { category: event.target.value })
                    }
                  />
                  <div className='ui-aa-num'>
                    <Unit
                      label='播放網址記住多久'
                      unit='分鐘'
                      hint='影片經過這個網站播時才用到，可填 1 到 1440'
                      min={1}
                      max={1440}
                      value={rule.minutes}
                      onChange={(minutes) => setRule(rule.id, { minutes })}
                    />
                  </div>
                </div>
                <List>
                  <Sw
                    name='播放中自動換新網址'
                    sub='有些網盤的網址 15 分鐘就會斷，開著會提早換掉'
                    checked={rule.refresh14m}
                    onChange={(refresh14m) => setRule(rule.id, { refresh14m })}
                  />
                  <Sw
                    name='影片經過這個網站再播'
                    sub='看的人連不到那台伺服器時才開，會用到主機流量'
                    checked={rule.proxyPlay}
                    onChange={(proxyPlay) => setRule(rule.id, { proxyPlay })}
                  />
                </List>
                <div>
                  <Btn
                    sm
                    kind='dt'
                    icon={Trash2}
                    onClick={() =>
                      set({ rules: rules.filter(({ id }) => id !== rule.id) })
                    }
                  >
                    移除這條
                  </Btn>
                </div>
              </Fold>
            );
          })}
          <div>
            <Btn
              sm
              icon={Plus}
              onClick={() =>
                set({
                  rules: [
                    ...rules,
                    {
                      id: nextId(rules),
                      path: '',
                      category: '',
                      refresh14m: false,
                      proxyPlay: false,
                      minutes: '60',
                      fresh: true,
                    },
                  ],
                })
              }
            >
              再加一條
            </Btn>
          </div>
        </div>
      </Sheet>
    </>
  );
};

const NetDiskConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = useMemo(
    () =>
      Object.fromEntries(
        NET_DISKS.map(({ key, empty }) => {
          const stored = (config?.NetDiskConfig?.[key] ?? {}) as DiskDraft;
          return [
            key,
            Object.fromEntries(
              Object.entries(empty).map(([name, blank]) => [
                name,
                stored[name] || blank,
              ])
            ),
          ];
        })
      ) as Record<DiskKey, DiskDraft>,
    [config]
  );
  const { draft, set, changes, changed, reset, settle } = useDraft(saved);
  /** of 是檢查的那份內容：後來又改過，結果就不算數。沒有 result 是還在檢查 */
  const [checks, setChecks] = useState<
    Partial<Record<DiskKey, { of: string; result?: DiskCheck }>>
  >({});
  const [saving, setSaving] = useState(false);

  const contentOf = ({ key, fields }: Disk) =>
    JSON.stringify(fields.map((field) => draft[key][field.key]));
  const checkOf = (disk: Disk) => {
    const last = checks[disk.key];
    return last?.of === contentOf(disk) ? last : undefined;
  };

  const check = async (disk: Disk) => {
    const of = contentOf(disk);
    setChecks((prev) => ({ ...prev, [disk.key]: { of } }));
    let result: DiskCheck;
    try {
      const response = await fetch('/api/admin/netdisk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'validate',
          provider: disk.provider,
          [disk.key]: draft[disk.key],
        }),
      });
      const data = await response.json().catch(() => ({}));
      result = {
        ok: response.ok,
        text: data.error || data.message || '伺服器沒有說原因',
      };
    } catch {
      result = { ok: false, text: '連不上伺服器，看看網路再試一次' };
    }
    // 等的時候又改過、重新檢查了，就不要蓋掉新的
    setChecks((prev) =>
      prev[disk.key]?.of === of ? { ...prev, [disk.key]: { of, result } } : prev
    );
    return result.ok;
  };

  const save = async () => {
    // 開放了、改過、又還沒檢查過的，先提醒
    const risky = NET_DISKS.filter(
      (disk) =>
        draft[disk.key].Enabled &&
        !checkOf(disk)?.result?.ok &&
        disk.fields.some(
          ({ key }) => draft[disk.key][key] !== saved[disk.key][key]
        )
    );
    if (risky.length) {
      const answer = await askBox({
        title: `${risky.map((disk) => disk.name).join('、')}還沒檢查`,
        text: '填錯的話，大家按「立即播放」會播不了。',
        yes: '先檢查再儲存',
        other: '直接儲存',
      });
      if (!answer) return;
      if (answer === true) {
        setSaving(true);
        const passed = await Promise.all(risky.map(check));
        setSaving(false);
        if (passed.includes(false)) {
          toast('有網盤檢查沒過，還沒儲存', { bad: true });
          return;
        }
      }
    }
    setSaving(true);
    const done = await postAdmin('/api/admin/netdisk', {
      action: 'save',
      ...draft,
    });
    if (done) {
      settle();
      toast('已經儲存');
      await refreshConfig();
    }
    setSaving(false);
  };

  return (
    <>
      <AdminHead
        sub={
          <>
            <span className='ui-num'>{NET_DISKS.length}</span> 個可以填，開了{' '}
            <span className='ui-num'>
              {NET_DISKS.filter(({ key }) => saved[key].Enabled).length}
            </span>{' '}
            個
          </>
        }
      />
      <div className='ui-ab-b'>
        <div className='ui-ab-2'>
          <div className='ui-ab-b'>
            {NET_DISKS.map((disk, index) => (
              <DiskFold
                key={disk.key}
                disk={disk}
                draft={draft[disk.key]}
                dirty={changed(disk.key)}
                check={checkOf(disk)?.result}
                busy={!!checkOf(disk) && !checkOf(disk)?.result}
                open={index === 0}
                onChange={(patch) =>
                  set({ [disk.key]: { ...draft[disk.key], ...patch } })
                }
                onCheck={() => check(disk)}
              />
            ))}
            <SaveBar
              changes={changes}
              busy={saving}
              onSave={save}
              onReset={reset}
            />
          </div>
          <NetDiskGuide />
        </div>
      </div>
    </>
  );
};

type EmbySource = NonNullable<
  NonNullable<AdminConfig['EmbyConfig']>['Sources']
>[number];
type EmbyDraft = EmbySource & { login: 'key' | 'account' };

const testEmby = async (source: EmbySource) => {
  await sendJson('/api/admin/emby', {
    action: 'test',
    ServerURL: source.ServerURL,
    ApiKey: source.ApiKey,
    Username: source.Username,
    Password: source.Password,
    embyAuthorizationHeader: source.embyAuthorizationHeader,
  });
  return { title: '已連上' };
};

/** 換了登入方式，另一種填過的就清掉，伺服器才不會用錯 */
const embyOf = ({ login, ...source }: EmbyDraft): EmbySource =>
  login === 'key'
    ? { ...source, Username: '', Password: '' }
    : { ...source, ApiKey: '', UserId: '' };

// Emby 媒体库配置组件 - 多源管理版本
const EmbyConfigComponent = ({
  config,
  refreshConfig,
  owner,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
  owner: boolean;
}) => {
  const saved = config?.EmbyConfig;
  const sources: EmbySource[] =
    saved?.Sources ||
    // 舊版只能接一台，欄位直接放在最外層
    (saved?.ServerURL
      ? [
          {
            key: 'default',
            name: 'Emby',
            enabled: saved.Enabled || false,
            ServerURL: saved.ServerURL,
            ApiKey: saved.ApiKey,
            Username: saved.Username,
            Password: saved.Password,
            UserId: saved.UserId,
            embyAuthorizationHeader: saved.embyAuthorizationHeader,
            isDefault: true,
          },
        ]
      : []);
  const { busy, run } = useTask();
  const { results, check } = useChecks();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const editing = useEditing<EmbyDraft>();
  const source = editing.draft;
  const test = useTest(
    source ? JSON.stringify(embyOf(source)) : '',
    '連不上',
    HOST_HINT
  );
  const file = useRef<HTMLInputElement>(null);

  const checkSource = (item: EmbySource) =>
    void check(item.key, () => testEmby(item));

  const checkAll = useRef(() => sources.forEach(checkSource));
  useEffect(() => checkAll.current(), []);

  const save = (next: EmbySource[]) =>
    saveConfig({ EmbyConfig: { Sources: next } });

  const edit = (item: EmbySource) =>
    editing.open(
      { ...item, login: item.ApiKey || !item.Username ? 'key' : 'account' },
      sources.indexOf(item)
    );
  const add = () =>
    editing.open({
      key: '',
      name: '',
      enabled: true,
      ServerURL: '',
      ApiKey: '',
      Username: '',
      Password: '',
      UserId: '',
      isDefault: false,
      removeEmbyPrefix: false,
      appendMediaSourceId: false,
      transcodeMp4: false,
      proxyPlay: false,
      customUserAgent: '',
      embyAuthorizationHeader: '',
      login: 'key',
    });

  const saveSource = async () => {
    if (!source) return;
    const item = embyOf(source);
    const problem =
      !item.name || !item.key || !item.ServerURL
        ? '名稱、代號和伺服器網址都要填'
        : source.login === 'key' && !(item.ApiKey && item.UserId)
        ? '用 API 金鑰登入，金鑰和使用者 ID 都要填'
        : source.login === 'account' && !item.Username
        ? '用帳號密碼登入，要填帳號'
        : editing.at < 0 && sources.some((other) => other.key === item.key)
        ? `代號「${item.key}」已經有別台在用`
        : '';
    if (problem) {
      toast(problem, { bad: true });
      return;
    }
    if (!(await okToSave(editing.changed('ServerURL'), test.result))) return;
    await run('source', '沒有儲存成功', async () => {
      // 編輯到一半，前面的可能被刪掉，位置會變；自己被刪掉了就加回最後面
      const at = sources.findIndex((other) => other.key === item.key);
      const next = [...sources];
      next[at < 0 ? sources.length : at] = item;
      await save(next);
      editing.done();
      toast(`已經儲存「${item.name}」`);
      checkSource(item);
      await refreshConfig();
    });
  };

  const toggle = (item: EmbySource) =>
    run(`on-${item.key}`, `「${item.name}」沒有改成功`, async () => {
      await save(
        sources.map((other) =>
          other.key === item.key ? { ...other, enabled: !item.enabled } : other
        )
      );
      await refreshConfig();
    });

  const enablePicked = (enabled: boolean) =>
    run('pick', '沒有改成功', async () => {
      await save(
        sources.map((item) =>
          picked.has(item.key) ? { ...item, enabled } : item
        )
      );
      setPicked(new Set());
      toast(`已經${enabled ? '啟用' : '停用'} ${picked.size} 台`);
      await refreshConfig();
    });

  const remove = async (items: EmbySource[]) => {
    const what =
      items.length === 1 ? `「${items[0].name}」` : ` ${items.length} 台 Emby`;
    const yes = await confirmBox({
      title:
        items.length === 1 ? `刪除 Emby${what}？` : `刪除選的${what}？`,
      text: `影庫裡會看不到${
        items.length === 1 ? '這一台' : '它們'
      }，網址和金鑰會一起刪掉。Emby 裡的影片不會動。只是暫時不用的話，停用就好。`,
      yes: '刪除 Emby',
      no: '先不要',
      danger: true,
    });
    if (!yes) return;
    await run('pick', '沒有刪除', async () => {
      await save(sources.filter((item) => !items.includes(item)));
      setPicked(new Set());
      toast(`已經刪除${what}`);
      await refreshConfig();
    });
  };

  const clearCache = () =>
    run('cache', '快取沒有清掉', async () => {
      await sendJson('/api/admin/emby', { action: 'clearCache' });
      toast('快取清好了，下次打開會重新抓');
    });

  const exportSources = () =>
    run('export', '沒有匯出', async () => {
      const response = await fetch('/api/admin/emby/export');
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `emby-config-${Date.now()}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast('設定檔下載好了，裡面有金鑰，不要傳給別人');
    });

  const importSources = async (chosen: File) => {
    let data: { Sources?: EmbySource[] };
    try {
      data = JSON.parse(await chosen.text());
    } catch {
      toast('這個檔案不是 Emby 設定檔', { bad: true });
      return;
    }
    const replaced = sources.filter((item) =>
      data?.Sources?.some?.((other) => other.key === item.key)
    );
    if (
      replaced.length &&
      !(await confirmBox({
        title: `取代現在的 ${replaced.length} 台？`,
        text: `檔案裡有代號一樣的：${replaced
          .map((item) => item.name)
          .join('、')}。匯入後會換成檔案裡的網址和金鑰，換不回來。`,
        yes: '匯入並取代',
        no: '先不要',
        danger: true,
      }))
    ) {
      return;
    }
    await run('import', '沒有匯入', async () => {
      await sendJson('/api/admin/emby/import', { data });
      toast('匯入好了');
      await refreshConfig();
      data.Sources?.forEach?.(checkSource);
    });
  };

  const broken = sources.filter(({ key }) => results[key]?.ok === false);
  const working = sources.filter(({ key }) => results[key]?.ok).length;
  const tested = sources.every(({ key }) => results[key]);

  return (
    <>
      <AdminHead
        sub={
          sources.length ? (
            <>
              接了 <span className='ui-num'>{sources.length}</span> 台，
              {tested ? (
                <>
                  <span className='ui-num'>{working}</span> 台連得上
                </>
              ) : (
                '正在看連不連得上'
              )}
              {'　'}
              <span className='ui-aa-nb'>開關撥了就生效</span>
            </>
          ) : (
            '接上自己的 Emby，影片會出現在私人影庫'
          )
        }
      >
        <Btn kind='p' icon={Plus} onClick={add}>
          新增 Emby
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        {sources.length ? (
          <div className='ui-ab-tb'>
            <Tbl
              head={['名稱', '代號', '狀態', '啟用', '']}
              picked={picked}
              onPick={setPicked}
              rows={sources.map((item) => {
                const result = results[item.key];
                return {
                  id: item.key,
                  label: item.name,
                  cells: [
                    <>
                      {item.name}
                      {item.isDefault && (
                        <>
                          {'　'}
                          <Badge kind='on'>預設</Badge>
                        </>
                      )}
                      <small className='ui-aa-s'>
                        {item.ServerURL.replace(/^https?:\/\//, '')}
                      </small>
                    </>,
                    <span key='key' className='ui-hide-m' translate='no'>
                      {item.key}
                    </span>,
                    result ? (
                      <Badge
                        kind={result.ok ? 'ok' : 'bad'}
                        icon={result.ok ? CircleCheck : CircleAlert}
                      >
                        {result.title}
                      </Badge>
                    ) : (
                      <span className='ui-dim'>檢查中</span>
                    ),
                    <RowSw
                      key='on'
                      label={`啟用${item.name}`}
                      checked={item.enabled !== (busy === `on-${item.key}`)}
                      disabled={!!busy}
                      onChange={() => void toggle(item)}
                    />,
                    <>
                      <Btn
                        sm
                        aria-label={`編輯${item.name}`}
                        disabled={!!busy}
                        onClick={() => edit(item)}
                      >
                        編輯
                      </Btn>
                      <More
                        name={item.name}
                        items={[
                          {
                            icon: PlugZap,
                            label: '測試連線',
                            onClick: () => checkSource(item),
                          },
                          {
                            icon: Trash2,
                            label: '刪除…',
                            danger: true,
                            disabled: !!busy,
                            onClick: () => void remove([item]),
                          },
                        ]}
                      />
                    </>,
                  ],
                };
              })}
            />
          </div>
        ) : (
          <Empty icon={Clapperboard} title='還沒有接 Emby'>
            按「新增 Emby」，填網址和金鑰就能用。
          </Empty>
        )}
        {broken.map((item) => (
          <Note
            key={item.key}
            kind='bad'
            title={`「${item.name}」連不上`}
            acts={
              <>
                <Btn sm onClick={() => checkSource(item)}>
                  重新測試
                </Btn>
                <Btn sm disabled={!!busy} onClick={() => edit(item)}>
                  改網址
                </Btn>
                <Detail>{results[item.key]?.sub}</Detail>
              </>
            }
          >
            可能是那台沒開機，或網址改過。先確認它開著，再重新測試。
          </Note>
        ))}
        <List title='維護'>
          <Li
            icon={Eraser}
            name='清除快取'
            sub='封面或片名沒更新時用，會重新抓一次'
            disabled={!!busy}
            onClick={() => void clearCache()}
          />
          {owner && (
            <Li
              icon={FileDown}
              name='匯出設定'
              sub='存成檔案，搬家或備份用。只有站長看得到'
              disabled={!!busy}
              onClick={() => void exportSources()}
            />
          )}
          {owner && (
            <Li
              icon={FileUp}
              name='匯入設定'
              sub='代號一樣的會被取代，其他的會加進來。只有站長看得到'
              disabled={!!busy}
              onClick={() => file.current?.click()}
            />
          )}
        </List>
        <input
          ref={file}
          type='file'
          accept='.json,application/json'
          hidden
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = '';
            if (chosen) void importSources(chosen);
          }}
        />
        <div className='ui-savebar ui-aa-pick'>
          <b>
            選了 <span className='ui-num'>{picked.size}</span> 台
          </b>
          <Btn
            sm
            className='ui-only-m'
            onClick={() => setPicked(new Set(sources.map(({ key }) => key)))}
          >
            全選
          </Btn>
          <Btn sm disabled={!!busy} onClick={() => void enablePicked(true)}>
            啟用
          </Btn>
          <Btn sm disabled={!!busy} onClick={() => void enablePicked(false)}>
            停用
          </Btn>
          <Btn
            sm
            kind='dt'
            disabled={!!busy}
            onClick={() =>
              void remove(sources.filter(({ key }) => picked.has(key)))
            }
          >
            刪除…
          </Btn>
          <Btn sm onClick={() => setPicked(new Set())}>
            取消選取
          </Btn>
        </div>
      </div>
      {source && (
        <Sheet
          open
          wide
          onClose={editing.close}
          title={editing.at < 0 ? '新增 Emby' : '編輯 Emby'}
          foot={
            <Btn
              kind='p'
              wide
              busy={busy === 'source'}
              disabled={!!busy}
              onClick={() => void saveSource()}
            >
              儲存
            </Btn>
          }
        >
          <div className='ui-ab-b'>
            <div className='ui-ab-f ui-c2'>
              <Field
                label='名稱'
                placeholder='例如：客廳的 Emby'
                value={source.name}
                onChange={(event) => editing.set({ name: event.target.value })}
              />
              <Field
                label='代號'
                hint='英文、數字和底線，建立後不能改'
                placeholder='living'
                spellCheck={false}
                disabled={editing.at >= 0}
                value={source.key}
                onChange={(event) => editing.set({ key: event.target.value })}
              />
            </div>
            <div className='ui-ab-f'>
              <Field
                label='伺服器網址'
                type='url'
                placeholder='https://emby.example.com'
                value={source.ServerURL}
                onChange={(event) =>
                  editing.set({ ServerURL: event.target.value })
                }
              />
              <Pick
                label='怎麼登入'
                value={source.login}
                options={[
                  {
                    value: 'key',
                    label: 'API 金鑰',
                    body: (
                      <div className='ui-ab-f ui-c2'>
                        <Secret
                          label='API 金鑰'
                          hint='在 Emby 後台的「API 金鑰」新增'
                          value={source.ApiKey || ''}
                          onChange={(ApiKey) => editing.set({ ApiKey })}
                        />
                        <Field
                          label='使用者 ID'
                          hint='用哪個 Emby 使用者的影片庫'
                          spellCheck={false}
                          value={source.UserId || ''}
                          onChange={(event) =>
                            editing.set({ UserId: event.target.value })
                          }
                        />
                      </div>
                    ),
                  },
                  {
                    value: 'account',
                    label: '帳號密碼',
                    body: (
                      <div className='ui-ab-f ui-c2'>
                        <Field
                          label='帳號'
                          autoComplete='off'
                          value={source.Username || ''}
                          onChange={(event) =>
                            editing.set({ Username: event.target.value })
                          }
                        />
                        <Secret
                          label='密碼（沒設就不填）'
                          value={source.Password || ''}
                          onChange={(Password) => editing.set({ Password })}
                        />
                      </div>
                    ),
                  },
                ]}
                onChange={(login) => editing.set({ login })}
              />
            </div>
            <TestRow
              result={test.result}
              busy={test.busy}
              idleSub={
                source.ServerURL ? undefined : '填好網址和登入資料再按'
              }
              disabled={!source.ServerURL}
              onTest={() => void test.run(() => testEmby(embyOf(source)))}
            />
            <List>
              <Sw
                name='啟用這一台'
                sub='關掉後，影庫裡看不到它'
                checked={source.enabled}
                onChange={(enabled) => editing.set({ enabled })}
              />
            </List>
            <Fold title='進階' sub='播放方式、自訂標頭'>
              <p className='ui-dim'>影片打不開時才需要動這裡。</p>
              <List>
                <Sw
                  name='播放網址不要加 /emby'
                  sub='伺服器前面有反向代理時可能要開'
                  checked={!!source.removeEmbyPrefix}
                  onChange={(removeEmbyPrefix) =>
                    editing.set({ removeEmbyPrefix })
                  }
                />
                <Sw
                  name='播放網址加上 MediaSourceId'
                  sub='同一部片有好幾個版本卻播錯時打開'
                  checked={!!source.appendMediaSourceId}
                  onChange={(appendMediaSourceId) =>
                    editing.set({ appendMediaSourceId })
                  }
                />
                <Sw
                  name='一律轉成 mp4'
                  sub='瀏覽器放不出原始格式時用，比較吃伺服器'
                  checked={!!source.transcodeMp4}
                  onChange={(transcodeMp4) => editing.set({ transcodeMp4 })}
                />
                <Sw
                  name='影片經過這個網站再播'
                  sub='看的人連不到那台 Emby 時才開，會用到主機流量'
                  checked={!!source.proxyPlay}
                  onChange={(proxyPlay) => editing.set({ proxyPlay })}
                />
              </List>
              <div className='ui-ab-f ui-c2'>
                <Field
                  label='自訂 User-Agent'
                  hint='不填就照看的人用的瀏覽器'
                  placeholder='留空用預設'
                  spellCheck={false}
                  value={source.customUserAgent || ''}
                  onChange={(event) =>
                    editing.set({ customUserAgent: event.target.value })
                  }
                />
                <Field
                  label='自訂 X-Emby-Authorization'
                  hint='用帳號密碼登入時才有用'
                  placeholder='留空用預設'
                  spellCheck={false}
                  value={source.embyAuthorizationHeader || ''}
                  onChange={(event) =>
                    editing.set({
                      embyAuthorizationHeader: event.target.value,
                    })
                  }
                />
              </div>
            </Fold>
          </div>
        </Sheet>
      )}
    </>
  );
};

const nameList = (rows: { name: string }[]) =>
  rows.length > 3
    ? `${rows
        .slice(0, 3)
        .map((row) => row.name)
        .join('、')} 等 ${rows.length} 個來源`
    : rows.map((row) => row.name).join('、');

// 视频源配置组件
const VideoSourceConfig = ({
  config,
  refreshConfig,
  owner,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
  /** 設定檔只有站長能改 */
  owner: boolean;
}) => {
  const params = useSearchParams();
  const only = params.get('p') || 'all';
  const openFirst = params.get('do');
  const [panel, setPanel] = useState<string | null>(null);
  const [editing, setEditing] = useState<DataSource | null>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!openFirst) return;
    setPanel(openFirst);
    // 打開過就拿掉，重新整理才不會又跳出來
    replaceUrl('/admin?s=video');
  }, [openFirst]);

  const saved = useMemo(() => getAdminVideoSources(config), [config]);
  const {
    rows: sources,
    call,
    flip,
  } = useAdminRows(saved, (source) => source.key, '/api/admin/source', refreshConfig);
  const { check, failed, run, last, load, start } = useSourceCheck(saved);
  const results = check?.results ?? {};
  const special = new Set(config?.SpecialSourceApis || []);
  const checkable = sources.filter((s) => !isTVBoxBridgeSource(s.key));
  const inState = (state: string) =>
    sources.filter((s) =>
      state === 'off' ? s.disabled : results[s.key] === state
    );
  const bad = inState('bad');
  const empty = inState('empty');
  const off = inState('off');
  const checkedAt = check?.checkedAt ? when(check.checkedAt) : '';

  // 有問題的排最前面；檢查中先照舊的結果排，列才不會一直跳
  const rank = (source: DataSource) =>
    ({ bad: 0, empty: 1, ok: 2 }[results[source.key] ?? 'ok']);
  // 名稱多半是簡體，畫面上是轉過的繁體，照看到的打也要找得到
  const [plain, setPlain] = useState<OpenCCConverter>();
  useEffect(() => {
    void getInterfaceConverter('simplified').then((convert) => {
      if (convert) setPlain(() => convert);
    });
  }, []);
  const lower = (text: string) => (plain?.(text) ?? text).toLowerCase();
  const word = lower(query.trim());
  const shown = (
    { bad, empty, off }[only] ??
    [...sources].sort((a, b) => rank(a) - rank(b))
  ).filter(
    (source) =>
      !word ||
      lower(
        `${source.name}\n${source.key}\n${source.api}\n${source.detail ?? ''}`
      ).includes(word)
  );
  // 只算看得到的，換了篩選就不會動到沒看見的來源
  const chosen = shown.filter((source) => picked.has(source.key));

  const showOnly = (value: string) =>
    replaceUrl(
      value === 'all' ? '/admin?s=video' : `/admin?s=video&p=${value}`
    );

  const turn = async (rows: DataSource[], on: boolean) => {
    const what = on ? '啟用' : '停用';
    // 只送真的要改的，按「復原」才不會動到原本就是這樣的
    const keys = rows
      .filter((source) => !!source.disabled === on)
      .map((source) => source.key);
    if (!keys.length) {
      toast(`選的來源本來就${what}了`);
      return;
    }
    const act = on ? 'batch_enable' : 'batch_disable';
    const undo = on ? 'batch_disable' : 'batch_enable';
    if (!(await call({ action: act, keys }))) return;
    toast(`${what}了 ${keys.length} 個來源`, {
      act: '復原',
      onAct: () => call({ action: undo, keys }),
    });
  };

  const removeChosen = async () => {
    const mine = chosen.filter((source) => source.from !== 'config');
    const bridge = chosen.filter((source) => isTVBoxBridgeSource(source.key));
    const file = chosen.filter(
      (source) => source.from === 'config' && !isTVBoxBridgeSource(source.key)
    );
    const kept = [
      file.length > 0 &&
        `${nameList(file)}寫在設定檔裡，不會刪；${
          owner ? '要刪請到設定檔改' : '要刪請站長改設定檔'
        }。`,
      bridge.length > 0 && `${nameList(bridge)}在 TVBox 橋接管理，不會刪。`,
    ]
      .filter(Boolean)
      .join('');
    if (!mine.length) {
      toast(kept, { bad: true });
      return;
    }
    const sure = await confirmBox({
      title: '刪除選取的來源？',
      text: `會刪除${nameList(mine)}，不能復原。${kept}`,
      yes: mine.length === 1 ? `刪除${mine[0].name}` : `刪除 ${mine.length} 個來源`,
      danger: true,
    });
    if (!sure) return;
    const keys = mine.map((source) => source.key);
    if (!(await call({ action: 'batch_delete', keys }, '沒有刪除成功'))) return;
    setPicked(new Set());
    toast(`已經刪除 ${keys.length} 個來源`);
  };

  const removeOne = async (source: DataSource) => {
    const sure = await confirmBox({
      title: `刪除「${source.name}」？`,
      text: '收藏和觀看紀錄會留著，但不能再從這個來源播放。這個動作不能復原。只是暫時不用的話，停用就好。',
      yes: '刪除這個來源',
      danger: true,
    });
    if (!sure) return;
    if (await call({ action: 'delete', key: source.key }, '沒有刪除成功')) {
      setEditing(null);
      toast(`已經刪除「${source.name}」`);
    }
  };

  const saveSource = async (draft: DataSource) => {
    const { key, name, api, detail } = draft;
    const action = editing ? 'update' : 'add';
    if (!(await call({ action, key, name, api, detail }))) return false;
    // 這兩個開關各有自己的動作，有改才送
    const missed: string[] = [];
    const proxyMode = !!draft.proxyMode;
    if (
      proxyMode !== !!editing?.proxyMode &&
      !(await call({ action: 'toggle_proxy_mode', key, proxyMode }))
    ) {
      missed.push('「經由伺服器」');
    }
    if (
      !!draft.disabled !== !!editing?.disabled &&
      !(await call({ action: draft.disabled ? 'disable' : 'enable', key }))
    ) {
      missed.push('「啟用」');
    }
    if (missed.length) {
      toast(
        `「${name}」存好了，但${missed.join('和')}沒有改到，按「編輯」再改一次`,
        { bad: true }
      );
    } else if (editing && editing.api === api) {
      toast('已經儲存');
    } else {
      toast(
        `${editing ? '網址改過了' : '新增好了'}，檢查一次才知道能不能用`,
        { act: '檢查來源', onAct: () => setPanel('check') }
      );
    }
    return true;
  };

  const badge = (source: DataSource) => {
    if (isTVBoxBridgeSource(source.key)) {
      return <span className='ui-dim'>不用檢查</span>;
    }
    const state = (run ?? results)[source.key];
    if (state === 'ok') {
      return (
        <Badge kind='ok' icon={Check}>
          可以用
        </Badge>
      );
    }
    if (state === 'bad') {
      return (
        <Badge kind='bad' icon={CircleAlert}>
          連不上
        </Badge>
      );
    }
    if (state === 'empty') {
      return (
        <Badge kind='warn' icon={SearchX}>
          搜不到
        </Badge>
      );
    }
    if (run) {
      return (
        <Badge kind='on' icon={LoaderCircle}>
          檢查中
        </Badge>
      );
    }
    const waiting = failed ? '讀不到結果' : check ? '還沒檢查' : '讀取中…';
    return <span className='ui-dim'>{waiting}</span>;
  };

  const row = (source: DataSource) => {
    const bridge = isTVBoxBridgeSource(source.key);
    const proxy = bridge ? (
      <span className='ui-dim'>不適用</span>
    ) : (
      <RowSw
        label={`${source.name}經由伺服器`}
        checked={!!source.proxyMode}
        onChange={(proxyMode) =>
          flip(
            source,
            { proxyMode },
            { action: 'toggle_proxy_mode', key: source.key, proxyMode }
          )
        }
      />
    );
    return {
      id: source.key,
      label: source.name,
      cells: [
        <>
          {source.name}
          {bridge && (
            <>
              {' '}
              <Badge>TVBox</Badge>
            </>
          )}
          {special.has(source.key) && (
            <>
              {' '}
              <Badge>特殊</Badge>
            </>
          )}
          <small className='ui-aa-s'>
            代號 <span translate='no'>{source.key}</span>
          </small>
        </>,
        <span key='api' className='ui-hide-m ui-aa-u' translate='no'>
          {bridge ? 'TVBox 橋接' : source.api.replace(/^https?:\/\//, '')}
        </span>,
        badge(source),
        // 手機的卡片放不下，能編輯的來源改到編輯面板裡開
        source.from === 'config' && !bridge ? (
          proxy
        ) : (
          <span className='ui-hide-m'>{proxy}</span>
        ),
        <RowSw
          key='on'
          label={`啟用${source.name}`}
          checked={!source.disabled}
          onChange={(on) =>
            flip(
              source,
              { disabled: !on },
              { action: on ? 'enable' : 'disable', key: source.key }
            )
          }
        />,
        source.from === 'config' && !bridge && !owner ? (
          <span className='ui-dim'>寫在設定檔裡，要請站長改</span>
        ) : source.from === 'config' ? (
          <Btn
            sm
            kind='q'
            className='ui-aa-lnk'
            href={bridge ? '/admin?s=tvbox' : '/admin?s=file'}
          >
            {bridge ? '在橋接改' : '在設定檔改'}
          </Btn>
        ) : (
          <Btn
            sm
            aria-label={`編輯「${source.name}」`}
            onClick={() => setEditing(source)}
          >
            編輯
          </Btn>
        ),
      ],
    };
  };

  const nothing: Record<string, [string, string]> = {
    bad: ['沒有連不上的來源', '上次檢查時，每個來源都有回應。'],
    empty: ['沒有搜不到的來源', '上次檢查時，連得上的來源都找得到那部片。'],
    off: ['沒有停用的來源', '每個來源都開著。'],
  };
  const unchecked = !word && only !== 'off' && !check?.checkedAt;

  return (
    <>
      <AdminHead
        sub={
          <>
            <span className='ui-num'>{sources.length}</span> 個來源，
            <span className='ui-num'>{sources.length - off.length}</span> 個啟用
            {check && (
              <>
                {'　'}
                <span className='ui-aa-nb'>
                  {checkedAt ? `${checkedAt} 檢查過` : '還沒檢查過'}
                </span>
              </>
            )}
            {'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn
          kind='p'
          icon={Activity}
          busy={!!run}
          disabled={!checkable.length}
          onClick={() => setPanel('check')}
        >
          檢查來源
        </Btn>
        <Btn icon={Plus} onClick={() => setPanel('new')}>
          新增來源
        </Btn>
        <Btn icon={Ellipsis} onClick={() => setPanel('more')}>
          更多
        </Btn>
      </AdminHead>

      {failed && !run && (
        <div className='ui-aa-run'>
          <Note
            kind='bad'
            title='讀不到上次的檢查結果'
            acts={
              <Btn sm icon={RefreshCw} onClick={load}>
                再試一次
              </Btn>
            }
          >
            來源還是可以照常修改，只是不知道哪些連不上。
          </Note>
        </div>
      )}
      {last && !run && (
        <div className='ui-aa-run'>
          {last.broken ? (
            <Note
              kind='bad'
              title='檢查到一半斷線了'
              acts={
                <Btn sm icon={RefreshCw} onClick={() => start(last.title)}>
                  再檢查一次
                </Btn>
              }
            >
              這次的結果沒有存，下面還是上一次的。
            </Note>
          ) : (
            <Note
              kind='ok'
              title={`檢查完了，${Object.keys(results).length} 個裡有 ${
                inState('ok').length
              } 個可以用`}
              acts={
                bad.some((source) => !source.disabled) && (
                  <Btn
                    sm
                    onClick={() => turn(bad, false)}
                  >
                    停用連不上的來源
                  </Btn>
                )
              }
            >
              {bad.length + empty.length > 0 &&
                `${[
                  bad.length > 0 && `${bad.length} 個連不上`,
                  empty.length > 0 &&
                    `${empty.length} 個搜不到「${last.title}」`,
                ]
                  .filter(Boolean)
                  .join('，')}，都排在最前面。`}
            </Note>
          )}
        </div>
      )}
      {run && (
        <div className='ui-aa-run' role='status'>
          <b>
            <span className='ui-num'>{checkable.length}</span> 個來源，
            <span className='ui-num'>{Object.keys(run).length}</span> 個有結果了
          </b>
          <Bar
            value={Object.keys(run).length / checkable.length}
            label='檢查進度'
          />
          <small>
            全部一起檢查，每個最多等 10
            秒。先別離開這一頁，檢查完會自動換成結果。
          </small>
        </div>
      )}

      {sources.length === 0 ? (
        <Empty
          icon={Video}
          title='還沒有影片來源'
          acts={
            <>
              <Btn icon={Plus} onClick={() => setPanel('new')}>
                新增來源
              </Btn>
              {owner && <Btn href='/admin?s=file'>去設定檔貼上一整份</Btn>}
            </>
          }
        >
          要有來源，才搜尋得到影片。可以一個一個加，或
          {owner ? '' : '請站長'}在設定檔一次貼上全部。
        </Empty>
      ) : (
        <>
          <div className='ui-aa-bar'>
            <Field
              type='search'
              icon={Search}
              value={query}
              placeholder='用名稱或網址找'
              aria-label='用名稱或網址找'
              onChange={(event) => setQuery(event.target.value)}
            />
            <ScrollRow>
              {(
                [
                  ['all', '全部', sources.length],
                  ['bad', '連不上', bad.length],
                  ['empty', '搜不到', empty.length],
                  ['off', '已停用', off.length],
                ] as const
              ).map(([value, label, count]) => (
                <Chip
                  key={value}
                  on={only === value}
                  count={count}
                  onClick={() => showOnly(value)}
                >
                  {label}
                </Chip>
              ))}
            </ScrollRow>
          </div>

          {shown.length > 0 ? (
            <Tbl
              head={['來源', '網址', '檢查結果', '經由伺服器', '啟用', '']}
              rows={shown.map(row)}
              picked={picked}
              onPick={setPicked}
            />
          ) : (
            <Empty
              icon={SearchX}
              title={
                word
                  ? `找不到「${query.trim()}」`
                  : unchecked
                  ? '還沒檢查過'
                  : nothing[only]?.[0] ?? '沒有來源'
              }
              acts={
                unchecked ? (
                  <Btn
                    icon={Activity}
                    disabled={!!run}
                    onClick={() => setPanel('check')}
                  >
                    檢查來源
                  </Btn>
                ) : (
                  <Btn
                    onClick={() => {
                      setQuery('');
                      showOnly('all');
                    }}
                  >
                    看全部來源
                  </Btn>
                )
              }
            >
              {word
                ? '名稱、代號和網址都沒有這幾個字。'
                : unchecked
                ? '檢查一次，才知道哪些來源連不上。'
                : nothing[only]?.[1]}
            </Empty>
          )}

          {shown.length > 0 && (only === 'all' || only === 'empty') && (
            <p className='ui-dim ui-aa-tip'>
              「搜不到」不一定是壞掉，也可能剛好沒有那部片。換一個片名再檢查一次。
            </p>
          )}
          {shown.length > 0 && only !== 'empty' && (
            <p className='ui-dim ui-aa-tip'>
              「經由伺服器」打開後，影片由伺服器轉送：瀏覽器直接播不了時用，比較耗流量。勾選幾個來源，就能一起啟用、停用或刪除。
            </p>
          )}
        </>
      )}

      {chosen.length > 0 && (
        <div className='ui-savebar ui-aa-pick'>
          <b role='status'>
            選了 <span className='ui-num'>{chosen.length}</span> 個
          </b>
          <Btn
            sm
            className='ui-only-m'
            onClick={() => setPicked(new Set(shown.map((s) => s.key)))}
          >
            全選
          </Btn>
          <Btn sm onClick={() => turn(chosen, true)}>
            啟用
          </Btn>
          <Btn sm onClick={() => turn(chosen, false)}>
            停用
          </Btn>
          <Btn sm kind='dt' onClick={removeChosen}>
            刪除…
          </Btn>
          <Btn sm onClick={() => setPicked(new Set())}>
            取消選取
          </Btn>
        </div>
      )}

      {panel === 'check' && checkable.length > 0 && !run && (
        <CheckSheet
          total={sources.length}
          checkable={checkable.length}
          onStart={start}
          onClose={() => setPanel(null)}
        />
      )}
      {(editing || panel === 'new') && (
        <SourceSheet
          source={editing ?? undefined}
          badAt={
            editing && results[editing.key] === 'bad' ? checkedAt : undefined
          }
          onSave={saveSource}
          onDelete={editing ? () => removeOne(editing) : undefined}
          onClose={() => {
            setEditing(null);
            setPanel((now) => (now === 'new' ? null : now));
          }}
        />
      )}
      {panel === 'weight' && (
        <WeightSheet
          sources={sources}
          onSave={async (weights) => {
            const order = weights.map(({ key }) => key);
            const done = await call({
              action: 'batch_update_weights',
              weights,
              order,
            });
            if (done) toast('已經儲存新的順序');
            return !!done;
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'special' && (
        <SpecialSheet
          sources={sources}
          value={config?.SpecialSourceApis || []}
          onSave={async (keys) => {
            const done = await call({ action: 'set_special_sources', keys });
            if (done) toast('已經儲存');
            return !!done;
          }}
          onClose={() => setPanel(null)}
        />
      )}
      <Sheet
        open={panel === 'more'}
        onClose={() => setPanel(null)}
        title='更多'
      >
        <List>
          <Li
            icon={ListOrdered}
            name='調整先後順序'
            sub='搜尋結果誰排前面、先播哪個來源'
            disabled={!sources.length}
            onClick={() => setPanel('weight')}
          />
          <Li
            icon={EyeOff}
            name='特殊來源'
            sub='不出現在一般搜尋的來源'
            disabled={!sources.length}
            right={
              <>
                <span className='ui-val ui-num'>{special.size} 個</span>
                <ChevronRight className='ui-ic ui-chev' aria-hidden />
              </>
            }
            onClick={() => setPanel('special')}
          />
        </List>
        <List title='一次改全部'>
          {(
            [
              [CheckCircle, '全部啟用', '', off, true, '個停用中'],
              [
                CirclePause,
                '停用連不上的來源',
                '照上次檢查的結果',
                bad.filter((source) => !source.disabled),
                false,
                '個',
              ],
              [
                CirclePause,
                '停用搜不到的來源',
                '照上次檢查的結果',
                empty.filter((source) => !source.disabled),
                false,
                '個',
              ],
            ] as const
          ).map(([icon, name, sub, rows, on, unit]) => (
            <Li
              key={name}
              icon={icon}
              name={name}
              sub={!on && !check?.checkedAt ? '要先檢查過來源' : sub}
              disabled={!rows.length}
              right={
                <span className='ui-val ui-num'>
                  {rows.length} {unit}
                </span>
              }
              onClick={() => {
                setPanel(null);
                turn([...rows], on);
              }}
            />
          ))}
        </List>
      </Sheet>
    </>
  );
};

// 分类配置组件
const CategoryConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = useMemo(() => config?.CustomCategories || [], [config]);
  const idOf = (category: CustomCategory) =>
    `${category.query}:${category.type}`;
  const { rows, call, flip } = useAdminRows(
    saved,
    idOf,
    '/api/admin/category',
    refreshConfig
  );
  const { sorted, moved, move, reset } = useOrder(rows, idOf);

  const remove = async (category: CustomCategory, name: string) => {
    const sure = await confirmBox({
      title: `刪除「${name}」分類？`,
      text: '「自訂片單」頁會少掉這一類。只是暫時不用的話，關掉就好。',
      yes: '刪除分類',
      danger: true,
    });
    if (!sure) return;
    const { query, type } = category;
    if (await call({ action: 'delete', query, type }, '沒有刪除成功')) {
      toast(`已經刪除「${name}」`);
    }
  };

  const row = (category: CustomCategory, index: number) => {
    const name = category.name || category.query;
    const type = CATEGORY_TYPES.find((item) => item.value === category.type)
      ?.label;
    return {
      id: idOf(category),
      cells: [
        <span key='name' className='ui-ab-gr'>
          <Grip name={name} />
          <span>
            {name}
            <small className='ui-only-m'>
              {type}
              {'　'}關鍵字「{category.query}」
            </small>
          </span>
        </span>,
        <span key='type' className='ui-hide-m'>
          {type}
        </span>,
        <span key='query' className='ui-hide-m'>
          {category.query}
        </span>,
        <RowSw
          key='on'
          label={`開放「${name}」`}
          checked={!category.disabled}
          onChange={(on) =>
            flip(
              category,
              { disabled: !on },
              {
                action: on ? 'enable' : 'disable',
                query: category.query,
                type: category.type,
              }
            )
          }
        />,
        <More
          key='more'
          name={name}
          items={[
            {
              icon: ArrowUp,
              label: '往上移',
              disabled: index === 0,
              onClick: () => move(index, index - 1),
            },
            {
              icon: ArrowDown,
              label: '往下移',
              disabled: index === sorted.length - 1,
              onClick: () => move(index, index + 1),
            },
            ...(category.from === 'config'
              ? []
              : [
                  {
                    icon: Trash2,
                    label: '刪除…',
                    danger: true,
                    onClick: () => void remove(category, name),
                  },
                ]),
          ]}
        />,
      ],
    };
  };

  return (
    <>
      <AdminHead
        sub={
          <>
            這裡加的分類會出現在「自訂片單」頁{'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn icon={Plus} onClick={() => setAdding(true)}>
          新增分類
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        {sorted.length > 0 ? (
          <>
            <SortTbl
              head={['名稱', '類型', '搜尋的關鍵字', '開放', '']}
              rows={sorted.map(row)}
              onMove={move}
            />
            <p className='ui-dim'>
              按住名稱左邊的點，就能拖曳換順序，換好按「儲存順序」。寫在設定檔裡的分類不能刪，只能關掉。
            </p>
            <SaveBar
              changes={moved}
              save='儲存順序'
              busy={saving}
              onReset={reset}
              onSave={async () => {
                setSaving(true);
                const order = sorted.map(idOf);
                if (await call({ action: 'sort', order })) {
                  toast('已經儲存新的順序');
                }
                setSaving(false);
              }}
            />
          </>
        ) : (
          <Empty
            icon={Tags}
            title='還沒有自己加的分類'
            acts={
              <Btn icon={Plus} onClick={() => setAdding(true)}>
                新增分類
              </Btn>
            }
          >
            加一個分類，「自訂片單」頁就會照關鍵字列出豆瓣上的片。
          </Empty>
        )}
      </div>
      {adding && (
        <CategorySheet
          onSave={async (draft) => {
            const done = await call({ action: 'add', ...draft });
            if (done) toast('新增好了');
            return !!done;
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
};

const SCRIPT_STEPS = [
  { value: 'getSources', label: '列出來源', payload: {} },
  {
    value: 'search',
    label: '搜尋',
    payload: { keyword: '凡人修仙传', page: 1, sourceId: 'main' },
  },
  { value: 'recommend', label: '推薦', payload: { page: 1 } },
  {
    value: 'detail',
    label: '詳情',
    payload: { id: 'demo-id', sourceId: 'main' },
  },
  {
    value: 'resolvePlayUrl',
    label: '拿播放網址',
    payload: {
      sourceId: 'main',
      playUrl: 'https://example.com/video.m3u8',
      episodeIndex: 0,
    },
  },
];

interface ScriptHit {
  title?: string;
  name?: string;
}

interface ScriptTest {
  ok: boolean;
  durationMs?: number;
  logs?: string[];
  error?: string;
  /** 每一步回的東西不一樣，有清單的才數得出幾筆 */
  result?: ScriptHit[] | { list?: ScriptHit[] };
}

const VideoSourceScriptLab = () => {
  const router = useRouter();
  const wanted = useSearchParams().get('id');
  const [data, setData] = useState<{
    items: StandaloneSourceScript[];
    template: string;
  } | null>(null);
  const [failed, setFailed] = useState('');
  const [draft, setDraft] = useState<Partial<StandaloneSourceScript>>({});
  const [busy, setBusy] = useState('');
  const [more, setMore] = useState(false);
  const [step, setStep] = useState(SCRIPT_STEPS[0].value);
  const [payload, setPayload] = useState('{}');
  const [test, setTest] = useState<ScriptTest | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const load = async () => {
    try {
      const response = await fetch('/api/admin/source-script', {
        cache: 'no-store',
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || '伺服器沒有回應');
      setData({ items: body.items || [], template: body.template || '' });
      setFailed('');
      return true;
    } catch (error) {
      setFailed((error as Error).message);
      return false;
    }
  };
  useEffect(() => {
    load();
  }, []);

  const scripts = data?.items ?? [];
  const current =
    wanted === 'new'
      ? undefined
      : scripts.find((item) => item.id === wanted) ?? scripts[0];
  const saved = {
    key: current?.key ?? '',
    name: current?.name ?? '',
    description: current?.description ?? '',
    code: current?.code ?? data?.template ?? '',
  };
  const editor = { ...saved, ...draft };
  const changes = (['key', 'name', 'description', 'code'] as const).filter(
    (field) => editor[field] !== saved[field]
  ).length;

  // 換到別支腳本，沒存的內容和測試結果都不帶過去
  const editing = current?.id ?? 'new';
  const [shown, setShown] = useState(editing);
  if (shown !== editing) {
    setShown(editing);
    setDraft({});
    setTest(null);
  }

  const send = async (
    name: string,
    body: Record<string, unknown>,
    failed?: string
  ) => {
    setBusy(name);
    const done = await postAdmin('/api/admin/source-script', body, failed);
    const item: StandaloneSourceScript | undefined = done?.item;
    if (item) {
      // 有回那一支就直接換上，不用整份重讀；沒讀到時，剛存的才不會變回舊的
      setData(
        (prev) =>
          prev && {
            ...prev,
            items: [item, ...prev.items.filter(({ id }) => id !== item.id)],
          }
      );
    } else if (done) {
      await load();
    }
    setBusy('');
    return done;
  };
  const go = (id: string) => router.replace(`/admin?s=script&id=${id}`);

  const save = async () => {
    if (!editor.key.trim() || !editor.name.trim() || !editor.code.trim()) {
      toast('名稱、代號和程式都要填', { bad: true });
      return;
    }
    const done = await send('save', {
      action: 'save',
      id: current?.id,
      ...editor,
      enabled: current?.enabled ?? true,
    });
    if (!done) return;
    setDraft({});
    toast('已經儲存');
    if (!current) go(done.item.id);
  };

  const importFile = async (file: File) => {
    let items;
    try {
      const parsed = JSON.parse(await file.text());
      items = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      toast('這個檔案不是 JSON，沒有匯入', { bad: true });
      return;
    }
    const done = await send(
      'import',
      { action: 'import', items },
      '沒有匯入成功'
    );
    if (!done) return;
    toast(`匯入了 ${done.items.length} 支腳本`);
    if (done.items[0]) go(done.items[0].id);
  };

  const exportFile = () => {
    const { key, name, description, code } = editor;
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { key, name, description, code, enabled: current?.enabled ?? true },
            null,
            2
          ),
        ],
        { type: 'application/json' }
      )
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `${key}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const remove = async () => {
    if (!current) return;
    const sure = await confirmBox({
      title: `刪除「${current.name}」腳本？`,
      text: '程式會一起刪掉，不能復原。想留著可以先匯出。',
      yes: '刪除腳本',
      danger: true,
    });
    if (!sure) return;
    if (
      await send(
        'delete',
        { action: 'delete', id: current.id },
        '沒有刪除成功'
      )
    ) {
      setDraft({});
      router.replace('/admin?s=script');
      toast(`已經刪除「${current.name}」`);
    }
  };

  const runTest = async () => {
    let input;
    try {
      input = payload.trim() ? JSON.parse(payload) : {};
    } catch {
      setTest({ ok: false, error: '「傳進去的資料」不是正確的 JSON。' });
      return;
    }
    setBusy('test');
    try {
      const response = await fetch('/api/admin/source-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test',
          key: editor.key || 'test-script',
          name: editor.name || '测试脚本',
          code: editor.code,
          hook: step,
          payload: input,
        }),
      });
      setTest(await response.json());
    } catch {
      setTest({ ok: false, error: '連不上伺服器，看看網路再試一次。' });
    }
    setBusy('');
  };
  const found = Array.isArray(test?.result) ? test?.result : test?.result?.list;

  const actions = (
    <>
      <Btn icon={Plus} href='/admin?s=script&id=new'>
        新增腳本
      </Btn>
      <Btn icon={Ellipsis} onClick={() => setMore(true)}>
        更多
      </Btn>
    </>
  );
  const empty = data && !scripts.length && wanted !== 'new';

  return (
    <>
      <AdminHead sub='網站沒有搜尋網址時，用一段程式把它變成來源'>
        {data && !empty && actions}
      </AdminHead>
      <input
        ref={picker}
        type='file'
        accept='application/json,.json'
        hidden
        aria-label='選擇要匯入的 JSON 檔'
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) importFile(file);
        }}
      />

      {failed && (
        <div className='ui-aa-run'>
          <Note
            kind='bad'
            title='讀不到腳本'
            acts={
              <Btn sm icon={RefreshCw} onClick={load}>
                再試一次
              </Btn>
            }
          >
            {failed}
          </Note>
        </div>
      )}
      {!data && !failed && <RowsSkel count={4} />}
      {empty && (
        <Empty
          icon={FileCode}
          title='還沒有腳本'
          acts={
            <>
              <Btn kind='p' icon={Plus} href='/admin?s=script&id=new'>
                新增腳本
              </Btn>
              <Btn
                icon={Upload}
                busy={busy === 'import'}
                onClick={() => picker.current?.click()}
              >
                匯入 JSON 檔
              </Btn>
            </>
          }
        >
          大部分來源在「影片來源」填網址就能用。沒有搜尋網址的網站，才需要寫腳本。
        </Empty>
      )}

      {data && !empty && (
        <Split
          label='腳本'
          value={editing}
          items={[
            ...(current
              ? []
              : [
                  {
                    value: 'new',
                    label: '新的腳本',
                    href: '/admin?s=script&id=new',
                    icon: FileCode,
                  },
                ]),
            ...scripts.map((item) => ({
              value: item.id,
              label: `${item.name}${item.enabled ? '' : '　停用'}`,
              href: `/admin?s=script&id=${item.id}`,
              icon: FileCode,
            })),
          ]}
        >
          {current && (
            <List>
              <Sw
                name='啟用這支腳本'
                sub={`上次更新 ${when(current.updatedAt)}\u3000撥了就生效`}
                checked={current.enabled}
                disabled={busy === 'toggle'}
                onChange={() =>
                  send('toggle', { action: 'toggle_enabled', id: current.id })
                }
              />
            </List>
          )}
          <div className={current ? 'ui-aa-gap ui-aa-form' : 'ui-aa-form'}>
            <Field
              label='名稱'
              value={editor.name}
              placeholder='例：夜班片庫'
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
            <Field
              label='代號'
              value={editor.key}
              placeholder='例：night'
              autoCapitalize='none'
              hint='英文或數字，不能和別的腳本重複'
              onChange={(event) =>
                setDraft({ ...draft, key: event.target.value })
              }
            />
            <div className='ui-aa-full'>
              <Field
                label='說明（選填）'
                value={editor.description}
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
              />
            </div>
          </div>
          <div className='ui-aa-gap'>
            <Area
              label='程式'
              className='ui-ab-code'
              rows={15}
              wrap='off'
              spellCheck={false}
              autoCapitalize='none'
              translate='no'
              value={editor.code}
              onChange={(event) =>
                setDraft({ ...draft, code: event.target.value })
              }
            />
          </div>
          <SaveBar
            changes={changes}
            save='儲存腳本'
            busy={busy === 'save'}
            onSave={save}
            onReset={() => setDraft({})}
          />
          <Sec title='測試'>
            <div className='ui-aa-form'>
              <div className='ui-fd'>
                <span className='ui-fd-l'>要試哪一步</span>
                <Sel
                  label='要試哪一步'
                  value={step}
                  options={SCRIPT_STEPS}
                  onChange={(value) => {
                    setStep(value);
                    setTest(null);
                    setPayload(
                      JSON.stringify(
                        SCRIPT_STEPS.find((item) => item.value === value)
                          ?.payload,
                        null,
                        2
                      )
                    );
                  }}
                />
                <small>用上面還沒儲存的程式也能試。</small>
              </div>
              <Area
                label='傳進去的資料'
                rows={4}
                spellCheck={false}
                autoCapitalize='none'
                translate='no'
                hint='JSON 格式。有好幾條線路時加上 sourceId'
                value={payload}
                onChange={(event) => setPayload(event.target.value)}
              />
            </div>
            <div className='ui-acts'>
              <Btn
                icon={Play}
                busy={busy === 'test'}
                disabled={!editor.code.trim()}
                onClick={runTest}
              >
                執行測試
              </Btn>
            </div>
            {test && (
              <div className='ui-aa-gap ui-stack'>
                <Note
                  kind={test.ok ? 'ok' : 'bad'}
                  title={
                    test.ok
                      ? `${
                          found ? `找到 ${found.length} 筆，` : '測試成功，'
                        }花了 ${((test.durationMs ?? 0) / 1000).toFixed(1)} 秒`
                      : '測試沒有成功'
                  }
                >
                  {test.ok
                    ? found
                        ?.slice(0, 5)
                        .map((item) => item?.title || item?.name)
                        .filter(Boolean)
                        .join('、')
                    : test.error || '伺服器沒有說原因。'}
                </Note>
                <Fold title='完整結果和紀錄'>
                  <pre className='ui-aa-pre-t' translate='no'>
                    {JSON.stringify(test, null, 2)}
                  </pre>
                </Fold>
              </div>
            )}
          </Sec>
        </Split>
      )}

      <Sheet open={more} onClose={() => setMore(false)} title='更多'>
        <List>
          <Li
            icon={Upload}
            name='匯入 JSON 檔'
            sub='一次可以匯入好幾支'
            onClick={() => {
              setMore(false);
              picker.current?.click();
            }}
          />
          {editor.key && editor.name && editor.code && (
            <Li
              icon={Download}
              name={`匯出「${editor.name}」`}
              onClick={() => {
                setMore(false);
                exportFile();
              }}
            />
          )}
          <Li
            icon={RefreshCw}
            name='重新整理腳本清單'
            onClick={async () => {
              setMore(false);
              if (await load()) toast('已經重新整理');
            }}
          />
        </List>
        <List title='這支腳本'>
          {current ? (
            <Li
              icon={Trash2}
              name={<span className='ui-bad-t'>刪除「{current.name}」…</span>}
              onClick={() => {
                setMore(false);
                remove();
              }}
            />
          ) : (
            <Li
              icon={RotateCcw}
              name='換回範本'
              sub='程式變回剛新增時的樣子，名稱和代號會留著'
              onClick={() => {
                setMore(false);
                setDraft({ ...draft, code: saved.code });
              }}
            />
          )}
        </List>
      </Sheet>
    </>
  );
};

// 新增配置文件组件
const ConfigFileComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const subscription = config?.ConfigSubscribtion;
  const saved = useMemo(
    () => ({
      content: config?.ConfigFile || '',
      url: subscription?.URL || '',
      proxy: subscription?.Proxy || '',
      autoUpdate: Boolean(subscription?.AutoUpdate),
    }),
    [config, subscription]
  );

  return (
    <ConfigFileForm
      saved={saved}
      lastCheck={subscription?.LastCheck || ''}
      onFetch={async (url, proxy) => {
        const { configContent } = await sendJson<{ configContent?: string }>(
          '/api/admin/config_subscription/fetch',
          { url, proxy }
        );
        if (!configContent) throw new Error('這個網址沒有內容');
        return configContent;
      }}
      onSave={async (settings, lastCheck, settle) => {
        try {
          await sendJson('/api/admin/config_file', {
            configFile: settings.content,
            subscriptionUrl: settings.url,
            autoUpdate: settings.autoUpdate,
            lastCheckTime: lastCheck || new Date().toISOString(),
            proxy: settings.proxy,
          });
          settle();
          await refreshConfig();
          toast('設定檔存好了');
        } catch (error) {
          toast(`沒有存到：${reason(error)}`, { bad: true });
        }
      }}
    />
  );
};

/** 背景圖存成一行一個網址 */
const splitLines = (text = '') =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

// 个性化配置组件
const ThemeConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = useMemo((): ThemeSettings => {
    const theme = config?.ThemeConfig;
    return {
      // 沒寫 CSS 就等於用現成的配色
      enableBuiltInTheme:
        theme?.enableBuiltInTheme || !theme?.customCSS?.trim(),
      builtInTheme: theme?.builtInTheme || 'default',
      customCSS: theme?.customCSS || '',
      enableCache: theme?.enableCache !== false,
      cacheMinutes: theme?.cacheMinutes || 1440,
      progressThumbType: theme?.progressThumbType || 'default',
      progressThumbPresetId: theme?.progressThumbPresetId || '',
      progressThumbCustomUrl: theme?.progressThumbCustomUrl || '',
      loadingStyle: theme?.loadingStyle || 'talisman',
      rateBadgeStyle: theme?.rateBadgeStyle || 'flag',
      login: splitLines(theme?.loginBackgroundImage),
      register: splitLines(theme?.registerBackgroundImage),
      home: splitLines(theme?.homeBackgroundImage),
    };
  }, [config]);

  return (
    <ThemeForm
      saved={saved}
      onSave={async ({ login, register, home, ...settings }, settle) => {
        try {
          await sendJson('/api/admin/theme', {
            ...settings,
            loginBackgroundImage: splitLines(login.join('\n')).join('\n'),
            registerBackgroundImage: splitLines(register.join('\n')).join('\n'),
            homeBackgroundImage: splitLines(home.join('\n')).join('\n'),
          });
          settle();
          await refreshConfig();
          toast('外觀存好了，正在重新整理');
          // 配色在根版面直接寫進頁面，重新整理才會換
          setTimeout(() => window.location.reload(), 1000);
        } catch (error) {
          toast(`沒有存到：${reason(error)}`, { bad: true });
        }
      }}
    />
  );
};

// 音乐配置组件（已停用）
// const MusicConfigComponent = (...) => { ... }

// 新增站点配置组件
const SiteConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = useMemo((): SiteSettings => {
    const site = config?.SiteConfig ?? ({} as SiteSettings);
    return {
      SiteName: site.SiteName,
      Announcement: site.Announcement,
      SearchDownstreamMaxPage: site.SearchDownstreamMaxPage,
      SiteInterfaceCacheTime: site.SiteInterfaceCacheTime,
      DefaultLanguage: site.DefaultLanguage || 'browser',
      AnnouncementDisplayMode:
        site.AnnouncementDisplayMode === 'every' ? 'every' : 'once',
      DoubanProxyType: site.DoubanProxyType || 'cmliussss-cdn-tencent',
      DoubanProxy: site.DoubanProxy || '',
      DoubanImageProxyType:
        site.DoubanImageProxyType || 'cmliussss-cdn-tencent',
      DoubanImageProxy: site.DoubanImageProxy || '',
      FluidSearch: site.FluidSearch !== false,
      DanmakuSourceType: site.DanmakuSourceType || 'custom',
      DanmakuApiBase: site.DanmakuApiBase || 'http://localhost:9321',
      DanmakuApiToken: site.DanmakuApiToken || '87654321',
      DanmakuAutoLoadDefault: site.DanmakuAutoLoadDefault !== false,
      TMDBApiKey: site.TMDBApiKey || '',
      TMDBProxy: site.TMDBProxy || '',
      TMDBReverseProxy: site.TMDBReverseProxy || '',
      TMDBImageBaseUrl: site.TMDBImageBaseUrl || 'https://image.tmdb.org',
      BangumiDataSource: site.BangumiDataSource || 'direct',
      BangumiCustomBaseUrl: site.BangumiCustomBaseUrl || '',
      BangumiCustomImageBaseUrl: site.BangumiCustomImageBaseUrl || '',
      BangumiApiBaseUrl: site.BangumiApiBaseUrl || 'https://api.bgm.tv',
      BangumiImageBaseUrl: site.BangumiImageBaseUrl || '',
      BangumiProxy: site.BangumiProxy || '',
      AnimeScheduleDataSource: resolveAnimeScheduleDataSourceSetting(
        site.AnimeScheduleDataSource
      ),
      LiveChartProxy: site.LiveChartProxy || '',
      BannerDataSource: site.BannerDataSource || 'Douban',
      RecommendationDataSource: site.RecommendationDataSource || 'Mixed',
      LocalSettingsSyncMode: site.LocalSettingsSyncMode || 'off',
      PansouApiUrl: site.PansouApiUrl || '',
      PansouUsername: site.PansouUsername || '',
      PansouPassword: site.PansouPassword || '',
      PansouKeywordBlocklist: site.PansouKeywordBlocklist || '',
      MagnetProxy: site.MagnetProxy || '',
      MagnetMikanReverseProxy: site.MagnetMikanReverseProxy || '',
      MagnetDmhyReverseProxy: site.MagnetDmhyReverseProxy || '',
      MagnetAcgripReverseProxy: site.MagnetAcgripReverseProxy || '',
      MagnetNyaaReverseProxy: site.MagnetNyaaReverseProxy || '',
      EnableComments: site.EnableComments || false,
      AnalyticsEnabled: site.AnalyticsEnabled || false,
      AnalyticsProvider: site.AnalyticsProvider || 'umami',
      AnalyticsScriptUrl: site.AnalyticsScriptUrl || '',
      AnalyticsWebsiteId: site.AnalyticsWebsiteId || '',
      AnalyticsCustomScript: site.AnalyticsCustomScript || '',
    };
  }, [config]);

  return (
    <SiteForm
      saved={saved}
      onSave={async (patch, settle) => {
        try {
          await sendJson('/api/admin/site', patch);
          settle();
          await refreshConfig();
          toast('存好了，重新整理後整個網站才會換成新的設定', {
            act: '重新整理',
            onAct: () => window.location.reload(),
          });
        } catch (error) {
          toast(`沒有存到：${reason(error)}`, { bad: true });
        }
      }}
    />
  );
};

// 注册配置组件
const RegistrationConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = useMemo((): RegistrationSettings => {
    const site = config?.SiteConfig;
    return {
      EnableRegistration: site?.EnableRegistration || false,
      RequireRegistrationInviteCode:
        site?.RequireRegistrationInviteCode || false,
      RegistrationInviteCode: site?.RegistrationInviteCode || '',
      RegistrationRequireTurnstile: site?.RegistrationRequireTurnstile || false,
      LoginRequireTurnstile: site?.LoginRequireTurnstile || false,
      TurnstileSiteKey: site?.TurnstileSiteKey || '',
      TurnstileSecretKey: site?.TurnstileSecretKey || '',
      DefaultUserTags: site?.DefaultUserTags || [],
      EnableOIDCLogin: site?.EnableOIDCLogin || false,
      EnableOIDCRegistration: site?.EnableOIDCRegistration || false,
      OIDCIssuer: site?.OIDCIssuer || '',
      OIDCAuthorizationEndpoint: site?.OIDCAuthorizationEndpoint || '',
      OIDCTokenEndpoint: site?.OIDCTokenEndpoint || '',
      OIDCUserInfoEndpoint: site?.OIDCUserInfoEndpoint || '',
      OIDCClientId: site?.OIDCClientId || '',
      OIDCClientSecret: site?.OIDCClientSecret || '',
      OIDCButtonText: site?.OIDCButtonText || '',
      OIDCMinTrustLevel: site?.OIDCMinTrustLevel ?? 0,
    };
  }, [config]);

  return (
    <RegistrationForm
      saved={saved}
      groups={config?.UserConfig.Tags ?? []}
      onSave={async (settings, settle) => {
        try {
          await sendJson('/api/admin/site', {
            ...settings,
            RegistrationInviteCode: settings.RegistrationInviteCode.trim(),
          });
          settle();
          await refreshConfig();
          toast('註冊設定存好了');
        } catch (error) {
          toast(`沒有存到：${reason(error)}`, { bad: true });
        }
      }}
    />
  );
};

// 自定义去广告配置组件
// 默认去广告代码
const defaultAdFilterCode = `function filterAdsFromM3U8(type: string, m3u8Content: string): string {
  if (!m3u8Content) return '';

  // 广告关键字列表
  const adKeywords = [
    'sponsor',
    '/ad/',
    '/ads/',
    'advert',
    'advertisement',
    '/adjump',
    'redtraffic'
  ];

  // 按行分割M3U8内容
  const lines = m3u8Content.split('\\n');
  const filteredLines = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // 跳过 #EXT-X-DISCONTINUITY 标识
    if (line.includes('#EXT-X-DISCONTINUITY')) {
      i++;
      continue;
    }

    // 如果是 EXTINF 行，检查下一行 URL 是否包含广告关键字
    if (line.includes('#EXTINF:')) {
      // 检查下一行 URL 是否包含广告关键字
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const containsAdKeyword = adKeywords.some(keyword =>
          nextLine.toLowerCase().includes(keyword.toLowerCase())
        );

        if (containsAdKeyword) {
          // 跳过 EXTINF 行和 URL 行
          i += 2;
          continue;
        }
      }
    }

    // 保留当前行
    filteredLines.push(line);
    i++;
  }

  return filteredLines.join('\\n');
}`;

const CustomAdFilterConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  // 移除 TypeScript 类型注解，转换为纯 JavaScript
  const removeTypeAnnotations = (code: string): string => {
    return (
      code
        // 移除函数参数的类型注解：name: type
        .replace(
          /(\w+)\s*:\s*(string|number|boolean|any|void|never|unknown|object)\s*([,)])/g,
          '$1$3'
        )
        // 移除函数返回值类型注解：): type {
        .replace(
          /\)\s*:\s*(string|number|boolean|any|void|never|unknown|object)\s*\{/g,
          ') {'
        )
        // 移除变量声明的类型注解：const name: type =
        .replace(
          /(const|let|var)\s+(\w+)\s*:\s*(string|number|boolean|any|void|never|unknown|object)\s*=/g,
          '$1 $2 ='
        )
    );
  };

  const saved = config?.SiteConfig.CustomAdFilterCode || defaultAdFilterCode;
  const version = config?.SiteConfig.CustomAdFilterVersion;
  const [draft, setDraft] = useState<string | null>(null);
  const [wrong, setWrong] = useState('');
  const [saving, setSaving] = useState(false);
  const code = draft ?? saved;

  const save = async () => {
    try {
      new Function(
        'type',
        'm3u8Content',
        `${removeTypeAnnotations(
          code
        )}\nreturn filterAdsFromM3U8(type, m3u8Content);`
      );
    } catch (error) {
      setWrong((error as Error).message);
      toast('程式有錯，還沒儲存', { bad: true });
      return;
    }
    setWrong('');
    setSaving(true);
    const done = await postAdmin('/api/admin/site', {
      CustomAdFilterCode: code,
      CustomAdFilterVersion: Date.now(),
    });
    if (done) {
      await refreshConfig();
      setDraft(null);
      toast('已經儲存，使用者重新整理後就會套用');
    }
    setSaving(false);
  };

  const useDefault = async () => {
    const sure = await confirmBox({
      title: '換回預設的去廣告程式？',
      text: '你寫的內容會被蓋掉。想留著的話，先複製到別的地方。',
      yes: '換回預設',
      danger: true,
    });
    if (!sure) return;
    setDraft(defaultAdFilterCode);
    setWrong('');
    toast('換回預設了，按「儲存」才會生效');
  };

  return (
    <>
      <AdminHead sub='拿掉影片來源塞在片子裡的廣告，全站的人都套用' />
      <div className='ui-ab-b'>
        <div className='ui-ab-2'>
          <div className='ui-ab-b'>
            {wrong && (
              <Note kind='bad' title='程式有錯，還沒儲存'>
                <span translate='no'>{wrong}</span>
              </Note>
            )}
            <Area
              label='去廣告程式'
              className='ui-ab-code'
              rows={24}
              wrap='off'
              spellCheck={false}
              autoCapitalize='none'
              translate='no'
              value={code}
              onChange={(event) => setDraft(event.target.value)}
            />
            <div className='ui-ab-ver'>
              <small>
                {version
                  ? `現在用的是 ${when(version)} 存的版本`
                  : '現在用的是預設的程式'}
              </small>
              <Btn
                sm
                icon={RotateCcw}
                disabled={code === defaultAdFilterCode}
                onClick={useDefault}
              >
                還原成預設
              </Btn>
            </div>
            <SaveBar
              changes={code !== saved}
              busy={saving}
              onSave={save}
              onReset={() => {
                setDraft(null);
                setWrong('');
              }}
            />
          </div>
          <aside className='ui-ab-b ui-ab-s'>
            <h3 className='ui-lt'>寫的時候注意</h3>
            <ol className='ui-ab-ol'>
              <li>
                名稱要是 <code>filterAdsFromM3U8</code>，不能改。
              </li>
              <li>
                <code>type</code> 是影片來源的代號，<code>m3u8Content</code>{' '}
                是播放清單的內容。
              </li>
              <li>最後要回傳處理好的播放清單。</li>
              <li>可以用 TypeScript 寫，儲存時會自動轉換。</li>
            </ol>
            <h3 className='ui-lt'>儲存以後</h3>
            <p className='ui-dim'>
              會先檢查語法，寫錯就不會存，也會告訴你哪裡錯。存好後，使用者重新整理就換成新的。
            </p>
          </aside>
        </div>
      </div>
    </>
  );
};
// 小雅配置组件

const SuwayomiConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.SuwayomiConfig;
  const { draft, set, changes, changed, reset, settle } = useDraft({
    enabled: saved?.Enabled || false,
    serverURL: saved?.ServerURL || '',
    authMode: saved?.AuthMode || 'none',
    username: saved?.Username || '',
    password: saved?.Password || '',
    defaultLang: saved?.DefaultLang || 'zh',
    maxSources: String(saved?.MaxSources || 10),
  });
  const { busy, run } = useTask();
  const { serverURL, authMode, username, password, defaultLang } = draft;
  const login = {
    ServerURL: serverURL,
    AuthMode: authMode,
    Username: username,
    Password: password,
    DefaultLang: defaultLang,
  };
  const test = useTest(JSON.stringify(login), '連不上', HOST_HINT);
  const [agreeing, setAgreeing] = useState(false);
  const [sourceCount, setSourceCount] = useState('');

  useEffect(() => {
    if (!saved?.Enabled) return;
    fetch('/api/admin/manga-sources')
      .then((response) => response.json())
      .then(({ sources }: { sources: { enabled: boolean }[] }) =>
        setSourceCount(
          `${sources.length} 個來源，開放了 ${
            sources.filter((item) => item.enabled).length
          } 個。`
        )
      )
      .catch(() => {
        // 這裡只是順便寫有幾個，讀不到就不寫，點進去會說原因
      });
  }, [saved?.Enabled]);

  const handleTest = () =>
    test.run(async () => {
      const { message } = await sendJson<{ message?: string }>(
        '/api/admin/suwayomi',
        login
      );
      const count = message?.match(/\d+/)?.[0];
      return {
        title: '已連上',
        sub: count && (
          <>
            這個語言有 <span className='ui-num'>{count}</span> 個來源可以用
          </>
        ),
      };
    });

  const handleSave = async () => {
    if (!(await okToSave(changed('serverURL') && !!serverURL, test.result))) {
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await saveConfig({
        SuwayomiConfig: {
          Enabled: draft.enabled,
          ServerURL: serverURL,
          AuthMode: authMode,
          Username: authMode === 'none' ? '' : username,
          Password: authMode === 'none' ? '' : password,
          DefaultLang: defaultLang || 'zh',
          // 刻意不送 SourceIds：開放哪些來源由「管理漫畫來源」即時維護，
          // 後端會保留現值；這裡的是打開頁面時的舊值，送出去會蓋掉
          MaxSources: Math.max(1, parseInt(draft.maxSources) || 10),
        },
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const account = (
    <div className='ui-ab-f ui-c2'>
      <Field
        label='帳號'
        autoComplete='off'
        value={username}
        onChange={(event) => set({ username: event.target.value })}
      />
      <Secret
        label='密碼'
        value={password}
        onChange={(value) => set({ password: value })}
      />
    </div>
  );

  return (
    <>
      <AdminHead sub='漫畫從哪一台伺服器來' />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '架一台 Suwayomi，並在裡面裝好漫畫擴充。',
                '把它的網址貼到「伺服器網址」。',
                '測試連線後，到「漫畫來源」挑要開放哪幾個。',
              ]}
            </Steps>
            <p className='ui-dim'>
              這裡填的會優先使用。沒填時，才用架站時的環境變數。
            </p>
            <List title='相關'>
              <Li icon={BookImage} name='看看漫畫首頁' href='/manga' />
            </List>
          </>
        }
      >
        <List>
          <Sw
            name='開放漫畫'
            sub='關掉後，全站都看不到漫畫'
            checked={draft.enabled}
            onChange={(enabled) =>
              enabled ? setAgreeing(true) : set({ enabled })
            }
          />
        </List>
        <div className='ui-ab-f'>
          <Field
            label='伺服器網址'
            type='url'
            hint='你架的 Suwayomi 網址，只填到網域就好，後面不用加'
            placeholder='https://manga.example.com'
            value={serverURL}
            onChange={(event) => set({ serverURL: event.target.value })}
          />
          <Pick
            label='這台伺服器怎麼登入'
            value={authMode}
            options={[
              { value: 'none', label: '不用登入' },
              { value: 'basic_auth', label: '瀏覽器跳出帳密框', body: account },
              { value: 'simple_login', label: '網頁登入', body: account },
            ]}
            onChange={(value) => set({ authMode: value })}
          />
        </div>
        <TestRow
          result={test.result}
          busy={test.busy}
          idleSub={serverURL ? undefined : '填好網址再按'}
          disabled={!serverURL}
          onTest={() => void handleTest()}
        />
        <List title='來源'>
          <Li
            icon={Library}
            name='漫畫來源'
            sub={
              saved?.Enabled
                ? `${sourceCount}在這裡開關、測試、看誰比較穩`
                : '先開放漫畫並儲存，這裡才列得出來源'
            }
            href='/admin?s=manga&p=sources'
          />
        </List>
        <Fold title='進階' sub='語言、搜尋範圍'>
          <div className='ui-ab-f ui-c2'>
            <Field
              label='漫畫語言'
              hint='先列出這個語言的來源，中文填 zh'
              placeholder='zh'
              value={defaultLang}
              onChange={(event) => set({ defaultLang: event.target.value })}
            />
            <Unit
              label='一次搜尋最多查幾個來源'
              unit='個'
              hint='越多找得越全，也越慢。最少 1 個'
              min={1}
              value={draft.maxSources}
              onChange={(maxSources) => set({ maxSources })}
            />
          </div>
        </Fold>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
      <Agree
        name='漫畫'
        open={agreeing}
        onClose={() => setAgreeing(false)}
        onAgree={() => set({ enabled: true })}
      />
    </>
  );
};

const BOOK_LOGIN = { none: '不用', basic: '帳號密碼', header: '自訂標頭' };

const normalizeBookSource = (source: BookSource, index: number) => ({
  id: source.id?.trim() || `source_${index + 1}`,
  name: source.name?.trim() || `書庫 ${index + 1}`,
  type: 'opds' as const,
  url: source.url?.trim() || '',
  enabled: source.enabled !== false,
  authMode: source.authMode || 'none',
  username: source.authMode === 'none' ? '' : source.username?.trim() || '',
  password: source.authMode === 'none' ? '' : source.password || '',
  headerName:
    source.authMode === 'header' ? source.headerName?.trim() || '' : '',
  headerValue: source.authMode === 'header' ? source.headerValue || '' : '',
  searchTemplate: source.searchTemplate?.trim() || '',
  preferFormat: source.preferFormat?.length
    ? source.preferFormat
    : (['epub', 'pdf'] as ('epub' | 'pdf')[]),
  language: source.language?.trim() || '',
});

/** 目錄、搜尋各自拿不拿得到 */
const testBookSource = async (source: BookSource) => {
  const { results } = await sendJson<{
    results: {
      capability: { catalogSupported: boolean; searchSupported: boolean };
    }[];
  }>('/api/admin/opds', {
    Enabled: true,
    CacheTTL: 600_000,
    Sources: [source],
  }).catch((error) => {
    // 訊息只寫幾個可用，真正的原因在這一筆裡
    const why = error.data?.results?.[0]?.capability?.lastError;
    throw why ? new Error(why) : error;
  });
  const { catalogSupported, searchSupported } = results[0].capability;
  if (catalogSupported && searchSupported) {
    return { title: '目錄、搜尋', sub: '目錄和搜尋都可以用' };
  }
  return catalogSupported
    ? { title: '只有目錄', sub: '目錄可以用，這個書庫沒有提供搜尋' }
    : { title: '只有搜尋', sub: '搜尋可以用，拿不到目錄' };
};

const OPDSConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.OPDSConfig;
  const sources = (saved?.Sources || []).map(normalizeBookSource);
  const subscriptions = saved?.LegadoSubscriptions || [];
  const { draft, set, changes, reset, settle } = useDraft({
    enabled: saved?.Enabled || false,
    minutes: String((saved?.CacheTTL || 600_000) / 60_000),
  });
  const { busy, run } = useTask();
  const { results, check } = useChecks();
  const editing = useEditing<BookSource>();
  const source = editing.draft;
  const test = useTest(JSON.stringify(source), '連不上', HOST_HINT);
  const [agreeing, setAgreeing] = useState(false);
  const [legado, setLegado] = useState({ name: '', url: '' });

  const checkSource = (item: BookSource) =>
    void check(item.id, () => testBookSource(item));

  const checkAll = useRef(() => sources.forEach(checkSource));
  useEffect(() => checkAll.current(), []);

  /** 只送改的那幾項，沒送的由伺服器留著現在的，不會把別人剛改的蓋掉 */
  const save = (patch: Partial<NonNullable<AdminConfig['OPDSConfig']>>) =>
    saveConfig({ OPDSConfig: patch });

  const handleSave = () =>
    run('save', '沒有儲存成功', async () => {
      await save({
        Enabled: draft.enabled,
        CacheTTL: Math.max(
          60_000,
          Math.round(parseFloat(draft.minutes) * 60_000) || 600_000
        ),
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });

  const addSource = () => {
    let number = sources.length + 1;
    while (sources.some((item) => item.id === `source_${number}`)) number += 1;
    editing.open(
      normalizeBookSource(
        { id: `source_${number}`, name: `書庫 ${number}`, url: '' },
        number - 1
      )
    );
  };

  const saveSource = async () => {
    if (!source) return;
    // 編輯到一半，前面的可能被刪掉，位置會變；自己被刪掉了就加回最後面
    const was =
      editing.at < 0
        ? -1
        : sources.findIndex((other) => other.id === editing.saved?.id);
    const at = was < 0 ? sources.length : was;
    const item = normalizeBookSource(source, at);
    if (!/^https?:\/\//i.test(item.url)) {
      toast('書庫網址要用 http:// 或 https:// 開頭', { bad: true });
      return;
    }
    if (sources.some((other, index) => index !== at && other.id === item.id)) {
      toast(`代號「${item.id}」已經有別的書庫在用`, { bad: true });
      return;
    }
    if (!(await okToSave(editing.changed('url'), test.result))) return;
    await run('source', '沒有儲存成功', async () => {
      const next = [...sources];
      next[at] = item;
      await save({ Sources: next });
      checkSource(item);
      // 名單換成新的才收面板，馬上再按編輯才不會拿到舊的
      await refreshConfig();
      editing.done();
      toast(`已經儲存「${item.name}」`);
    });
  };

  const removeSource = async (item: BookSource) => {
    if (
      await confirmBox({
        title: `刪除「${item.name}」？`,
        text: '網址和登入資料會一起刪掉。之後要再用，得重新填一次。',
        yes: '刪除書庫',
        danger: true,
      })
    ) {
      await run(`del-${item.id}`, '沒有刪除', async () => {
        await save({ Sources: sources.filter(({ id }) => id !== item.id) });
        toast(`已經刪除「${item.name}」`);
        await refreshConfig();
      });
    }
  };

  const toggleSource = (item: BookSource) =>
    run(`on-${item.id}`, `「${item.name}」沒有改成功`, async () => {
      await save({
        Sources: sources.map((other) =>
          other.id === item.id ? { ...other, enabled: !item.enabled } : other
        ),
      });
      await refreshConfig();
    });

  const importLegado = () =>
    run('import', '沒有匯入', async () => {
      const { subscription } = await sendJson<{
        subscription?: { sourceCount?: number };
      }>('/api/admin/legado-subscriptions/import', legado);
      setLegado({ name: '', url: '' });
      toast(`匯入了 ${subscription?.sourceCount || 0} 個來源`);
      await refreshConfig();
    });

  const refreshLegado = async (id: string) => {
    await run(`legado-${id}`, '沒有更新', async () => {
      const { subscription } = await sendJson<{
        subscription?: { sourceCount?: number };
      }>(`/api/admin/legado-subscriptions/${encodeURIComponent(id)}/refresh`);
      toast(`更新好了，共 ${subscription?.sourceCount || 0} 個來源`);
    });
    // 失敗也重讀：連不上的原因會記在這個訂閱上
    await refreshConfig();
  };

  const removeLegado = async (item: (typeof subscriptions)[number]) => {
    if (
      await confirmBox({
        title: `刪除「${item.name}」？`,
        text: `裡面的 ${
          item.sourceCount || 0
        } 個來源會一起刪掉。之後要再用，得重新匯入。`,
        yes: '刪除訂閱',
        danger: true,
      })
    ) {
      await run(`legado-${item.id}`, '沒有刪除', async () => {
        await sendJson(
          `/api/admin/legado-subscriptions/${encodeURIComponent(item.id)}`,
          undefined,
          'DELETE'
        );
        toast(`已經刪除「${item.name}」`);
        await refreshConfig();
      });
    }
  };

  const toggleLegado = (item: (typeof subscriptions)[number]) =>
    run(`on-${item.id}`, `「${item.name}」沒有改成功`, async () => {
      await save({
        LegadoSubscriptions: subscriptions.map((other) =>
          other.id === item.id
            ? { ...other, enabled: other.enabled === false }
            : other
        ),
      });
      await refreshConfig();
    });

  const broken = sources.filter(({ id }) => results[id]?.ok === false);

  return (
    <>
      <AdminHead sub='書從哪些書庫來'>
        <Btn icon={Plus} disabled={!!busy} onClick={addSource}>
          新增書庫
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        <List>
          <Sw
            name='開放電子書'
            sub='關掉後，全站都看不到電子書'
            checked={draft.enabled}
            onChange={(enabled) =>
              enabled ? setAgreeing(true) : set({ enabled })
            }
          />
        </List>
        <h3 className='ui-lt'>書庫</h3>
        {sources.length ? (
          <>
            <p className='ui-dim'>
              <span className='ui-num'>{sources.length}</span> 個書庫，
              <span className='ui-num'>
                {sources.filter((item) => item.enabled).length}
              </span>{' '}
              個開放{'　'}
              <span className='ui-aa-nb'>開關撥了就生效</span>
            </p>
            <div className='ui-ab-tb'>
              <Tbl
                head={['名稱', '拿得到什麼', '登入', '開放', '']}
                rows={sources.map((item, index) => {
                  const result = results[item.id];
                  return {
                    id: item.id,
                    label: item.name,
                    cells: [
                      <>
                        {item.name}
                        <small className='ui-aa-s'>
                          {item.url.replace(/^https?:\/\//, '')}
                        </small>
                      </>,
                      result ? (
                        <Badge
                          kind={
                            !result.ok
                              ? 'bad'
                              : result.title === '目錄、搜尋'
                              ? 'ok'
                              : 'warn'
                          }
                          icon={
                            !result.ok
                              ? CircleAlert
                              : result.title === '目錄、搜尋'
                              ? CircleCheck
                              : AlertTriangle
                          }
                        >
                          {result.title}
                        </Badge>
                      ) : (
                        <span className='ui-dim'>檢查中</span>
                      ),
                      BOOK_LOGIN[item.authMode],
                      <RowSw
                        key='on'
                        label={`開放${item.name}`}
                        checked={item.enabled !== (busy === `on-${item.id}`)}
                        disabled={!!busy}
                        onChange={() => void toggleSource(item)}
                      />,
                      <>
                        <Btn
                          sm
                          disabled={!!busy}
                          onClick={() => editing.open(item, index)}
                        >
                          編輯
                        </Btn>
                        <More
                          name={item.name}
                          items={[
                            {
                              icon: PlugZap,
                              label: '測試連線',
                              onClick: () => checkSource(item),
                            },
                            {
                              icon: Trash2,
                              label: '刪除…',
                              danger: true,
                              disabled: !!busy,
                              onClick: () => void removeSource(item),
                            },
                          ]}
                        />
                      </>,
                    ],
                  };
                })}
              />
            </div>
          </>
        ) : (
          <Empty
            icon={Library}
            title='還沒有書庫'
            acts={
              <Btn icon={Plus} disabled={!!busy} onClick={addSource}>
                新增書庫
              </Btn>
            }
          >
            填一個 OPDS 書庫的網址，書就會出現在電子書裡。
          </Empty>
        )}
        {broken.map((item) => (
          <Note
            key={item.id}
            kind='bad'
            title={`「${item.name}」連不上`}
            acts={
              <>
                <Btn sm onClick={() => checkSource(item)}>
                  重新測試
                </Btn>
                <Btn
                  sm
                  disabled={!!busy}
                  onClick={() => editing.open(item, sources.indexOf(item))}
                >
                  改設定
                </Btn>
                <Detail>{results[item.id]?.sub}</Detail>
              </>
            }
          >
            可能是對方關機，或密碼、金鑰過期。先問管理的人，再按重新測試。
          </Note>
        ))}
        <Fold
          title='Legado 訂閱'
          sub={
            subscriptions.length ? (
              <>
                {'實驗中　已匯入 '}
                <span className='ui-num'>{subscriptions.length}</span> 個
              </>
            ) : (
              '實驗中　還沒有匯入'
            )
          }
        >
          <p className='ui-dim'>實驗中，只支援一部分寫法簡單的訂閱。</p>
          <div className='ui-ab-b' data-now>
            <div className='ui-ab-f ui-c2'>
              <Field
                label='訂閱網址'
                type='url'
                placeholder='https://example.com/books.json'
                value={legado.url}
                onChange={(event) =>
                  setLegado({ ...legado, url: event.target.value })
                }
              />
              <Field
                label='名稱（可不填）'
                placeholder='例如：朋友的書源'
                value={legado.name}
                onChange={(event) =>
                  setLegado({ ...legado, name: event.target.value })
                }
              />
            </div>
            <div>
              <Btn
                sm
                icon={Download}
                busy={busy === 'import'}
                disabled={!legado.url.trim() || !!busy}
                onClick={() => void importLegado()}
              >
                匯入訂閱
              </Btn>
            </div>
            {subscriptions.length > 0 && (
              <List>
                {subscriptions.map((item) => (
                  <Row
                    key={item.id}
                    name={item.name}
                    sub={
                      <>
                        <span className='ui-aa-s'>
                          {item.url.replace(/^https?:\/\//, '')}
                        </span>
                        {item.lastError ? (
                          <span className='ui-bad-t'>
                            上次更新時連不上，還在用舊的{' '}
                            <span className='ui-num'>
                              {item.sourceCount || 0}
                            </span>{' '}
                            個來源（{item.lastError}）
                          </span>
                        ) : (
                          <>
                            <span className='ui-num'>
                              {item.sourceCount || 0}
                            </span>{' '}
                            個來源
                            {item.lastSuccessAt && (
                              <>
                                {'　'}
                                {when(item.lastSuccessAt)} 更新
                              </>
                            )}
                          </>
                        )}
                      </>
                    }
                  >
                    <RowSw
                      label={`開放${item.name}`}
                      checked={
                        (item.enabled !== false) !== (busy === `on-${item.id}`)
                      }
                      disabled={!!busy}
                      onChange={() => void toggleLegado(item)}
                    />
                    <Btn
                      sm
                      busy={busy === `legado-${item.id}`}
                      disabled={!!busy}
                      aria-label={`更新${item.name}`}
                      onClick={() => void refreshLegado(item.id)}
                    >
                      更新
                    </Btn>
                    <Btn
                      sm
                      kind='dt'
                      disabled={!!busy}
                      aria-label={`刪除${item.name}`}
                      onClick={() => void removeLegado(item)}
                    >
                      刪除…
                    </Btn>
                  </Row>
                ))}
              </List>
            )}
          </div>
        </Fold>
        <Fold title='進階' sub='目錄更新時間'>
          <div className='ui-ab-f ui-c2 ui-aa-num'>
            <Unit
              label='書庫目錄多久重新抓一次'
              unit='分鐘'
              hint='最短 1 分鐘。越短越新，書庫的負擔也越大'
              min={1}
              value={draft.minutes}
              onChange={(minutes) => set({ minutes })}
            />
          </div>
        </Fold>
        <SaveBar
          changes={changes}
          busy={busy === 'save' || (changes > 0 && !!busy)}
          onSave={handleSave}
          onReset={reset}
        />
      </div>
      <Agree
        name='電子書'
        open={agreeing}
        onClose={() => setAgreeing(false)}
        onAgree={() => set({ enabled: true })}
      />
      {source && (
        <Sheet
          open
          onClose={editing.close}
          title={editing.at < 0 ? '新增書庫' : '編輯書庫'}
          foot={
            <Btn
              kind='p'
              busy={busy === 'source'}
              disabled={!!busy}
              onClick={() => void saveSource()}
            >
              儲存
            </Btn>
          }
        >
          <div className='ui-ab-b'>
            <div className='ui-ab-f ui-c2'>
              <Field
                label='名稱'
                value={source.name}
                onChange={(event) => editing.set({ name: event.target.value })}
              />
              <Field
                label='代號'
                hint='英文和數字，不能和其他書庫一樣'
                value={source.id}
                onChange={(event) => editing.set({ id: event.target.value })}
              />
            </div>
            <div className='ui-ab-f'>
              <Field
                label='書庫網址'
                type='url'
                hint='書庫的 OPDS 目錄網址'
                placeholder='https://example.com/opds'
                value={source.url}
                onChange={(event) => editing.set({ url: event.target.value })}
              />
              <Pick
                label='怎麼登入'
                value={source.authMode || 'none'}
                options={[
                  { value: 'none', label: '不用登入' },
                  {
                    value: 'basic',
                    label: '帳號密碼',
                    body: (
                      <div className='ui-ab-f ui-c2'>
                        <Field
                          label='帳號'
                          autoComplete='off'
                          value={source.username}
                          onChange={(event) =>
                            editing.set({ username: event.target.value })
                          }
                        />
                        <Secret
                          label='密碼'
                          value={source.password || ''}
                          onChange={(password) => editing.set({ password })}
                        />
                      </div>
                    ),
                  },
                  {
                    value: 'header',
                    label: '自訂標頭',
                    body: (
                      <div className='ui-ab-f ui-c2'>
                        <Field
                          label='標頭名稱'
                          placeholder='X-Example-Key'
                          value={source.headerName}
                          onChange={(event) =>
                            editing.set({ headerName: event.target.value })
                          }
                        />
                        <Secret
                          label='標頭內容'
                          value={source.headerValue || ''}
                          onChange={(headerValue) =>
                            editing.set({ headerValue })
                          }
                        />
                      </div>
                    ),
                  },
                ]}
                onChange={(authMode) => editing.set({ authMode })}
              />
            </div>
            <TestRow
              result={
                test.result?.ok
                  ? { ...test.result, title: '已連上' }
                  : test.result
              }
              busy={test.busy}
              idleSub={source.url.trim() ? undefined : '填好網址再按'}
              disabled={!source.url.trim()}
              onTest={() =>
                void test.run(() =>
                  testBookSource(normalizeBookSource(source, 0))
                )
              }
            />
            <Fold title='進階' sub='語言、搜尋網址'>
              <div className='ui-ab-f ui-c2'>
                <Field
                  label='書的語言'
                  placeholder='zh'
                  value={source.language}
                  onChange={(event) =>
                    editing.set({ language: event.target.value })
                  }
                />
                <Field
                  label='搜尋網址'
                  hint='通常不用填，書庫沒說怎麼搜尋時才要。{searchTerms} 會換成搜尋的字'
                  placeholder='https://example.com/search?q={searchTerms}'
                  value={source.searchTemplate}
                  onChange={(event) =>
                    editing.set({ searchTemplate: event.target.value })
                  }
                />
              </div>
            </Fold>
          </div>
        </Sheet>
      )}
    </>
  );
};

const XiaoyaConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.XiaoyaConfig;
  const { draft, set, changes, changed, reset, settle } = useDraft({
    enabled: saved?.Enabled || false,
    serverURL: saved?.ServerURL || '',
    login: saved?.Token || !saved?.Username ? 'token' : 'account',
    token: saved?.Token || '',
    username: saved?.Username || '',
    password: saved?.Password || '',
    original: saved?.DisableVideoPreview || false,
  });
  const { busy, run } = useTask();
  const login = {
    ServerURL: draft.serverURL,
    // 只送選的那一種，另一種清掉。兩種都有時伺服器會先用金鑰；金鑰留空就不登入
    Token: draft.login === 'token' ? draft.token : '',
    Username: draft.login === 'account' ? draft.username : '',
    Password: draft.login === 'account' ? draft.password : '',
  };
  const test = useTest(JSON.stringify(login), '連不上', HOST_HINT);

  const handleTest = () =>
    test.run(async () => {
      await sendJson('/api/admin/xiaoya', { action: 'test', ...login });
      return { title: '已連上', sub: '讀得到資料夾，可以開放了' };
    });

  const handleSave = async () => {
    if (draft.enabled && !draft.serverURL.trim()) {
      toast('要開放小雅，先填它的網址', { bad: true });
      return;
    }
    if (
      !(await okToSave(changed('serverURL') && !!draft.serverURL, test.result))
    ) {
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/xiaoya', {
        action: 'save',
        Enabled: draft.enabled,
        ...login,
        DisableVideoPreview: draft.original,
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  return (
    <>
      <AdminHead
        sub={
          !saved?.ServerURL
            ? '還沒設定'
            : saved.Enabled
            ? '在私人影庫裡看小雅的影片'
            : '設定好了，還沒開放'
        }
      />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '一台已經架好的小雅。',
                '它的網址，還有金鑰或帳號密碼。',
              ]}
            </Steps>
            <h3 className='ui-lt'>海報從哪裡來</h3>
            <p className='ui-dim'>
              資料夾名稱裡有 TMDB 編號，例如「夜航燈塔 (2026)
              {' {tmdb-000000}'}」，就會自動對到海報和簡介。資料夾裡有 NFO
              檔和圖片時，直接用裡面的。
            </p>
          </>
        }
      >
        <p>
          小雅是別人整理好的影片目錄。接上後，私人影庫會多一個「小雅」，點開哪個資料夾才讀哪個，不用先掃描。
        </p>
        <ol className='ui-ab-st'>
          <li>
            <h3>填小雅的網址</h3>
            <Field
              aria-label='小雅的網址'
              type='url'
              hint='你架的小雅 Alist 網址，連接埠也要寫'
              placeholder='https://xiaoya.example.com'
              value={draft.serverURL}
              onChange={(event) => set({ serverURL: event.target.value })}
            />
          </li>
          <li>
            <h3>選登入方式</h3>
            <Pick
              label='小雅怎麼登入'
              hideLabel
              value={draft.login}
              options={[
                {
                  value: 'token',
                  label: '金鑰（建議）',
                  body: (
                    <Secret
                      label='金鑰'
                      hint='在小雅的 Alist 後台「設定」裡複製'
                      value={draft.token}
                      onChange={(token) => set({ token })}
                    />
                  ),
                },
                {
                  value: 'account',
                  label: '帳號密碼',
                  body: (
                    <div className='ui-ab-f ui-c2'>
                      <Field
                        label='帳號'
                        autoComplete='off'
                        placeholder='還沒填'
                        value={draft.username}
                        onChange={(event) =>
                          set({ username: event.target.value })
                        }
                      />
                      <Secret
                        label='密碼'
                        hint='沒設密碼就留空'
                        value={draft.password}
                        onChange={(password) => set({ password })}
                      />
                    </div>
                  ),
                },
              ]}
              onChange={(value) => set({ login: value })}
            />
          </li>
          <li>
            <h3>測試看看</h3>
            <TestRow
              result={test.result}
              busy={test.busy}
              idleSub={draft.serverURL ? undefined : '填好網址再按'}
              disabled={!draft.serverURL}
              onTest={() => void handleTest()}
            />
          </li>
        </ol>
        <List>
          <Sw
            name='開放小雅'
            sub='測試連得上，再打開'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </List>
        <Fold title='進階' sub='畫質'>
          <List>
            <Sw
              name='直接播原始檔'
              sub='不用小雅的預覽畫質。畫質最好，也最吃網路'
              checked={draft.original}
              onChange={(original) => set({ original })}
            />
          </List>
        </Fold>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
    </>
  );
};

// Telegram Bot 配置组件
const TelegramConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.TelegramConfig;
  const { draft, set, changes, reset, settle } = useDraft({
    enabled: Boolean(saved?.enabled),
    botToken: saved?.botToken || '',
    botUsername: saved?.botUsername || '',
    webhookSecret: saved?.webhookSecret || '',
    apiProxy: saved?.apiProxy || '',
    apiBaseUrl: saved?.apiBaseUrl || '',
    loginEnabled: saved?.loginEnabled !== false,
    bindingEnabled: saved?.bindingEnabled !== false,
    registrationEnabled: saved?.registrationEnabled === true,
    notificationsEnabled: saved?.notificationsEnabled !== false,
    defaultNotifications: saved?.defaultNotifications !== false,
  });
  const { busy, run } = useTask();
  const [chatId, setChatId] = useState('');
  const { enabled, botToken, botUsername, webhookSecret } = draft;
  const { apiProxy, apiBaseUrl } = draft;
  const next = { ...draft, botUsername: botUsername.trim().replace(/^@/, '') };
  const origin = window.location.origin;
  const webhook = `${origin}/api/telegram/webhook/`;
  const hook = useTest(
    JSON.stringify([botToken, webhookSecret, apiProxy, apiBaseUrl]),
    '沒有設定成功'
  );
  const test = useTest(
    JSON.stringify([chatId, botToken, apiProxy, apiBaseUrl]),
    '沒有傳出去',
    '先檢查金鑰和 Chat ID。對方要先傳過訊息給機器人，它才傳得過去'
  );

  const handleSave = async () => {
    if (enabled && (!botToken.trim() || !next.botUsername)) {
      toast('要開放 Telegram，先填機器人的帳號和金鑰', { bad: true });
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/telegram', { action: 'save', config: next });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const handleSetWebhook = () =>
    hook.run(async () => {
      if (!enabled) throw new Error('先打開「開放 Telegram」再按');
      if (!botToken.trim() || !next.botUsername || !webhookSecret.trim()) {
        throw new Error('先填好下面的帳號、金鑰和接收暗號再按');
      }
      return sendJson('/api/admin/telegram', {
        action: 'set_webhook',
        config: next,
        webhookUrl: `${webhook}${webhookSecret}`,
        origin,
      }).then(
        () => ({ title: '設定好了' }),
        (error) => {
          const { status, body, statusText } = error.data?.telegram ?? {};
          return {
            ok: false,
            title: '沒有設定成功',
            sub: '先檢查金鑰對不對。Telegram 只收 https 開頭的網址；主機連不到 Telegram 的話，要填「進階」裡的代理伺服器',
            raw: status
              ? `${error.message}（Telegram 回應 ${status}：${
                  body || statusText || '沒有說明'
                }）`
              : error.message,
          };
        }
      );
    });

  const handleTest = () =>
    test.run(async () => {
      await sendJson('/api/admin/telegram', {
        action: 'test',
        config: next,
        testChatId: chatId.trim(),
      });
      return { title: '傳出去了', sub: '到 Telegram 看看有沒有收到' };
    });


  const hookButton = (
    <Btn sm busy={hook.busy} onClick={() => void handleSetWebhook()}>
      一鍵設定
    </Btn>
  );

  return (
    <>
      <AdminHead sub='用 Telegram 登入、收通知' />
      <Cols
        side={
          <>
            <List title='使用者可以做什麼'>
              <Sw
                name='可以綁定帳號'
                checked={draft.bindingEnabled}
                onChange={(bindingEnabled) => set({ bindingEnabled })}
              />
              <Sw
                name='可以用 Telegram 登入'
                checked={draft.loginEnabled}
                onChange={(loginEnabled) => set({ loginEnabled })}
              />
              <Sw
                name='可以用 Telegram 註冊'
                sub='傳「/register 帳號 密碼」給機器人就能註冊'
                checked={draft.registrationEnabled}
                onChange={(registrationEnabled) => set({ registrationEnabled })}
              />
              <Sw
                name='傳送通知'
                checked={draft.notificationsEnabled}
                onChange={(notificationsEnabled) =>
                  set({ notificationsEnabled })
                }
              />
              <Sw
                name='新綁定的人預設收通知'
                checked={draft.defaultNotifications}
                onChange={(defaultNotifications) =>
                  set({ defaultNotifications })
                }
              />
            </List>
            <Fold title='進階' sub='主機連不到 Telegram 時才需要'>
              <div className='ui-ab-f'>
                <Field
                  label='代理伺服器'
                  hint='主機連不到 Telegram 時用。架在 Cloudflare 上時沒有作用'
                  placeholder='http://proxy.example.com:7890'
                  value={apiProxy}
                  onChange={(event) => set({ apiProxy: event.target.value })}
                />
                <Field
                  label='改用別的 API 網址'
                  type='url'
                  hint='不填就用 Telegram 官方的'
                  placeholder='https://telegram-api.example.com'
                  value={apiBaseUrl}
                  onChange={(event) => set({ apiBaseUrl: event.target.value })}
                />
              </div>
            </Fold>
            <Steps title='要準備什麼'>
              {[
                '在 Telegram 找 BotFather，傳 /newbot。',
                '把它給你的帳號和金鑰貼過來。',
                '填一個接收暗號，按「一鍵設定」。',
              ]}
            </Steps>
          </>
        }
      >
        <List>
          <Sw
            name='開放 Telegram'
            sub='打開後，登入頁和帳號頁會多出 Telegram'
            checked={enabled}
            onChange={(value) => set({ enabled: value })}
          />
        </List>
        {!hook.result ? (
          <Note
            kind='warn'
            title='第一次用，要按一次「一鍵設定」'
            acts={hookButton}
          >
            告訴 Telegram
            把訊息送到這個網站。先填好下面三格再按。之後換了網址、金鑰或暗號，要再按一次。
          </Note>
        ) : (
          <Note
            kind={hook.result.ok ? 'ok' : 'bad'}
            title={hook.result.title}
            acts={
              !hook.result.ok && (
                <>
                  {hookButton}
                  {hook.result.raw && <Detail>{hook.result.raw}</Detail>}
                </>
              )
            }
          >
            {hook.result.ok
              ? `Telegram 會把訊息送到這個網站。${
                  changes ? '記得按「儲存」，不然收不到。' : ''
                }`
              : hook.result.sub}
          </Note>
        )}
        <h3 className='ui-lt'>機器人</h3>
        <div className='ui-ab-f ui-c2'>
          <Field
            label='帳號'
            hint='不用加 @'
            placeholder='example_bot'
            value={botUsername}
            onChange={(event) => set({ botUsername: event.target.value })}
          />
          <Secret
            label='金鑰（Bot Token）'
            hint='在 Telegram 找 BotFather 拿'
            value={botToken}
            onChange={(value) => set({ botToken: value })}
          />
          <Secret
            label='接收暗號（Webhook Secret）'
            hint='自己打一長串亂碼，別人才不能冒充'
            value={webhookSecret}
            onChange={(value) => set({ webhookSecret: value })}
          />
        </div>
        <div className='ui-ab-cp'>
          <span>
            <b>接收網址</b>
            <small>{webhookSecret ? `${webhook}暗號` : '填好暗號才有'}</small>
          </span>
          <Btn
            sm
            icon={Copy}
            disabled={!webhookSecret}
            onClick={() => void copyText(`${webhook}${webhookSecret}`)}
          >
            複製
          </Btn>
        </div>
        <h3 className='ui-lt'>傳一則試試看</h3>
        <Field
          label='傳給誰（Chat ID）'
          hint='個人或群組的編號'
          placeholder='000000000'
          value={chatId}
          onChange={(event) => setChatId(event.target.value)}
        />
        <TestRow
          label='傳測試訊息'
          idle='還沒傳過'
          idleSub={
            botToken && chatId.trim() ? undefined : '填好金鑰和 Chat ID 再傳'
          }
          result={test.result}
          busy={test.busy}
          disabled={!botToken || !chatId.trim()}
          onTest={() => void handleTest()}
        />
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
    </>
  );
};

// 邮件配置组件
const EmailConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const saved = config?.EmailConfig;
  const { draft, set, changes, reset, settle } = useDraft({
    enabled: saved?.enabled || false,
    provider: saved?.provider || 'smtp',
    host: saved?.smtp?.host || '',
    port: String(saved?.smtp?.port || 587),
    secure: saved?.smtp?.secure || false,
    user: saved?.smtp?.user || '',
    password: saved?.smtp?.password || '',
    from: saved?.smtp?.from || '',
    apiKey: saved?.resend?.apiKey || '',
    resendFrom: saved?.resend?.from || '',
  });
  const { busy, run } = useTask();
  const [testEmail, setTestEmail] = useState('');

  const buildConfig = (value: typeof draft): AdminConfig['EmailConfig'] => ({
    enabled: value.enabled,
    provider: value.provider,
    smtp:
      value.provider === 'smtp'
        ? {
            host: value.host.trim(),
            port: parseInt(value.port),
            secure: value.secure,
            user: value.user.trim(),
            password: value.password,
            from: value.from.trim(),
          }
        : undefined,
    resend:
      value.provider === 'resend'
        ? { apiKey: value.apiKey.trim(), from: value.resendFrom.trim() }
        : undefined,
  });
  // 有沒有開放不影響寄得出去寄不出去
  const testBody = (value: typeof draft) => ({
    action: 'test',
    config: { ...buildConfig(value), enabled: true },
    testEmail,
  });
  const test = useTest(
    JSON.stringify(testBody(draft)),
    '寄不出去',
    draft.provider === 'smtp'
      ? '先檢查主機、連接埠、帳號和密碼'
      : '先檢查 API 金鑰和寄件人'
  );
  const filled =
    draft.provider === 'smtp'
      ? draft.host && parseInt(draft.port) && draft.user && draft.from
      : draft.apiKey && draft.resendFrom;

  const sendTest = (value: typeof draft) => {
    const body = testBody(value);
    return test.run(async () => {
      await sendJson('/api/admin/email', body);
      return { title: '寄出去了', sub: '去收信看看，沒看到就找垃圾信' };
    }, JSON.stringify(body));
  };

  const handleSave = async () => {
    if (draft.enabled && !filled) {
      toast(
        draft.provider === 'smtp'
          ? '要開放郵件通知，先填主機、連接埠、帳號和寄件人'
          : '要開放郵件通知，先填 API 金鑰和寄件人',
        { bad: true }
      );
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/email', {
        action: 'save',
        config: buildConfig(draft),
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  return (
    <>
      <AdminHead
        sub={
          saved?.enabled
            ? '收藏的片更新時，寄信通知使用者'
            : saved?.smtp?.host || saved?.resend?.apiKey
            ? '現在關著，家人收不到更新通知'
            : '還沒設定，家人收不到更新通知'
        }
      />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '一個能用來寄信的信箱，或 Resend 帳號。',
                '打開「開放郵件通知」，填好寄信的資料。',
                '寄一封測試信，收到了再儲存。',
              ]}
            </Steps>
            <h3 className='ui-lt'>什麼時候會寄</h3>
            <p className='ui-dim'>
              使用者收藏的片有新的一集時。要不要收，每個人在自己的設定裡決定。
            </p>
            <List title='相關'>
              <Li icon={Mail} name='使用者看到的設定' href='/settings/mail' />
            </List>
          </>
        }
      >
        <List>
          <Sw
            name='開放郵件通知'
            sub='打開後，使用者可以在設定裡填信箱'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </List>
        <Pick
          label='從哪裡寄'
          value={draft.provider}
          options={[
            {
              value: 'smtp',
              label: '自己的信箱（SMTP）',
              body: (
                <>
                  <div className='ui-ab-f ui-c2'>
                    <Field
                      label='主機'
                      placeholder='smtp.example.com'
                      value={draft.host}
                      onChange={(event) => set({ host: event.target.value })}
                    />
                    <Field
                      label='連接埠'
                      type='number'
                      hint='多半是 465 或 587'
                      placeholder='587'
                      value={draft.port}
                      onChange={(event) => set({ port: event.target.value })}
                    />
                    <Field
                      label='帳號'
                      autoComplete='off'
                      placeholder='通常就是信箱'
                      value={draft.user}
                      onChange={(event) => set({ user: event.target.value })}
                    />
                    <Secret
                      label='密碼'
                      hint='很多信箱要另外申請「應用程式密碼」'
                      value={draft.password}
                      onChange={(password) => set({ password })}
                    />
                    <Field
                      label='寄件人'
                      type='email'
                      placeholder='noreply@example.com'
                      value={draft.from}
                      onChange={(event) => set({ from: event.target.value })}
                    />
                  </div>
                  <List>
                    <Sw
                      name='加密連線（SSL/TLS）'
                      sub='連接埠是 465 時要打開'
                      checked={draft.secure}
                      onChange={(secure) => set({ secure })}
                    />
                  </List>
                </>
              ),
            },
            {
              value: 'resend',
              label: 'Resend',
              body: (
                <div className='ui-ab-f ui-c2'>
                  <Secret
                    label='API 金鑰'
                    hint={
                      <>
                        在 Resend 的「
                        <a
                          className='ui-ab-l'
                          href='https://resend.com/api-keys'
                          target='_blank'
                          rel='noopener noreferrer'
                        >
                          API Keys
                        </a>
                        」建立
                      </>
                    }
                    value={draft.apiKey}
                    onChange={(apiKey) => set({ apiKey })}
                  />
                  <Field
                    label='寄件人'
                    type='email'
                    hint='要先在 Resend 驗證這個網域'
                    placeholder='noreply@example.com'
                    value={draft.resendFrom}
                    onChange={(event) =>
                      set({ resendFrom: event.target.value })
                    }
                  />
                </div>
              ),
            },
          ]}
          onChange={(provider) => set({ provider })}
        />
        <h3 className='ui-lt'>寄一封試試看</h3>
        <Field
          label='寄到哪個信箱'
          type='email'
          placeholder='demo@example.com'
          value={testEmail}
          onChange={(event) => setTestEmail(event.target.value)}
        />
        <TestRow
          label='寄測試信'
          icon={Mail}
          idle='還沒寄過'
          idleSub={filled && testEmail ? undefined : '上面填好再寄'}
          result={test.result}
          busy={test.busy}
          disabled={!filled || !testEmail}
          onTest={() => void sendTest(draft)}
        />
        {test.result?.ok === false &&
          draft.provider === 'smtp' &&
          parseInt(draft.port) === 465 &&
          !draft.secure && (
            <Note
              kind='warn'
              title='連接埠 465 要打開「加密連線」'
              acts={
                <Btn
                  sm
                  onClick={() => {
                    set({ secure: true });
                    void sendTest({ ...draft, secure: true });
                  }}
                >
                  打開並重寄
                </Btn>
              }
            >
              現在是關的，所以主機沒有回應。打開後再寄一次。
            </Note>
          )}
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
    </>
  );
};

// 求片列表组件
const MovieRequestsComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const site = config?.SiteConfig;
  const cooldown = site?.MovieRequestCooldown ?? 3600;
  const { draft, set, changes, reset, settle } = useDraft({
    enabled: site?.EnableMovieRequest ?? true,
    minutes: String(cooldown / 60),
  });
  const { busy, run } = useTask();
  const [requests, setRequests] = useState<MovieRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<MovieRequest['status']>('pending');

  const loadRequests = async () => {
    try {
      const response = await fetch('/api/movie-requests');
      if (!response.ok) throw new Error();
      setRequests((await response.json()).requests || []);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    void loadRequests();
  }, []);

  const mark = (item: MovieRequest, status: MovieRequest['status']) =>
    run(item.id, '沒有改成功', async () => {
      await sendJson(`/api/movie-requests/${item.id}`, { status }, 'PATCH');
      await loadRequests();
      if (status === 'fulfilled') {
        toast(`「${item.title}」標記好了，會通知求片的人`, {
          act: '復原',
          onAct: () => void mark(item, 'pending'),
        });
      } else {
        toast(`「${item.title}」放回等你處理`);
      }
    });

  const remove = async (item: MovieRequest) => {
    const yes = await confirmBox({
      title: `刪除「${item.title}」的求片？`,
      text:
        item.status === 'pending'
          ? `${item.requestCount} 個人在等這一部，刪除後他們的清單裡也會不見。片子已經有了的話，改按「標記已上架」。`
          : '求過的人，清單裡也會不見。影片本身不會動。',
      yes: '刪除求片',
      no: '先不要',
      danger: true,
    });
    if (!yes) return;
    await run(item.id, '沒有刪除成功', async () => {
      await sendJson(
        `/api/movie-requests/${item.id}`,
        undefined,
        'DELETE'
      );
      await loadRequests();
      toast('已經刪除求片');
    });
  };

  const handleSave = async () => {
    const minutes = Number(draft.minutes);
    if (!draft.minutes || minutes < 0) {
      toast('隔多久要填 0 以上的數字', { bad: true });
      return;
    }
    await run('save', '沒有儲存成功', async () => {
      await saveConfig({
        SiteConfig: {
          EnableMovieRequest: draft.enabled,
          MovieRequestCooldown: Math.round(minutes * 60),
        },
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const of = (status: MovieRequest['status']) =>
    (requests ?? []).filter((item) => item.status === status);
  const pending = of('pending');
  const list = of(filter);

  return (
    <>
      <AdminHead
        sub={
          !requests
            ? '使用者想看、站上還沒有的片'
            : pending.length
            ? `有 ${pending.length} 部等你處理`
            : '都處理完了'
        }
      />
      <div className='ui-ab-b'>
        <List>
          <Sw
            name='開放求片'
            sub='關掉後不能再求片，求過的還看得到'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </List>
        {failed && !requests ? (
          <Empty
            icon={WifiOff}
            title='讀不到求片清單'
            acts={<Btn onClick={() => void loadRequests()}>再試一次</Btn>}
          >
            可能是網路斷了，或網站正在重新啟動。
          </Empty>
        ) : !requests ? (
          <RowsSkel count={4} />
        ) : !requests.length ? (
          <Empty
            icon={MessageSquarePlus}
            title='沒有人在等片'
            acts={<Btn href='/movie-request'>看求片頁長什麼樣子</Btn>}
          >
            使用者求的片會出現在這裡。
          </Empty>
        ) : (
          <>
            <Tabs
              label='求片的狀態'
              value={filter}
              onChange={setFilter}
              items={[
                {
                  value: 'pending',
                  label: (
                    <>
                      等你處理<span className='ui-num'>{pending.length}</span>
                    </>
                  ),
                },
                {
                  value: 'fulfilled',
                  label: (
                    <>
                      已上架
                      <span className='ui-num'>{of('fulfilled').length}</span>
                    </>
                  ),
                },
              ]}
            />
            {!list.length ? (
              <Empty
                icon={MessageSquarePlus}
                title={
                  filter === 'pending' ? '都處理完了' : '還沒有標記已上架的片'
                }
              >
                {filter === 'pending'
                  ? '有人再求片時，會出現在這裡。'
                  : '在「等你處理」按「標記已上架」，就會移到這裡。'}
              </Empty>
            ) : (
              <Tbl
                head={['片名', '想看的人', '誰求的', '什麼時候', '']}
                rows={list.map((item) => ({
                  id: item.id,
                  label: item.title,
                  cells: [
                    <span key='title' className='ui-ab-po'>
                      <Pic src={item.poster} kind='p' alt='' />
                      <span>
                        {item.title}
                        <small>
                          {[
                            item.year && (
                              <span key='year' className='ui-num'>
                                {item.year}
                              </span>
                            ),
                            item.mediaType === 'movie' ? '電影' : '劇集',
                            item.season && `第 ${item.season} 季`,
                          ]
                            .filter(Boolean)
                            .map((part, index) => (
                              <Fragment key={index}>
                                {index > 0 && '　'}
                                {part}
                              </Fragment>
                            ))}
                        </small>
                      </span>
                    </span>,
                    <span key='count' className='ui-num ui-hide-m'>
                      {item.requestCount} 人
                    </span>,
                    item.requestedBy.join('、'),
                    <span key='when' className='ui-num'>
                      {when(item.createdAt)}
                    </span>,
                    <>
                      {item.status === 'pending' && (
                        <Btn
                          sm
                          busy={busy === item.id}
                          disabled={!!busy}
                          aria-label={`把${item.title}標記已上架`}
                          onClick={() => void mark(item, 'fulfilled')}
                        >
                          標記已上架
                        </Btn>
                      )}
                      <Btn
                        sm
                        kind='dt'
                        disabled={!!busy}
                        aria-label={`刪除${item.title}的求片`}
                        onClick={() => void remove(item)}
                      >
                        刪除…
                      </Btn>
                    </>,
                  ],
                }))}
              />
            )}
          </>
        )}
        <Fold
          title='進階'
          sub={
            !cooldown
              ? '想求多少部都可以'
              : `每人每 ${
                  cooldown % 3600
                    ? `${Math.round(cooldown / 6) / 10} 分鐘`
                    : `${cooldown / 3600} 小時`
                }可以求一部`
          }
        >
          <div className='ui-ab-f ui-c2'>
            <Unit
              label='同一個人隔多久才能再求一部'
              unit='分鐘'
              hint='填 0 就不限制'
              min={0}
              value={draft.minutes}
              onChange={(minutes) => set({ minutes })}
            />
          </div>
        </Fold>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </div>
    </>
  );
};

interface AICreds {
  url: string;
  model: string;
  key: string;
}

/** 一組模型：網址、名稱、金鑰 */
const AIModelFields = ({
  name = '',
  hint,
  url,
  model,
  secret = '還沒填',
  value,
  onChange,
}: {
  name?: string;
  hint: string;
  /** 還沒填時，框裡的灰色字 */
  url: string;
  model: string;
  secret?: string;
  value: AICreds;
  onChange: (value: AICreds) => void;
}) => (
  <div className='ui-ab-f ui-c2'>
    <Field
      label='服務網址'
      type='url'
      hint={hint}
      placeholder={url}
      value={value.url}
      onChange={(event) => onChange({ ...value, url: event.target.value })}
    />
    <Field
      label='模型名稱'
      spellCheck={false}
      placeholder={model}
      value={value.model}
      onChange={(event) => onChange({ ...value, model: event.target.value })}
    />
    <Secret
      label={`${name}API 金鑰`}
      placeholder={secret}
      value={value.key}
      onChange={(key) => onChange({ ...value, key })}
    />
  </div>
);

// AI配置组件
const AIConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const ai = config?.AIConfig;
  const saved = {
    enabled: ai?.Enabled || false,
    mode: ai?.EnableNewMode ?? true ? 'agent' : 'classic',
    protocol: ai?.NewProtocol || 'openai-completions',
    openai: {
      url: ai?.OpenAIBaseURL || '',
      model: ai?.OpenAIModel || '',
      key: ai?.OpenAIApiKey || '',
    },
    claude: {
      url: ai?.ClaudeBaseURL || '',
      model: ai?.ClaudeModel || '',
      key: ai?.ClaudeApiKey || '',
    },
    custom: {
      url: ai?.CustomBaseURL || '',
      model: ai?.CustomModel || '',
      key: ai?.CustomApiKey || '',
    },
    decisionModel: ai?.DecisionCustomModel || '',
    webSearch: ai?.EnableWebSearch || false,
    provider: ai ? getWebSearchProvider(ai) : ('parallel' as const),
    tavily: ai?.TavilyApiKey || '',
    serper: ai?.SerperApiKey || '',
    serpapi: ai?.SerpApiKey || '',
    maxContext: String(ai?.MaxContext ?? 131072),
    compress: String(ai?.CompressThreshold ?? 90),
    menuEntry: ai?.EnableHomepageEntry !== false,
    cardEntry: ai?.EnableVideoCardEntry !== false,
    playEntry: ai?.EnablePlayPageEntry !== false,
    comments: ai?.EnableAIComments || false,
    commentsLookup: ai?.EnableAICommentsToolMode || false,
    temperature: ai?.Temperature ?? null,
    maxTokens: String(ai?.MaxTokens ?? ''),
    prompt: ai?.SystemPrompt || '',
    streaming: ai?.EnableStreaming !== false,
    hello: ai?.DefaultMessageNoVideo || '',
    helloVideo: ai?.DefaultMessageWithVideo || '',
  };
  const { draft, set, changes, reset, settle } = useDraft(saved);
  const { busy, run } = useTask();

  const group =
    draft.mode === 'classic'
      ? 'custom'
      : draft.protocol === 'claude'
      ? 'claude'
      : 'openai';
  const creds = draft[group];
  // 和伺服器一樣：OpenAI 沒填的格子用「先查好再回答」那一組，Claude 沒填網址就用官方的
  const borrow = group === 'openai';
  const used: AICreds = {
    key: creds.key || (borrow ? draft.custom.key : ''),
    url:
      creds.url ||
      (borrow ? draft.custom.url : '') ||
      (group === 'claude' ? 'https://api.anthropic.com' : ''),
    model: creds.model || (borrow ? draft.custom.model : ''),
  };
  const ready = !!used.key.trim() && !!used.url.trim() && !!used.model.trim();
  const testBody = {
    Protocol:
      draft.mode === 'classic' ? 'openai-completions' : draft.protocol,
    ApiKey: used.key,
    BaseURL: used.url,
    Model: used.model,
  };
  const test = useTest(JSON.stringify(testBody));

  const handleTest = () =>
    test.run(async () => {
      await sendJson('/api/admin/ai/test', testBody);
      return { title: '已連上', sub: '模型有回答' };
    });

  const handleSave = async () => {
    if (draft.enabled && !ready) {
      toast('要開放 AI 問片，先填服務網址、模型名稱和金鑰', { bad: true });
      return;
    }
    const maxContext = Number(draft.maxContext);
    const compress = Number(draft.compress);
    if (!(maxContext > 0) || !draft.compress || compress < 0 || compress > 100) {
      toast('「進階」裡，一次最多記住多少要大於 0，記到幾成要填 0 到 100', {
        bad: true,
      });
      return;
    }
    const moved = creds.url !== saved[group].url && !!creds.url;
    if (!(await okToSave(moved, test.result))) return;
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/ai', {
        Enabled: draft.enabled,
        Provider: 'custom',
        CustomApiKey: draft.custom.key,
        CustomBaseURL: draft.custom.url,
        CustomModel: draft.custom.model,
        EnableDecisionModel: true,
        DecisionProvider: 'custom',
        DecisionCustomModel: draft.decisionModel,
        EnableWebSearch: draft.webSearch,
        WebSearchProvider: draft.provider,
        TavilyApiKey: draft.tavily,
        SerperApiKey: draft.serper,
        SerpApiKey: draft.serpapi,
        EnableNewMode: draft.mode === 'agent',
        NewProtocol: draft.protocol,
        MaxContext: maxContext,
        CompressThreshold: compress,
        OpenAIApiKey: draft.openai.key,
        OpenAIBaseURL: draft.openai.url,
        OpenAIModel: draft.openai.model,
        ClaudeApiKey: draft.claude.key,
        ClaudeBaseURL: draft.claude.url,
        ClaudeModel: draft.claude.model,
        EnableHomepageEntry: draft.menuEntry,
        EnableVideoCardEntry: draft.cardEntry,
        EnablePlayPageEntry: draft.playEntry,
        EnableAIComments: draft.comments,
        EnableAICommentsToolMode: draft.commentsLookup,
        Temperature: draft.temperature ?? undefined,
        MaxTokens: draft.maxTokens ? Number(draft.maxTokens) : undefined,
        SystemPrompt: draft.prompt,
        EnableStreaming: draft.streaming,
        DefaultMessageNoVideo: draft.hello,
        DefaultMessageWithVideo: draft.helloVideo,
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  const openaiFields = (
    <>
      <AIModelFields
        hint='官方的填 https://api.openai.com/v1'
        url={draft.custom.url || 'https://api.example.com/v1'}
        model={draft.custom.model || 'gpt-4o-mini'}
        secret={draft.custom.key ? '和另一組共用' : undefined}
        value={draft.openai}
        onChange={(openai) => set({ openai })}
      />
      {draft.custom.key &&
        !(draft.openai.key && draft.openai.url && draft.openai.model) && (
          <p className='ui-dim'>
            沒填的格子，會用「先查好再回答」填的那一組。灰色字就是現在用的。
          </p>
        )}
    </>
  );
  const searchKey = (
    site: string,
    href: string,
    key: 'tavily' | 'serper' | 'serpapi'
  ) => (
    <Secret
      label='搜尋服務的金鑰'
      hint={
        <>
          到{' '}
          <a
            className='ui-ab-l'
            href={href}
            target='_blank'
            rel='noopener noreferrer'
          >
            {site} 官網
          </a>
          註冊後拿
        </>
      }
      value={draft[key]}
      onChange={(value) => set({ [key]: value })}
    />
  );

  return (
    <>
      <AdminHead sub='用聊天找片、問劇情' />
      <Cols
        side={
          <>
            <List title='在哪裡看得到 AI 問片'>
              <Sw
                name='主選單'
                sub='手機在最下面的「更多」裡，電腦在左邊的「更多功能」裡。關掉就都不見'
                checked={draft.menuEntry}
                onChange={(menuEntry) => set({ menuEntry })}
              />
              <Sw
                name='海報的選單'
                sub='長按海報跳出來的那一項'
                checked={draft.cardEntry}
                onChange={(cardEntry) => set({ cardEntry })}
              />
              <Sw
                name='播放頁'
                sub='播放器旁邊的「AI 問片」'
                checked={draft.playEntry}
                onChange={(playEntry) => set({ playEntry })}
              />
            </List>
            <List title='短評'>
              <Sw
                name='AI 短評'
                sub='播放頁多一區 AI 寫的評論，和豆瓣評論分開'
                checked={draft.comments}
                onChange={(comments) => set({ comments })}
              />
              <Sw
                name='寫短評前先查資料'
                sub='比較像真的看過，也比較慢。模型要能自己查資料'
                checked={draft.commentsLookup}
                onChange={(commentsLookup) => set({ commentsLookup })}
              />
            </List>
            <h3 className='ui-lt'>少用的</h3>
            <Fold title='開場白' sub='打開 AI 問片時的第一句話'>
              <div className='ui-ab-f'>
                <Area
                  label='從主選單打開時'
                  placeholder='你好，今天想看什麼？'
                  value={draft.hello}
                  onChange={(event) => set({ hello: event.target.value })}
                />
                <Area
                  label='從某部片打開時'
                  hint='{title} 會換成片名'
                  placeholder='你好，想知道《{title}》的什麼？'
                  value={draft.helloVideo}
                  onChange={(event) => set({ helloVideo: event.target.value })}
                />
              </div>
            </Fold>
            <Fold title='進階' sub='語氣、長度、記憶'>
              <div className='ui-ab-f'>
                <List>
                  <Sw
                    name='邊想邊顯示'
                    sub='關掉就等整段想完才出現'
                    checked={draft.streaming}
                    onChange={(streaming) => set({ streaming })}
                  />
                </List>
                <Range
                  label='回答的自由度'
                  hint='左邊照實回答，右邊比較有創意。拉到最左就不設定'
                  min={-0.1}
                  max={2}
                  step={0.1}
                  value={draft.temperature ?? -0.1}
                  show={draft.temperature ?? '沒設定'}
                  onChange={(value) =>
                    set({ temperature: value < 0 ? null : value })
                  }
                />
                <Unit
                  label='一次最多回多長'
                  unit='token'
                  hint='不填就由模型決定'
                  min={1}
                  value={draft.maxTokens}
                  onChange={(maxTokens) => set({ maxTokens })}
                />
                <Area
                  label='給 AI 的交代'
                  placeholder='例如：用台灣用語，不要劇透'
                  value={draft.prompt}
                  onChange={(event) => set({ prompt: event.target.value })}
                />
                <Unit
                  label='一次最多記住多少'
                  unit='token'
                  hint='聊天內容的上限，最少 1024'
                  min={1024}
                  step={1024}
                  value={draft.maxContext}
                  onChange={(maxContext) => set({ maxContext })}
                />
                <Unit
                  label='記到幾成就整理成摘要'
                  unit='%'
                  hint='填 0 就不整理'
                  min={0}
                  max={100}
                  value={draft.compress}
                  onChange={(compress) => set({ compress })}
                />
              </div>
            </Fold>
          </>
        }
      >
        <List>
          <Sw
            name='開放 AI 問片'
            sub='關掉後，所有入口都看不到'
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </List>
        <h3 className='ui-lt'>用哪個模型</h3>
        <Pick
          label='回答的方式'
          value={draft.mode}
          options={[
            {
              value: 'agent',
              label: '自己查資料',
              body: (
                <>
                  <p className='ui-dim'>
                    建議用這個。AI 自己決定要不要查豆瓣、TMDB 或上網。查 TMDB
                    要先在
                    <Link className='ui-ab-l' href='/admin?s=site' prefetch={false}>
                      網站設定
                    </Link>
                    填金鑰。
                  </p>
                  <Pick
                    label='模型用哪種格式'
                    value={draft.protocol}
                    options={[
                      {
                        value: 'openai-completions',
                        label: 'OpenAI',
                        body: openaiFields,
                      },
                      {
                        value: 'openai-responses',
                        label: 'OpenAI 新版',
                        body: openaiFields,
                      },
                      {
                        value: 'claude',
                        label: 'Claude',
                        body: (
                          <AIModelFields
                            name='Claude '
                            hint='用官方的就不用填'
                            url='https://api.anthropic.com'
                            model='claude-sonnet-4-6'
                            value={draft.claude}
                            onChange={(claude) => set({ claude })}
                          />
                        ),
                      },
                    ]}
                    onChange={(protocol) => set({ protocol })}
                  />
                </>
              ),
            },
            {
              value: 'classic',
              label: '先查好再回答',
              body: (
                <>
                  <p className='ui-dim'>
                    舊的方式。先猜你要問什麼，查好資料再交給 AI。
                  </p>
                  <AIModelFields
                    hint='要是 OpenAI 格式的服務，網址多半以 /v1 結尾'
                    url='https://api.example.com/v1'
                    model='example-model'
                    value={draft.custom}
                    onChange={(custom) => set({ custom })}
                  />
                  <Field
                    label='判斷要查什麼的小模型（可不填）'
                    hint='共用上面的網址和金鑰。不填就看關鍵字判斷'
                    placeholder='選便宜的小模型就好'
                    value={draft.decisionModel}
                    onChange={(event) =>
                      set({ decisionModel: event.target.value })
                    }
                  />
                </>
              ),
            },
          ]}
          onChange={(mode) => set({ mode })}
        />
        <TestRow
          result={test.result}
          busy={test.busy}
          idleSub={
            ready ? '會請模型回一句話，用掉一點點額度' : '上面三格填好再按'
          }
          disabled={!ready}
          onTest={() => void handleTest()}
        />
        <List title='上網'>
          <Sw
            name='可以上網查'
            sub='問到新片或最近的消息時用'
            checked={draft.webSearch}
            onChange={(webSearch) => set({ webSearch })}
          />
        </List>
        {draft.webSearch && (
          <Pick
            label='用哪個搜尋服務'
            wrap
            value={draft.provider}
            options={[
              {
                value: 'parallel',
                label: 'Parallel',
                body: (
                  <p className='ui-dim'>
                    免費，不用金鑰。搜尋的字會傳給 Parallel。
                  </p>
                ),
              },
              {
                value: 'bing',
                label: 'Bing',
                body: <p className='ui-dim'>免費，不用金鑰。</p>,
              },
              {
                value: 'tavily',
                label: 'Tavily',
                body: searchKey('Tavily', 'https://tavily.com', 'tavily'),
              },
              {
                value: 'serper',
                label: 'Serper',
                body: searchKey('Serper', 'https://serper.dev', 'serper'),
              },
              {
                value: 'serpapi',
                label: 'SerpAPI',
                body: searchKey('SerpAPI', 'https://serpapi.com', 'serpapi'),
              },
            ]}
            onChange={(provider) => set({ provider })}
          />
        )}
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
    </>
  );
};

// 音乐配置组件
const MusicConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { draft, set, changes, changed, reset, settle } = useDraft({
    enabled: config?.MusicConfig?.Enabled || false,
    baseUrl: config?.MusicConfig?.BaseUrl || '',
    token: config?.MusicConfig?.Token || '',
    proxyEnabled: config?.MusicConfig?.ProxyEnabled ?? true,
  });
  const { busy, run } = useTask();
  const test = useTest(JSON.stringify([draft.baseUrl, draft.token]));
  const [agreeing, setAgreeing] = useState(false);

  const handleTest = () =>
    test.run(async () => {
      const { boards } = await sendJson<{ boards: number }>(
        '/api/admin/music/test',
        { BaseUrl: draft.baseUrl, Token: draft.token }
      );
      return {
        title: '已連上',
        sub: (
          <>
            拿得到 <span className='ui-num'>{boards}</span> 個排行榜
          </>
        ),
      };
    });

  const handleSave = async () => {
    const baseUrl = draft.baseUrl.trim().replace(/\/$/, '');
    if (draft.enabled && !baseUrl) {
      toast('要開放音樂，先填伺服器網址', { bad: true });
      return;
    }
    if (!(await okToSave(changed('baseUrl') && !!baseUrl, test.result))) return;
    await run('save', '沒有儲存成功', async () => {
      await sendJson('/api/admin/music', {
        Enabled: draft.enabled,
        BaseUrl: baseUrl,
        Token: draft.token.trim(),
        ProxyEnabled: draft.proxyEnabled,
      });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  };

  return (
    <>
      <AdminHead sub='歌曲、排行榜和歌詞從哪一台伺服器來' />
      <Cols
        side={
          <>
            <Steps title='要準備什麼'>
              {[
                '架一台 lxserver，歌曲和歌詞都由它提供。',
                '把它的網址貼到「伺服器網址」。',
                '按「測試連線」，看到「已連上」就可以開放。',
              ]}
            </Steps>
            <List title='相關'>
              <Li
                icon={ExternalLink}
                name='lxserver 怎麼架'
                sub='開新分頁看說明'
                href='https://github.com/XCQ0607/lxserver'
                newTab
              />
              <Li
                icon={ScrollText}
                name='開放前的使用說明'
                sub='第一次打開時要先看完'
                onClick={() => setAgreeing(true)}
              />
              <Li icon={Music} name='看看音樂首頁' href='/music' />
            </List>
          </>
        }
      >
        <List>
          <Sw
            name='開放音樂'
            sub='關掉後，全站都看不到音樂'
            checked={draft.enabled}
            onChange={(enabled) =>
              enabled ? setAgreeing(true) : set({ enabled })
            }
          />
        </List>
        <div className='ui-ab-f ui-c2'>
          <Field
            label='伺服器網址'
            type='url'
            hint='你架的 lxserver 網址'
            placeholder='https://music.example.com'
            value={draft.baseUrl}
            onChange={(event) => set({ baseUrl: event.target.value })}
          />
          <Secret
            label='存取金鑰（可不填）'
            hint='沒設金鑰的伺服器留空就好'
            value={draft.token}
            onChange={(token) => set({ token })}
          />
        </div>
        <TestRow
          result={test.result}
          busy={test.busy}
          idleSub={draft.baseUrl.trim() ? undefined : '填好網址再按'}
          disabled={!draft.baseUrl.trim()}
          onTest={() => void handleTest()}
        />
        <List title='播放'>
          <Sw
            name='歌曲先經過這個網站再播'
            sub='開著比較穩，聽過的歌會留一份。關掉就每次重新找播放網址'
            checked={draft.proxyEnabled}
            onChange={(proxyEnabled) => set({ proxyEnabled })}
          />
        </List>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={handleSave}
          onReset={reset}
        />
      </Cols>
      <Agree
        name='音樂'
        open={agreeing}
        onClose={() => setAgreeing(false)}
        onAgree={() => set({ enabled: true })}
      />
    </>
  );
};

// 直播源配置组件
const LiveSourceConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const openFirst = useSearchParams().get('do');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<LiveDataSource | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    if (openFirst !== 'new') return;
    setAdding(true);
    replaceUrl('/admin?s=live');
  }, [openFirst]);

  const saved = useMemo(() => config?.LiveConfig || [], [config]);
  const idOf = (source: LiveDataSource) => source.key;
  const {
    rows: sources,
    call,
    flip,
  } = useAdminRows(saved, idOf, '/api/admin/live', refreshConfig);
  const order = useOrder(sources, idOf);
  const { sorted, moved, move } = order;
  const savedHours = config?.LiveRefreshIntervalHours || 12;
  const timing = useDraft({ hours: String(savedHours) });
  const channels = sources.reduce(
    (sum, source) => sum + (source.channelNumber || 0),
    0
  );

  const refreshChannels = async () => {
    setBusy('refresh');
    const data = await postAdmin(
      '/api/admin/live/refresh',
      {},
      '頻道沒有更新成功'
    );
    await refreshConfig();
    setBusy('');
    if (!data) return;
    // 伺服器只有 TVBox 那邊沒讀到時，才會在訊息裡提到它
    if (`${data.message}`.includes('TVBox')) {
      toast('頻道更新好了，但讀不到 TVBox 的直播來源', { bad: true });
    } else {
      toast('頻道更新好了');
    }
  };

  const syncTVBox = async () => {
    setBusy('tvbox');
    const data = await call({ action: 'sync-tvbox' }, '沒有讀取成功');
    setBusy('');
    if (data) toast(`讀到 ${data.count} 個直播來源`);
  };

  const saveAll = async () => {
    setBusy('save');
    let done = true;
    if (timing.changes) {
      const hours = Math.round(Number(timing.draft.hours)) || savedHours;
      try {
        await saveConfig({ LiveRefreshIntervalHours: Math.max(1, hours) });
        timing.settle();
        if (!moved) await refreshConfig();
      } catch (error) {
        toast(`沒有儲存成功：${reason(error)}`, { bad: true });
        done = false;
      }
    }
    if (done && moved) {
      done = !!(await call({ action: 'sort', order: sorted.map(idOf) }));
    }
    if (done) toast('已經儲存');
    setBusy('');
  };

  const saveSource = async (draft: LiveDataSource) => {
    const { key, name, url, ua, epg } = draft;
    const proxyMode = draft.proxyMode || 'full';
    const action = editing ? 'edit' : 'add';
    if (!(await call({ action, key, name, url, ua, epg }))) return false;
    // 播放方式有自己的動作，有改才送
    if (
      proxyMode === (editing?.proxyMode || 'full') ||
      (await call({ action: 'set_proxy_mode', key, proxyMode }))
    ) {
      toast(editing ? '已經儲存' : '新增好了');
    } else {
      toast(`「${name}」存好了，但「播放方式」沒有改到，按「編輯」再選一次`, {
        bad: true,
      });
    }
    return true;
  };

  const remove = async (source: LiveDataSource) => {
    const count = source.channelNumber || 0;
    const sure = await confirmBox({
      title: `刪除「${source.name}」？`,
      text: `${
        count ? `裡面的 ${count} 個頻道會一起消失，` : ''
      }不能復原。只是暫時不用的話，停用就好。`,
      yes: '刪除這個來源',
      danger: true,
    });
    if (!sure) return;
    if (await call({ action: 'delete', key: source.key }, '沒有刪除成功')) {
      setEditing(null);
      toast(`已經刪除「${source.name}」`);
    }
  };

  const row = (source: LiveDataSource) => {
    const fixed = !!source.tvbox || source.from === 'config';
    const extra = [
      source.epg ? `節目單 ${source.epg.replace(/^https?:\/\//, '')}` : '沒有節目單',
      source.ua && '自訂 User-Agent',
    ]
      .filter(Boolean)
      .join('　');
    const mode = (
      <Sel
        label={`「${source.name}」的播放方式`}
        value={source.proxyMode || 'full'}
        options={LIVE_MODES}
        onChange={(proxyMode) =>
          flip(
            source,
            { proxyMode },
            { action: 'set_proxy_mode', key: source.key, proxyMode }
          )
        }
      />
    );
    return {
      id: source.key,
      cells: [
        <>
          {source.name}
          {fixed && (
            <>
              {' '}
              <Badge>{source.tvbox ? 'TVBox' : '設定檔'}</Badge>
            </>
          )}
          <small className='ui-aa-s'>
            代號 <span translate='no'>{source.key}</span>
          </small>
        </>,
        source.channelNumber || source.disabled ? (
          <span className='ui-num'>{source.channelNumber || 0}</span>
        ) : (
          <Badge kind='warn' icon={CircleAlert}>
            {source.channelNumber === undefined ? '還沒讀取' : '讀不到頻道'}
          </Badge>
        ),
        <span key='url' className='ui-hide-m ui-aa-u' translate='no'>
          {source.url.replace(/^https?:\/\//, '')}
          <small className='ui-aa-s'>{extra}</small>
        </span>,
        // 手機的卡片放不下，能編輯的來源改到編輯面板裡選
        fixed ? mode : <span className='ui-hide-m'>{mode}</span>,
        <RowSw
          key='on'
          label={`啟用「${source.name}」`}
          checked={!source.disabled}
          onChange={(on) =>
            flip(
              source,
              { disabled: !on },
              { action: on ? 'enable' : 'disable', key: source.key }
            )
          }
        />,
        <>
          <Grip name={source.name} className='ui-aa-grip'>
            拖曳
          </Grip>
          {!fixed && (
            <Btn
              sm
              aria-label={`編輯「${source.name}」`}
              onClick={() => setEditing(source)}
            >
              編輯
            </Btn>
          )}
        </>,
      ],
    };
  };

  return (
    <>
      <AdminHead
        sub={
          <>
            <span className='ui-num'>{sources.length}</span> 個來源，
            <span className='ui-num'>{channels}</span> 個頻道{'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn icon={Plus} onClick={() => setAdding(true)}>
          新增來源
        </Btn>
        <Btn
          icon={RefreshCw}
          busy={busy === 'refresh'}
          disabled={!sources.length || !!busy}
          onClick={refreshChannels}
        >
          重新整理頻道
        </Btn>
      </AdminHead>

      {sorted.length > 0 ? (
        <>
          <SortTbl
            head={['來源', '頻道', '清單網址', '播放方式', '啟用', '']}
            rows={sorted.map(row)}
            onMove={move}
          />
          <p className='ui-dim ui-aa-tip'>
            上面的來源先出現。按住「拖曳」可以換順序。
          </p>
        </>
      ) : (
        <Empty
          icon={Tv}
          title='還沒有直播來源'
          acts={
            <Btn icon={Plus} onClick={() => setAdding(true)}>
              新增來源
            </Btn>
          }
        >
          加一個 M3U 頻道清單，「電視直播」頁就看得到頻道。
        </Empty>
      )}

      <section className='ui-sec ui-aa-form'>
        <div className='ui-aa-num'>
          <Field
            label='幾小時更新一次頻道'
            type='number'
            inputMode='numeric'
            min={1}
            step={1}
            value={timing.draft.hours}
            hint='最少 1 小時'
            onChange={(event) => timing.set({ hours: event.target.value })}
          />
        </div>
        <div className='ui-fd'>
          <span className='ui-fd-l'>TVBox 的直播來源</span>
          <div>
            <Btn
              icon={CloudDownload}
              busy={busy === 'tvbox'}
              disabled={!config?.TVBoxBridgeConfig?.Enabled || !!busy}
              onClick={syncTVBox}
            >
              從 TVBox 讀取
            </Btn>
          </div>
          <small>
            要先開{' '}
            <Link className='ui-ab-l' href='/admin?s=tvbox' prefetch={false}>
              TVBox 橋接
            </Link>
            ，讀到的不能在這裡編輯
          </small>
        </div>
      </section>
      <SaveBar
        changes={Number(moved) + timing.changes}
        save={moved && !timing.changes ? '儲存順序' : '儲存'}
        busy={!!busy}
        onSave={saveAll}
        onReset={() => {
          order.reset();
          timing.reset();
        }}
      />

      {(adding || editing) && (
        <LiveSheet
          source={editing ?? undefined}
          onSave={saveSource}
          onDelete={editing ? () => remove(editing) : undefined}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </>
  );
};
// 网络直播配置组件
const WebLiveConfig = ({
  config,
  refreshConfig,
  owner,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
  /** 設定檔只有站長能改 */
  owner: boolean;
}) => {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<WebLiveRoom | null>(null);
  const [agreeing, setAgreeing] = useState(false);
  const saved = useMemo(() => config?.WebLiveConfig || [], [config]);
  const {
    rows: rooms,
    call,
    flip,
  } = useAdminRows(
    saved,
    (room) => room.key,
    '/api/admin/web-live',
    refreshConfig
  );
  const open = config?.WebLiveEnabled ?? false;

  const remove = async (room: WebLiveRoom) => {
    const sure = await confirmBox({
      title: `刪除「${room.name}」？`,
      text: '全站的人都會看不到這個直播間。只是暫時不用的話，關掉就好。',
      yes: '刪除直播間',
      danger: true,
    });
    if (!sure) return;
    if (await call({ action: 'delete', key: room.key }, '沒有刪除成功')) {
      toast(`已經刪除「${room.name}」`);
    }
  };

  const row = (room: WebLiveRoom) => {
    const fixed = room.from === 'config';
    const platform =
      WEB_LIVE_PLATFORMS.find((item) => item.value === room.platform)?.label ??
      room.platform;
    const roomId = (
      <span className='ui-num' translate='no'>
        {room.roomId}
      </span>
    );
    return {
      id: room.key,
      cells: [
        room.name,
        fixed ? platform : <span className='ui-hide-m'>{platform}</span>,
        fixed ? roomId : <span className='ui-hide-m'>{roomId}</span>,
        <RowSw
          key='on'
          label={`開放「${room.name}」`}
          checked={!room.disabled}
          onChange={(on) =>
            flip(
              room,
              { disabled: !on },
              { action: on ? 'enable' : 'disable', key: room.key }
            )
          }
        />,
        fixed ? (
          <span className='ui-dim'>寫在設定檔裡，只能開關</span>
        ) : (
          <>
            <Btn
              sm
              aria-label={`編輯「${room.name}」`}
              onClick={() => setEditing(room)}
            >
              編輯
            </Btn>
            <Btn
              sm
              kind='dt'
              aria-label={`刪除「${room.name}」`}
              onClick={() => remove(room)}
            >
              刪除…
            </Btn>
          </>
        ),
      ],
    };
  };

  return (
    <>
      <AdminHead
        sub={
          <>
            把常看的直播間放進網站{'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn kind='p' icon={Plus} onClick={() => setAdding(true)}>
          新增直播間
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        <List>
          <Sw
            name='開放網路直播'
            sub='關掉後，全站都看不到這一區'
            checked={open}
            onChange={async (on) => {
              if (on) setAgreeing(true);
              else await call({ action: 'toggleEnabled', enabled: false });
            }}
          />
        </List>
        <h3 className='ui-lt'>直播間</h3>
        {rooms.length > 0 ? (
          <>
            <Tbl
              head={['名稱', '平台', '房間號碼', '開放', '']}
              rows={rooms.map(row)}
            />
            {rooms.some((room) => room.from === 'config') && (
              <p className='ui-dim'>
                寫在設定檔裡的直播間，要
                {owner ? (
                  <>
                    到
                    <Link className='ui-ab-l' href='/admin?s=file' prefetch={false}>
                      設定檔
                    </Link>
                    修改
                  </>
                ) : (
                  '請站長修改'
                )}
                。
              </p>
            )}
          </>
        ) : (
          <Empty icon={Cast} title='還沒有直播間'>
            按上面的「新增直播間」，填平台和房間號碼就能加進來。
          </Empty>
        )}
      </div>
      <Agree
        name='網路直播'
        open={agreeing}
        onClose={() => setAgreeing(false)}
        onAgree={() => call({ action: 'toggleEnabled', enabled: true })}
      />
      {(adding || editing) && (
        <WebLiveSheet
          room={editing ?? undefined}
          onSave={async (draft) => {
            const done = await call(
              editing
                ? { action: 'edit', key: editing.key, ...draft }
                : { action: 'add', ...draft }
            );
            if (done) toast(editing ? '已經儲存' : '新增好了');
            return !!done;
          }}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </>
  );
};

/** 一般管理員從舊網址或別人給的連結進來時 */
const OwnerOnly = () => (
  <>
    <AdminHead />
    <Empty
      icon={ShieldBan}
      title='只有站長看得到'
      acts={
        <Btn kind='p' href='/admin'>
          回後台首頁
        </Btn>
      }
    >
      這一項會動到整個網站，要改的話請站長處理。
    </Empty>
  </>
);

function AdminPageClient() {
  const active = useAdminSection();
  /** 有些項目底下還有一頁：漫畫的來源、OpenList 的影片清單 */
  const params = useSearchParams();
  const page = params.get('p');
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [role, setRole] = useState<'owner' | 'admin' | null>(null);
  const [failed, setFailed] = useState<'denied' | 'error' | null>(null);

  // 第一次讀不到要整頁說明；之後儲存完重讀失敗，畫面上還有舊的，跳提示就好
  const fetchConfig = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/config`);
      if (response.status === 401 || response.status === 403) {
        setFailed('denied');
        return;
      }
      if (!response.ok) throw new Error();
      const data = (await response.json()) as AdminConfigResult;
      setConfig(data.Config);
      setRole(data.Role);
      setFailed(null);
    } catch {
      setFailed('error');
      toast('讀不到後台設定，等一下再重新整理', { bad: true });
    }
  }, []);

  // 新版本用户列表状态
  const [usersV2, setUsersV2] = useState<AdminUser[] | null>(null);
  const [userListFailed, setUserListFailed] = useState(false);
  const userRequest = useRef(0);

  // 用户列表分页状态
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [userTotal, setUserTotal] = useState(0);
  const [userListLoading, setUserListLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const userLimit = 10;

  // 获取新版本用户列表
  const fetchUsersV2 = useCallback(
    async (page = 1, search = userSearch) => {
      const request = ++userRequest.current;
      setUserListLoading(true);
      setUserListFailed(false);
      try {
        // 這一頁的人刪光了就往前一頁找
        for (let at = page; at > 0; at -= 1) {
          const params = new URLSearchParams({
            page: String(at),
            limit: String(userLimit),
          });
          const trimmedSearch = search.trim();
          if (trimmedSearch) {
            params.set('search', trimmedSearch);
          }
          const response = await fetch(`/api/admin/users?${params.toString()}`);
          if (!response.ok) throw new Error();
          const data = await response.json();
          // 打字會連發好幾次，只認最後一次
          if (request !== userRequest.current) return;
          setUsersV2(data.users);
          setUserTotalPages(data.totalPages || 1);
          setUserTotal(data.total || 0);
          setUserPage(at);
          if (data.users.length) break;
        }
      } catch {
        if (request === userRequest.current) setUserListFailed(true);
      } finally {
        if (request === userRequest.current) setUserListLoading(false);
      }
    },
    [userSearch]
  );

  // 刷新配置和用户列表
  const refreshConfigAndUsers = useCallback(async () => {
    await fetchConfig();
    await fetchUsersV2(userPage); // 保持当前页码
  }, [fetchConfig, fetchUsersV2, userPage]);

  useEffect(() => {
    void fetchConfig();
  }, [fetchConfig]);

  // 進到「使用者」才讀名單；每次切換項目回到最上面，從「找設定」來的由外框捲到那一欄
  useEffect(() => {
    if (!params.get('at')) document.body.scrollTop = 0;
    if (active === 'user') void fetchUsersV2();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, page]);

  if (failed === 'denied') {
    return (
      <PageLayout title='後台' back='/'>
        <Empty
          icon={ShieldBan}
          title='這個帳號不能進後台'
          acts={
            <>
              <Btn kind='p' href='/login'>
                換帳號登入
              </Btn>
              <Btn href='/'>回首頁</Btn>
            </>
          }
        >
          只有站長和管理員可以。請站長把你設為管理員，或換一個帳號登入。
        </Empty>
      </PageLayout>
    );
  }

  const owner = role === 'owner';
  const shared = { config, refreshConfig: fetchConfig };
  const sections: Record<string, () => React.ReactNode> = {
    home: () =>
      config && (
        <AdminHome config={config} owner={owner} onReload={fetchConfig} />
      ),
    file: () => (owner ? <ConfigFileComponent {...shared} /> : <OwnerOnly />),
    video: () => <VideoSourceConfig {...shared} owner={owner} />,
    script: () => <VideoSourceScriptLab />,
    tvbox: () => <TVBoxBridgeAdminComponent {...shared} />,
    live: () => <LiveSourceConfig {...shared} />,
    site: () => <SiteConfigComponent {...shared} />,
    reg: () => <RegistrationConfigComponent {...shared} />,
    theme: () => <ThemeConfigComponent {...shared} />,
    user: () => (
      <UserConfig
        config={config}
        role={role}
        refreshConfig={refreshConfigAndUsers}
        usersV2={usersV2}
        userListFailed={userListFailed}
        userPage={userPage}
        userTotalPages={userTotalPages}
        userTotal={userTotal}
        fetchUsersV2={fetchUsersV2}
        userListLoading={userListLoading}
        userSearch={userSearch}
        setUserSearch={setUserSearch}
      />
    ),
    cast: () => <TVCastPage {...shared} />,
    music: () => <MusicConfigComponent {...shared} />,
    manga: () =>
      page === 'sources' ? (
        <MangaSourceManagerPanel />
      ) : (
        <SuwayomiConfigComponent {...shared} />
      ),
    books: () => <OPDSConfigComponent {...shared} />,
    weblive: () => <WebLiveConfig {...shared} owner={owner} />,
    openlist: () =>
      page === 'list' ? (
        <OpenListVideos {...shared} />
      ) : (
        <OpenListConfigComponent {...shared} />
      ),
    emby: () => <EmbyConfigComponent {...shared} owner={owner} />,
    xiaoya: () => <XiaoyaConfigComponent {...shared} />,
    request: () => <MovieRequestsComponent {...shared} />,
    anime: () => <AnimeSubscriptionComponent {...shared} />,
    pan: () => <NetDiskConfigComponent {...shared} />,
    ai: () => <AIConfigComponent {...shared} />,
    mail: () => <EmailConfigComponent {...shared} />,
    tg: () => <TelegramConfigComponent {...shared} />,
    cat: () => <CategoryConfig {...shared} />,
    ad: () => <CustomAdFilterConfig {...shared} />,
    data: () =>
      owner ? (
        <DataMigration onRefreshConfig={refreshConfigAndUsers} />
      ) : (
        <OwnerOnly />
      ),
  };

  let body: React.ReactNode = (sections[active] ?? sections.home)();
  if (!config) {
    body =
      failed === 'error' ? (
        <Empty
          icon={WifiOff}
          title='讀不到後台設定'
          acts={
            <Btn kind='p' onClick={() => void fetchConfig()}>
              再試一次
            </Btn>
          }
        >
          可能是網路斷了，或網站正在重新啟動。
        </Empty>
      ) : (
        <RowsSkel count={6} />
      );
  }
  const titles: Record<string, string> = {
    'manga/sources': '管理漫畫來源',
    'openlist/list': '影片清單',
  };
  return (
    <AdminFrame owner={owner} title={titles[`${active}/${page}`]}>
      {body}
    </AdminFrame>
  );
}

export default function AdminPage() {
  return (
    <Suspense>
      <AdminPageClient />
    </Suspense>
  );
}

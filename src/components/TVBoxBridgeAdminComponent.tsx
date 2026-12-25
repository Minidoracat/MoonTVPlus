'use client';

import { BookOpen, CircleCheck, CloudDownload, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AdminConfig } from '@/lib/admin.types';
import {
  type TVBoxBridgeCredentialInfo,
  type TVBoxBridgeSiteInfo,
  type TVBoxBridgeStatusInfo,
  isTVBoxBridgeLocalSite,
  TVBOX_BRIDGE_NETDISK_PROVIDERS,
} from '@/lib/tvbox-bridge.shared';

import { AdminHead } from './admin/frame';
import { FormSheet, postAdmin, Secret, useDraft } from './admin/kit';
import TVBoxBridgeDeployDialog from './TVBoxBridgeDeployDialog';
import {
  Area,
  Badge,
  Btn,
  confirmBox,
  Field,
  Kv,
  List,
  Note,
  SaveBar,
  Sec,
  Sel,
  Sw,
  Tabs,
  Tbl,
  toast,
} from './ui';

const API = '/api/admin/tvbox-bridge';

const ENGINES = { java: 'JAR', python: 'Python', cms: '一般接口' };

/** 登入網盤那張表的一列 */
interface Login {
  id: string;
  name: string;
  /** 給哪些站點用 */
  used: string;
  /** 同一組站點共用一份登入，拿第一個站點去存 */
  siteKey?: string;
  provider: (typeof TVBOX_BRIDGE_NETDISK_PROVIDERS)[number]['key'] | 'bili';
  /** undefined 還在讀，null 讀不到 */
  configured?: boolean | null;
}

const LOGIN_HINTS = {
  quark: ['Cookie', '在電腦瀏覽器登入後複製，要整段，裡面會有 __pus。'],
  uc: ['Cookie', '在電腦瀏覽器登入後複製，要整段，裡面會有 __pus。'],
  ali: ['refresh_token', '登入後拿到的那 32 個字。'],
  bili: ['Cookie', '在電腦瀏覽器登入後複製，要有 SESSDATA 和 bili_jct。'],
};

export default function TVBoxBridgeAdminComponent({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) {
  const bridge = config?.TVBoxBridgeConfig;
  const { draft, set, changes, reset, settle } = useDraft({
    Enabled: !!bridge?.Enabled,
    BaseUrl: bridge?.BaseUrl || '',
    Token: bridge?.Token || '',
  });
  // 網址按「載入設定」就生效，不算在要儲存的裡面；清空才要按儲存拿掉
  const link = useDraft({ url: bridge?.ConfigUrl || '' });
  const configUrl = link.draft.url.trim();
  const cleared = link.changed('url') && !configUrl;

  const [live, setLive] = useState<{
    endpoint: unknown;
    status: TVBoxBridgeStatusInfo | null;
    sites: TVBoxBridgeSiteInfo[];
  } | null>(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState('load');
  const [warming, setWarming] = useState<string[]>([]);
  const [tab, setTab] = useState<'sites' | 'login'>('sites');
  const [guide, setGuide] = useState(false);

  const load = useCallback(async () => {
    setBusy('load');
    try {
      const response = await fetch(API, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || '伺服器沒有回應');
      setLive({
        endpoint: data.endpoint,
        status: data.status || null,
        // 只讀本機檔案的站點，橋接程式讀不到，不列出來
        sites: (data.sites || []).filter(
          (site: TVBoxBridgeSiteInfo) =>
            !isTVBoxBridgeLocalSite({ api: site.api })
        ),
      });
      setFailed('');
      if (data.catalogChanged) await refreshConfig();
    } catch (error) {
      setLive(null);
      setFailed((error as Error).message);
    }
    setBusy('');
  }, [refreshConfig]);
  useEffect(() => {
    load();
  }, [load]);

  const status = live?.status;
  const connected = !!status;
  const sites = live?.sites ?? [];
  const offline = failed || (live?.endpoint && !status);

  const save = async () => {
    setBusy('save');
    const done = await postAdmin(API, {
      action: 'save',
      ...draft,
      ConfigUrl: cleared ? '' : undefined,
    });
    if (done) {
      settle();
      if (cleared) link.settle();
      toast('已經儲存');
      await refreshConfig();
      await load();
    }
    setBusy('');
  };

  const recheck = async () => {
    setBusy('check');
    const done = await postAdmin(API, { action: 'status' }, '連不上橋接程式');
    if (done) toast('連得上橋接程式');
    await load();
  };

  /** 載入設定，或從倉庫清單挑一個。回來的可能又是一份倉庫清單 */
  const loadConfig = async (body: { action: string; url: string }) => {
    setBusy(body.action);
    const done = await postAdmin(API, body, '沒有載入成功');
    if (done) {
      if (done.result?.kind === 'depot') {
        toast('這個網址裡有好幾個倉庫，選一個才會載入站點');
      } else if (done.liveSyncError) {
        toast(`站點載入了，直播來源讀不到：${done.liveSyncError}`, {
          bad: true,
        });
      } else {
        toast(
          `載入了 ${done.result?.siteCount ?? 0} 個站點、${
            done.result?.liveCount ?? 0
          } 個直播來源`
        );
      }
      link.settle();
      await refreshConfig();
      await load();
    }
    setBusy('');
  };

  const warm = async (site: TVBoxBridgeSiteInfo) => {
    setWarming((prev) => [...prev, site.key]);
    const done = await postAdmin(
      API,
      { action: 'site-load', key: site.key },
      `「${site.name || site.key}」沒有準備好`
    );
    if (done?.result?.ok === false) {
      toast(
        `「${site.name || site.key}」沒有準備好：${
          done.result.error || '沒有說原因'
        }`,
        { bad: true }
      );
    } else if (done) {
      toast(`「${site.name || site.key}」準備好了`);
    }
    if (done) await load();
    setWarming((prev) => prev.filter((key) => key !== site.key));
  };

  const [states, setStates] = useState<Record<string, boolean | null>>({});
  const [entering, setEntering] = useState<Login | null>(null);
  const [secret, setSecret] = useState('');

  const groups = useMemo(() => {
    const byLogin = new Map<string, TVBoxBridgeSiteInfo[]>();
    live?.sites.forEach((site) => {
      if (!site.loginSiteKey) return;
      byLogin.set(site.loginSiteKey, [
        ...(byLogin.get(site.loginSiteKey) ?? []),
        site,
      ]);
    });
    return Array.from(byLogin.values());
  }, [live]);

  const logins: Login[] = [
    ...groups.flatMap((group) =>
      TVBOX_BRIDGE_NETDISK_PROVIDERS.map((provider) => {
        const id = `${group[0].key} ${provider.key}`;
        return {
          id,
          name: provider.label,
          used: group.map((site) => site.name || site.key).join('、'),
          siteKey: group[0].key,
          provider: provider.key,
          configured: states[id],
        };
      })
    ),
    {
      id: 'bili',
      name: 'B 站',
      used: '番劇類的站點',
      provider: 'bili',
      configured: states.bili,
    },
  ];

  const loadLogin = async (siteKey?: string) => {
    const data = await postAdmin(
      API,
      siteKey
        ? { action: 'credentials-netdisk-get', key: siteKey }
        : { action: 'credentials-bili-get' },
      '讀不到登入狀態'
    );
    const isOn = (info?: TVBoxBridgeCredentialInfo) =>
      data ? !!info?.configured : null;
    setStates((prev) =>
      siteKey
        ? {
            ...prev,
            ...Object.fromEntries(
              TVBOX_BRIDGE_NETDISK_PROVIDERS.map(({ key }) => [
                `${siteKey} ${key}`,
                isOn(data?.providers?.[key]),
              ])
            ),
          }
        : { ...prev, bili: isOn(data?.status) }
    );
  };
  useEffect(() => {
    if (tab !== 'login' || !connected) return;
    loadLogin();
    groups.forEach((group) => loadLogin(group[0].key));
  }, [tab, groups, connected]);

  const enter = async (login: Login) => {
    const value = secret.trim();
    // 空的送出去，橋接程式會當成登出
    if (!value) {
      toast(`${LOGIN_HINTS[login.provider][0]} 還沒填`, { bad: true });
      return false;
    }
    let body: Record<string, string | undefined> = {
      action: 'credentials-bili-set',
      cookie: value,
    };
    if (login.provider !== 'bili') {
      body = {
        action: 'credentials-netdisk-set',
        key: login.siteKey,
        provider: login.provider,
        [login.provider === 'ali' ? 'token' : 'cookie']: value,
      };
    }
    const done = await postAdmin(API, body, '沒有登入成功');
    if (!done) return false;
    toast('登入資料交給橋接程式了');
    await loadLogin(login.siteKey);
    return true;
  };

  const logOut = async () => {
    const sure = await confirmBox({
      title: '登出 B 站？',
      text: '番劇類的站點會播不了，要再貼一次 Cookie 才能用。',
      yes: '登出',
      danger: true,
    });
    if (!sure) return;
    const done = await postAdmin(
      API,
      { action: 'credentials-bili-set', cookie: '' },
      '沒有登出成功'
    );
    if (!done) return;
    toast('已經登出 B 站');
    await loadLogin();
  };

  // 選了哪個倉庫，重新載入的是那一個。清單要重抓得先放掉選好的
  const reloadDepots = async () => {
    const sure = await confirmBox({
      title: '重新抓倉庫清單？',
      text: '抓完要再選一次倉庫。選好之前，TVBox 的站點和直播來源會先不見。',
      yes: '重新抓清單',
    });
    if (sure) await loadConfig({ action: 'load-config', url: configUrl });
  };

  const depot = link.changed('url') ? undefined : bridge?.Depot;
  const picked = (depot && bridge?.SelectedDepotUrl) || '';
  const skipped = bridge?.BlockedLocalSites?.length ?? 0;
  const lives = config?.LiveConfig?.filter((source) => source.tvbox).length;

  let state = <span className='ui-dim'>正在看連得上嗎</span>;
  if (offline) {
    state = <span className='ui-bad-t'>連不上</span>;
  } else if (status) {
    state = (
      <>
        <span className='ui-ok'>已連上</span>
        {'　'}
        {status.version} 版
      </>
    );
  } else if (live) {
    state = <>{bridge?.Enabled ? '還沒填橋接網址' : '沒有打開'}</>;
  }

  return (
    <>
      <AdminHead sub='實驗中的功能，把 TVBox 的來源接進來，不是每個來源都能用'>
        <Btn icon={BookOpen} onClick={() => setGuide(true)}>
          怎麼安裝
        </Btn>
      </AdminHead>

      {offline && (
        <div className='ui-aa-run'>
          <Note
            kind='bad'
            title='連不上橋接程式'
            acts={
              <Btn sm icon={RefreshCw} busy={busy === 'load'} onClick={load}>
                再試一次
              </Btn>
            }
          >
            影片搜尋會先跳過 TVBox
            的來源，其他來源不受影響。看看橋接程式有沒有開、網址對不對。
            {failed && ` ${failed}`}
          </Note>
        </div>
      )}

      <div className='ui-aa-cols'>
        <div>
          <List>
            <Sw
              name='使用 TVBox 橋接'
              sub='關掉後，搜尋和詳情頁不會出現 TVBox 的來源'
              checked={draft.Enabled}
              onChange={(Enabled) => set({ Enabled })}
            />
          </List>
          <div className='ui-aa-gap ui-aa-form'>
            <div className='ui-aa-full'>
              <Field
                label='橋接網址'
                type='url'
                inputMode='url'
                autoCapitalize='none'
                value={draft.BaseUrl}
                placeholder='http://127.0.0.1:8787'
                onChange={(event) => set({ BaseUrl: event.target.value })}
              />
            </div>
            <div className='ui-aa-full'>
              <Secret
                label='密碼（選填）'
                hint='和安裝時設的 BRIDGE_TOKEN 一樣。只存在伺服器，一般使用者拿不到'
                value={draft.Token}
                onChange={(Token) => set({ Token })}
              />
            </div>
          </div>
          <div className='ui-acts'>
            <Btn
              icon={RefreshCw}
              busy={busy === 'check'}
              disabled={!live?.endpoint || busy === 'save'}
              onClick={recheck}
            >
              重新檢查
            </Btn>
          </div>
          <p className='ui-dim ui-aa-tip'>
            改了網址或密碼，按「儲存」就會自動再檢查一次。
          </p>
        </div>
        <div role='status'>
          <Kv
            rows={[
              ['狀態', state],
              ['密碼保護', status && (status.auth ? '有' : '沒有')],
              [
                'TVBox 設定',
                status &&
                  (status.configLoaded
                    ? `已載入，${status.sites} 個站點`
                    : '還沒載入'),
              ],
              [
                '輔助程式',
                status?.companion &&
                  (status.companion.running
                    ? `執行中，連接埠 ${status.companion.port}`
                    : `沒有執行${
                        status.companion.lastError
                          ? `：${status.companion.lastError}`
                          : ''
                      }`),
              ],
            ]}
          />
        </div>
      </div>

      {status && (
        <>
          <Sec title='TVBox 設定'>
            <div className='ui-aa-form'>
              <Field
                label='設定的網址'
                type='url'
                inputMode='url'
                autoCapitalize='none'
                value={link.draft.url}
                placeholder='https://example.com/tvbox.json'
                disabled={busy === 'load-config' || busy === 'depot-pick'}
                hint={
                  cleared ? '按「儲存」就會拿掉 TVBox 設定和站點' : undefined
                }
                onChange={(event) => link.set({ url: event.target.value })}
              />
              {depot && (
                <div className='ui-fd'>
                  <span className='ui-fd-l'>用哪個倉庫</span>
                  <Sel
                    label='用哪個倉庫'
                    value={picked}
                    disabled={!!busy}
                    options={[
                      ...(picked ? [] : [{ value: '', label: '選一個倉庫' }]),
                      ...depot.entries.map((entry) => ({
                        value: entry.url,
                        label: entry.name || entry.url,
                      })),
                    ]}
                    onChange={(url) =>
                      url && loadConfig({ action: 'depot-pick', url })
                    }
                  />
                  <small role='status'>
                    {busy === 'depot-pick'
                      ? '正在載入這個倉庫'
                      : `這個網址裡有 ${depot.entries.length} 個倉庫，選了就會載入那一個`}
                  </small>
                </div>
              )}
            </div>
            <div className='ui-acts'>
              <Btn
                icon={CloudDownload}
                busy={busy === 'load-config' || busy === 'depot-pick'}
                disabled={!configUrl || !!busy}
                onClick={() =>
                  loadConfig(
                    picked
                      ? { action: 'depot-pick', url: picked }
                      : { action: 'load-config', url: configUrl }
                  )
                }
              >
                {status.configLoaded && !link.changed('url')
                  ? '重新載入設定'
                  : '載入設定'}
              </Btn>
              {picked && (
                <Btn icon={RefreshCw} disabled={!!busy} onClick={reloadDepots}>
                  重新抓倉庫清單
                </Btn>
              )}
            </div>
            <p className='ui-dim ui-aa-tip'>
              {status.configLoaded
                ? `載入了 ${status.sites} 個站點、${
                    lives ?? 0
                  } 個直播來源。看片時在「換來源」裡選線路。橋接程式會自己記住，重開不用再載入。`
                : '還沒有載入設定。填好網址後按「載入設定」，站點會列在下面。'}
            </p>
          </Sec>
          {status.configLoaded && (
            <section className='ui-sec'>
              <div className='ui-row'>
                <Tabs
                  seg
                  label='站點和登入'
                  value={tab}
                  items={[
                    { value: 'sites', label: '站點' },
                    { value: 'login', label: '登入網盤' },
                  ]}
                  onChange={setTab}
                />
              </div>
              {tab === 'sites' ? (
                <>
                  <p className='ui-dim ui-aa-tip'>
                    第一次用一個站點要等約 1 分鐘，可以先準備好。
                    {skipped > 0 &&
                      `另外有 ${skipped} 個只讀本機檔案的站點，已自動略過。`}
                  </p>
                  <div className='ui-aa-gap'>
                    <Tbl
                      head={['站點', '種類', '能不能搜尋', '']}
                      rows={sites.map((site) => {
                        const done = status.loadedSites?.find(
                          (item) => item.key === site.key
                        );
                        const kind = site.engine ? ENGINES[site.engine] : '';
                        return {
                          id: site.key,
                          cells: [
                            <span key='name'>
                              {site.name || site.key}
                              <small className='ui-aa-s'>
                                代號 <span translate='no'>{site.key}</span>
                                {kind && (
                                  <span className='ui-only-m'>
                                    {'　'}
                                    {kind}
                                  </span>
                                )}
                              </small>
                              {done && !done.ok && (
                                <small className='ui-aa-s ui-bad-t'>
                                  上次沒有準備好{done.error && `：${done.error}`}
                                </small>
                              )}
                            </span>,
                            <span key='kind' className='ui-hide-m'>
                              {kind || '沒有標'}
                            </span>,
                            site.unsupported ? (
                              <Badge key='can' kind='bad'>
                                不支援
                              </Badge>
                            ) : site.searchable === 0 ? (
                              '不能，只能逛'
                            ) : (
                              '可以'
                            ),
                            done?.ok ? (
                              <Badge key='do' kind='ok' icon={CircleCheck}>
                                準備好了
                              </Badge>
                            ) : (
                              <Btn
                                key='do'
                                sm
                                busy={warming.includes(site.key)}
                                disabled={!site.api || site.unsupported}
                                aria-label={`先準備好 ${
                                  site.name || site.key
                                }`}
                                onClick={() => warm(site)}
                              >
                                先準備好
                              </Btn>
                            ),
                          ],
                        };
                      })}
                    />
                    {!sites.length && (
                      <p className='ui-dim'>
                        這份設定裡沒有能用的站點，換一個網址或倉庫試試。
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p className='ui-dim ui-aa-tip'>
                    有些站點要登入網盤才能播。登入資料只交給橋接程式，這裡不會留。
                  </p>
                  <div className='ui-aa-gap'>
                    <Tbl
                      head={['網盤', '狀態', '給哪些站點用', '']}
                      rows={logins.map((login) => ({
                        id: login.id,
                        cells: [
                          login.name,
                          login.configured === undefined ? (
                            <span key='state' className='ui-dim'>
                              正在讀取
                            </span>
                          ) : login.configured ? (
                            <Badge key='state' kind='ok' icon={CircleCheck}>
                              已登入
                            </Badge>
                          ) : (
                            <Badge key='state'>
                              {login.configured === null
                                ? '讀不到'
                                : '還沒登入'}
                            </Badge>
                          ),
                          login.used,
                          <span key='do' className='ui-acts'>
                            <Btn
                              sm
                              aria-label={`${
                                login.configured ? '換登入資料' : '登入'
                              } ${login.name}`}
                              onClick={() => {
                                setSecret('');
                                setEntering(login);
                              }}
                            >
                              {login.configured ? '換登入資料' : '登入'}
                            </Btn>
                            {login.provider === 'bili' && login.configured && (
                              <Btn kind='dt' sm onClick={logOut}>
                                登出…
                              </Btn>
                            )}
                          </span>,
                        ],
                      }))}
                    />
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}

      <SaveBar
        changes={changes + Number(cleared)}
        busy={busy === 'save'}
        onSave={save}
        onReset={() => {
          reset();
          link.reset();
        }}
      />

      {entering && (
        <FormSheet
          title={`登入${/^\w/.test(entering.name) ? ' ' : ''}${entering.name}`}
          action='登入'
          onClose={() => setEntering(null)}
          onSubmit={() => enter(entering)}
        >
          <Area
            label={LOGIN_HINTS[entering.provider][0]}
            hint={LOGIN_HINTS[entering.provider][1]}
            rows={3}
            required
            spellCheck={false}
            autoCapitalize='none'
            translate='no'
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
          />
          <p className='ui-dim ui-aa-tip'>只會交給橋接程式，這裡不會留。</p>
        </FormSheet>
      )}
      <TVBoxBridgeDeployDialog open={guide} onClose={() => setGuide(false)} />
    </>
  );
}

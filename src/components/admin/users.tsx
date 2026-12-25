'use client';

import clsx from 'clsx';
import {
  ChevronRight,
  KeyRound,
  ListVideo,
  Monitor,
  MonitorSmartphone,
  Plus,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  UserPlus,
  Users as UsersIcon,
  UserX,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import {
  type FeaturePermissionKey,
  ALL_FEATURE_PERMISSION_KEYS,
} from '@/lib/feature-permissions';

import { when } from '@/components/account/notice';
import {
  Avatar,
  Badge,
  Btn,
  confirmBox,
  Empty,
  Field,
  Li,
  List,
  Note,
  Opts,
  Pager,
  Sheet,
  Sw,
  Tabs,
  Tbl,
  toast,
} from '@/components/ui';

import { AdminHead } from './frame';
import {
  type Group,
  Checks,
  groupOptions,
  reason,
  Secret,
  SelField,
  sendJson,
  Tog,
  useDraft,
} from './kit';

export interface AdminUser {
  username: string;
  role: 'owner' | 'admin' | 'user';
  banned?: boolean;
  tags?: string[];
  enabledApis?: string[];
  oidcSub?: string;
  mangaAdult?: boolean;
}

export interface SourceOption {
  value: string;
  label: string;
  sub?: string;
  disabled?: boolean;
}

interface Shared {
  groups: Group[];
  sources: SourceOption[];
  /** 送一個動作給 /api/admin/user，失敗會丟出原因 */
  act: (body: Record<string, unknown>) => Promise<unknown>;
  reload: () => Promise<void>;
}

interface UsersProps extends Shared {
  /** null：還沒讀到 */
  users: AdminUser[] | null;
  /** 換頁或搜尋中：先留著上一份 */
  loading: boolean;
  failed: boolean;
  page: number;
  totalPages: number;
  total: number;
  search: string;
  onSearch: (text: string) => void;
  onPage: (page: number) => void;
  /** 站長才能改身分和轉換舊資料 */
  owner: boolean;
  me: string | null;
  /** 帳號資料還是舊格式：只能看 */
  legacy: boolean;
  onMigrate: () => Promise<void>;
  /** 用其他帳號登入的人，名稱旁邊寫的字 */
  oidcName: string;
}

const FEATURES: Record<FeaturePermissionKey, [name: string, sub?: string]> = {
  private_library: ['私人影庫', 'OpenList 上的影片'],
  emby: ['Emby', 'Emby 媒體庫'],
  xiaoya: ['小雅', '小雅媒體庫'],
  ai_ask: ['AI 問片'],
  netdisk_search: ['網盤搜尋', '用 Pansou 找'],
  magnet_search: ['磁力搜尋'],
  magnet_save_private_library: ['磁力存進私人影庫'],
  netdisk_transfer: ['網盤轉存', '存到自己的網盤'],
  netdisk_temp_play: ['網盤直接播', '不轉存就先看'],
  live: ['電視直播'],
  web_live: ['網路直播'],
  music: ['音樂'],
  manga: ['漫畫'],
  books: ['電子書'],
};
const isFeature = (key: string): key is FeaturePermissionKey => key in FEATURES;

const ROLES = { owner: '站長', admin: '管理員', user: '一般' };
const RANK = { owner: 0, admin: 1, user: 2 };

/** 改到一半要關面板先問 */
const leave = async (dirty: boolean, close: () => void) => {
  if (
    !dirty ||
    (await confirmBox({
      title: '改過的還沒儲存',
      text: '關掉的話，剛才改的不會留下。',
      yes: '不儲存，關掉',
      no: '留在這裡',
    }))
  ) {
    close();
  }
};

/** 單獨指定的優先，沒有才照群組；null 是全部都能看 */
const countSources = (user: AdminUser, groups: Group[]) => {
  if (user.enabledApis?.length) return user.enabledApis.length;
  const keys = new Set(
    groups
      .filter((group) => user.tags?.includes(group.name))
      .flatMap((group) => group.enabledApis ?? [])
  );
  return keys.size || null;
};

interface Device {
  tokenId: string;
  deviceInfo: string;
  createdAt: number;
  lastUsed: number;
  expiresAt: number;
  isCurrent?: boolean;
}

/** 伺服器記的是「Chrome on Windows」，改成系統在前、瀏覽器在後；認不出的部分拿掉 */
const deviceName = (info = '') =>
  info
    .split(' on ')
    .filter((part) => part && !part.startsWith('Unknown'))
    .reverse()
    .join('　') || '認不出的裝置';

const deviceIcon = (info: string) => {
  if (/tablet|ipad/i.test(info)) return Tablet;
  return /mobile|iphone|ios|android/i.test(info) ? Smartphone : Monitor;
};

interface UserDevices {
  /** null：還沒讀到 */
  devices: Device[] | null;
  remove: (tokenId: string) => void;
  failed: boolean;
  load: () => Promise<void>;
}

/** 一個人登入中的裝置 */
const useDevices = (username: string): UserDevices => {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setFailed(false);
    setDevices(null);
    try {
      const response = await fetch(
        `/api/admin/user-devices?username=${encodeURIComponent(username)}`,
        { cache: 'no-store' }
      );
      if (!response.ok) throw new Error();
      const { devices: list } = (await response.json()) as {
        devices: Device[];
      };
      setDevices(
        list.sort(
          (a, b) =>
            Number(b.isCurrent ?? 0) - Number(a.isCurrent ?? 0) ||
            b.lastUsed - a.lastUsed
        )
      );
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);
  const remove = (tokenId: string) =>
    setDevices(
      (old) => old?.filter((device) => device.tokenId !== tokenId) ?? null
    );
  return { devices, remove, failed, load };
};

function DevicesSheet({
  username,
  data,
  onClose,
}: {
  username: string;
  data: UserDevices;
  onClose: () => void;
}) {
  const { devices, remove, failed, load } = data;
  const [busy, setBusy] = useState('');
  const signOut = async (device: Device, name: string) => {
    setBusy(device.tokenId);
    try {
      await sendJson(
        '/api/admin/user-devices',
        { username, tokenId: device.tokenId },
        'DELETE'
      );
      remove(device.tokenId);
      toast(`${name} 已經登出`);
    } catch (error) {
      toast(`${name} 沒有登出：${reason(error)}`, { bad: true });
    } finally {
      setBusy('');
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <>
          <span translate='no'>{username}</span> 登入中的裝置
        </>
      }
      sub='登出後要重新輸入密碼才能用'
    >
      {failed && (
        <Note
          kind='bad'
          title='讀不到裝置'
          acts={
            <Btn sm onClick={() => void load()}>
              再試一次
            </Btn>
          }
        />
      )}
      {!failed && !devices && (
        <p className='ui-dim' role='status'>
          正在讀取裝置
        </p>
      )}
      {devices && !devices.length && (
        <Empty icon={MonitorSmartphone} title='沒有登入中的裝置'>
          他下次登入後，裝置會出現在這裡。
        </Empty>
      )}
      {devices && devices.length > 0 && (
        <List>
          {devices.map((device) => {
            const name = deviceName(device.deviceInfo);
            return (
              <Li
                key={device.tokenId}
                plain
                icon={deviceIcon(device.deviceInfo)}
                name={
                  <>
                    {name} {device.isCurrent && <Badge kind='on'>這台</Badge>}
                  </>
                }
                sub={
                  <>
                    {when(device.createdAt)} 登入，{when(device.lastUsed)} 用過
                    <br />
                    {new Date(device.expiresAt).toLocaleDateString(
                      'zh-TW'
                    )}{' '}
                    到期
                  </>
                }
                right={
                  !device.isCurrent && (
                    <Btn
                      sm
                      busy={busy === device.tokenId}
                      disabled={Boolean(busy)}
                      onClick={() => void signOut(device, name)}
                    >
                      登出
                    </Btn>
                  )
                }
              />
            );
          })}
        </List>
      )}
    </Sheet>
  );
}

function PasswordSheet({
  username,
  self,
  act,
  onDone,
  onClose,
}: {
  username: string;
  self: boolean;
  act: Shared['act'];
  onDone: () => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const who = self ? '你' : '他';
  const save = async () => {
    if (!password) {
      toast('先輸入新密碼', { bad: true });
      return;
    }
    setBusy(true);
    try {
      await act({
        action: 'changePassword',
        targetUsername: username,
        targetPassword: password,
      });
      toast(`密碼換好了，${who}的裝置都已登出`);
      onDone();
    } catch (error) {
      toast(`密碼沒有換：${reason(error)}`, { bad: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={() => void leave(Boolean(password), onClose)}
      title={
        self ? (
          '換自己的密碼'
        ) : (
          <>
            幫 <span translate='no'>{username}</span> 換密碼
          </>
        )
      }
      foot={
        <Btn kind='p' busy={busy} onClick={() => void save()}>
          換成新密碼
        </Btn>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Secret
          label='新密碼'
          placeholder='輸入新密碼'
          hint={`換好後，${who}的裝置都會登出，要用新密碼重新登入`}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </form>
    </Sheet>
  );
}

function SourcesSheet({
  username,
  value,
  sources,
  onDone,
  onClose,
}: {
  username: string;
  value: string[];
  sources: SourceOption[];
  onDone: (value: string[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(value);
  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={
        <>
          <span translate='no'>{username}</span> 可以看哪些來源
        </>
      }
      foot={
        <Btn kind='p' onClick={() => onDone(picked)}>
          選好了
        </Btn>
      }
    >
      <p className='ui-dim ui-aa-pre'>
        選了就只能看這幾個。全部不選就照群組，沒有群組就是都能看。
      </p>
      <SourceChecks sources={sources} value={picked} onChange={setPicked} />
    </Sheet>
  );
}

function SourceChecks({
  sources,
  value,
  onChange,
}: {
  sources: SourceOption[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  if (!sources.length) {
    return (
      <Empty
        icon={ListVideo}
        title='還沒有影片來源'
        acts={<Btn href='/admin?s=video&do=new'>新增影片來源</Btn>}
      />
    );
  }
  return (
    <Checks
      label='可以看哪些來源'
      value={value}
      options={sources.map((source) => ({
        ...source,
        sub: source.disabled ? '停用中' : source.sub,
      }))}
      all={sources
        .filter((source) => !source.disabled)
        .map((source) => source.value)}
      onChange={onChange}
    />
  );
}

/** 清單右邊有字又可以按：字後面還是要有箭頭 */
const more = (text: string) => (
  <>
    <span className='ui-val'>{text}</span>
    <ChevronRight className='ui-ic ui-chev' aria-hidden />
  </>
);

function UserSheet({
  user,
  self,
  owner,
  oidcName,
  groups,
  sources,
  act,
  reload,
  onClose,
}: Shared & {
  user: AdminUser;
  self: boolean;
  owner: boolean;
  oidcName: string;
  onClose: () => void;
}) {
  const { username, role } = user;
  const saved = useMemo(
    () => ({
      group: user.tags?.[0] ?? '',
      apis: user.enabledApis ?? [],
      manga: Boolean(user.mangaAdult),
      admin: user.role === 'admin',
      banned: Boolean(user.banned),
    }),
    [user]
  );
  const { draft, set, changes } = useDraft(saved);
  const [panel, setPanel] = useState<'sources' | 'password' | 'devices' | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const devices = useDevices(username);

  const save = async () => {
    if (draft.banned && !saved.banned) {
      const yes = await confirmBox({
        title: `停用「${username}」？`,
        text: '他不能登入，所有裝置都會登出。觀看紀錄和收藏都留著，之後可以再啟用。',
        yes: '停用並儲存',
        danger: true,
      });
      if (!yes) return;
    } else if (!draft.admin && saved.admin) {
      const yes = await confirmBox({
        title: `取消「${username}」的管理員身分？`,
        text: '他不能再進後台，所有裝置都會登出，要重新登入。',
        yes: '取消管理員並儲存',
        danger: true,
      });
      if (!yes) return;
    }
    const send = (action: string, body = {}) =>
      act({ action, targetUsername: username, ...body });
    setBusy(true);
    try {
      if (draft.group !== saved.group) {
        await send('updateUserGroups', {
          userGroups: draft.group ? [draft.group] : [],
        });
      }
      if (JSON.stringify(draft.apis) !== JSON.stringify(saved.apis)) {
        await send('updateUserApis', { enabledApis: draft.apis });
      }
      if (draft.manga !== saved.manga) {
        await send('setMangaAdult', { allowed: draft.manga });
      }
      if (draft.admin !== saved.admin) {
        await send(draft.admin ? 'setAdmin' : 'cancelAdmin');
      }
      if (draft.banned !== saved.banned) {
        await send(draft.banned ? 'ban' : 'unban');
      }
      toast(`「${username}」的設定存好了`);
      onClose();
    } catch (error) {
      // 可能前幾項已經存進去了，重讀才看得到現在是什麼
      toast(`有些沒有存到：${reason(error)}。看一下現在的設定再改一次`, {
        bad: true,
      });
    }
    await reload();
    setBusy(false);
  };

  const remove = async () => {
    const yes = await confirmBox({
      title: `刪除「${username}」？`,
      text: '他的搜尋紀錄、觀看紀錄和收藏會一起刪掉，不能復原。只是暫時不給用的話，停用帳號就好。',
      yes: `刪除「${username}」`,
      danger: true,
    });
    if (!yes) return;
    setBusy(true);
    try {
      await act({ action: 'deleteUser', targetUsername: username });
      toast(`已經刪除「${username}」`);
      onClose();
    } catch (error) {
      toast(`沒有刪除：${reason(error)}`, { bad: true });
    }
    await reload();
    setBusy(false);
  };

  const manage = role !== 'owner' && !self;
  const sub = [
    role === 'user' ? '一般使用者' : ROLES[role],
    role === 'owner' && '一定看得到成人漫畫',
    user.oidcSub && `用${oidcName}登入`,
  ]
    .filter(Boolean)
    .join('　');
  let deviceCount = '';
  if (devices.failed) deviceCount = '讀不到';
  else if (devices.devices) deviceCount = `${devices.devices.length} 台`;
  return (
    <Sheet
      open
      onClose={() => void leave(changes > 0, onClose)}
      title={<span translate='no'>{username}</span>}
      sub={sub}
      foot={
        <Btn
          kind='p'
          busy={busy}
          disabled={!changes}
          onClick={() => void save()}
        >
          儲存
        </Btn>
      }
    >
      <p className='ui-dim ui-aa-pre'>改完按最下面的「儲存」才生效。</p>
      <SelField
        label='群組'
        hint={
          role === 'user'
            ? '只能用群組裡的來源和功能'
            : '選了群組，就只看得到群組裡的來源'
        }
        value={draft.group}
        options={groupOptions(groups, draft.group)}
        onChange={(group) => set({ group })}
      />
      <div className='ui-aa-gap'>
        <List>
          <Li
            icon={ListVideo}
            name='另外指定可用來源'
            sub='沒指定就照群組'
            right={more(
              draft.apis.length ? `${draft.apis.length} 個` : '沒指定'
            )}
            onClick={() => setPanel('sources')}
          />
          {role !== 'owner' && (
            <Sw
              name='可以看成人漫畫'
              sub='預設看不到'
              checked={draft.manga}
              onChange={(manga) => set({ manga })}
            />
          )}
          {owner && manage && (
            <Sw
              name='設為管理員'
              sub='可以進後台改設定。只有站長能改這一項'
              checked={draft.admin}
              onChange={(admin) => set({ admin })}
            />
          )}
        </List>
      </div>
      <div className='ui-aa-gap'>
        <List>
          {role !== 'owner' && (
            <Li
              icon={KeyRound}
              name='換密碼'
              onClick={() => setPanel('password')}
            />
          )}
          <Li
            icon={MonitorSmartphone}
            name='登入中的裝置'
            right={more(deviceCount)}
            onClick={() => setPanel('devices')}
          />
        </List>
      </div>
      {role === 'owner' && (
        <p className='ui-dim ui-aa-tip'>
          站長的密碼寫在架站設定裡，這裡改不了。站長也不能停用、刪除或換身分。
        </p>
      )}
      {manage && (
        <div className='ui-aa-gap'>
          <List>
            <Sw
              name='停用這個帳號'
              sub='不能登入，他的裝置都會登出。資料都留著'
              checked={draft.banned}
              onChange={(banned) => set({ banned })}
            />
            <Li
              icon={Trash2}
              disabled={busy}
              name={<span className='ui-bad-t'>刪除這個帳號…</span>}
              onClick={() => void remove()}
            />
          </List>
        </div>
      )}
      {panel === 'sources' && (
        <SourcesSheet
          username={username}
          value={draft.apis}
          sources={sources}
          onDone={(apis) => {
            set({ apis });
            setPanel(null);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'password' && (
        <PasswordSheet
          username={username}
          self={self}
          act={act}
          onDone={() => {
            setPanel(null);
            void devices.load();
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'devices' && (
        <DevicesSheet
          username={username}
          data={devices}
          onClose={() => setPanel(null)}
        />
      )}
    </Sheet>
  );
}

function NewUserSheet({
  groups,
  act,
  reload,
  onClose,
}: Shared & { onClose: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [group, setGroup] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    const name = username.trim();
    if (!name || !password) {
      toast('帳號名稱和密碼都要填', { bad: true });
      return;
    }
    setBusy(true);
    try {
      await act({
        action: 'add',
        targetUsername: name,
        targetPassword: password,
        ...(group && { userGroup: group }),
      });
    } catch (error) {
      toast(`沒有新增：${reason(error)}`, { bad: true });
      setBusy(false);
      return;
    }
    toast('新增好了，請對方登入看看');
    onClose();
    await reload();
  };
  return (
    <Sheet
      open
      onClose={() => void leave(Boolean(username || password), onClose)}
      title='新增使用者'
      foot={
        <Btn kind='p' busy={busy} onClick={() => void add()}>
          新增使用者
        </Btn>
      }
    >
      <form
        className='ui-stack'
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <Field
          label='帳號名稱'
          placeholder='例：家人三'
          autoComplete='off'
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
        <Secret
          label='密碼'
          placeholder='請對方登入後自己換掉'
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <SelField
          label='群組（選填）'
          hint='沒有群組就什麼都能看'
          value={group}
          options={groupOptions(groups, group)}
          onChange={setGroup}
        />
        {/* 兩格以上的表單要有送出鈕，按 Enter 才會送出 */}
        <button type='submit' hidden />
      </form>
    </Sheet>
  );
}

function BatchSheet({
  names,
  groups,
  act,
  reload,
  onDone,
  onClose,
}: Shared & { names: string[]; onDone: () => void; onClose: () => void }) {
  const [group, setGroup] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await act({
        action: 'batchUpdateUserGroups',
        usernames: names,
        userGroups: group ? [group] : [],
      });
      toast(`換好了，${names.length} 個人都換了群組`);
      onDone();
    } catch (error) {
      toast(`有些沒有換到：${reason(error)}`, { bad: true });
    }
    setBusy(false);
    await reload();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`把 ${names.length} 個人換到哪個群組`}
      foot={
        <Btn
          kind='p'
          busy={busy}
          disabled={group === null}
          onClick={() => void save()}
        >
          換群組
        </Btn>
      }
    >
      <Opts
        label='換到哪個群組'
        value={group}
        options={[
          ...groups.map((item) => ({
            value: item.name,
            label: <span translate='no'>{item.name}</span>,
            sub: `${
              item.enabledApis?.length
                ? `${item.enabledApis.length} 個來源`
                : '全部來源'
            }、${item.permissions?.filter(isFeature).length ?? 0} 項功能`,
          })),
          { value: '', label: '沒有群組', sub: '全部都能用' },
        ]}
        onChange={setGroup}
      />
    </Sheet>
  );
}

const TABS = [
  { value: 'user', label: '使用者', href: '/admin?s=user' },
  { value: 'group', label: '群組', href: '/admin?s=user&p=group' },
];

function UserList({
  users: rows,
  loading,
  failed,
  page,
  totalPages,
  total,
  search,
  onSearch,
  onPage,
  owner,
  me,
  legacy,
  onMigrate,
  oidcName,
  ...shared
}: UsersProps) {
  const { groups, act, reload } = shared;
  const [text, setText] = useState(search);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [batch, setBatch] = useState(false);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (text.trim() === search.trim()) return undefined;
    const timer = window.setTimeout(() => onSearch(text), 300);
    return () => window.clearTimeout(timer);
  }, [text, search, onSearch]);

  const manageable = (user: AdminUser) =>
    !legacy && (owner || user.role === 'user' || user.username === me);
  const users = rows
    ?.slice()
    .sort(
      (a, b) =>
        Number(b.username === me) - Number(a.username === me) ||
        RANK[a.role] - RANK[b.role]
    );
  const current = users?.find((user) => user.username === editing);

  const pick = (next: Set<string>) => {
    const locked = users?.filter(
      (user) => next.has(user.username) && !manageable(user)
    );
    locked?.forEach((user) => next.delete(user.username));
    if (locked?.length) toast('站長和其他管理員只有站長能改，沒有選進來');
    setPicked(next);
  };

  const setManga = async (username: string, allowed: boolean) => {
    setBusy(username);
    try {
      await act({
        action: 'setMangaAdult',
        targetUsername: username,
        allowed,
      });
      toast(`「${username}」${allowed ? '看得到' : '看不到'}成人漫畫了`);
      await reload();
    } catch (error) {
      toast(`沒有改到：${reason(error)}`, { bad: true });
    } finally {
      setBusy('');
    }
  };

  const migrate = async () => {
    const yes = await confirmBox({
      title: '開始轉換帳號資料？',
      text: '轉換後密碼會加密存放，不能轉回舊格式。過程中不要關掉這一頁。',
      yes: '開始轉換',
    });
    if (!yes) return;
    setBusy('migrate');
    try {
      await onMigrate();
      toast('轉換完成，密碼已經加密');
    } catch (error) {
      toast(`沒有轉換成功：${reason(error)}`, { bad: true });
    } finally {
      setBusy('');
    }
  };

  const group = (user: AdminUser) => {
    const name = user.tags?.[0];
    if (!name) return <span className='ui-dim ui-hide-m'>沒有群組</span>;
    return (
      <span className='ui-hide-m'>
        <span translate='no'>{name}</span>
        {!groups.some((item) => item.name === name) && (
          <span className='ui-dim'>（群組已經刪除）</span>
        )}
      </span>
    );
  };
  const manga = (user: AdminUser) => {
    if (user.role === 'owner') {
      return <span className='ui-dim ui-hide-m'>一定看得到</span>;
    }
    return manageable(user) ? (
      <Tog
        label={`${user.username}可以看成人漫畫`}
        checked={Boolean(user.mangaAdult)}
        disabled={Boolean(busy)}
        onChange={(allowed) => void setManga(user.username, allowed)}
      />
    ) : (
      <span className='ui-dim'>{user.mangaAdult ? '看得到' : '看不到'}</span>
    );
  };

  let body;
  if (failed || (users && !users.length && !search.trim())) {
    // 站長自己一定在名單裡，一個都沒有就是資料庫沒讀到
    body = (
      <Note
        kind='bad'
        title='讀不到使用者名單'
        acts={
          <Btn sm onClick={() => void reload()}>
            再試一次
          </Btn>
        }
      >
        可能是網路斷了，或資料庫正在忙。
      </Note>
    );
  } else if (!users) {
    body = (
      <>
        <p className='ui-dim ui-vh' role='status'>
          正在讀取使用者
        </p>
        <div className='ui-list ui-aa-sk' aria-hidden>
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className='ui-li'>
              <i />
            </div>
          ))}
        </div>
      </>
    );
  } else if (!users.length) {
    body = (
      <Empty
        icon={UserX}
        title='找不到這個名稱'
        acts={
          <Btn
            onClick={() => {
              setText('');
              onSearch('');
            }}
          >
            清除搜尋
          </Btn>
        }
      >
        換幾個字再找一次，只比對帳號名稱。
      </Empty>
    );
  } else {
    body = (
      <div
        aria-busy={loading}
        className={clsx('ui-aa-users', loading && 'ui-aa-busy')}
      >
        <Tbl
          head={['名稱', '身分', '群組', '可用來源', '成人漫畫', '']}
          picked={legacy ? undefined : picked}
          onPick={pick}
          rows={users.map((user) => {
            const count = countSources(user, groups);
            return {
              id: user.username,
              cells: [
                <span key='name' className='ui-aa-who'>
                  <Avatar name={user.username} />
                  <span>
                    <span translate='no'>{user.username}</span>{' '}
                    {user.username === me && <Badge kind='on'>你</Badge>}{' '}
                    {user.oidcSub && <Badge>{oidcName}</Badge>}{' '}
                    {user.banned && <Badge kind='bad'>已停用</Badge>}
                  </span>
                </span>,
                ROLES[user.role],
                group(user),
                <span key='sources' className='ui-hide-m'>
                  {count ? `${count} 個` : '全部'}
                </span>,
                manga(user),
                manageable(user) && (
                  <Btn
                    sm
                    aria-label={`編輯「${user.username}」`}
                    onClick={() => setEditing(user.username)}
                  >
                    編輯
                  </Btn>
                ),
              ],
            };
          })}
        />
        {!legacy && (
          <>
            <Pager page={page} total={totalPages} onChange={onPage} />
            {totalPages > 2 && (
              <div className='ui-pg'>
                <Btn sm disabled={page === 1} onClick={() => onPage(1)}>
                  第一頁
                </Btn>
                <Btn
                  sm
                  disabled={page === totalPages}
                  onClick={() => onPage(totalPages)}
                >
                  最後一頁
                </Btn>
              </div>
            )}
            <p className='ui-dim ui-aa-tip'>勾選使用者可以一次換群組。</p>
          </>
        )}
      </div>
    );
  }

  return (
    <>
      {legacy ? (
        <div className='ui-aa-pre'>
          <Note
            kind='warn'
            title='帳號資料是舊格式，要先轉換'
            acts={
              owner && (
                <Btn
                  kind='p'
                  sm
                  busy={busy === 'migrate'}
                  onClick={() => void migrate()}
                >
                  開始轉換
                </Btn>
              )
            }
          >
            轉換後密碼會加密存放。轉換完成前，下面的使用者只能看、不能改。過程中不要關掉這一頁。只有站長能轉換。
          </Note>
        </div>
      ) : (
        <div className='ui-aa-bar ui-one'>
          <Field
            type='search'
            icon={Search}
            aria-label='用名稱找使用者'
            placeholder='用名稱找使用者'
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
      )}
      {!legacy && search.trim() && users && users.length > 0 && (
        <p className='ui-dim ui-aa-pre' role='status'>
          找到 <span className='ui-num'>{total}</span> 個
        </p>
      )}
      {body}
      {!legacy && picked.size > 0 && (
        <div className='ui-savebar ui-aa-pick ui-on'>
          <b role='status'>
            選了 <span className='ui-num'>{picked.size}</span> 個人
          </b>
          {/* 電腦的全選在表頭，手機沒有表頭 */}
          <Btn
            sm
            className='ui-only-m'
            onClick={() =>
              pick(
                new Set([
                  ...Array.from(picked),
                  ...(users ?? []).map((user) => user.username),
                ])
              )
            }
          >
            全選
          </Btn>
          <Btn sm onClick={() => setBatch(true)}>
            換群組
          </Btn>
          <Btn sm onClick={() => setPicked(new Set())}>
            取消選取
          </Btn>
        </div>
      )}
      {current && (
        <UserSheet
          key={current.username}
          {...shared}
          user={current}
          self={current.username === me}
          owner={owner}
          oidcName={oidcName}
          onClose={() => {
            setEditing(null);
            setPicked(new Set());
          }}
        />
      )}
      {batch && (
        <BatchSheet
          {...shared}
          names={Array.from(picked)}
          onDone={() => {
            setBatch(false);
            setPicked(new Set());
          }}
          onClose={() => setBatch(false)}
        />
      )}
    </>
  );
}

function GroupSheet({
  group,
  people,
  groups,
  sources,
  act,
  reload,
  onClose,
}: Shared & {
  /** 沒給就是新增 */
  group?: Group;
  /** 在這個群組裡的人；null 是還沒讀到 */
  people: string[] | null;
  onClose: () => void;
}) {
  const saved = useMemo(
    () => ({
      name: group?.name ?? '',
      permissions: group
        ? (group.permissions ?? []).filter(isFeature)
        : [...ALL_FEATURE_PERMISSION_KEYS],
      enabledApis: group?.enabledApis ?? [],
    }),
    [group]
  );
  const { draft, set, changes } = useDraft(saved);
  const [busy, setBusy] = useState(false);
  const send = async (
    groupAction: 'add' | 'edit' | 'delete',
    groupName: string,
    body = {},
    leaving: string[] = []
  ) => {
    setBusy(true);
    try {
      // Redis 的 db.getUsersByTag 沒有實作，只刪群組的話人會卡在不存在的群組、什麼功能都沒有
      if (leaving.length) {
        await act({
          action: 'batchUpdateUserGroups',
          usernames: leaving,
          userGroups: [],
        });
      }
      await act({ action: 'userGroup', groupAction, groupName, ...body });
      onClose();
      await reload();
      return true;
    } catch (error) {
      toast(`沒有存到：${reason(error)}`, { bad: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const name = draft.name.trim();
    if (!name) {
      toast('先幫群組取個名稱', { bad: true });
      return;
    }
    if (!group && groups.some((item) => item.name === name)) {
      toast(`已經有「${name}」群組了，換一個名稱`, { bad: true });
      return;
    }
    const { permissions, enabledApis } = draft;
    if (
      await send(group ? 'edit' : 'add', name, { enabledApis, permissions })
    ) {
      toast(group ? `「${name}」群組存好了` : `「${name}」群組新增好了`);
    }
  };
  const remove = async () => {
    if (!people) {
      toast('還沒讀到有誰在這個群組，現在不能刪。重新整理再試一次', {
        bad: true,
      });
      return;
    }
    let text = '沒有人在用這個群組。這個動作不能復原。';
    if (people.length) {
      const names = people.slice(0, 5).join('、');
      text = `${names}${
        people.length > 5 ? ` 等 ${people.length} 個人` : ''
      }會變成沒有群組，也就是全部來源和功能都能用。這個動作不能復原。`;
    }
    const yes = await confirmBox({
      title: `刪除「${draft.name}」群組？`,
      text,
      yes: '刪除群組',
      danger: true,
    });
    if (yes && (await send('delete', draft.name, {}, people))) {
      toast(`已經刪除「${draft.name}」群組`);
    }
  };
  return (
    <Sheet
      open
      wide
      onClose={() => void leave(changes > 0, onClose)}
      title={
        group ? (
          <>
            編輯「<span translate='no'>{group.name}</span>」群組
          </>
        ) : (
          '新增群組'
        )
      }
      sub={group && people ? `有 ${people.length} 個人在這個群組` : undefined}
      foot={
        <Btn
          kind='p'
          busy={busy}
          disabled={Boolean(group) && !changes}
          onClick={() => void save()}
        >
          {group ? '儲存' : '新增群組'}
        </Btn>
      }
    >
      {!group && (
        <Field
          label='群組名稱'
          placeholder='例：朋友'
          autoComplete='off'
          value={draft.name}
          onChange={(event) => set({ name: event.target.value })}
        />
      )}
      <h3 className='ui-lt'>可以用哪些功能</h3>
      <Checks
        label='可以用哪些功能'
        value={draft.permissions}
        options={ALL_FEATURE_PERMISSION_KEYS.map((key) => ({
          value: key,
          label: FEATURES[key][0],
          sub: FEATURES[key][1],
        }))}
        onChange={(keys) => set({ permissions: keys.filter(isFeature) })}
      />
      <h3 className='ui-lt'>可以看哪些來源（全部不選就是都能看）</h3>
      <SourceChecks
        sources={sources}
        value={draft.enabledApis}
        onChange={(enabledApis) => set({ enabledApis })}
      />
      {group && (
        <div className='ui-aa-gap'>
          <Btn
            kind='dt'
            icon={Trash2}
            disabled={busy}
            onClick={() => void remove()}
          >
            刪除這個群組…
          </Btn>
        </div>
      )}
    </Sheet>
  );
}

function GroupList({
  adding,
  onAdd,
  onAdded,
  users,
  ...shared
}: Shared & {
  users: AdminUser[] | null;
  adding: boolean;
  onAdd: () => void;
  onAdded: () => void;
}) {
  const { groups, sources } = shared;
  const [everyone, setEveryone] = useState<AdminUser[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    // shortcut: 一次讀 1000 人來算人數，使用者更多時要改由伺服器算
    fetch('/api/admin/users?limit=1000')
      .then((response) => response.json())
      .then((data: { users?: AdminUser[] }) => {
        // 站長一定在名單裡，空的就是沒讀到
        if (!stale) setEveryone(data.users?.length ? data.users : null);
      })
      .catch(() => {
        if (!stale) setEveryone(null);
      });
    return () => {
      stale = true;
    };
    // 上一層重讀名單就跟著重算
  }, [users]);

  const inGroup = (name: string) =>
    everyone
      ?.filter((user) => user.tags?.includes(name))
      .map((user) => user.username) ?? null;
  const current = groups.find((group) => group.name === editing);
  const some = (names: string[], count: number) =>
    `${names.slice(0, count).join('、')}${names.length > count ? ' 等' : ''}`;
  return (
    <>
      {groups.length ? (
        <Tbl
          head={['群組', '人數', '可用來源', '可用功能', '']}
          rows={groups.map((group) => {
            const people = inGroup(group.name);
            const keys = group.enabledApis ?? [];
            const features = (group.permissions ?? []).filter(isFeature);
            return {
              id: group.name,
              cells: [
                <span key='name' translate='no'>
                  {group.name}
                </span>,
                people ? `${people.length} 人` : '讀不到',
                <span key='sources'>
                  {keys.length ? `${keys.length} 個來源` : '全部來源'}
                  {keys.length > 0 && (
                    <small className='ui-aa-s ui-only-d'>
                      {some(
                        keys.map(
                          (key) =>
                            sources.find((source) => source.value === key)
                              ?.label ?? key
                        ),
                        5
                      )}
                    </small>
                  )}
                </span>,
                <span key='features' className='ui-aa-fs'>
                  <span>{features.length} 項功能</span>
                  {features.slice(0, 3).map((key) => (
                    <Badge key={key}>{FEATURES[key][0]}</Badge>
                  ))}
                  {features.length > 3 && <span className='ui-dim'>等</span>}
                </span>,
                <Btn
                  key='edit'
                  sm
                  aria-label={`編輯「${group.name}」群組`}
                  onClick={() => setEditing(group.name)}
                >
                  編輯
                </Btn>,
              ],
            };
          })}
        />
      ) : (
        <Empty
          icon={UsersIcon}
          title='還沒有群組'
          acts={
            <Btn icon={Plus} onClick={onAdd}>
              新增群組
            </Btn>
          }
        >
          想讓一些人只能看幾個來源、用幾項功能，就建一個群組，再把人放進去。
        </Empty>
      )}
      <p className='ui-dim ui-aa-tip'>
        放進群組，就只能用群組裡的來源和功能。沒有群組的人都能用。管理員不受功能限制。
      </p>
      {current && (
        <GroupSheet
          {...shared}
          group={current}
          people={inGroup(current.name)}
          onClose={() => setEditing(null)}
        />
      )}
      {adding && <GroupSheet {...shared} people={[]} onClose={onAdded} />}
    </>
  );
}

/** 使用者與群組 */
export function UsersPage(props: UsersProps) {
  const { users, legacy, total, totalPages, search } = props;
  const router = useRouter();
  const params = useSearchParams();
  const group = params.get('p') === 'group';
  const adding = params.get('do') === 'new' && !legacy;
  const home = TABS[group ? 1 : 0].href;
  const setAdding = (on: boolean) =>
    router.replace(on ? `${home}&do=new` : home, { scroll: false });

  let sub;
  if (users?.length && !search.trim()) {
    const count = legacy ? users.length : total;
    const banned = users.filter((user) => user.banned).length;
    sub = `${count} 個使用者`;
    // 名單分頁拿，只有全部都在這一頁時才算得出停用幾個
    if ((legacy || totalPages < 2) && banned) sub += `，${banned} 個停用`;
    if (!legacy && !group) sub += '　開關撥了就生效';
  }
  return (
    <>
      <AdminHead sub={sub}>
        {!legacy && (
          <Btn
            kind='p'
            icon={group ? Plus : UserPlus}
            onClick={() => setAdding(true)}
          >
            {group ? '新增群組' : '新增使用者'}
          </Btn>
        )}
      </AdminHead>
      <div className='ui-row ui-aa-pre'>
        <Tabs
          seg
          label='使用者或群組'
          items={TABS}
          value={group ? 'group' : 'user'}
        />
      </div>
      {group ? (
        <GroupList
          {...props}
          adding={adding}
          onAdd={() => setAdding(true)}
          onAdded={() => setAdding(false)}
        />
      ) : (
        <>
          <UserList {...props} />
          {adding && (
            <NewUserSheet {...props} onClose={() => setAdding(false)} />
          )}
        </>
      )}
    </>
  );
}

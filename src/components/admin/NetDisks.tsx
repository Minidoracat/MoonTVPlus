'use client';

import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  HardDrive,
  PlugZap,
} from 'lucide-react';

import type { AdminConfig } from '@/lib/admin.types';

import { Btn, Field, Fold, Li, List, Sw } from '@/components/ui';

import { PickOne, Secret } from './source-kit';

type NetDiskConfig = NonNullable<AdminConfig['NetDiskConfig']>;
export type DiskKey = keyof NetDiskConfig;
/** 七組欄位名稱不一樣，畫面用同一種形狀處理，存的時候原樣送回去 */
export type DiskDraft = Record<string, string | boolean>;

interface Disk {
  key: DiskKey;
  name: string;
  /** 檢查時的代號；夸克是最早做的，不用帶 */
  provider?: string;
  /** 打開後，搜尋結果會多出哪些按鈕 */
  plays: string;
  /** 伺服器只看格式，沒有真的連上網盤 */
  formatOnly?: boolean;
  fields: {
    key: string;
    label: string;
    hint?: string;
    secret?: boolean;
    placeholder?: string;
  }[];
  tip?: string;
  empty: DiskDraft;
}

const cookie = {
  key: 'Cookie',
  label: 'Cookie',
  secret: true,
  hint: '登入網盤的網頁版，從瀏覽器複製',
};
const account = [
  { key: 'Account', label: '帳號' },
  { key: 'Password', label: '密碼', secret: true },
];

export const NET_DISKS: Disk[] = [
  {
    key: 'Quark',
    name: '夸克網盤',
    plays: '立即播放和轉存',
    fields: [
      cookie,
      {
        key: 'SavePath',
        label: '存到哪個資料夾',
        placeholder: '/影視/夸克轉存',
        hint: '按「轉存」時放這裡',
      },
    ],
    empty: {
      Enabled: false,
      Cookie: '',
      SavePath: '/',
      PlayMode: 'transcode_first',
      MultiThreadPlayback: false,
    },
  },
  {
    key: 'UC',
    name: 'UC 網盤',
    provider: 'uc',
    plays: '立即播放',
    fields: [
      cookie,
      {
        key: 'Token',
        label: 'Open API 金鑰（可不填）',
        secret: true,
        hint: '填了會先用原始畫質',
      },
      {
        key: 'SavePath',
        label: '暫存資料夾',
        placeholder: '/UC臨時播放',
        hint: '播放前會先放到這裡',
      },
    ],
    empty: { Enabled: false, Cookie: '', Token: '', SavePath: '/' },
  },
  {
    key: 'Baidu',
    name: '百度網盤',
    provider: 'baidu',
    plays: '立即播放',
    formatOnly: true,
    fields: [cookie],
    empty: { Enabled: false, Cookie: '' },
  },
  {
    key: 'Pan115',
    name: '115 網盤',
    provider: 'pan115',
    plays: '立即播放',
    formatOnly: true,
    fields: [cookie],
    empty: { Enabled: false, Cookie: '' },
  },
  {
    key: 'Mobile',
    name: '移動雲盤',
    provider: 'mobile',
    plays: '立即播放',
    formatOnly: true,
    fields: [
      {
        key: 'Authorization',
        label: '驗證標頭',
        secret: true,
        hint: '登入網頁版後，從瀏覽器複製 Authorization',
      },
    ],
    empty: { Enabled: false, Authorization: '' },
  },
  {
    key: 'Tianyi',
    name: '天翼雲盤',
    provider: 'tianyi',
    plays: '立即播放',
    tip: '先到網盤的帳號設定關掉「裝置鎖」，不然登入不了。',
    fields: account,
    empty: { Enabled: false, Account: '', Password: '' },
  },
  {
    key: 'Pan123',
    name: '123 網盤',
    provider: 'pan123',
    plays: '立即播放',
    fields: account,
    empty: { Enabled: false, Account: '', Password: '' },
  },
];

/** 必填的那幾格，任何一格沒填就當成還沒設定 */
export const diskFilled = (disk: Disk, draft: DiskDraft) =>
  disk.fields
    .filter((field) => field.key !== 'Token' && field.key !== 'SavePath')
    .every((field) => draft[field.key]);

export interface DiskCheck {
  ok: boolean;
  text: string;
}

export function DiskFold({
  disk,
  draft,
  dirty,
  check,
  busy,
  open,
  onChange,
  onCheck,
}: {
  disk: Disk;
  draft: DiskDraft;
  /** 改過還沒存 */
  dirty: boolean;
  check?: DiskCheck;
  busy: boolean;
  open: boolean;
  onChange: (patch: DiskDraft) => void;
  onCheck: () => void;
}) {
  const filled = diskFilled(disk, draft);
  let state = <>{filled ? '填好了，還沒開放' : '還沒設定'}</>;
  if (check && !check.ok) {
    state = <span className='ui-bad-t'>檢查沒過{dirty ? '，還沒存' : ''}</span>;
  } else if (dirty) {
    state = <>改過了，還沒存</>;
  } else if (draft.Enabled) {
    state = <span className='ui-ok'>已開放</span>;
  }

  return (
    <Fold title={disk.name} sub={state} open={open}>
      <div className='ui-ab-b'>
        <List>
          <Sw
            name={`開放${disk.name}`}
            sub={`搜尋網盤時，結果會多出「${disk.plays}」`}
            checked={!!draft.Enabled}
            onChange={(Enabled) => onChange({ Enabled })}
          />
        </List>
        <div className={disk.fields === account ? 'ui-ab-f ui-c2' : 'ui-ab-f'}>
          {disk.fields.map((field) => {
            const shared = {
              label: field.label,
              hint: field.hint,
              value: String(draft[field.key] ?? ''),
            };
            return field.secret ? (
              <Secret
                key={field.key}
                {...shared}
                placeholder='還沒填'
                onChange={(value) => onChange({ [field.key]: value })}
              />
            ) : (
              <Field
                key={field.key}
                {...shared}
                placeholder={field.placeholder ?? '還沒填'}
                autoCapitalize='none'
                autoComplete='off'
                onChange={(event) =>
                  onChange({ [field.key]: event.target.value })
                }
              />
            );
          })}
        </div>
        {disk.tip && <p className='ui-dim'>{disk.tip}</p>}
        {disk.key === 'Quark' && (
          <>
            <PickOne
              label='播放時先用'
              value={String(draft.PlayMode)}
              options={[
                { value: 'transcode_first', label: '順暢' },
                { value: 'direct_first', label: '原始畫質' },
              ]}
              onChange={(PlayMode) => onChange({ PlayMode })}
            />
            <List>
              <Sw
                name='多線下載加快播放'
                sub='看高畫質會卡時打開'
                checked={!!draft.MultiThreadPlayback}
                onChange={(MultiThreadPlayback) =>
                  onChange({ MultiThreadPlayback })
                }
              />
            </List>
          </>
        )}
        <div className='ui-ab-t'>
          <Btn icon={PlugZap} busy={busy} disabled={!filled} onClick={onCheck}>
            {disk.formatOnly ? '檢查格式' : '檢查能不能用'}
          </Btn>
          <p
            role='status'
            className={check ? (check.ok ? 'ui-ok' : 'ui-bad-t') : 'ui-dim'}
          >
            {check ? (
              check.ok ? (
                <CircleCheck className='ui-ic' aria-hidden />
              ) : (
                <CircleAlert className='ui-ic' aria-hidden />
              )
            ) : (
              <CircleDashed className='ui-ic' aria-hidden />
            )}
            <span>
              <b>
                {check
                  ? check.ok
                    ? disk.formatOnly
                      ? '格式沒問題'
                      : '可以用'
                    : '檢查沒過'
                  : '還沒檢查'}
              </b>
              {check && !check.ok ? (
                <small>{check.text}</small>
              ) : (
                disk.formatOnly && (
                  <small>只看格式，能不能用要播一次才知道</small>
                )
              )}
            </span>
          </p>
        </div>
      </div>
    </Fold>
  );
}

export const NetDiskGuide = () => (
  <aside className='ui-ab-b ui-ab-s'>
    <h3 className='ui-lt'>這是做什麼的</h3>
    <p className='ui-dim'>
      填了自己的網盤帳號，搜尋網盤找到的影片就能直接在這裡播，不用另外開網盤。
    </p>
    <h3 className='ui-lt'>怎麼複製 Cookie</h3>
    <ol className='ui-ab-ol'>
      <li>用電腦登入那個網盤的網頁版。</li>
      <li>按 F12，切到「網路」，再重新整理。</li>
      <li>點第一筆，找到 Cookie，整段複製。</li>
    </ol>
    <p className='ui-dim'>Cookie 等於登入憑證，不要傳給別人。</p>
    <List title='相關'>
      <Li icon={HardDrive} name='看看網盤搜尋' href='/search?type=pansou' />
    </List>
  </aside>
);

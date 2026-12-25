'use client';

import { Copy, KeyRound, UserPlus, WandSparkles } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AdminConfig } from '@/lib/admin.types';

import {
  Btn,
  confirmBox,
  Field,
  Fold,
  List,
  SaveBar,
  Sec,
  Split,
  Sw,
  toast,
} from '@/components/ui';

import { AdminHead } from './frame';
import {
  type Group,
  bind,
  copyText,
  Full,
  groupOptions,
  SelField,
  sendJson,
  useDraft,
} from './kit';

export type RegistrationSettings = Required<
  Pick<
    AdminConfig['SiteConfig'],
    | 'EnableRegistration'
    | 'RequireRegistrationInviteCode'
    | 'RegistrationInviteCode'
    | 'RegistrationRequireTurnstile'
    | 'LoginRequireTurnstile'
    | 'TurnstileSiteKey'
    | 'TurnstileSecretKey'
    | 'DefaultUserTags'
    | 'EnableOIDCLogin'
    | 'EnableOIDCRegistration'
    | 'OIDCIssuer'
    | 'OIDCAuthorizationEndpoint'
    | 'OIDCTokenEndpoint'
    | 'OIDCUserInfoEndpoint'
    | 'OIDCClientId'
    | 'OIDCClientSecret'
    | 'OIDCButtonText'
    | 'OIDCMinTrustLevel'
  >
>;

interface PartProps {
  draft: RegistrationSettings;
  set: (patch: Partial<RegistrationSettings>) => void;
}

function Basic({
  draft,
  set,
  saved,
  groups,
}: PartProps & { saved: RegistrationSettings; groups: Group[] }) {
  const f = bind(draft, set);
  const toggle = async (on: boolean) => {
    if (
      on &&
      !(await confirmBox({
        title: '開放註冊？',
        text: '網站如果能從外面連進來，任何人都能建立帳號。家裡用建議由管理員新增使用者，或至少要求邀請碼。',
        yes: '開放註冊',
      }))
    ) {
      return;
    }
    set({ EnableRegistration: on });
  };
  const hasKeys = Boolean(saved.TurnstileSiteKey && saved.TurnstileSecretKey);
  const group = draft.DefaultUserTags[0] ?? '';
  return (
    <>
      <List>
        <Sw
          name='開放註冊'
          sub='登入頁會出現「註冊」，任何人都能建立帳號'
          checked={draft.EnableRegistration}
          onChange={(on) => void toggle(on)}
        />
        {f.sw(
          'RequireRegistrationInviteCode',
          '要有邀請碼才能註冊',
          '用其他帳號登入的人不受影響'
        )}
      </List>
      <div className='ui-aa-gap ui-aa-form'>
        {f.text('RegistrationInviteCode', '邀請碼', {
          autoComplete: 'off',
          hint: '所有人用同一組，打開上面的開關時不能留空',
        })}
        <SelField
          label='新使用者放進哪個群組'
          hint='沒有群組就什麼都能看'
          value={group}
          options={groupOptions(groups, group, '不放進群組')}
          onChange={(name) => set({ DefaultUserTags: name ? [name] : [] })}
        />
      </div>
      <Sec title='擋機器人'>
        <p className='ui-dim'>
          用 Cloudflare Turnstile 驗證。先填兩把金鑰並儲存，下面的開關才能打開。
        </p>
        <div className='ui-aa-gap ui-aa-form'>
          {f.text('TurnstileSiteKey', '公開金鑰（Site Key）', {
            autoComplete: 'off',
          })}
          {f.secret('TurnstileSecretKey', '私密金鑰（Secret Key）', {
            hint: '只存在伺服器，不會給瀏覽器',
          })}
        </div>
        <div className='ui-aa-gap'>
          <List>
            {/* 已經打開的一定關得掉，不然金鑰拿掉後會卡住 */}
            {f.sw(
              'RegistrationRequireTurnstile',
              '註冊時要驗證',
              undefined,
              !hasKeys && !draft.RegistrationRequireTurnstile
            )}
            {f.sw(
              'LoginRequireTurnstile',
              '登入時也要驗證',
              '打開後家人每次登入都會多一步',
              !hasKeys && !draft.LoginRequireTurnstile
            )}
          </List>
        </div>
      </Sec>
    </>
  );
}

function Oidc({ draft, set }: PartProps) {
  const f = bind(draft, set);
  const [busy, setBusy] = useState(false);
  const [callback, setCallback] = useState('');
  useEffect(() => {
    const { RUNTIME_CONFIG } = window as {
      RUNTIME_CONFIG?: { SITE_BASE?: string };
    };
    setCallback(
      `${RUNTIME_CONFIG?.SITE_BASE || location.origin}/api/auth/oidc/callback`
    );
  }, []);
  const discover = async () => {
    if (!draft.OIDCIssuer.trim()) {
      toast('先填服務的網址', { bad: true });
      return;
    }
    setBusy(true);
    try {
      const found = await sendJson<{
        authorization_endpoint?: string;
        token_endpoint?: string;
        userinfo_endpoint?: string;
      }>('/api/admin/oidc-discover', { issuerUrl: draft.OIDCIssuer });
      set({
        OIDCAuthorizationEndpoint: found.authorization_endpoint || '',
        OIDCTokenEndpoint: found.token_endpoint || '',
        OIDCUserInfoEndpoint: found.userinfo_endpoint || '',
      });
      toast('三個網址都帶出來了，記得儲存');
    } catch {
      toast('自動填入沒有成功。檢查網址，或打開「三個連線網址」自己填', {
        bad: true,
      });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (await copyText(callback)) toast('已經複製');
    else toast('瀏覽器不給複製，請自己選取網址', { bad: true });
  };
  return (
    <>
      <List>
        {f.sw(
          'EnableOIDCLogin',
          '可以用其他帳號登入',
          '登入頁多一顆按鈕，例如公司或 Google 帳號。技術名稱：OIDC'
        )}
        {f.sw(
          'EnableOIDCRegistration',
          '第一次登入就自動建立帳號',
          '要先打開上面那一項',
          !draft.EnableOIDCLogin && !draft.EnableOIDCRegistration
        )}
      </List>
      <div className='ui-aa-gap ui-aa-form'>
        <Full>
          <div className='ui-aa-with'>
            {f.text('OIDCIssuer', '服務的網址（Issuer）', {
              placeholder: 'https://id.example.com/realms/home',
              hint: '填好按「自動填入」，下面三個網址會自己帶出來',
            })}
            <Btn
              icon={WandSparkles}
              busy={busy}
              onClick={() => void discover()}
            >
              自動填入
            </Btn>
          </div>
        </Full>
        {f.text('OIDCClientId', 'Client ID', { autoComplete: 'off' })}
        {f.secret('OIDCClientSecret', 'Client Secret')}
        <Full>
          <div className='ui-aa-with'>
            <Field
              label='把這個網址貼到對方的設定裡'
              hint='對方登入完會回到這裡。原名：Redirect URI'
              value={callback}
              readOnly
              onFocus={(event) => event.target.select()}
            />
            <Btn icon={Copy} onClick={() => void copy()}>
              複製
            </Btn>
          </div>
        </Full>
        {f.text('OIDCButtonText', '按鈕上的字', {
          placeholder: '用其他帳號登入',
          hint: '顯示在登入頁的按鈕，使用者名單也用這個字標示',
        })}
        <SelField
          label='最低信任等級'
          hint='只有 LinuxDo 的帳號有等級，其他服務不用管'
          value={String(draft.OIDCMinTrustLevel)}
          options={[
            { value: '0', label: '不限' },
            ...['1', '2', '3', '4'].map((level) => ({
              value: level,
              label: `${level} 級以上`,
            })),
          ]}
          onChange={(level) => set({ OIDCMinTrustLevel: Number(level) })}
        />
      </div>
      <div className='ui-aa-gap'>
        <Fold title='三個連線網址' sub='自動填入沒有成功時，才要自己填'>
          <div className='ui-aa-form'>
            <Full>
              {f.text(
                'OIDCAuthorizationEndpoint',
                '登入頁網址（Authorization）',
                { placeholder: 'https://id.example.com/realms/home/auth' }
              )}
            </Full>
            <Full>
              {f.text('OIDCTokenEndpoint', '換取憑證的網址（Token）', {
                placeholder: 'https://id.example.com/realms/home/token',
              })}
            </Full>
            <Full>
              {f.text(
                'OIDCUserInfoEndpoint',
                '讀取使用者資料的網址（UserInfo）',
                { placeholder: 'https://id.example.com/realms/home/userinfo' }
              )}
            </Full>
          </div>
        </Fold>
      </div>
    </>
  );
}

/** 註冊：誰可以註冊、用其他帳號登入 */
export function RegistrationForm({
  saved,
  groups,
  onSave,
}: {
  saved: RegistrationSettings;
  groups: Group[];
  onSave: (settings: RegistrationSettings) => Promise<void>;
}) {
  const part = useSearchParams().get('p') === 'oidc' ? 'oidc' : '';
  const { draft, set, changes, reset } = useDraft(saved, part);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (
      draft.RequireRegistrationInviteCode &&
      !draft.RegistrationInviteCode.trim()
    ) {
      toast('「要有邀請碼才能註冊」開著，邀請碼不能留空', { bad: true });
      return;
    }
    if (
      (draft.RegistrationRequireTurnstile || draft.LoginRequireTurnstile) &&
      !(draft.TurnstileSiteKey && draft.TurnstileSecretKey)
    ) {
      toast('「擋機器人」的開關開著，兩把金鑰都要填', { bad: true });
      return;
    }
    setBusy(true);
    await onSave(draft);
    setBusy(false);
  };
  let sub = '現在沒有開放註冊，只有管理員能新增使用者';
  if (saved.EnableRegistration) {
    sub = saved.RequireRegistrationInviteCode
      ? '現在開放註冊，有邀請碼的人都能建立帳號'
      : '現在開放註冊，任何人都能建立帳號';
  } else if (saved.EnableOIDCLogin && saved.EnableOIDCRegistration) {
    sub = '現在沒有開放註冊，但用其他帳號登入的人會自動建立帳號';
  }
  return (
    <>
      <AdminHead sub={sub} />
      <Split
        label='註冊的分段'
        value={part}
        items={[
          {
            value: '',
            label: '誰可以註冊',
            icon: UserPlus,
            href: '/admin?s=reg',
          },
          {
            value: 'oidc',
            label: '用其他帳號登入',
            icon: KeyRound,
            href: '/admin?s=reg&p=oidc',
          },
        ]}
      >
        <div className='ui-aa-solo'>
          {part ? (
            <Oidc draft={draft} set={set} />
          ) : (
            <Basic draft={draft} set={set} saved={saved} groups={groups} />
          )}
          <SaveBar
            changes={changes}
            busy={busy}
            onSave={save}
            onReset={reset}
          />
        </div>
      </Split>
    </>
  );
}

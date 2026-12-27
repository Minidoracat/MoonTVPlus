'use client';

import { Tv, UserPlus, UserRound } from 'lucide-react';
import { useState } from 'react';

import type { CastShare, CastTV } from '@/lib/tv-cast';

import { useDevices } from '@/components/account/devices';
import { when } from '@/components/account/notice';
import { useLoad } from '@/components/account/useLoad';
import { castText } from '@/components/play/CastSheet';
import {
  Btn,
  confirmBox,
  Field,
  Li,
  List,
  Note,
  Opts,
  Sheet,
  toast,
} from '@/components/ui';

const LIMITS = [
  { value: '1', label: '24 小時' },
  { value: '7', label: '7 天' },
  { value: '30', label: '30 天' },
  { value: '0', label: '不設期限', sub: '直到你移除' },
];

const send = async (url: string, method: string, body: object) => {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  const reply = await response?.json().catch(() => null);
  return {
    ok: Boolean(response?.ok),
    reply,
    error: reply?.error || '連不上伺服器，請再試一次',
  };
};

/** 自己登入的 Fire TV，和讓誰用 */
export function MyTVs() {
  const { devices, remove } = useDevices();
  const { data: cast, failed } = useLoad<{ tvs: CastTV[] }>('/api/tv-cast');
  const { data, setData } = useLoad<{ shares: CastShare[]; people?: string[] }>(
    '/api/tv-cast/share'
  );
  /** 正在登出哪台、移除誰 */
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState('');
  const [days, setDays] = useState('0');
  const [error, setError] = useState('');

  // 電視 App 掃碼登入時，伺服器記的名字
  const mine = devices?.filter(
    ({ deviceInfo }) => deviceInfo === 'MoonTVPlus APP on TV'
  );
  if (!data || !mine || !(cast || failed)) return null;
  const { shares, people } = data;
  // 沒登入過電視的人不用看到；電視都登出了，給過的權限還是要能收回
  if (!mine.length && !shares.length) return null;
  const canAdd = Boolean(cast && mine.length);

  const signOut = async (tokenId: string, name: string) => {
    const yes = await confirmBox({
      title: `登出「${name}」？`,
      text: '正在播的會停下來。要再用，在電視上重新掃碼。',
      yes: '登出這台電視',
      danger: true,
    });
    if (!yes) return;
    setBusy(tokenId);
    const { ok, error: why } = await send('/api/auth/devices', 'DELETE', {
      tokenId,
    });
    setBusy('');
    if (ok) {
      remove(tokenId);
      toast(`「${name}」已經登出`);
    } else toast(why, { bad: true });
  };

  const takeBack = async (person: string) => {
    const yes = await confirmBox({
      title: `不讓 ${person} 用你的電視？`,
      text: '他馬上看不到也不能遙控。正在播的不會停。',
      yes: '移除',
      danger: true,
    });
    if (!yes) return;
    setBusy(person);
    const result = await send('/api/tv-cast/share', 'DELETE', { user: person });
    setBusy('');
    if (result.ok) setData({ ...data, ...result.reply });
    else toast(result.error, { bad: true });
  };

  const add = async () => {
    setBusy('add');
    setError('');
    const result = await send('/api/tv-cast/share', 'POST', {
      user: user.trim(),
      days: Number(days),
    });
    setBusy('');
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setData({ ...data, ...result.reply });
    setOpen(false);
    toast(`${user.trim()} 可以用你的電視了`);
  };

  return (
    <div className='ui-sa-my'>
      {mine.length > 0 && (
        <List title='你的電視'>
          {mine.map(({ tokenId, lastUsed }) => {
            const tv = cast?.tvs.find(({ device }) => device === tokenId);
            const name = tv?.name ?? 'Fire TV';
            return (
              <Li
                key={tokenId}
                plain
                icon={Tv}
                name={name}
                sub={tv ? castText(tv) : `最後使用 ${when(lastUsed)}`}
                right={
                  <Btn
                    sm
                    kind='dt'
                    busy={busy === tokenId}
                    disabled={Boolean(busy)}
                    aria-label={`登出 ${name}`}
                    onClick={() => signOut(tokenId, name)}
                  >
                    登出
                  </Btn>
                }
              />
            );
          })}
        </List>
      )}
      {(canAdd || shares.length > 0) && (
        <List title='可以用你電視的人'>
          {shares.map(({ user: person, until }) => (
            <Li
              key={person}
              plain
              icon={UserRound}
              name={person}
              sub={until ? `到 ${when(until)}` : '不設期限'}
              right={
                <Btn
                  sm
                  kind='dt'
                  busy={busy === person}
                  disabled={Boolean(busy)}
                  aria-label={`移除 ${person}`}
                  onClick={() => takeBack(person)}
                >
                  移除
                </Btn>
              }
            />
          ))}
          {canAdd && (
            <Li
              icon={UserPlus}
              name='讓家人也能用'
              sub='他用自己的帳號投放和遙控，不用再掃碼；看到哪裡記在他自己的帳號'
              onClick={() => {
                setUser('');
                setDays('0');
                setError('');
                setOpen(true);
              }}
            />
          )}
        </List>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title='讓家人也能用你的電視'
        foot={
          <Btn
            kind='p'
            busy={busy === 'add'}
            disabled={!user.trim()}
            onClick={add}
          >
            {user.trim() ? `讓 ${user.trim()} 用` : '先選是誰'}
          </Btn>
        }
      >
        <div className='ui-stack'>
          {error && <Note kind='bad' title={error} />}
          {people?.length ? (
            <div>
              <h3 className='ui-lt'>給誰用</h3>
              <Opts
                label='給誰用'
                value={user}
                options={people.map((name) => ({ value: name, label: name }))}
                onChange={setUser}
              />
            </div>
          ) : (
            <Field
              label='他的帳號名'
              hint={
                people
                  ? '網站上還沒有別的帳號，先到後台幫他開一個。'
                  : '和他登入時打的一樣，大小寫也算。'
              }
              value={user}
              autoCapitalize='none'
              autoComplete='off'
              onChange={(event) => setUser(event.target.value)}
            />
          )}
          <div>
            <h3 className='ui-lt'>用到什麼時候</h3>
            <Opts
              label='用到什麼時候'
              value={days}
              options={LIMITS}
              onChange={setDays}
            />
          </div>
        </div>
      </Sheet>
    </div>
  );
}

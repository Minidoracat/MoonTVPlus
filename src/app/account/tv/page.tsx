'use client';

import {
  Copy,
  Download,
  Gamepad2,
  KeyRound,
  Link as LinkIcon,
  MonitorPlay,
  RefreshCw,
  ScanLine,
  Tv,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { AccountFrame, useMe } from '@/components/account/AccountFrame';
import { MyTVs } from '@/components/account/MyTVs';
import { TvScanner } from '@/components/account/TvScanner';
import { useLoad } from '@/components/account/useLoad';
import { useSite } from '@/components/SiteProvider';
import {
  Btn,
  confirmBox,
  Empty,
  Field,
  List,
  Note,
  Sw,
  Tabs,
  toast,
} from '@/components/ui';

const TABS = [
  { value: 'box', label: '電視盒訂閱', href: '/account/tv?tab=box' },
  { value: 'app', label: '電視 App', href: '/account/tv?tab=app' },
  { value: 'web', label: '電視瀏覽器', href: '/account/tv?tab=web' },
];

function What({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className='ui-sa-w'>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className='ui-sa-st'>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ol>
  );
}

function CopyUrl({
  label,
  hint,
  url,
  main,
}: {
  label: string;
  hint: string;
  /** 還沒拿到時是空字串 */
  url: string;
  main?: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // 沒有 https 的站（家裡用 IP 開）瀏覽器不給上面那個功能
      field.current?.select();
      if (!document.execCommand('copy')) {
        toast('這個瀏覽器不能自動複製，請長按網址自己複製', { bad: true });
        return;
      }
    }
    toast('已經複製');
  };
  return (
    <div className='ui-sa-cp'>
      <Field
        ref={field}
        label={label}
        icon={LinkIcon}
        hint={hint}
        value={url}
        placeholder='正在讀取'
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <Btn
        kind={main ? 'p' : undefined}
        icon={Copy}
        disabled={!url}
        onClick={copy}
      >
        複製網址
      </Btn>
    </div>
  );
}

const EXTRAS = [
  {
    key: 'adFilter',
    name: '拿掉廣告',
    sub: '影片會先經過這個網站處理，少數來源可能播不出來',
  },
  {
    key: 'yellowFilter',
    name: '過濾成人內容',
    sub: '用網站搜尋時，把成人內容拿掉，少數來源可能播不出來',
  },
  {
    key: 'includeTVBox',
    name: '加上 TVBox 來源',
    sub: '後台另外加的 TVBox 來源也一起放進去',
  },
];

function Box() {
  const { data, setData, failed, load } = useLoad<{ token: string }>(
    '/api/user/tvbox-token'
  );
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  let url = '';
  if (data) {
    const address = new URL('/api/tvbox/subscribe', window.location.origin);
    address.searchParams.set('token', data.token);
    picked.forEach((key) => address.searchParams.set(key, 'true'));
    url = address.href;
  }

  const renew = async () => {
    const yes = await confirmBox({
      title: '換一個新的訂閱網址？',
      text: '舊網址會馬上不能用，每台電視盒都要重新貼一次。',
      yes: '換新網址',
      danger: true,
    });
    if (!yes) return;
    setBusy(true);
    try {
      const response = await fetch('/api/user/tvbox-token/reset', {
        method: 'POST',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setData(await response.json());
      toast('換好了，記得重新貼到電視盒');
    } catch {
      toast('網址沒有換，連不上伺服器，請再試一次', { bad: true });
    }
    setBusy(false);
  };

  return (
    <>
      <div className='ui-stack'>
        <What title='把網站的片放進電視盒'>
          TVBox 是裝在電視盒上的看片
          App。把下面的網址貼進去，它就會用這個網站的來源找片。
        </What>
        {failed ? (
          <Note
            kind='bad'
            title='拿不到訂閱網址'
            acts={
              <Btn sm onClick={load}>
                再試一次
              </Btn>
            }
          >
            可能是網路斷了，或伺服器正在重新啟動。
          </Note>
        ) : (
          <CopyUrl
            main
            label='訂閱網址'
            hint='這串網址等於你的鑰匙，不要傳給外人。'
            url={url}
          />
        )}
      </div>
      <div>
        <h3>怎麼用</h3>
        <Steps
          items={[
            '按「複製網址」，把它傳到電視盒。',
            '在電視盒打開 TVBox，進設定，找到「配置地址」。',
            '貼上網址並確認，回到首頁等片單出現。',
          ]}
        />
      </div>
      <div className='ui-sa-wide'>
        <List title='網址裡要放什麼（改了要重新複製）'>
          {EXTRAS.map(({ key, name, sub }) => (
            <Sw
              key={key}
              name={name}
              sub={sub}
              checked={picked.includes(key)}
              onChange={(on) =>
                setPicked((old) =>
                  on ? [...old, key] : old.filter((item) => item !== key)
                )
              }
            />
          ))}
        </List>
        <div className='ui-sa-out'>
          <Btn
            kind='dt'
            icon={RefreshCw}
            busy={busy}
            disabled={!data}
            onClick={renew}
          >
            換一個新網址
          </Btn>
          <small>網址被別人拿走時用。</small>
        </div>
      </div>
    </>
  );
}

function App({ origin }: { origin: string }) {
  return (
    <>
      <div className='ui-stack'>
        <What title='電視裝一個 App 就能看'>
          OrionTV 適合 Android TV 和電視盒，裝好後用遙控器操作。
        </What>
        <CopyUrl label='網站網址' hint='第一次打開 App 時要填。' url={origin} />
      </div>
      <div>
        <h3>怎麼用</h3>
        <Steps
          items={[
            '下載 OrionTV，裝到電視或電視盒。',
            '打開 App，進設定，把上面的網址填到「伺服器地址」。',
            '用平常的帳號密碼登入。',
          ]}
        />
        <Btn
          kind='p'
          icon={Download}
          href='https://github.com/mtvpls/OrionTV_Build/tags'
          newTab
        >
          下載 OrionTV
        </Btn>
      </div>
    </>
  );
}

function Web({ origin }: { origin: string }) {
  const [scanning, setScanning] = useState(false);
  return (
    <>
      <div className='ui-stack'>
        <What title='不用裝 App，打開網址就能看'>
          電視有瀏覽器就可以用，畫面已經排成遙控器好按的樣子。
        </What>
        <div className='ui-sa-acts'>
          <Btn kind='p' icon={ScanLine} onClick={() => setScanning(true)}>
            掃電視上的 QR code
          </Btn>
          <Btn icon={Gamepad2} href='/account/tv/remote'>
            用手機當遙控器
          </Btn>
        </div>
      </div>
      <div>
        <h3>怎麼用</h3>
        <Steps
          items={[
            <>
              電視的瀏覽器打開{' '}
              <b className='ui-num'>{origin.replace(/^https?:\/\//, '')}/tv</b>
              。
            </>,
            '電視會出現一個 QR code 和六位數字。',
            '手機按「掃電視上的 QR code」，再按允許登入。掃不到就輸入那六位數字。',
          ]}
        />
        <div className='ui-sa-acts'>
          <Btn icon={KeyRound} href='/tv-code'>
            輸入電視上的號碼
          </Btn>
          <Btn icon={MonitorPlay} href='/tv'>
            在這台打開電視版
          </Btn>
        </div>
      </div>
      <TvScanner open={scanning} onClose={() => setScanning(false)} />
    </>
  );
}

export default function TvPage() {
  const { tvbox, role, accounts } = useMe();
  const { tv } = useSite().features;
  const owner = role === 'owner';
  const tab = useSearchParams().get('tab') ?? (tvbox ? 'box' : 'web');
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);

  let body = <App origin={origin} />;
  if (tab === 'box') {
    body = tvbox ? (
      <Box />
    ) : (
      <div className='ui-sa-wide'>
        <Empty
          icon={Tv}
          title='電視盒訂閱還沒打開'
          acts={
            <Btn kind='p' href='/account/tv?tab=web'>
              用電視瀏覽器看
            </Btn>
          }
        >
          {owner
            ? '在伺服器的設定檔把 ENABLE_TVBOX_SUBSCRIBE 改成 true，重開網站後這裡就會出現網址。'
            : '要請站長在伺服器設定裡打開，這裡才會出現網址。'}
          也可以先用電視的瀏覽器看。
        </Empty>
      </div>
    );
  } else if (tab === 'web') {
    body = tv ? (
      <Web origin={origin} />
    ) : (
      <div className='ui-sa-wide'>
        <Empty icon={Tv} title='電視版沒有打開'>
          {owner
            ? '在伺服器的設定檔把 ENABLE_TV_MODE 改成 true，重開網站後電視的瀏覽器就看得到。'
            : '要請站長在伺服器設定裡打開，電視的瀏覽器才看得到。'}
        </Empty>
      </div>
    );
  }

  return (
    <AccountFrame page='tv'>
      {accounts && <MyTVs />}
      <Tabs items={TABS} value={tab} label='用什麼看' />
      <div className='ui-sa-tv'>{body}</div>
    </AccountFrame>
  );
}

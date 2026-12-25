'use client';

import {
  type LucideIcon,
  Check,
  Download,
  Ellipsis,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import {
  type ActProps,
  Act,
  Badge,
  Btn,
  Field,
  Pic,
  Sheet,
  toast,
} from '@/components/ui';

import { Group } from '../SearchResultFilter';

/** 有沒有人分享（磁力、種子才有） */
export interface MagnetHealth {
  health: 'good' | 'ok' | 'risk' | 'unknown';
  /** 正在分享的人 */
  seeders: number;
  /** 正在下載的人 */
  leechers: number;
}

/** 送出 JSON、收 JSON；沒成功就丟出後端寫的原因 */
export const postJson = async (url: string, body: unknown) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || '現在連不上，等一下再試');
  return data;
};

/** 做不成時跳出來的字：後端有寫原因就用後端的，斷線才用自己的 */
export const toastError = (error: unknown) =>
  toast(
    error instanceof Error && !(error instanceof TypeError)
      ? error.message
      : '現在連不上，等一下再試',
    { bad: true }
  );

export const copyText = async (text: string, done: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('瀏覽器不讓網站複製，請打開分享頁再複製網址', { bad: true });
  }
};

/** 今天只寫幾點，不是今年的才寫年份；看不懂的日期不寫 */
export const dayText = (value: string, withTime = false) => {
  const date = new Date(value);
  const now = new Date();
  // 沒有日期的檔案，服務會給西元 1 年
  if (!(date.getFullYear() > 2000)) return '';
  const time = `${date.getHours()}`.padStart(2, '0');
  const clock = withTime
    ? ` ${time}:${`${date.getMinutes()}`.padStart(2, '0')}`
    : '';
  if (date.toDateString() === now.toDateString()) return `今天${clock}`;
  const year =
    date.getFullYear() === now.getFullYear() ? '' : `${date.getFullYear()} 年 `;
  return `${year}${date.getMonth() + 1} 月 ${date.getDate()} 日${clock}`;
};

/** 一次查一個檔案有沒有人分享，結果留在畫面上 */
export function useMagnetHealth() {
  const [found, setFound] = useState<Record<string, MagnetHealth>>({});
  const [checking, setChecking] = useState<string[]>([]);

  const check = async (url: string) => {
    if (checking.includes(url)) return;
    setChecking((prev) => [...prev, url]);
    try {
      const health = await postJson('/api/acg/health', {
        url,
        // 已經查過又再按，就是要最新的
        skipCache: Boolean(found[url]),
      });
      setFound((prev) => ({ ...prev, [url]: health }));
    } catch (error) {
      toastError(error);
    } finally {
      setChecking((prev) => prev.filter((one) => one !== url));
    }
  };

  const badge = (url: string) => {
    if (checking.includes(url))
      return <Badge icon={LoaderCircle}>檢查中</Badge>;
    const health = found[url];
    if (!health) return <Badge>還沒看有沒有人分享</Badge>;
    const people = `${health.seeders} 人在分享`;
    if (health.health === 'good') {
      return (
        <Badge kind='ok' icon={Check}>
          下載會很快，{people}
        </Badge>
      );
    }
    if (health.health === 'ok') {
      return <Badge icon={Check}>速度普通，{people}</Badge>;
    }
    return (
      <Badge kind='warn' icon={TriangleAlert}>
        {health.health === 'risk'
          ? `可能下載不完，${people}`
          : '查不出來有沒有人分享'}
      </Badge>
    );
  };

  /** 「更多」裡「看有沒有人分享」下面那行 */
  const last = (url: string) =>
    found[url]
      ? `剛才 ${found[url].seeders} 人在分享，${found[url].leechers} 人正在下載`
      : '越多人分享，下載越快';

  return { check, badge, last };
}

/** 檔案的一列：整列做最常做的事，右邊「更多」是其他動作 */
export function FileRow({
  icon,
  say,
  title,
  sub,
  badge,
  image,
  busy,
  onMore,
  ...act
}: ActProps & {
  icon: LucideIcon;
  /** 按下去會做什麼，給看不到圖示的人聽 */
  say: string;
  title: string;
  sub: string;
  badge?: ReactNode;
  image?: string;
  /** 正在做的時候寫的字，例：正在打開 */
  busy?: string;
  onMore: () => void;
}) {
  const Icon = busy ? LoaderCircle : icon;
  return (
    <div className='ui-fa-file'>
      <Act
        {...act}
        disabled={act.disabled || Boolean(busy)}
        aria-busy={Boolean(busy)}
      >
        <span className='ui-fa-fi'>
          <Icon className={busy ? 'ui-ic ui-spin' : 'ui-ic'} aria-hidden />
          <span className='ui-vh'>{say}</span>
        </span>
        <span className='ui-fa-ft'>
          <b>{title}</b>
          {(busy || sub) && <small className='ui-num'>{busy || sub}</small>}
          {badge}
        </span>
        {image && <Pic kind='b' src={image} />}
      </Act>
      <Btn
        kind='q'
        className='ui-fa-v'
        icon={Ellipsis}
        aria-haspopup='dialog'
        onClick={onMore}
      >
        更多<span className='ui-vh'>：{title}</span>
      </Btn>
    </div>
  );
}

/** 還在找檔案的時候先排好位置 */
export const FileSkel = () => (
  <div className='ui-list' aria-hidden>
    {[0, 1, 2, 3, 4, 5].map((key) => (
      <div key={key} className='ui-fa-file ui-fa-fs'>
        <i className='ui-sk' />
        <i className='ui-sk' />
      </div>
    ))}
  </div>
);

const TOOLS = ['aria2', 'qBittorrent', 'Transmission'].map((value) => ({
  value,
  label: value,
}));

/** 交給伺服器上的下載工具，好了會出現在私人影庫 */
export function SaveSheet({
  url,
  name: firstName,
  onClose,
}: {
  url: string;
  name: string;
  onClose: () => void;
}) {
  const [name, setName] = useState(firstName);
  const [tool, setTool] = useState(TOOLS[0].value);
  const [sources, setSources] = useState<string[]>([]);
  const [source, setSource] = useState('');
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // 拿不到就不給選，後端會放在預設的地方
    fetch('/api/openlist/sources')
      .then((response) => response.json())
      .then((data) => setSources(data.sources ?? []))
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const data = await postJson('/api/acg/download', {
        url,
        name: name.trim(),
        tool,
        source: source || undefined,
        path: path.trim() || undefined,
      });
      toast(
        data.path
          ? `開始下載了，會放在「${data.path}」`
          : '開始下載了，好了會在私人影庫'
      );
      onClose();
    } catch (error) {
      toastError(error);
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title='存到私人影庫'
      sub='下載好會出現在「私人影庫」'
      foot={
        <>
          <Btn onClick={onClose}>取消</Btn>
          <Btn
            kind='p'
            icon={Download}
            busy={busy}
            disabled={!name.trim()}
            onClick={save}
          >
            開始下載
          </Btn>
        </>
      }
    >
      <div className='ui-stack'>
        <Field
          label='存成什麼名字'
          hint='會用這個名字建立資料夾'
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Group
          title='用哪個下載工具'
          options={TOOLS}
          value={tool}
          onPick={setTool}
        />
        {sources.length > 0 && (
          <Group
            title='存到哪裡'
            options={[
              { value: '', label: '預設的地方' },
              ...sources.map((value) => ({ value, label: value })),
            ]}
            value={source}
            onPick={setSource}
          />
        )}
        <Field
          label='放在哪個資料夾'
          placeholder='/動漫'
          hint='可以不填，會放在後台設好的下載資料夾'
          value={path}
          onChange={(event) => setPath(event.target.value)}
        />
      </div>
    </Sheet>
  );
}

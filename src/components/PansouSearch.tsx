'use client';

import {
  Activity,
  Check,
  CircleAlert,
  CloudOff,
  Copy,
  ExternalLink,
  FolderInput,
  LoaderCircle,
  Play,
  RefreshCw,
  SearchX,
  TriangleAlert,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import '@/styles/ui/film.css';

import type { PansouLink, PansouSearchResult } from '@/lib/pansou.client';
import { goPlay, playHref } from '@/lib/play-link';

import {
  copyText,
  dayText,
  FileRow,
  FileSkel,
  postJson,
  SaveSheet,
  toastError,
  useMagnetHealth,
} from '@/components/search/files';
import { FoundBar } from '@/components/search/Results';
import {
  Badge,
  Btn,
  Chip,
  Empty,
  Li,
  List,
  ScrollRow,
  Sec,
  Sheet,
  toast,
} from '@/components/ui';

interface PansouSearchProps {
  keyword: string;
  /** 值一變就重新找（true、false 都算） */
  triggerSearch?: boolean;
  /** 給了才有「改找影片」 */
  onVideo?: () => void;
}

const TYPE_NAMES: Record<string, string> = {
  baidu: '百度網盤',
  aliyun: '阿里雲盤',
  quark: '夸克網盤',
  tianyi: '天翼雲盤',
  uc: 'UC 網盤',
  mobile: '移動雲盤',
  '115': '115 網盤',
  pikpak: 'PikPak',
  xunlei: '迅雷網盤',
  '123': '123 網盤',
  guangya: '光鴨雲盤',
  magnet: '磁力連結',
  ed2k: '電驢連結',
  others: '其他',
};

/** 查得出還能不能用的網盤，和檢查服務那邊的叫法 */
const CHECK_PLATFORMS: Record<string, string> = {
  '115': '115',
  aliyun: 'aliyun',
  baidu: 'baidu',
  mobile: 'cmcc',
  quark: 'quark',
  tianyi: 'tianyi',
  uc: 'uc',
  xunlei: 'xunlei',
  '123': 'pan123',
};

/** 按了可以直接播的網盤 */
const PLAYABLE = ['quark', 'mobile', 'baidu', 'tianyi', '115', 'uc', '123'];

interface CheckTask {
  id: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  progress: { total: number; done: number; valid: number };
  results: Record<
    string,
    {
      status:
        | 'pending'
        | 'checking'
        | 'valid'
        | 'invalid'
        | 'unknown'
        | 'rate_limited';
    }
  >;
  error?: string;
}

interface Found {
  keyword: string;
  results: PansouSearchResult;
  /** 整類一起查的用類型當鑰匙，只查一個的用網址 */
  checks: Record<string, CheckTask>;
}

// 播一個檔案再返回，畫面要跟離開前一樣，不用重找
let lastFound: Found | null = null;

export default function PansouSearch({
  keyword: rawKeyword,
  triggerSearch,
  onVideo,
}: PansouSearchProps) {
  const router = useRouter();
  const keyword = rawKeyword.trim();
  const [found, setFound] = useState(() =>
    lastFound?.keyword === keyword ? lastFound : null
  );
  const [failed, setFailed] = useState(false);
  const [type, setType] = useState('all');
  const [playing, setPlaying] = useState('');
  const [more, setMore] = useState<{ type: string; link: PansouLink }>();
  const [saving, setSaving] = useState<PansouLink>();
  // 對方限制次數後，要等幾秒才能再檢查
  const [wait, setWait] = useState(0);
  // 送出了還沒回應的，按鈕先鎖著才不會送兩次。檢查用 checks 的鑰匙，轉存用 saveKey
  const [sending, setSending] = useState<string[]>([]);
  const health = useMagnetHealth();
  const searchNo = useRef(0);
  const playNo = useRef(0);
  const checks = found?.checks ?? {};

  // 離開以後檔案才打開，不要再把人拉去播放
  useEffect(
    () => () => {
      playNo.current += 1;
    },
    []
  );

  const send = async (key: string, action: () => Promise<void>) => {
    setSending((prev) => [...prev, key]);
    try {
      await action();
    } catch (error) {
      toastError(error);
    } finally {
      setSending((prev) => prev.filter((one) => one !== key));
    }
  };

  const search = async () => {
    const no = ++searchNo.current;
    playNo.current += 1;
    setPlaying('');
    setFound(null);
    setFailed(false);
    setType('all');
    try {
      const results = await postJson('/api/pansou/search', { keyword });
      if (no === searchNo.current) setFound({ keyword, results, checks: {} });
    } catch {
      if (no === searchNo.current) setFailed(true);
    }
  };

  const firstRun = useRef(true);
  useEffect(() => {
    const kept = firstRun.current && found;
    firstRun.current = false;
    if (keyword && triggerSearch !== undefined && !kept) void search();
    // 只有 triggerSearch 變了才重找，打字改 keyword 不算
  }, [triggerSearch]);

  useEffect(() => {
    if (found) lastFound = found;
  }, [found]);

  const setCheck = (key: string, task: CheckTask) =>
    setFound(
      (prev) => prev && { ...prev, checks: { ...prev.checks, [key]: task } }
    );

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  // 檢查在伺服器上跑，每兩秒問一次進度
  useEffect(() => {
    const running = Object.entries(found?.checks ?? {}).filter(
      ([, task]) => task.status === 'running'
    );
    if (!running.length) return;
    let gone = false;
    const timer = setTimeout(async () => {
      const next = await Promise.all(
        running.map(async ([key, task]) => {
          try {
            const response = await fetch(
              `/api/netdisk/check/task?id=${encodeURIComponent(task.id)}`
            );
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            setWait(Math.ceil((data.cooldownRemainingMs || 0) / 1000));
            return [key, data.task as CheckTask] as const;
          } catch {
            const error = '問不到檢查的進度，等一下再檢查一次';
            return [key, { ...task, status: 'failed' as const, error }] as const;
          }
        })
      );
      if (gone) return;
      setFound(
        (prev) =>
          prev && {
            ...prev,
            checks: { ...prev.checks, ...Object.fromEntries(next) },
          }
      );
      const bad = next.find(([, task]) => task.status === 'failed');
      if (bad) toast(bad[1].error || '檢查到一半停了', { bad: true });
    }, 2000);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [found]);

  const check = (cloud: string, key: string, links: PansouLink[]) =>
    send(key, async () => {
      const data = await postJson('/api/netdisk/check/start', {
        platform: CHECK_PLATFORMS[cloud],
        links: links.map(({ url }) => url),
      });
      setFound((prev) => {
        if (!prev) return prev;
        const next = { ...prev.checks, [key]: data.task };
        // 整類重查以後，先前單獨查的就舊了
        if (key === cloud) links.forEach(({ url }) => delete next[url]);
        return { ...prev, checks: next };
      });
      setWait(Math.ceil((data.cooldownRemainingMs || 0) / 1000));
    });

  const stopCheck = (key: string) =>
    send(key, async () => {
      const data = await postJson('/api/netdisk/check/cancel', {
        taskId: checks[key].id,
      });
      setCheck(key, data.task);
    });

  const isChecking = (key: string) =>
    sending.includes(key) || checks[key]?.status === 'running';

  /** 單獨查過的比整類一起查的新 */
  const statusOf = (cloud: string, url: string) => {
    const own = checks[url]?.results[url]?.status;
    if (sending.includes(url) || (own === 'pending' && isChecking(url))) {
      return 'checking';
    }
    return own && own !== 'pending'
      ? own
      : checks[cloud]?.results[url]?.status;
  };

  const badge = (cloud: string, url: string) => {
    if (cloud === 'magnet') return health.badge(url);
    if (!CHECK_PLATFORMS[cloud]) return null;
    switch (statusOf(cloud, url)) {
      case 'valid':
        return (
          <Badge kind='ok' icon={Check}>
            還能用
          </Badge>
        );
      case 'invalid':
        return (
          <Badge kind='bad' icon={CircleAlert}>
            連不上
          </Badge>
        );
      case 'checking':
        return <Badge icon={LoaderCircle}>檢查中</Badge>;
      case 'rate_limited':
        return (
          <Badge kind='warn' icon={TriangleAlert}>
            查不出來，對方限制次數，晚點再查
          </Badge>
        );
      case 'unknown':
        return (
          <Badge kind='warn' icon={TriangleAlert}>
            查不出來
          </Badge>
        );
      default:
        return <Badge>還沒檢查</Badge>;
    }
  };

  const play = async (cloud: string, link: PansouLink) => {
    const no = ++playNo.current;
    setPlaying(link.url);
    try {
      const data = await postJson(`/api/netdisk/${cloud}/instant-play`, {
        shareUrl: link.url,
        passcode: link.password || '',
        title: keyword,
      });
      if (no !== playNo.current) return;
      // 換頁還要一下，這時先不解鎖
      goPlay(
        router,
        playHref({
          title: keyword,
          source: data.source || `netdisk-${cloud}`,
          id: data.id,
        })
      );
    } catch (error) {
      if (no !== playNo.current) return;
      toastError(error);
      setPlaying('');
    }
  };

  const saveKey = (link: PansouLink) => `存 ${link.url}`;
  const saveToMine = (link: PansouLink) => {
    toast('正在存到你的網盤，好了會通知你');
    return send(saveKey(link), async () => {
      const data = await postJson('/api/netdisk/quark/transfer', {
        shareUrl: link.url,
        passcode: link.password || '',
      });
      toast(`存進你的網盤了，放在「${data.targetPath}」`);
    });
  };

  const videoBtn = onVideo && <Btn onClick={onVideo}>改找影片</Btn>;

  if (failed) {
    return (
      <Empty
        icon={CloudOff}
        title='網盤現在找不了'
        acts={
          <>
            <Btn icon={RefreshCw} onClick={search}>
              重新整理
            </Btn>
            {videoBtn}
          </>
        }
      >
        找網盤的服務連不上{onVideo ? '，片子可以先到「影片」找。' : '。'}
      </Empty>
    );
  }
  if (!found) {
    return (
      <>
        <FoundBar title='正在找網盤檔案' sub='要等別的網站回應，可能要十幾秒' />
        <FileSkel />
      </>
    );
  }

  const byType = Object.entries(found.results.merged_by_type ?? {}).filter(
    ([, links]) => links.length
  );
  if (!byType.length) {
    return (
      <Empty
        icon={SearchX}
        title={`網盤裡找不到「${keyword}」`}
        acts={
          <>
            <Btn icon={RefreshCw} onClick={search}>
              重新整理
            </Btn>
            {videoBtn}
          </>
        }
      >
        換短一點的片名，或用原文片名再找一次。
      </Empty>
    );
  }

  const site = window.RUNTIME_CONFIG;
  const total = byType.reduce((sum, [, links]) => sum + links.length, 0);
  const closeMore = () => setMore(undefined);
  const checkSub = (cloud: string, url: string) => {
    if (isChecking(cloud) || isChecking(url)) return '正在檢查';
    return wait ? `對方限制次數，${wait} 秒後可以再檢查` : '只查這一個';
  };

  /** 這一類標題右邊：檢查進度和按鈕 */
  const checkBar = (cloud: string, links: PansouLink[]) => {
    if (!CHECK_PLATFORMS[cloud]) return null;
    const task = checks[cloud];
    if (task?.status === 'running') {
      const { done, total: all, valid } = task.progress;
      return (
        <span className='ui-fa-ck'>
          <small className='ui-num' role='status'>
            檢查了 {done}／{all}，{valid} 個還能用
          </small>
          <Btn
            sm
            busy={sending.includes(cloud)}
            onClick={() => stopCheck(cloud)}
          >
            停止
          </Btn>
        </span>
      );
    }
    const usable = links.filter(({ url }) => statusOf(cloud, url) === 'valid');
    let said = '';
    if (wait) said = `對方限制次數，${wait} 秒後可以再檢查`;
    else if (task) {
      const { done } = task.progress;
      said = `${
        done < links.length ? `檢查了前 ${done} 個` : '檢查完了'
      }，${usable.length} 個還能用`;
    }
    return (
      <span className='ui-fa-ck'>
        {said && (
          <small className='ui-num' role={wait ? undefined : 'status'}>
            {said}
          </small>
        )}
        <Btn
          sm
          icon={task ? undefined : Activity}
          busy={sending.includes(cloud)}
          disabled={wait > 0}
          onClick={() => check(cloud, cloud, links)}
        >
          {task ? '重新檢查' : '檢查哪些還能用'}
        </Btn>
      </span>
    );
  };

  const row = (cloud: string, link: PansouLink) => {
    const openMore = () => setMore({ type: cloud, link });
    const shared = {
      title: link.note || link.url,
      sub: [
        link.password
          ? `提取碼 ${link.password}`
          : CHECK_PLATFORMS[cloud] && '沒有提取碼',
        dayText(link.datetime),
        link.source,
      ]
        .filter(Boolean)
        .join('　'),
      badge: badge(cloud, link.url),
      image: link.images?.[0],
      onMore: openMore,
    };
    if (cloud === 'magnet' && site?.MAGNET_SAVE_PRIVATE_LIBRARY_ENABLED) {
      return (
        <FileRow
          key={link.url}
          {...shared}
          icon={FolderInput}
          say='存到私人影庫'
          aria-haspopup='dialog'
          onClick={() => setSaving(link)}
        />
      );
    }
    if (
      PLAYABLE.includes(cloud) &&
      site?.NETDISK_TEMP_PLAY_ENABLED &&
      statusOf(cloud, link.url) !== 'invalid'
    ) {
      return (
        <FileRow
          key={link.url}
          {...shared}
          icon={Play}
          say='播放'
          busy={playing === link.url ? '正在打開，大檔案要等一下' : undefined}
          disabled={Boolean(playing)}
          onClick={() => play(cloud, link)}
        />
      );
    }
    return (
      <FileRow
        key={link.url}
        {...shared}
        icon={ExternalLink}
        say='選要怎麼打開'
        aria-haspopup='dialog'
        onClick={openMore}
      />
    );
  };

  return (
    <>
      <FoundBar
        title={`找到 ${total} 個檔案`}
        sub={
          site?.NETDISK_TEMP_PLAY_ENABLED
            ? '按一下就播。別人分享的，有些可能已經不能用'
            : '別人分享的，有些可能已經不能用'
        }
      >
        <Btn sm icon={RefreshCw} onClick={search}>
          重新整理
        </Btn>
      </FoundBar>
      {byType.length > 1 && (
        <ScrollRow className='ui-fa-on'>
          <Chip
            on={type === 'all'}
            count={total}
            onClick={() => setType('all')}
          >
            全部
          </Chip>
          {byType.map(([cloud, links]) => (
            <Chip
              key={cloud}
              on={type === cloud}
              count={links.length}
              onClick={() => setType(cloud)}
            >
              {TYPE_NAMES[cloud] || cloud}
            </Chip>
          ))}
        </ScrollRow>
      )}
      {byType
        .filter(([cloud]) => type === 'all' || type === cloud)
        .map(([cloud, links]) => {
          const dead = (link: PansouLink) =>
            Number(statusOf(cloud, link.url) === 'invalid');
          return (
            <Sec
              key={cloud}
              title={TYPE_NAMES[cloud] || cloud}
              extra={checkBar(cloud, links)}
            >
              <div className='ui-list'>
                {[...links]
                  .sort((a, b) => dead(a) - dead(b))
                  .map((link) => row(cloud, link))}
              </div>
            </Sec>
          );
        })}

      {more && (
        <Sheet
          open
          onClose={closeMore}
          title={more.link.note || more.link.url}
          sub={TYPE_NAMES[more.type] || more.type}
        >
          <List>
            {more.type === 'magnet' &&
              site?.MAGNET_SAVE_PRIVATE_LIBRARY_ENABLED && (
                <Li
                  icon={FolderInput}
                  name='存到私人影庫'
                  sub='下載好會出現在「私人影庫」'
                  onClick={() => {
                    closeMore();
                    setSaving(more.link);
                  }}
                />
              )}
            <Li
              icon={Copy}
              name={more.link.password ? '複製連結和提取碼' : '複製連結'}
              sub={
                more.link.password
                  ? `提取碼 ${more.link.password} 會一起複製`
                  : '貼到別的地方打開'
              }
              right={false}
              onClick={() => {
                const { url, password } = more.link;
                void copyText(
                  password ? `${url}\n提取碼：${password}` : url,
                  '複製好了'
                );
                closeMore();
              }}
            />
            <Li
              icon={ExternalLink}
              name={more.type === 'magnet' ? '用下載軟體打開' : '打開分享頁'}
              sub={
                more.type === 'magnet'
                  ? '這台裝置有裝下載軟體才打得開'
                  : '在新分頁打開網盤網站'
              }
              right={false}
              href={more.link.url}
              newTab
              onClick={closeMore}
            />
            {more.type === 'quark' && site?.NETDISK_TRANSFER_ENABLED && (
              <Li
                icon={FolderInput}
                name='存到我的網盤'
                sub={
                  sending.includes(saveKey(more.link))
                    ? '正在存，好了會通知你'
                    : '會放進設定好的資料夾'
                }
                right={false}
                disabled={sending.includes(saveKey(more.link))}
                onClick={() => {
                  closeMore();
                  void saveToMine(more.link);
                }}
              />
            )}
            {CHECK_PLATFORMS[more.type] && (
              <Li
                icon={Activity}
                name='看還能不能用'
                sub={checkSub(more.type, more.link.url)}
                right={false}
                disabled={
                  wait > 0 || isChecking(more.type) || isChecking(more.link.url)
                }
                onClick={() => {
                  closeMore();
                  void check(more.type, more.link.url, [more.link]);
                }}
              />
            )}
            {more.type === 'magnet' && (
              <Li
                icon={Activity}
                name='看有沒有人分享'
                sub={health.last(more.link.url)}
                right={false}
                onClick={() => {
                  closeMore();
                  void health.check(more.link.url);
                }}
              />
            )}
          </List>
        </Sheet>
      )}
      {saving && (
        <SaveSheet
          url={saving.url}
          name={keyword || saving.note}
          onClose={() => setSaving(undefined)}
        />
      )}
    </>
  );
}

'use client';

import {
  CircleCheck,
  CircleHelp,
  Film,
  RefreshCw,
  ScanLine,
  Server,
  Settings,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import type { AdminConfig } from '@/lib/admin.types';

import { when } from '@/components/account/notice';
import { RowsSkel } from '@/components/account/RowsSkel';
import CorrectDialog from '@/components/CorrectDialog';
import {
  Badge,
  Bar,
  Btn,
  confirmBox,
  Empty,
  Tabs,
  Tbl,
  toast,
} from '@/components/ui';

import { AdminHead } from './frame';
import { Detail, reason, sendJson, useTask } from './kit';
import { More } from './rows';

interface Video {
  id: string;
  folder: string;
  title: string;
  failed: boolean;
  tmdbId?: number;
  doubanId?: string;
  poster?: string;
  releaseDate?: string;
  overview?: string;
  voteAverage?: number;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  seasonName?: string;
}

interface ScanTask {
  status: 'running' | 'completed' | 'failed';
  progress: { current: number; total: number; currentFolder?: string };
  result?: { new: number; existing: number; errors: number };
  error?: string;
}

const LIST = '/admin?s=openlist&p=list';

/** OpenList 掃描到的影片：看認不認得出是哪部片，認錯的改掉 */
export default function OpenListVideos({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) {
  const saved = config?.OpenListConfig;
  const ready = Boolean(
    saved?.Enabled && saved.URL && saved.Username && saved.Password
  );
  const tab = useSearchParams().get('v') === 'fix' ? 'fix' : 'all';
  const [loaded, setLoaded] = useState<{ tab: string; list: Video[] } | null>(
    null
  );
  const [count, setCount] = useState({ all: 0, failed: 0 });
  const [problem, setProblem] = useState<{
    unscanned?: boolean;
    text: string;
  } | null>(null);
  const [stamp, setStamp] = useState(0);
  const [scan, setScan] = useState<ScanTask['progress'] | null>(null);
  const [fixing, setFixing] = useState<Video | null>(null);
  const { busy, run } = useTask();
  const alive = useRef(true);

  useEffect(() => {
    if (!ready) return undefined;
    let current = true;
    const load = async () => {
      try {
        const data = await sendJson<{
          list: Video[];
          allTotal?: number;
          failedTotal?: number;
          error?: string;
          details?: string;
        }>(
          `/api/openlist/list?page=1&pageSize=100&includeFailed=true${
            tab === 'fix' ? '&failed=true' : ''
          }${stamp ? '&noCache=true' : ''}`,
          undefined,
          'GET'
        );
        if (!current) return;
        if (data.error) {
          setProblem({
            // 從來沒掃描過時，伺服器回的就是這句
            unscanned: data.details?.includes('没有 metainfo'),
            text: [data.error, data.details].filter(Boolean).join('　'),
          });
          return;
        }
        setProblem(null);
        setLoaded({ tab, list: data.list });
        setCount({ all: data.allTotal ?? 0, failed: data.failedTotal ?? 0 });
      } catch (error) {
        if (current) setProblem({ text: reason(error) });
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [ready, tab, stamp]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = () => setStamp((value) => value + 1);

  const startScan = async (clearMetaInfo: boolean) => {
    setScan({ current: 0, total: 0 });
    try {
      const { taskId } = await sendJson<{ taskId: string }>(
        '/api/openlist/refresh',
        { clearMetaInfo }
      );
      while (alive.current) {
        const { task } = await sendJson<{ task: ScanTask }>(
          `/api/openlist/scan-progress?taskId=${taskId}`,
          undefined,
          'GET'
        );
        if (task.status === 'failed') throw new Error(task.error);
        if (task.status === 'completed') {
          const {
            new: added = 0,
            existing = 0,
            errors = 0,
          } = task.result ?? {};
          toast(
            `掃描完成，新增 ${added} 部，原本就有 ${existing} 部${
              errors ? `，${errors} 部沒有成功` : ''
            }`
          );
          reload();
          await refreshConfig();
          break;
        }
        setScan(task.progress);
        await new Promise((done) => setTimeout(done, 1000));
      }
    } catch (error) {
      toast(`掃描沒有完成：${reason(error)}`, { bad: true });
    }
    setScan(null);
  };

  const startOver = async () => {
    const yes = await confirmBox({
      title: '全部重新比對？',
      text: '片名、海報和評分會全部清掉，從頭比對一次。手動修正過的也會不見，要再改一次。影片檔案不會動。',
      yes: '清掉並重新比對',
      no: '先不要',
      danger: true,
    });
    if (yes) await startScan(true);
  };

  const refetch = (video: Video) =>
    run(video.id, '沒有更新成功', async () => {
      await sendJson('/api/openlist/refresh-video', { folder: video.folder });
      toast('海報和簡介更新好了');
      reload();
    });

  const remove = async (video: Video) => {
    const yes = await confirmBox({
      title: `從清單移除「${video.title}」？`,
      text: '私人影庫會看不到這一部，影片檔案不會動。下次掃描到同一個資料夾時會再加回來。',
      yes: '從清單移除',
      no: '先不要',
      danger: true,
    });
    if (!yes) return;
    await run(video.id, '沒有移除成功', async () => {
      await sendJson('/api/openlist/delete', { key: video.id });
      toast('已經從清單移除');
      reload();
      await refreshConfig();
    });
  };

  const list = loaded?.tab === tab ? loaded.list : null;
  const scanBtn = (
    <Btn
      kind='p'
      icon={ScanLine}
      busy={!!scan}
      onClick={() => void startScan(false)}
    >
      立即掃描
    </Btn>
  );

  if (!ready) {
    return (
      <>
        <AdminHead title='影片清單' sub='OpenList 裡掃描到的影片' />
        <Empty
          icon={Server}
          title='還沒有連上 OpenList'
          acts={
            <Btn kind='p' icon={Settings} href='/admin?s=openlist'>
              去設定 OpenList
            </Btn>
          }
        >
          先填好伺服器、打開「開放私人影庫」並儲存，再回來掃描。
        </Empty>
      </>
    );
  }

  return (
    <>
      <AdminHead
        title='影片清單'
        sub={
          saved?.LastRefreshTime ? (
            <>
              {loaded && (
                <>
                  OpenList 裡有 <span className='ui-num'>{count.all}</span> 部，
                </>
              )}
              上次掃描是
              <span className='ui-num'>{when(saved.LastRefreshTime)}</span>
            </>
          ) : (
            '還沒有掃描過'
          )
        }
      >
        {!problem?.unscanned && scanBtn}
        <Btn icon={Settings} href='/admin?s=openlist'>
          OpenList 設定
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        {scan && (
          <div className='ui-ab-scan' role='status'>
            <p>
              <b>
                正在掃描
                {scan.total > 0 && (
                  <span className='ui-num'>
                    {'　'}
                    {scan.current} / {scan.total}
                  </span>
                )}
              </b>
              <small>
                {scan.currentFolder
                  ? `正在看「${scan.currentFolder}」`
                  : '正在看有哪些資料夾'}
              </small>
            </p>
            <Bar
              value={scan.total ? scan.current / scan.total : 0}
              label='掃描進度'
            />
          </div>
        )}
        {problem?.unscanned ? (
          <Empty icon={Film} title='還沒掃描過影片' acts={scanBtn}>
            掃描後，這裡會列出每個資料夾是哪部片。
          </Empty>
        ) : (
          <>
            <div className='ui-ab-tl'>
              <Tabs
                label='要看哪些影片'
                value={tab}
                items={[
                  {
                    value: 'all',
                    href: LIST,
                    label: (
                      <>
                        全部
                        {loaded && <span className='ui-num'>{count.all}</span>}
                      </>
                    ),
                  },
                  {
                    value: 'fix',
                    href: `${LIST}&v=fix`,
                    label: (
                      <>
                        待修正
                        {loaded && (
                          <span className='ui-num'>{count.failed}</span>
                        )}
                      </>
                    ),
                  },
                ]}
              />
              <More
                name='影片清單'
                items={[
                  {
                    icon: RefreshCw,
                    label: '全部重新比對…',
                    disabled: !!scan,
                    onClick: () => void startOver(),
                  },
                  {
                    icon: Server,
                    label: '伺服器設定',
                    href: '/admin?s=openlist',
                  },
                ]}
              />
            </div>
            {problem ? (
              <Empty
                icon={WifiOff}
                title='讀不到影片清單'
                acts={
                  <>
                    <Btn onClick={reload}>再試一次</Btn>
                    <Detail>{problem.text}</Detail>
                  </>
                }
              >
                可能是網路斷了，或清單的資料壞了。再試一次還是不行，就按「更多」裡的「全部重新比對」。
              </Empty>
            ) : !list ? (
              <RowsSkel count={6} />
            ) : !list.length ? (
              <Empty
                icon={tab === 'fix' ? CircleCheck : Film}
                title={tab === 'fix' ? '沒有要修正的' : '沒有掃描到影片'}
              >
                {tab === 'fix'
                  ? '每個資料夾都認得出是哪部片。'
                  : '看看 OpenList 設定裡的影片資料夾對不對，再掃描一次。'}
              </Empty>
            ) : (
              <div className='ui-ab-tb'>
                <Tbl
                  head={['片名', '狀態', '評分', '']}
                  rows={list.map((video) => {
                    const score = video.voteAverage
                      ? video.voteAverage.toFixed(1)
                      : '';
                    return {
                      id: video.id,
                      label: video.title,
                      cells: [
                        <>
                          {video.title}
                          <small className='ui-aa-s'>
                            {video.failed ? (
                              video.folder
                            ) : (
                              <>
                                {[
                                  video.releaseDate?.split('-')[0],
                                  video.mediaType === 'movie' ? '電影' : '劇集',
                                  video.seasonNumber &&
                                    `第 ${video.seasonNumber} 季`,
                                ]
                                  .filter(Boolean)
                                  .join('　')}
                                {score && (
                                  <span className='ui-only-m'>
                                    {'　評分 '}
                                    {score}
                                  </span>
                                )}
                              </>
                            )}
                          </small>
                        </>,
                        video.failed ? (
                          <Badge kind='warn' icon={CircleHelp}>
                            不知道是哪部片
                          </Badge>
                        ) : (
                          <Badge kind='ok' icon={CircleCheck}>
                            正常
                          </Badge>
                        ),
                        <span
                          key='score'
                          className={
                            score ? 'ui-num ui-hide-m' : 'ui-dim ui-hide-m'
                          }
                        >
                          {score || (video.failed ? '還不知道' : '沒有評分')}
                        </span>,
                        <>
                          <Btn
                            sm
                            busy={busy === video.id}
                            disabled={!!busy || !!scan}
                            aria-label={`${video.failed ? '指定' : '修正'}「${
                              video.title
                            }」的片名`}
                            onClick={() => setFixing(video)}
                          >
                            {video.failed ? '指定片名' : '修正片名'}
                          </Btn>
                          <More
                            name={video.title}
                            items={[
                              ...(video.failed
                                ? []
                                : [
                                    {
                                      icon: RefreshCw,
                                      label: '重新抓資料',
                                      disabled: !!busy || !!scan,
                                      onClick: () => void refetch(video),
                                    },
                                  ]),
                              {
                                icon: Trash2,
                                label: '從清單移除…',
                                danger: true,
                                disabled: !!busy || !!scan,
                                onClick: () => void remove(video),
                              },
                            ]}
                          />
                        </>,
                      ],
                    };
                  })}
                />
              </div>
            )}
            <p className='ui-dim'>
              「立即掃描」只看新的檔案。「全部重新比對」會清掉現在的資料重來，手動修正過的也會不見。「從清單移除」不會刪掉檔案。這裡最多列出最近更新的{' '}
              <span className='ui-num'>100</span> 部。
            </p>
          </>
        )}
      </div>
      {fixing && (
        <CorrectDialog
          isOpen
          onClose={() => setFixing(null)}
          videoKey={fixing.id}
          currentTitle={fixing.title}
          currentVideo={fixing}
          onCorrect={reload}
        />
      )}
    </>
  );
}

'use client';

import { Ellipsis, Play, RotateCw, Server, Trash2, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';

import { dayText, groupByVideo, videoName } from '@/lib/downloads';

import {
  Btn,
  confirmBox,
  Empty,
  Kv,
  Li,
  List,
  Sec,
  Sheet,
  toast,
} from '@/components/ui';

import {
  type Shelf,
  DoingRow,
  joined,
  LoadFailed,
  nums,
  playLink,
  useLeft,
  VideoFold,
  Waiting,
  whenText,
} from './parts';

interface ServerTask {
  id: string;
  source: string;
  videoId: string;
  episodeIndex: number;
  title: string;
  status: 'pending' | 'downloading' | 'completed' | 'error' | 'paused';
  progress: number;
  totalSegments: number;
  downloadedSegments: number;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  metadata?: {
    videoTitle?: string;
    cover?: string;
    description?: string;
    year?: string;
    rating?: number;
    totalEpisodes?: number;
  };
}

const API = '/api/offline-download';

const nameOf = (task: ServerTask) =>
  task.metadata?.videoTitle || videoName(task.title);

const episodeOf = (task: ServerTask) =>
  task.metadata?.totalEpisodes === 1 ? '' : `第 ${task.episodeIndex + 1} 集`;

const problemOf = (message = '') =>
  /ENOSPC|no space/i.test(message)
    ? '主機空間不夠，清出空間再重試'
    : '來源連不上，沒有抓完';

const countText = (tasks: ServerTask[]) => {
  const total = tasks[0].metadata?.totalEpisodes;
  if (total === 1) return '電影';
  if (!total) return `${tasks.length} 集`;
  return tasks.length >= total
    ? `${total} 集都下載好了`
    : `已下載 ${tasks.length} 集，全部 ${total} 集`;
};

const row = (name: string, text: string): [string, ReactNode] => [
  name,
  nums(text),
];

export default function ServerTab({ shelf }: { shelf: Shelf }) {
  const [tasks, setTasks] = useState<ServerTask[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [moreId, setMoreId] = useState('');
  const left = useLeft();

  const load = useCallback(async () => {
    try {
      const response = await fetch(API);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setTasks((await response.json()).tasks);
      setFailed(false);
    } catch (error) {
      console.error('获取离线下载任务失败:', error);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    let timer = 0;
    const poll = async () => {
      if (!document.hidden) await load();
      if (timer >= 0) timer = window.setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      window.clearTimeout(timer);
      timer = -1;
    };
  }, [load]);

  /** 回傳有幾個沒成功 */
  const send = async (ids: string[], method: 'PUT' | 'DELETE') => {
    let missed = 0;
    for (const id of ids) {
      const query = method === 'PUT' ? '&action=retry' : '';
      const ok = await fetch(
        `${API}?taskId=${encodeURIComponent(id)}${query}`,
        { method }
      )
        .then((response) => response.ok)
        .catch(() => false);
      if (!ok) missed += 1;
    }
    await load();
    return missed;
  };

  const retry = async (task: ServerTask) => {
    const missed = await send([task.id], 'PUT');
    toast(missed ? '沒有重試成功，等一下再按一次' : '正在重新抓', {
      bad: missed > 0,
    });
  };

  const remove = async (
    items: ServerTask[],
    question: { title: string; text: string; yes: string },
    done: string
  ) => {
    if (!(await confirmBox({ ...question, danger: true }))) return;
    setMoreId('');
    const missed = await send(
      items.map((item) => item.id),
      'DELETE'
    );
    toast(missed ? `有 ${missed} 集沒有刪掉，等一下再試一次` : done, {
      bad: missed > 0,
    });
  };

  const cancel = (task: ServerTask) =>
    remove(
      [task],
      {
        title: '取消這個下載？',
        text: `「${nameOf(task)}」${episodeOf(
          task
        )}已經抓到的部分會從主機刪掉。`,
        yes: '取消下載',
      },
      '已取消下載'
    );

  if (!tasks) {
    return failed ? (
      <LoadFailed title='讀不到站上主機的下載' onRetry={() => void load()}>
        可能是網路斷了，或主機正在重新啟動。
      </LoadFailed>
    ) : (
      <Waiting />
    );
  }

  const describe = (task: ServerTask) => {
    const got = task.downloadedSegments;
    const total = task.totalSegments;
    const running = task.status === 'downloading';
    const time = left(task.id, running, got, total);
    const percent = `${Math.floor(task.progress)}%`;
    const state = {
      pending: '排隊中',
      downloading: joined(percent, time),
      completed: `${dayText(Date.parse(task.updatedAt))}下載`,
      error: problemOf(task.errorMessage),
      paused: joined(percent, '暫停中'),
    }[task.status];
    return { state, name: nameOf(task), episode: episodeOf(task) };
  };

  const doing = tasks.filter((task) => task.status !== 'completed');
  const groups = groupByVideo(
    tasks
      .filter((task) => task.status === 'completed')
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  );
  const more = tasks.find((task) => task.id === moreId);
  const info = more && describe(more);

  return (
    <>
      <p className='ui-dim ui-fb-c'>
        存在站上主機的，只有站長和管理員播放時會用到，其他人還是從來源播。這一頁也只有他們看得到。
      </p>
      {failed && (
        <LoadFailed title='連不上站上主機' onRetry={() => void load()}>
          下面是剛才的進度，連上後會自己更新。
        </LoadFailed>
      )}
      {!doing.length && !groups.length && (
        <Empty icon={Server} title='站上主機還沒有下載的影片'>
          播放時按「下載」，打開「存到家裡的伺服器」就會存到這裡，關掉網頁也會繼續抓。
        </Empty>
      )}
      <div className='ui-fb-2'>
        {doing.length > 0 && (
          <Sec
            title={
              <>
                正在下載 <span className='ui-num ui-dim'>{doing.length}</span>
              </>
            }
          >
            <div className='ui-fb-l ui-one ui-two'>
              {doing.map((task) => (
                <DoingRow
                  key={task.id}
                  {...describe(task)}
                  bad={task.status === 'error'}
                  cover={task.metadata?.cover}
                  progress={task.progress / 100}
                  act={
                    task.status === 'error' || task.status === 'paused'
                      ? {
                          text: '重試',
                          icon: RotateCw,
                          onClick: () => void retry(task),
                        }
                      : {
                          text: '取消',
                          icon: X,
                          onClick: () => void cancel(task),
                        }
                  }
                  onMore={() => setMoreId(task.id)}
                />
              ))}
            </div>
          </Sec>
        )}
        {groups.length > 0 && (
          <Sec
            title={
              <>
                下載好的 <span className='ui-num ui-dim'>{groups.length}</span>
              </>
            }
          >
            <div className='ui-stack'>
              {groups.map(({ key, items }, index) => {
                const name = nameOf(items[0]);
                const { cover, year, rating, description } =
                  items[0].metadata ?? {};
                return (
                  <VideoFold
                    key={key}
                    name={name}
                    sub={countText(items)}
                    cover={cover ?? shelf.get(key)?.cover}
                    open={index === 0}
                  >
                    {(year || rating || description) && (
                      <p className='ui-fb-sum'>
                        {nums(
                          joined(
                            year && `${year} 年`,
                            rating && `評分 ${rating}`
                          )
                        )}
                        {(year || rating) && <br />}
                        {description}
                      </p>
                    )}
                    <List>
                      {items.map((item) => (
                        <div key={item.id} className='ui-li'>
                          <span className='ui-li-t'>
                            <b>{nums(episodeOf(item) || '整部')}</b>
                            <small>
                              {dayText(Date.parse(item.updatedAt))}下載
                            </small>
                          </span>
                          <Btn
                            sm
                            icon={Play}
                            href={playLink(item, name, shelf)}
                            aria-label={`播放${name} ${episodeOf(item)}`}
                          >
                            播放
                          </Btn>
                          <Btn
                            sm
                            kind='q'
                            icon={Ellipsis}
                            aria-label={`更多，${name} ${episodeOf(item)}`}
                            onClick={() => setMoreId(item.id)}
                          >
                            更多
                          </Btn>
                        </div>
                      ))}
                      {items.length > 1 && (
                        <Li
                          icon={Trash2}
                          className='ui-fb-red'
                          name='刪除整部'
                          right={<span />}
                          onClick={() =>
                            void remove(
                              items,
                              {
                                title: `刪除整部「${name}」？`,
                                text: `站上主機裡的 ${items.length} 集都會刪掉，以後就從來源播。`,
                                yes: `刪除 ${items.length} 集`,
                              },
                              `已刪除「${name}」`
                            )
                          }
                        />
                      )}
                    </List>
                  </VideoFold>
                );
              })}
            </div>
          </Sec>
        )}
      </div>

      {more && info && (
        <Sheet
          open
          onClose={() => setMoreId('')}
          title={joined(info.name, more.status === 'completed' && info.episode)}
          sub={nums(
            joined(more.status !== 'completed' && info.episode, info.state)
          )}
        >
          <div className='ui-stack ui-one'>
            <Kv
              rows={[
                ...(more.status !== 'completed' && more.totalSegments > 0
                  ? [
                      row(
                        '已抓到',
                        `${more.downloadedSegments} 段，共 ${more.totalSegments} 段`
                      ),
                    ]
                  : []),
                ...(more.status === 'error' && more.errorMessage
                  ? [row('出錯原因', more.errorMessage)]
                  : []),
                ['存在', '站上主機'],
                [
                  '來源',
                  shelf.get(`${more.source}+${more.videoId}`)?.source_name ||
                    more.source,
                ],
                row('開始時間', whenText(Date.parse(more.createdAt))),
                row('最後更新', whenText(Date.parse(more.updatedAt))),
              ]}
            />
            <List>
              {more.status === 'completed' ? (
                <>
                  <Li
                    icon={Play}
                    name='播放'
                    href={playLink(more, info.name, shelf)}
                  />
                  <Li
                    icon={Trash2}
                    className='ui-fb-red'
                    name={info.episode ? '刪除這一集' : '刪除這部電影'}
                    sub='檔案會從站上主機刪掉'
                    right={<span />}
                    onClick={() =>
                      void remove(
                        [more],
                        {
                          title: `刪除${info.episode || `「${info.name}」`}？`,
                          text: '站上主機的檔案會刪掉，這一集以後就從來源播。',
                          yes: `刪除${info.episode || '電影'}`,
                        },
                        `已刪除「${info.name}」${info.episode}`
                      )
                    }
                  />
                </>
              ) : (
                <Li
                  icon={Trash2}
                  className='ui-fb-red'
                  name='取消下載'
                  sub='這一集會從主機刪掉'
                  right={<span />}
                  onClick={() => void cancel(more)}
                />
              )}
            </List>
          </div>
        </Sheet>
      )}
    </>
  );
}

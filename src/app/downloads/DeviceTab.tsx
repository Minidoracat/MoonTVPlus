'use client';

import {
  Download,
  FileDown,
  ListChecks,
  Pause,
  Play,
  RotateCw,
  ScrollText,
  Search,
  Settings,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type MouseEvent, useCallback, useEffect, useState } from 'react';

import type { CompletedTask } from '@/lib/download-db';
import {
  clockText,
  dayText,
  exportFiles,
  groupByVideo,
  holdUndo,
  markRemoved,
  openDirs,
  openDownloadDir,
  purgeRemoved,
  readDownloads,
  readRemoved,
  sizeText,
  undoRemoved,
  videoName,
} from '@/lib/downloads';
import type {
  M3U8DownloadTask,
  M3U8SegmentLog,
  M3U8SegmentLogStatus,
} from '@/lib/m3u8-downloader';

import {
  Badge,
  Btn,
  Chip,
  confirmBox,
  Empty,
  Kv,
  Li,
  List,
  Note,
  ScrollRow,
  Sec,
  Sheet,
  toast,
} from '@/components/ui';

import { useDownload } from '@/contexts/DownloadContext';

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

const PLACE = {
  browser: '這台裝置的「下載」資料夾，抓完才會有檔案',
  indexeddb: '這個瀏覽器裡',
  filesystem: '你選的電腦資料夾',
};

interface Downloaded {
  /** 讀到之前是 null */
  files: CompletedTask[] | null;
  failed: boolean;
  /** 按了刪除、檔案卻還刪不掉的有幾集 */
  stuck: number;
  load: () => Promise<void>;
  remove: (ids: string[]) => void;
  /** 再刪一次刪不掉的。要在按下去的當下叫，才問得到資料夾的權限 */
  finish: () => Promise<void>;
  /** 刪不掉的放回清單 */
  putBack: () => void;
}

/** 下載好的清單。刪除的先藏起來，不能復原了才真的刪檔 */
export const useDownloaded = (): Downloaded => {
  const { savedCount } = useDownload();
  const [files, setFiles] = useState<CompletedTask[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [purged, setPurged] = useState(false);
  const [removed, setRemoved] = useState<string[]>([]);
  const [stuck, setStuck] = useState<string[]>([]);

  useEffect(() => {
    // 上次關掉分頁時還沒刪完的。重開後存在資料夾的沒有權限，要等人按一下才刪得掉
    void purgeRemoved()
      .then(({ left }) => setStuck(left))
      .catch((error) => console.error('清掉上次刪除的失敗:', error))
      .finally(() => {
        // 刪不掉的、別的分頁還可以復原的，都先藏起來
        setRemoved(readRemoved());
        setPurged(true);
      });
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setFiles(await readDownloads());
    } catch (error) {
      console.error('读取已完成任务失败:', error);
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (purged) void load();
  }, [purged, load, savedCount]);

  const restore = (ids: string[]) => {
    undoRemoved(ids);
    setRemoved((all) => all.filter((id) => !ids.includes(id)));
  };

  const remove = (ids: string[]) => {
    markRemoved(ids);
    const over = holdUndo();
    setRemoved((all) => [...all, ...ids]);
    toast(`已刪除 ${ids.length} 集`, {
      act: '復原',
      onAct: () => restore(ids),
      // 提示不見就不能復原了（換頁、關掉、又刪了別的），只刪這一批；復原過的不會刪到
      onClose: () => {
        over();
        void purgeRemoved(ids).then(({ left }) =>
          setStuck((all) => [...all, ...left])
        );
      },
    });
  };

  const finish = async () => {
    try {
      await openDirs(files?.filter((file) => stuck.includes(file.id)) ?? []);
      const { gone, left } = await purgeRemoved(stuck);
      setStuck(left);
      if (left.length) {
        toast(
          `還有 ${left.length} 集刪不掉，可能有別的程式正在用那些檔案。關掉它再試一次`,
          { bad: true }
        );
      } else toast(`${gone} 集的檔案刪掉了`);
    } catch (error) {
      toast((error as Error).message, { bad: true });
    }
  };

  return {
    files: files?.filter((file) => !removed.includes(file.id)) ?? null,
    failed,
    stuck: files?.filter((file) => stuck.includes(file.id)).length ?? 0,
    load,
    remove,
    finish,
    putBack: () => {
      restore(stuck);
      setStuck([]);
    },
  };
};

const episodeOf = (
  item: { source?: string; videoId?: string; episodeIndex?: number },
  shelf: Shelf
) => {
  const saved = shelf.get(`${item.source}+${item.videoId}`);
  return item.episodeIndex === undefined || saved?.total_episodes === 1
    ? ''
    : `第 ${item.episodeIndex + 1} 集`;
};

/** 失敗的原因；下載器只給一句簡體的訊息 */
const reasonOf = ({ httpStatus, message, durationMs = 0 }: M3U8SegmentLog) => {
  if (httpStatus) return `對方回覆 HTTP ${httpStatus}`;
  if (message.includes('超时')) {
    return `等了 ${Math.round(durationMs / 1000)} 秒沒回應`;
  }
  return message.includes('中止') ? '被中斷了' : '連不上';
};

const LOGS: Record<
  Exclude<M3U8SegmentLogStatus, 'queued'>,
  [string, 'ok' | 'warn' | 'bad' | undefined]
> = {
  downloading: ['下載中', undefined],
  success: ['成功', 'ok'],
  retry: ['重試', 'warn'],
  timeout: ['太久沒回應', 'warn'],
  error: ['沒抓到', 'bad'],
  aborted: ['已停止', undefined],
};

const logText = (log: M3U8SegmentLog) => {
  const seconds = ((log.durationMs ?? 0) / 1000).toFixed(1);
  const retries = log.retryCount ?? 0;
  if (log.status === 'downloading' || log.status === 'queued') {
    return retries ? `開始抓第 ${retries + 1} 次` : '開始抓';
  }
  if (log.status === 'success') {
    return `${retries ? `第 ${retries + 1} 次才成功，` : ''}用了 ${seconds} 秒`;
  }
  if (log.status === 'retry') return `${reasonOf(log)}，會再試一次`;
  return `試了 ${retries + 1} 次，${reasonOf(log)}`;
};

const LOG_STEP = 100;

function LogSheet({
  task,
  title,
  onClose,
}: {
  task: M3U8DownloadTask;
  title: string;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<keyof typeof LOGS | 'all'>('all');
  const [count, setCount] = useState(LOG_STEP);
  const logs = task.segmentLogs
    .filter((log) => kind === 'all' || log.status === kind)
    .reverse();
  const pick = (next: typeof kind) => {
    setKind(next);
    setCount(LOG_STEP);
  };
  return (
    <Sheet open onClose={onClose} title='下載紀錄' sub={nums(title)}>
      <div className='ui-stack'>
        <ScrollRow>
          <Chip
            on={kind === 'all'}
            count={task.segmentLogs.length}
            onClick={() => pick('all')}
          >
            全部
          </Chip>
          {(Object.keys(LOGS) as (keyof typeof LOGS)[]).map((status) => (
            <Chip
              key={status}
              on={kind === status}
              count={
                task.segmentLogs.filter((log) => log.status === status).length
              }
              onClick={() => pick(status)}
            >
              {LOGS[status][0]}
            </Chip>
          ))}
        </ScrollRow>
        {logs.length > 0 ? (
          <List>
            {logs.slice(0, count).map((log) => {
              const [name, badge] =
                LOGS[log.status === 'queued' ? 'downloading' : log.status];
              return (
                <div key={log.id} className='ui-li'>
                  <span className='ui-li-t'>
                    <b>{nums(`第 ${log.index + 1} 段`)}</b>
                    <small>
                      {nums(
                        joined(clockText(log.timestamp, true), logText(log))
                      )}
                    </small>
                  </span>
                  <Badge kind={badge}>{name}</Badge>
                </div>
              );
            })}
          </List>
        ) : (
          <p className='ui-dim'>
            {task.segmentLogs.length
              ? '沒有這一種紀錄。'
              : '還沒有紀錄，開始下載後會一段一段寫在這裡。'}
          </p>
        )}
        {logs.length > count && (
          <Btn onClick={() => setCount(count + LOG_STEP)}>
            {nums(`再看 ${Math.min(LOG_STEP, logs.length - count)} 筆`)}
          </Btn>
        )}
      </div>
    </Sheet>
  );
}

/** 上次刪了、檔案還在資料夾裡的 */
function Unfinished({
  downloaded: { stuck, finish, putBack },
}: {
  downloaded: Downloaded;
}) {
  const [busy, setBusy] = useState(false);
  if (!stuck) return null;
  return (
    <Note
      kind='warn'
      title={nums(`有 ${stuck} 集還沒刪完`)}
      acts={
        <>
          <Btn
            icon={Trash2}
            busy={busy}
            onClick={() => {
              setBusy(true);
              void finish().finally(() => setBusy(false));
            }}
          >
            刪掉檔案
          </Btn>
          <Btn kind='q' icon={Undo2} disabled={busy} onClick={putBack}>
            放回清單
          </Btn>
        </>
      }
    >
      檔案還在你選的電腦資料夾裡。網頁關掉再打開後，要你按一下才能刪；跳出詢問時選「允許」。
    </Note>
  );
}

function SettingsRow() {
  return (
    <div className='ui-fb-set'>
      <List>
        <Li
          icon={Settings}
          name='下載設定'
          sub='下載的片放哪裡、一次下載幾集'
          href='/settings/down'
        />
      </List>
    </div>
  );
}

/** 整理：勾選後存成檔案或刪除 */
function Tidy({
  files,
  shelf,
  onRemove,
}: {
  files: CompletedTask[];
  shelf: Shelf;
  onRemove: (ids: string[]) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [lost, setLost] = useState<string[]>([]);
  const chosen = files.filter((file) => picked.includes(file.id));
  const all = chosen.length === files.length;
  const size = sizeText(files.reduce((sum, x) => sum + (x.fileSize ?? 0), 0));
  const nameOf = (file: CompletedTask) =>
    [file.videoTitle || videoName(file.title), episodeOf(file, shelf)]
      .filter(Boolean)
      .join(' ');

  const toggle = (ids: string[], on: boolean) =>
    setPicked((now) => [
      ...now.filter((id) => !ids.includes(id)),
      ...(on ? ids : []),
    ]);

  const save = async () => {
    setSaving(true);
    try {
      const failed = await exportFiles(chosen);
      setLost(failed.map(nameOf));
      const saved = chosen.length - failed.length;
      if (saved) {
        toast(`${saved} 集存到這台裝置的「下載」資料夾了`);
        setPicked(failed.map((file) => file.id));
      }
    } catch (error) {
      toast((error as Error).message, { bad: true });
    }
    setSaving(false);
  };

  const remove = async () => {
    try {
      // 現在先問好權限，離開這一頁時才刪得掉
      await openDirs(chosen);
    } catch (error) {
      toast((error as Error).message, { bad: true });
      return;
    }
    onRemove(chosen.map((file) => file.id));
    setPicked([]);
  };

  return (
    <>
      <div className='ui-fb-pick ui-fb-h'>
        <p>勾選要整理的{size && nums(`，全部共 ${size}`)}</p>
        <Btn
          kind='q'
          icon={ListChecks}
          onClick={() => setPicked(all ? [] : files.map((file) => file.id))}
        >
          {all ? '全部取消' : '全選'}
        </Btn>
      </div>
      {lost.length > 0 && (
        <LoadFailed
          title={`有 ${lost.length} 集沒有存成功`}
          onRetry={() => void save()}
        >
          {lost.join('、')}
          。檔案可能被刪掉或搬走了，刪掉這幾集再重新下載就好。
        </LoadFailed>
      )}
      <div className='ui-fb-dl'>
        <div className='ui-stack'>
          {groupByVideo(files).map(({ key, items }, index) => {
            const ids = items.map((item) => item.id);
            const on = ids.filter((id) => picked.includes(id)).length;
            const name = items[0].videoTitle || videoName(items[0].title);
            return (
              <VideoFold
                key={key}
                name={name}
                sub={groupText(items, shelf)}
                cover={shelf.get(key)?.cover}
                open={index === 0}
                check={
                  <input
                    className='ui-cb'
                    type='checkbox'
                    aria-label={`選「${name}」整部`}
                    checked={on === ids.length}
                    ref={(box) => {
                      if (box) box.indeterminate = on > 0 && on < ids.length;
                    }}
                    onChange={() => toggle(ids, on < ids.length)}
                  />
                }
              >
                <List>
                  {items.map((item) => (
                    <label key={item.id} className='ui-li'>
                      <input
                        className='ui-cb'
                        type='checkbox'
                        checked={picked.includes(item.id)}
                        onChange={(event) =>
                          toggle([item.id], event.target.checked)
                        }
                      />
                      <EpisodeText file={item} shelf={shelf} />
                    </label>
                  ))}
                </List>
              </VideoFold>
            );
          })}
        </div>
        <div className='ui-savebar ui-fb-bar'>
          <b aria-live='polite'>{nums(`選了 ${chosen.length} 集`)}</b>
          <span className='ui-sp' />
          <Btn
            sm
            icon={FileDown}
            disabled={!chosen.length}
            busy={saving}
            onClick={() => void save()}
          >
            {saving ? '正在存' : '存成檔案'}
          </Btn>
          <Btn
            sm
            kind='d'
            icon={Trash2}
            disabled={!chosen.length || saving}
            onClick={() => void remove()}
          >
            刪除
          </Btn>
        </div>
      </div>
    </>
  );
}

const groupText = (files: CompletedTask[], shelf: Shelf) => {
  const places = [
    files.some((file) => file.downloadMode === 'filesystem') && '電腦資料夾',
    files.some((file) => file.downloadMode !== 'filesystem') && '瀏覽器',
  ].filter(Boolean);
  return joined(
    episodeOf(files[0], shelf) && `${files.length} 集`,
    sizeText(files.reduce((sum, file) => sum + (file.fileSize ?? 0), 0)),
    `存在${places.join('和')}`
  );
};

function EpisodeText({ file, shelf }: { file: CompletedTask; shelf: Shelf }) {
  return (
    <span className='ui-li-t'>
      <b>{nums(joined(episodeOf(file, shelf) || '整部', file.episodeTitle))}</b>
      <small>
        {nums(
          joined(sizeText(file.fileSize), `${dayText(file.completedAt)}下載`)
        )}
      </small>
    </span>
  );
}

export default function DeviceTab({
  shelf,
  editing,
  downloaded,
}: {
  shelf: Shelf;
  editing: boolean;
  downloaded: Downloaded;
}) {
  const router = useRouter();
  const { files, failed, load, remove } = downloaded;
  const { tasks, restored, startTask, pauseTask, cancelTask } = useDownload();
  const left = useLeft();
  const [moreId, setMoreId] = useState('');
  const [logOpen, setLogOpen] = useState(false);

  const describe = (task: M3U8DownloadTask) => {
    const { finishNum: got, errorNum, status } = task;
    const total = task.rangeDownload.targetSegment;
    const running = status === 'downloading';
    const percent = `${total ? Math.floor((got / total) * 100) : 0}%`;
    const time = left(task.id, running, got, total);
    const broken = !running && errorNum > 0;
    let state = joined(percent, time);
    if (broken) state = `有 ${errorNum} 小段沒抓到`;
    else if (status === 'ready') {
      state = joined(got > 0 && percent, '排隊中');
    } else if (!running) state = joined(percent, '暫停中');
    return {
      state,
      broken,
      running,
      progress: total ? got / total : 0,
      name: videoName(task.title),
      episode: episodeOf(task, shelf),
    };
  };

  const actOf = (task: M3U8DownloadTask, broken: boolean) => {
    if (task.status === 'downloading') {
      return {
        text: '暫停',
        icon: Pause,
        onClick: () => {
          pauseTask(task.id);
          toast('已暫停');
        },
      };
    }
    const start = () => startTask(task.id);
    if (broken) return { text: '重試', icon: RotateCw, onClick: start };
    return {
      text: task.status === 'ready' ? '開始' : '繼續',
      icon: Play,
      onClick: start,
    };
  };

  const cancel = async (task: M3U8DownloadTask) => {
    const { name, episode } = describe(task);
    if (
      task.finishNum > 0 &&
      !(await confirmBox({
        title: '取消這個下載？',
        text: `「${name}」${episode}已經抓到的部分會刪掉，要看得重新下載。`,
        yes: '取消下載',
        no: '繼續下載',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await cancelTask(task.id);
      setMoreId('');
      toast('已取消下載');
    } catch (error) {
      toast((error as Error).message, { bad: true });
    }
  };

  // 存在資料夾的，重開瀏覽器後要重新問權限，而且要在按下去的當下問
  const play = async (event: MouseEvent, file: CompletedTask, href: string) => {
    if (file.downloadMode !== 'filesystem') return;
    event.preventDefault();
    try {
      await openDownloadDir('read', file);
      router.push(href);
    } catch (error) {
      toast((error as Error).message, { bad: true });
    }
  };

  if (!restored || (!files && !failed)) return <Waiting />;
  if (editing && files?.length) {
    return <Tidy files={files} shelf={shelf} onRemove={remove} />;
  }

  const doing = tasks.filter((task) => task.status !== 'done');
  if (!failed && !doing.length && !files?.length) {
    return (
      <>
        <Unfinished downloaded={downloaded} />
        <div className='ui-fb-n ui-w'>
          <Empty
            icon={Download}
            title='還沒有下載的影片'
            acts={
              <Btn kind='p' icon={Search} href='/'>
                找部片來下載
              </Btn>
            }
          >
            先存起來，網路慢也不會卡。要在沒有網路的地方看，先到設定選「存成一個影片檔」。
          </Empty>
          <ol className='ui-fb-st'>
            {[
              ['打開想看的片', '從首頁、搜尋或收藏都可以'],
              ['按播放器下面的「下載」', '要看好幾集就一次選起來'],
              ['回到這裡看進度', '下載好的，按「播放」就能看'],
            ].map(([step, how]) => (
              <li key={step}>
                <span>
                  <b>{step}</b>
                  <small>{how}</small>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <SettingsRow />
      </>
    );
  }

  const groups = groupByVideo(files ?? []);
  const more = doing.find((task) => task.id === moreId);
  const info = more && describe(more);
  const label = info && joined(info.name, info.episode);

  return (
    <>
      <Unfinished downloaded={downloaded} />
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
              {doing.map((task) => {
                const { broken, ...row } = describe(task);
                return (
                  <DoingRow
                    key={task.id}
                    {...row}
                    bad={broken}
                    cover={shelf.get(`${task.source}+${task.videoId}`)?.cover}
                    act={actOf(task, broken)}
                    onMore={() => {
                      setMoreId(task.id);
                      setLogOpen(false);
                    }}
                  />
                );
              })}
            </div>
          </Sec>
        )}
        <Sec
          title={
            <>
              下載好的{' '}
              {files && <span className='ui-num ui-dim'>{groups.length}</span>}
            </>
          }
        >
          {failed && (
            <LoadFailed title='讀不到下載好的清單' onRetry={() => void load()}>
              可能是瀏覽器用了無痕模式，或空間滿了。影片還在，清單讀得到就會回來。
            </LoadFailed>
          )}
          <div className='ui-stack'>
            {groups.map(({ key, items }, index) => {
              const name = items[0].videoTitle || videoName(items[0].title);
              return (
                <VideoFold
                  key={key}
                  name={name}
                  sub={groupText(items, shelf)}
                  cover={shelf.get(key)?.cover}
                  open={index === 0}
                >
                  <List>
                    {items.map((item) => {
                      const href = playLink(item, name, shelf);
                      return (
                        <div key={item.id} className='ui-li'>
                          <EpisodeText file={item} shelf={shelf} />
                          <Btn
                            sm
                            icon={Play}
                            href={href}
                            aria-label={`播放${name} ${episodeOf(item, shelf)}`}
                            onClick={(event) => void play(event, item, href)}
                          >
                            播放
                          </Btn>
                        </div>
                      );
                    })}
                  </List>
                </VideoFold>
              );
            })}
          </div>
          <p className='ui-dim ui-fb-dn'>
            設定選「存成一個影片檔」的，片子在這台裝置的「下載」資料夾，不會列在這裡。
          </p>
        </Sec>
      </div>
      <SettingsRow />

      {more && info && (
        <Sheet
          open
          onClose={() => setMoreId('')}
          title={info.name}
          sub={nums(joined(info.episode, info.state))}
        >
          <div className='ui-stack ui-one'>
            <Kv
              rows={[
                [
                  '已抓到',
                  nums(
                    `${more.finishNum} 段，共 ${more.rangeDownload.targetSegment} 段`
                  ),
                ],
                ['存在', PLACE[more.downloadMode ?? 'browser']],
                ['檔案格式', more.type],
                [
                  '影片網址',
                  <span key='url' translate='no' className='ui-fb-url'>
                    {more.url}
                  </span>,
                ],
                ['開始時間', nums(whenText(more.createdAt ?? Date.now()))],
              ]}
            />
            <List>
              <Li
                icon={ScrollText}
                name='看下載紀錄'
                sub='下載卡住時，看是哪一段出問題'
                onClick={() => setLogOpen(true)}
              />
              <Li
                icon={Trash2}
                className='ui-fb-red'
                name='取消下載'
                sub='已經抓到的部分也會刪掉'
                right={<span />}
                onClick={() => void cancel(more)}
              />
            </List>
          </div>
        </Sheet>
      )}
      {more && label && logOpen && (
        <LogSheet task={more} title={label} onClose={() => setLogOpen(false)} />
      )}
    </>
  );
}

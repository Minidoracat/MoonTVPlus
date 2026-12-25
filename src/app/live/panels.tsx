'use client';

import clsx from 'clsx';
import {
  Check,
  Gauge,
  Heart,
  Play,
  Search,
  SearchX,
  Tv,
  X,
} from 'lucide-react';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  Act,
  Badge,
  Bar,
  Btn,
  Chip,
  Empty,
  Field,
  List,
  Pic,
  ScrollRow,
} from '@/components/ui';

import {
  type ChannelItem,
  type LineTest,
  type LiveChannel,
  type LiveSource,
  clock,
  knownShows,
  lineName,
  loadShows,
  logoUrl,
  played,
  seconds,
  showAt,
  speed,
} from './channels';
import { useSeen } from './shared';

/** 「全部」「收藏」不是來源給的分組，加星號才不會撞名 */
export const ALL_GROUP = '*all';
export const FAV_GROUP = '*fav';

/** 現在幾點，30 秒走一次 */
export const useNow = () => {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
};

const TEST_NAME = { testing: '測試中', fail: '連不上', ok: '' };

interface RowContext {
  sourceKey: string;
  now: number;
  /** 正在看的頻道 */
  currentId?: string;
  /** 這台最好的一條線路測出來的結果 */
  testOf: (item: ChannelItem) => LineTest | undefined;
  onPick: (item: ChannelItem) => void;
  disabled?: boolean;
}

/** 頻道的一列：台標、台名、現在播什麼 */
export function ChannelRow({
  item,
  sourceKey,
  now,
  currentId,
  testOf,
  onPick,
  disabled,
}: RowContext & { item: ChannelItem }) {
  const ref = useRef<HTMLElement>(null);
  const { tvgId } = item.channels[0];
  // 記住的節目單播完了也要重新問
  const fresh = Boolean(knownShows(sourceKey, tvgId));
  const shows = useSeen(
    ref,
    `${sourceKey}:${tvgId}:${fresh}`,
    () => knownShows(sourceKey, tvgId),
    () => loadShows(sourceKey, tvgId)
  );
  const show = shows && showAt(shows, now);
  const on = item.channels.some((channel) => channel.id === currentId);
  const test = testOf(item);
  return (
    <Act
      ref={ref}
      className={clsx('ui-li ui-pb-ch', on && 'ui-on')}
      aria-current={on || undefined}
      disabled={disabled}
      onClick={() => onPick(item)}
    >
      <span className='ui-pb-lg'>
        <Tv className='ui-ic' aria-hidden />
        {item.logo && <Pic kind='s' src={logoUrl(item.logo, sourceKey)} />}
      </span>
      <span className='ui-li-t'>
        <b>{item.name}</b>
        {show && (
          <>
            <small>
              {show.title}
              {'　到 '}
              <span className='ui-num'>{clock(show.end)}</span>
            </small>
            <Bar value={played(show, now)} label='節目播到哪' />
          </>
        )}
      </span>
      {(test || on) && (
        <span className='ui-pb-on'>
          {test && (
            <span
              className={clsx('ui-num', test.status === 'fail' && 'ui-bad')}
            >
              {TEST_NAME[test.status] || seconds(test.firstByteMs)}
            </span>
          )}
          {on && (
            <>
              <Play className='ui-ic ui-f' aria-hidden />
              正在看
            </>
          )}
        </span>
      )}
    </Act>
  );
}

const CHUNK = 20;

/** 20 列一塊，捲到附近才畫。頻道多的來源有上千台，一次畫完會卡 */
function Chunk({
  items,
  box,
  children,
}: {
  items: ChannelItem[];
  box: RefObject<HTMLElement>;
  children: (item: ChannelItem) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return undefined;
    const watcher = new IntersectionObserver(
      (entries) => setNear(entries[entries.length - 1].isIntersecting),
      { root: box.current, rootMargin: '600px 0px' }
    );
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, [box]);
  return (
    <div
      ref={ref}
      className='ui-pb-ck'
      style={
        near ? undefined : { height: `calc(${items.length} * var(--pb-ch))` }
      }
    >
      {near && items.map(children)}
    </div>
  );
}

export function ChannelSkel({ count = 7 }: { count?: number }) {
  return (
    <div className='ui-list' role='status' aria-label='頻道讀取中'>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className='ui-li ui-pb-ch ui-sk'>
          <span className='ui-pb-lg' />
          <span className='ui-li-t ui-tx'>
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}

/** 頻道分頁：找頻道、分組、清單。只有清單會捲 */
export function ChannelPanel({
  items,
  groups,
  group,
  onGroup,
  keyword,
  onKeyword,
  loading,
  none,
  ...row
}: RowContext & {
  items: ChannelItem[];
  groups: string[];
  group: string;
  onGroup: (group: string) => void;
  keyword: string;
  onKeyword: (keyword: string) => void;
  loading: boolean;
  /** 整個來源沒有頻道可以看；原因和下一步寫在播放器的位置 */
  none: boolean;
}) {
  const [finding, setFinding] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  const { currentId } = row;
  const count = items.length;
  const index = items.findIndex((item) =>
    item.channels.some((channel) => channel.id === currentId)
  );

  // 打開清單、換台、換分組、找頻道：正在看的那台捲到中間，不在這一組就回最上面
  useEffect(() => {
    const list = box.current;
    if (!list || !count) return;
    const height = list.scrollHeight / count;
    list.scrollTo({
      top: index < 0 ? 0 : (index + 0.5) * height - list.clientHeight / 2,
      behavior: shown.current ? 'smooth' : 'auto',
    });
    shown.current = true;
  }, [index, group, keyword, count]);

  if (loading) return <ChannelSkel />;
  if (none) {
    return <p className='ui-pb-none'>這個來源現在沒有頻道可以選。</p>;
  }

  let empty: ReactNode;
  if (!count && keyword.trim()) {
    empty = (
      <Empty
        icon={SearchX}
        title={`找不到「${keyword.trim()}」`}
        acts={<Btn onClick={() => onKeyword('')}>看全部頻道</Btn>}
      >
        換個寫法試試，或到「換來源」看別的來源有沒有。
      </Empty>
    );
  } else if (!count) {
    empty = (
      <Empty
        icon={Heart}
        title='還沒有收藏的頻道'
        acts={<Btn onClick={() => onGroup(ALL_GROUP)}>看全部頻道</Btn>}
      >
        看到喜歡的台，按「收藏」就會排在這裡。
      </Empty>
    );
  }

  const blocks: ChannelItem[][] = [];
  for (let start = 0; start < count; start += CHUNK) {
    blocks.push(items.slice(start, start + CHUNK));
  }

  return (
    <>
      <div className={clsx('ui-pb-find', !finding && !keyword && 'ui-only-d')}>
        <Field
          key={String(finding)}
          autoFocus={finding}
          icon={Search}
          value={keyword}
          placeholder='找頻道'
          aria-label='找頻道'
          enterKeyHint='search'
          onChange={(event) => onKeyword(event.target.value)}
          right={
            (keyword || finding) && (
              <button
                type='button'
                className='ui-pb-x'
                aria-label={keyword ? '清除' : '收起'}
                onClick={() => {
                  onKeyword('');
                  setFinding(false);
                }}
              >
                <X className='ui-ic' aria-hidden />
              </button>
            )
          }
        />
      </div>
      <div className='ui-pb-gp'>
        {!finding && !keyword && (
          <span className='ui-only-m'>
            <Chip icon={Search} onClick={() => setFinding(true)}>
              找頻道
            </Chip>
          </span>
        )}
        <ScrollRow role='group' aria-label='頻道分組'>
          {[
            [ALL_GROUP, '全部'],
            [FAV_GROUP, '收藏'],
            ...groups.map((value) => [value, value]),
          ].map(([value, name]) => (
            <Chip
              key={value}
              on={value === group}
              disabled={row.disabled}
              onClick={() => onGroup(value)}
            >
              {name}
            </Chip>
          ))}
        </ScrollRow>
      </div>
      {empty ?? (
        <div ref={box} className='ui-list ui-pb-list'>
          {blocks.map((block) => (
            <Chunk key={block[0].key} items={block} box={box}>
              {(item) => <ChannelRow key={item.key} item={item} {...row} />}
            </Chunk>
          ))}
        </div>
      )}
    </>
  );
}

/** 單選的一列。用按鈕不用單選鈕：方向鍵一按就換來源會嚇到人 */
function Choice({
  name,
  sub,
  badge,
  on,
  ...rest
}: {
  name: ReactNode;
  sub?: ReactNode;
  badge?: ReactNode;
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Act
      {...rest}
      aria-pressed={on}
      className={clsx('ui-li ui-opt', on && 'ui-on')}
    >
      <span className='ui-li-t'>
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
      {badge}
      <span className='ui-rd-o'>
        {on && <Check className='ui-ic' aria-hidden />}
      </span>
    </Act>
  );
}

/** 超過 2 秒才有畫面，算慢 */
const SLOW_MS = 2000;

/** 換來源分頁：這一台的線路、測試速度、換整份來源 */
export function SourcePanel({
  name,
  lines,
  currentId,
  testOf,
  best,
  testing,
  onLine,
  onTest,
  sources,
  source,
  badSources,
  disabled,
  onSource,
}: {
  name: string;
  lines: LiveChannel[];
  currentId?: string;
  testOf: (line: LiveChannel) => LineTest | undefined;
  /** 測過最好的一條 */
  best?: string;
  testing: boolean;
  onLine: (line: LiveChannel) => void;
  onTest: () => void;
  sources: LiveSource[];
  source?: string;
  /** 讀不到頻道的來源 */
  badSources: string[];
  disabled: boolean;
  onSource: (source: LiveSource) => void;
}) {
  return (
    <>
      {lines.length > 0 && (
        <>
          <List
            title={
              <>
                {name}有 <span className='ui-num'>{lines.length}</span> 條線路
              </>
            }
          >
            {lines.map((line, index) => {
              const on = line.id === currentId;
              const test = testOf(line);
              const slow =
                test?.status === 'ok' && (test.firstByteMs ?? 0) > SLOW_MS;
              let sub: ReactNode = '還沒測過速度';
              if (test?.status === 'testing') sub = '測試中';
              if (test?.status === 'fail') {
                sub = on ? '剛剛用的這條，沒有畫面' : '沒有畫面';
              }
              if (test?.status === 'ok') {
                sub = (
                  <>
                    <span className='ui-num'>{seconds(test.firstByteMs)}</span>
                    {slow ? '才有畫面　' : '就有畫面　'}
                    <span className='ui-num'>{speed(test.speedKBps)}</span>
                  </>
                );
              }
              let badge: ReactNode;
              if (test?.status === 'fail') {
                badge = <Badge kind='bad'>連不上</Badge>;
              } else if (on) badge = <Badge kind='on'>正在用</Badge>;
              else if (line.id === best) badge = <Badge kind='ok'>建議</Badge>;
              else if (slow) badge = <Badge kind='warn'>比較慢</Badge>;
              return (
                <Choice
                  key={line.id}
                  name={lineName(index)}
                  sub={sub}
                  badge={badge}
                  on={on}
                  disabled={disabled}
                  onClick={() => onLine(line)}
                />
              );
            })}
          </List>
          <div className='ui-pb-act'>
            <Btn wide icon={Gauge} busy={testing} onClick={onTest}>
              {testing
                ? '測試中，等幾秒'
                : lines.length > 1
                ? '測試速度，換到最快的'
                : '測試速度'}
            </Btn>
          </div>
        </>
      )}
      <List title='換來源，整份頻道清單會跟著換'>
        {sources.map((entry) => {
          const bad = badSources.includes(entry.key);
          return (
            <Choice
              key={entry.key}
              name={entry.name}
              sub={
                bad ? (
                  '現在讀不到頻道'
                ) : entry.channelNumber ? (
                  <>
                    <span className='ui-num'>
                      {entry.channelNumber.toLocaleString()}
                    </span>{' '}
                    個頻道
                  </>
                ) : (
                  '沒有頻道'
                )
              }
              badge={bad && <Badge kind='bad'>連不上</Badge>}
              on={entry.key === source}
              disabled={disabled}
              onClick={() => onSource(entry)}
            />
          );
        })}
      </List>
    </>
  );
}

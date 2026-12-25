'use client';

import { Check, Search } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

import ProxyImage from '@/components/ProxyImage';
import { focusTV } from '@/components/tv/keys';
import { TVKeyHint, TVPane } from '@/components/tv/ui';
import { Act } from '@/components/ui';

import {
  getLogoUrl,
  LiveChannel,
  LiveGroup,
  LiveGuide,
  LiveSource,
  nowPlaying,
} from './live';

/** 電視直播兩頁（選台、播放）共用的畫面 */

/** 台標；沒有圖或圖壞了就寫台名的第一個字 */
export function TVLogo({
  channel,
  source,
}: {
  channel: LiveChannel;
  source?: string;
}) {
  const src = getLogoUrl(channel.logo, source);
  const [bad, setBad] = useState('');
  return (
    <span className='ui-tv-logo' aria-hidden='true'>
      {src && bad !== src ? (
        <ProxyImage
          originalSrc={src}
          displaySrc={src}
          retryOnError={false}
          alt=''
          onError={() => setBad(src)}
        />
      ) : (
        Array.from(channel.name)[0]
      )}
    </span>
  );
}

export function TVGroups({
  groups,
  now,
  first,
  onPick,
}: {
  groups: LiveGroup[];
  now: string;
  /** 焦點先停在目前那一類 */
  first?: boolean;
  onPick: (key: string) => void;
}) {
  return (
    <div className='ui-tv-gr' role='group' aria-label='頻道分類'>
      {groups.map(({ key, name, count }) => (
        <Act
          key={key}
          className={key === now ? 'ui-tv-g ui-on' : 'ui-tv-g'}
          aria-pressed={key === now}
          data-tv-first={first && key === now ? '' : undefined}
          onClick={() => onPick(key)}
        >
          <span>{name}</span>
          <span className='ui-num'>{count}</span>
        </Act>
      ))}
    </div>
  );
}

/** 找頻道：打字旁邊就有結果，按確定去選台 */
export function TVFindChannel({
  value,
  onChange,
  onDone,
}: {
  value: string;
  onChange: (value: string) => void;
  onDone: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) focusTV(input.current);
  }, []);
  return (
    <form
      className='ui-tv-in'
      role='search'
      onSubmit={(event) => {
        event.preventDefault();
        onDone();
      }}
    >
      <Search className='ui-ic' aria-hidden />
      <input
        ref={input}
        aria-label='找頻道或分類'
        placeholder='台名或分類'
        enterKeyHint='search'
        autoComplete='off'
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </form>
  );
}

const BATCH = 120;

/** 一排頻道。很多台時先畫一部分，快捲到底再多畫 */
export function TVChannels({
  channels,
  source,
  now,
  at,
  mute,
  href,
  onAt,
  onPick,
  children,
}: {
  channels: LiveChannel[];
  source?: string;
  /** 正在看（或上次看）的那一台 */
  now?: string;
  /** 焦點停在哪一台，回到這一欄時從這裡開始 */
  at?: string;
  /** 焦點在別欄 */
  mute?: boolean;
  href?: (channel: LiveChannel) => string;
  onAt: (channel: LiveChannel) => void;
  onPick?: (channel: LiveChannel) => void;
  children: (channel: LiveChannel) => ReactNode;
}) {
  const start = Math.max(
    0,
    channels.findIndex((item) => item.id === at)
  );
  const [more, setMore] = useState(0);
  const shown = Math.max(BATCH, start + BATCH / 2) + more * BATCH;
  const list = useRef<HTMLDivElement>(null);

  // 焦點在別欄時也要看得到目前那一台
  useEffect(() => {
    if (mute)
      list.current
        ?.querySelector('.ui-at')
        ?.scrollIntoView({ block: 'nearest' });
  }, [mute]);

  return (
    <div
      ref={list}
      className={mute ? 'ui-tv-chs ui-mute' : 'ui-tv-chs'}
      data-tv-skip={mute ? '' : undefined}
      style={
        {
          '--d': Math.max(2, `${channels[channels.length - 1]?.number}`.length),
        } as CSSProperties
      }
      onScroll={({ currentTarget: box }) => {
        const left = box.scrollHeight - box.scrollTop - box.clientHeight;
        if (left < box.clientHeight * 2 && shown < channels.length)
          setMore((count) => count + 1);
      }}
    >
      {channels.slice(0, shown).map((item, index) => (
        <Act
          key={item.id}
          className={[
            'ui-tv-ch',
            item.id === now && 'ui-on',
            mute && index === start && 'ui-at',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-current={item.id === now || undefined}
          tabIndex={mute ? -1 : undefined}
          data-tv-first={!mute && index === start ? '' : undefined}
          href={href?.(item)}
          onFocus={() => onAt(item)}
          onClick={() => onPick?.(item)}
        >
          <span className='ui-num'>{item.number}</span>
          <TVLogo channel={item} source={source} />
          {children(item)}
        </Act>
      ))}
    </div>
  );
}

/** 台名下面寫現在播什麼；還沒查過的台寫分類 */
export const playingNow = (source: string | undefined, channel: LiveChannel) =>
  nowPlaying(source, channel) || channel.group;

export function TVGuide({
  guide: { state, rows },
  count,
}: {
  guide: LiveGuide;
  /** 最多幾節 */
  count: number;
}) {
  if (!rows.length)
    return (
      <p className='ui-tv-note ui-tv-guide' role='status'>
        {state === 'loading'
          ? '正在讀取節目表'
          : state === 'failed'
          ? '現在讀不到節目表，還是可以看這一台'
          : '這一台沒有節目表'}
      </p>
    );
  return (
    <ol className='ui-tv-guide'>
      {rows.slice(0, count).map((row) => (
        <li key={row.time + row.title} className={row.on ? 'ui-on' : undefined}>
          <span className='ui-num'>{row.time}</span>
          <span>{row.title}</span>
          {row.on && <em>現在</em>}
        </li>
      ))}
    </ol>
  );
}

export function TVLiveSources({
  sources,
  now,
  onPick,
  onClose,
}: {
  sources: LiveSource[];
  now?: string;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <TVPane title='換直播來源' onClose={onClose}>
      <div className='ui-tv-srcs' style={{ marginTop: '0.75rem' }}>
        {sources.map((item) => (
          <Act
            key={item.key}
            className={item.key === now ? 'ui-tv-li ui-on' : 'ui-tv-li'}
            aria-pressed={item.key === now}
            data-tv-first={item.key === now ? '' : undefined}
            onClick={() => {
              if (item.key !== now) onPick(item.key);
              onClose();
            }}
          >
            <span className='ui-tv-tick'>
              <Check className='ui-ic' aria-hidden />
            </span>
            <b>{item.name}</b>
          </Act>
        ))}
      </div>
      <p className='ui-tv-keys'>
        <TVKeyHint name='確定'>用這個來源</TVKeyHint>
        <TVKeyHint name='返回'>關閉</TVKeyHint>
      </p>
    </TVPane>
  );
}

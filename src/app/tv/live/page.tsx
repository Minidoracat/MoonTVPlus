'use client';

import { Radio, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { focusTV } from '@/components/tv/keys';
import {
  type LastChannel,
  type LiveChannel,
  ALL,
  channelsIn,
  COMMON,
  groupsOf,
  lastChannel,
  livePlayHref,
  useCommon,
  useGuide,
  useLive,
} from '@/components/tv/player/live';
import {
  playingNow,
  TVChannels,
  TVFindChannel,
  TVGroups,
  TVGuide,
  TVLiveSources,
  TVLogo,
} from '@/components/tv/player/TVLiveParts';
import TVLayout from '@/components/tv/TVLayout';
import { TVBtn, TVHead, TVKeyHint, TVNone } from '@/components/tv/ui';

/** 選到的分類寫在網址上，看完一台按返回才回得到同一個分類 */
const rememberGroup = (key: string | null) =>
  window.history.replaceState(
    window.history.state,
    '',
    key ? `/tv/live?group=${encodeURIComponent(key)}` : '/tv/live'
  );

export default function TVLivePage() {
  const [last, setLast] = useState<LastChannel | null>(null);
  const live = useLive(last?.source);
  const { sources, source, channels, error } = live;
  const marks = useCommon(source?.key);

  const [picked, setPicked] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [at, setAt] = useState<LiveChannel | null>(null);
  const columns = useRef<HTMLDivElement>(null);

  // 伺服器先畫好的那一版不知道這台電視上次看什麼
  useEffect(() => {
    setLast(lastChannel());
    setPicked(new URLSearchParams(window.location.search).get('group'));
  }, []);

  const groups = useMemo(
    () => (channels && marks ? groupsOf(channels, marks) : null),
    [channels, marks]
  );
  // 沒有常用的就先看全部
  const group =
    groups?.find(({ key }) => key === picked)?.key ??
    (groups?.[0].count ? COMMON : ALL);
  const list = useMemo(
    () => (channels && marks ? channelsIn(channels, marks, group, query) : []),
    [channels, marks, group, query]
  );
  const lastId = last?.source === source?.key ? last?.id : undefined;
  const shown =
    list.find((item) => item.id === at?.id) ??
    list.find((item) => item.id === lastId) ??
    list[0] ??
    null;
  const guide = useGuide(source?.key, shown);

  const reading = !error && (!sources || Boolean(source && !groups));
  const empty = !reading && !channels?.length;
  const name = groups?.find((item) => item.key === group)?.name;

  return (
    <TVLayout ready={!reading}>
      {empty ? (
        <TVNone
          title={
            error
              ? '現在不能看直播'
              : source
              ? `${source.name}裡沒有頻道`
              : '還沒有直播來源'
          }
          text={
            error ||
            (source
              ? '換一個直播來源，或等一下再重新整理。'
              : '站長加了直播來源之後，這裡就能選台。')
          }
          onRetry={live.reload}
        >
          {sources && sources.length > 1 && (
            <TVBtn icon={Radio} onClick={() => setChoosing(true)}>
              換直播來源
            </TVBtn>
          )}
        </TVNone>
      ) : (
        <div ref={columns} className='ui-tv-lv' aria-busy={reading}>
          <div>
            <TVBtn
              sm
              icon={Radio}
              aria-label={`換直播來源，現在用${source?.name || '讀取中'}`}
              onClick={() => sources && setChoosing(true)}
            >
              {source?.name || '直播來源'}
            </TVBtn>
            {finding ? (
              <TVFindChannel
                value={query}
                onChange={setQuery}
                onDone={() => {
                  const first = columns.current?.querySelector('.ui-tv-ch');
                  if (first) focusTV(first as HTMLElement);
                }}
              />
            ) : (
              <TVBtn sm icon={Search} onClick={() => setFinding(true)}>
                找頻道
              </TVBtn>
            )}
            {groups && (
              <TVGroups
                groups={groups}
                now={query.trim() ? '' : group}
                onPick={(key) => {
                  setPicked(key);
                  rememberGroup(key);
                  setQuery('');
                  setFinding(false);
                }}
              />
            )}
          </div>

          <div>
            {reading ? (
              <>
                <TVHead>直播</TVHead>
                <p className='ui-tv-note' role='status'>
                  {sources ? '正在讀取頻道' : '正在讀取直播來源'}
                </p>
              </>
            ) : (
              <>
                <TVHead
                  right={
                    <span className='ui-tv-note' role='status'>
                      {query.trim() || group !== COMMON ? (
                        <>
                          <span className='ui-num'>{list.length}</span> 台
                        </>
                      ) : (
                        '收藏和最近看的'
                      )}
                    </span>
                  }
                >
                  {query.trim() ? '找到的頻道' : `${name}頻道`}
                </TVHead>
                {list.length ? (
                  <TVChannels
                    key={`${source?.key}\n${group}\n${query}`}
                    channels={list}
                    source={source?.key}
                    now={lastId}
                    at={shown?.id}
                    href={(item) => livePlayHref(source?.key || '', item.id)}
                    onAt={setAt}
                  >
                    {(item) => (
                      <>
                        <b>{item.name}</b>
                        <small>
                          {group === COMMON && !query.trim()
                            ? marks?.get(item.id)
                            : playingNow(source?.key, item)}
                        </small>
                      </>
                    )}
                  </TVChannels>
                ) : (
                  <p className='ui-tv-note'>
                    {query.trim()
                      ? '找不到這一台，換個字試試。'
                      : '收藏或看過的台會出現在這裡，先到「全部」選一台。'}
                  </p>
                )}
              </>
            )}
          </div>

          <div className='ui-tv-info'>
            {shown && (
              <>
                <TVLogo channel={shown} source={source?.key} />
                <h2>{shown.name}</h2>
                <p className='ui-tv-note'>
                  {shown.group + '　'}第{' '}
                  <span className='ui-num'>{shown.number}</span> 台
                </p>
                <TVGuide guide={guide} count={8} />
                <p className='ui-tv-keys'>
                  <TVKeyHint name='確定'>看這一台</TVKeyHint>
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {choosing && sources && (
        <TVLiveSources
          sources={sources}
          now={source?.key}
          onPick={(key) => {
            setPicked(null);
            rememberGroup(null);
            setQuery('');
            setFinding(false);
            setAt(null);
            live.pickSource(key);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </TVLayout>
  );
}

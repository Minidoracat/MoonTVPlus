'use client';

import { Heart, Radio, Search, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useLayer } from '@/lib/layers';
import { useOverlayFocus } from '@/hooks/useOverlayFocus';
import { useTVFavorite } from '@/hooks/useTVFavorite';

import { focusTV, useTVKeys } from '@/components/tv/keys';
import { TVBtn, TVHead, TVKeyHint } from '@/components/tv/ui';

import {
  ALL,
  channelsIn,
  getLogoUrl,
  groupsOf,
  LiveChannel,
  LiveSource,
  useCommon,
  useGuide,
} from './live';
import {
  playingNow,
  TVChannels,
  TVFindChannel,
  TVGroups,
  TVGuide,
  TVLiveSources,
} from './TVLiveParts';

const NO_MARKS = new Map<string, string>();

const focusFirst = (box: HTMLElement | null) => {
  const first = box?.querySelector<HTMLElement>('[data-tv-first]');
  if (first) focusTV(first);
};

/**
 * 頻道表：平常只有「頻道」一欄，按左多一欄分類，按右多一欄節目表和更多，一次最多兩欄。
 * 返回先收成一欄，再按一次才收起。
 */
export default function TVLivePanel({
  sources,
  source,
  channels,
  now,
  level,
  muted,
  onVolume,
  onMute,
  onPick,
  onSource,
  onClose,
}: {
  sources: LiveSource[];
  source: LiveSource;
  /** null 是還在讀 */
  channels: LiveChannel[] | null;
  /** 正在看的那一台 */
  now: LiveChannel | null;
  /** 0 到 100 */
  level: number;
  muted: boolean;
  onVolume: (way: 1 | -1) => void;
  onMute: () => void;
  onPick: (channel: LiveChannel) => void;
  onSource: (key: string) => void;
  onClose: () => void;
}) {
  /** 多開的那一欄 */
  const [side, setSide] = useState<'groups' | 'more' | null>(null);
  const [group, setGroup] = useState(ALL);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<LiveChannel | null>(now);
  const box = useRef<HTMLDivElement>(null);

  useLayer(true, onClose);
  useLayer(side !== null, () => setSide(null));

  // 在「更多」按了收藏，離開那一欄時常用要跟著變
  const marks = useCommon(source.key, side) || NO_MARKS;
  const all = channels || [];
  const groups = groupsOf(all, marks);
  const list = channelsIn(all, marks, group, query);
  /** 焦點停在哪一台；換了分類就從第一台開始 */
  const at = list.find((item) => item.id === picked?.id) || list[0] || null;
  const guide = useGuide(source.key, at);
  const { favorited, toggleFavorite } = useTVFavorite(
    `live_${source.key}`,
    at && `live_${at.id}`
  );

  useOverlayFocus(true, box);
  // 換欄就把焦點放到那一欄該停的地方
  useEffect(() => focusFirst(box.current), [side]);
  // 換了來源，頻道剛到：原本那一格已經不在，焦點沒地方停
  const loaded = Boolean(channels);
  useEffect(() => {
    if (loaded && document.activeElement === document.body)
      focusFirst(box.current);
  }, [loaded]);

  useTVKeys((key) => {
    if (choosing) return false;
    if (key === 'menu') onClose();
    else if (key === 'back') {
      if (side) setSide(null);
      else onClose();
    } else if (key === 'left') setSide(side === 'more' ? null : 'groups');
    else if (key === 'right') {
      if (at) setSide(side === 'groups' ? null : 'more');
    } else return false;
    return true;
  });

  const favorite = () => {
    if (!at) return;
    toggleFavorite({
      title: at.name,
      source_name: source.name,
      year: '',
      cover: getLogoUrl(at.logo, source.key),
      total_episodes: 1,
      save_time: Date.now(),
      search_title: at.name,
      origin: 'live',
    });
  };

  const name = groups.find((item) => item.key === group)?.name || '全部';

  return (
    <>
      <div
        ref={box}
        className={
          side === 'groups'
            ? 'ui-tv-lp ui-l'
            : side === 'more'
            ? 'ui-tv-lp ui-r'
            : 'ui-tv-lp'
        }
        role='dialog'
        aria-modal='true'
        aria-label='頻道表'
      >
        {side === 'groups' && (
          <div>
            <TVHead>分類</TVHead>
            <TVGroups
              groups={groups}
              now={group}
              first
              onPick={(key) => {
                setGroup(key);
                setQuery('');
                setFinding(false);
                setSide(null);
              }}
            />
            {finding ? (
              <TVFindChannel
                value={query}
                onChange={setQuery}
                onDone={() => at && setSide(null)}
              />
            ) : (
              <TVBtn sm icon={Search} onClick={() => setFinding(true)}>
                找頻道
              </TVBtn>
            )}
            <TVBtn sm icon={Radio} onClick={() => setChoosing(true)}>
              換直播來源
            </TVBtn>
            <p className='ui-tv-note'>現在用{source.name}</p>
          </div>
        )}

        <div>
          <TVHead>
            {query.trim() ? (
              <>
                找到 <span className='ui-num'>{list.length}</span> 台
              </>
            ) : (
              `${name}頻道`
            )}
          </TVHead>
          {list.length ? (
            <TVChannels
              key={`${source.key}\n${group}`}
              channels={list}
              source={source.key}
              now={now?.id}
              at={at?.id}
              mute={side !== null}
              onAt={setPicked}
              onPick={onPick}
            >
              {(item) => (
                <span className='ui-tv-cn'>
                  <b>{item.name}</b>
                  <small>{playingNow(source.key, item)}</small>
                </span>
              )}
            </TVChannels>
          ) : (
            <p className='ui-tv-note' role='status'>
              {!channels
                ? '正在讀取頻道'
                : query.trim()
                ? '找不到這一台，換個字試試'
                : '這一類還沒有頻道，按左換一類'}
            </p>
          )}
        </div>

        {side === 'more' && at && (
          <div>
            <TVHead right={<span className='ui-tv-note'>節目表</span>}>
              {at.name}
            </TVHead>
            <TVGuide guide={guide} count={6} />
            <div className='ui-tv-acts'>
              <TVBtn
                sm
                icon={Heart}
                on={favorited}
                data-tv-first
                onClick={favorite}
              >
                {favorited ? '已收藏' : '收藏'}
              </TVBtn>
              <TVBtn sm icon={muted ? Volume2 : VolumeX} onClick={onMute}>
                {muted ? '開聲音' : '靜音'}
              </TVBtn>
              <p className='ui-tv-note' role='status'>
                音量 <span className='ui-num'>{level}</span>
              </p>
              <TVBtn sm icon={Volume2} onClick={() => onVolume(1)}>
                大聲一點
              </TVBtn>
              <TVBtn sm icon={Volume1} onClick={() => onVolume(-1)}>
                小聲一點
              </TVBtn>
            </div>
          </div>
        )}

        <p className='ui-tv-keys'>
          {side === 'groups' ? (
            <>
              <TVKeyHint name='確定'>看這一類</TVKeyHint>
              <TVKeyHint name='右'>回頻道</TVKeyHint>
            </>
          ) : side === 'more' ? (
            <>
              <TVKeyHint name='左'>回頻道</TVKeyHint>
              <TVKeyHint name='上下'>選按鈕</TVKeyHint>
            </>
          ) : (
            <>
              <TVKeyHint name='左'>分類</TVKeyHint>
              <TVKeyHint name='右'>節目表和更多</TVKeyHint>
              <TVKeyHint name='確定'>看這一台</TVKeyHint>
            </>
          )}
          <TVKeyHint name='返回'>收起</TVKeyHint>
        </p>
      </div>

      {choosing && (
        <TVLiveSources
          sources={sources}
          now={source.key}
          onPick={(key) => {
            setGroup(ALL);
            setQuery('');
            setFinding(false);
            setPicked(null);
            setSide(null);
            onSource(key);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </>
  );
}

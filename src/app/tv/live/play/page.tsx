'use client';

import { ChevronDown, Radio, RefreshCw } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { goBack } from '@/lib/layers';
import { TVBOX_LIVE_RELAY_PATH } from '@/lib/tvbox-live.shared';

import { useTVKeys } from '@/components/tv/keys';
import {
  type LiveChannel,
  type LiveSource,
  livePlayHref,
  rememberChannel,
  useGuide,
  useLive,
} from '@/components/tv/player/live';
import {
  TVBanner,
  TVBuffering,
  TVFail,
  TVLowKeys,
  TVVolume,
  TVWait,
} from '@/components/tv/player/overlays';
import TVLivePanel from '@/components/tv/player/TVLivePanel';
import { TVLiveSources } from '@/components/tv/player/TVLiveParts';
import TVNativeVideo from '@/components/tv/player/TVNativeVideo';
import { useTVVolume } from '@/components/tv/player/useTVVolume';
import TVLayout from '@/components/tv/TVLayout';
import { TVBtn, TVKeyHint } from '@/components/tv/ui';

interface Stream {
  url: string;
  type: 'm3u8' | 'flv' | 'native';
}

/** 按住上下鍵時，最快多久換一台 */
const REPEAT_MS = 120;
/** 停在一台多久才去連，一路往下按不會每台都連 */
const SETTLE_MS = 250;
const RETRY_MS = 2200;
const MAX_TRIES = 3;
const DIGITS_MS = 850;
const TIP_MS = 5000;

function getUrlSourceType(rawUrl: string): Stream['type'] | null {
  const lower = rawUrl.toLowerCase();
  const path = lower.split('?')[0];
  if (
    path.endsWith('.m3u8') ||
    path.endsWith('.m3u') ||
    lower.includes('.m3u8') ||
    lower.includes('.m3u')
  )
    return 'm3u8';
  if (path.endsWith('.flv') || lower.includes('.flv?')) return 'flv';
  if (/\.(mp4|webm|ogv|ogg|mov)(\?.*)?$/.test(path)) return 'native';
  return null;
}

/** null 是這種格式播不了；連不上會丟錯誤 */
async function resolveLiveUrl(
  rawUrl: string,
  source: LiveSource
): Promise<Stream | null> {
  const proxyMode = source.proxyMode || 'full';
  const relayed = rawUrl.startsWith(`${TVBOX_LIVE_RELAY_PATH}?`);
  let type = relayed ? null : getUrlSourceType(rawUrl);

  if (!type) {
    const response = await fetch(
      `/api/live/precheck?url=${encodeURIComponent(
        rawUrl
      )}&moontv-source=${encodeURIComponent(source.key)}`,
      { cache: 'no-store' }
    );
    if (response.status === 415) return null;
    if (!response.ok) throw new Error('連不上這一台');
    const checked = (await response.json()).type;
    if (checked === 'mp4') type = 'native';
    else if (checked === 'flv' || checked === 'm3u8') type = checked;
    else return null;
  }

  if (type !== 'm3u8' || relayed || proxyMode === 'direct')
    return { type: type as Stream['type'], url: rawUrl };
  return {
    type,
    url: `/api/proxy/m3u8?url=${encodeURIComponent(
      rawUrl
    )}&moontv-source=${encodeURIComponent(source.key)}${
      proxyMode === 'm3u8-only' ? '&allowCORS=true' : ''
    }`,
  };
}

function TVLivePlay() {
  const router = useRouter();
  const params = useSearchParams();
  const needSource = params.get('source');
  const needChannel = params.get('id');

  const { sources, source, channels, error, pickSource, reload } =
    useLive(needSource);
  const [picked, setPicked] = useState<{ source: string; id: string } | null>(
    null
  );
  const wanted =
    picked && picked.source === source?.key ? picked.id : needChannel;
  const channel =
    channels?.find((item) => item.id === wanted) ?? channels?.[0] ?? null;

  const [stream, setStream] = useState<Stream | null>(null);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [trouble, setTrouble] = useState<'lost' | 'format' | null>(null);
  /** 自動再連過幾次 */
  const [tries, setTries] = useState(0);
  /** 加一就重新連 */
  const [round, setRound] = useState(0);

  const [panel, setPanel] = useState(false);
  /** 從哪一台的「播不出來」打開頻道表；收起來時焦點要回到那一顆 */
  const [openedFrom, setOpenedFrom] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [tip, setTip] = useState(true);
  const [digits, setDigits] = useState('');
  const volume = useTVVolume();
  const guide = useGuide(source?.key, channel);

  const videoRef = useRef<HTMLVideoElement>(null);
  const lastRepeatRef = useRef(0);
  /** 我們自己寫進網址的那一台 */
  const writtenRef = useRef('');

  // 從別的地方指定另一台（例：手機推過來）；自己寫的網址不算
  useEffect(() => {
    if (!needChannel || window.location.search === writtenRef.current) return;
    setPicked(null);
    pickSource(null);
  }, [needSource, needChannel, pickSource]);

  useEffect(() => {
    setTries(0);
    setTip(true);
  }, [channel]);

  // 換台、或又選了同一台，都過一陣子自己收起來
  useEffect(() => {
    if (!channel || !tip) return undefined;
    const timer = window.setTimeout(() => setTip(false), TIP_MS);
    return () => window.clearTimeout(timer);
  }, [channel, tip]);

  useEffect(() => {
    if (!channel || !source) return undefined;
    let alive = true;
    setStream(null);
    setTrouble(null);
    setLoading(true);
    setPlaying(false);
    setBuffering(false);
    const timer = window.setTimeout(() => {
      resolveLiveUrl(channel.url, source).then(
        (found) => {
          if (!alive) return;
          setStream(found);
          if (!found) setTrouble('format');
        },
        () => alive && setTrouble('lost')
      );
    }, SETTLE_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [channel, source, round]);

  useEffect(() => {
    if (trouble !== 'lost' || tries >= MAX_TRIES) return undefined;
    const timer = window.setTimeout(() => {
      setTries((count) => count + 1);
      setRound((count) => count + 1);
    }, RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [trouble, tries]);

  // 順順地播了一陣子，之後再斷線就重新算次數
  useEffect(() => {
    if (!tries || !playing || trouble) return undefined;
    const timer = window.setTimeout(() => setTries(0), 30_000);
    return () => window.clearTimeout(timer);
  }, [tries, playing, trouble]);

  // 停下來看的才記，一路按過去的不記；網址也跟著換，重新整理還是這一台
  useEffect(() => {
    if (!source || !channel) return undefined;
    const timer = window.setTimeout(() => {
      rememberChannel(source, channel);
      const url = livePlayHref(source.key, channel.id);
      writtenRef.current = new URL(url, window.location.origin).search;
      if (window.location.search === writtenRef.current) return;
      // uiPage、uiLayer 是 layers.ts 的記號，要自己帶著，不然返回會認不得這一頁
      const { uiPage, uiLayer } = window.history.state ?? {};
      window.history.replaceState({ uiPage, uiLayer }, '', url);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [source, channel]);

  const retry = () => {
    setTries(0);
    setRound((count) => count + 1);
  };
  const watch = (item: LiveChannel) => {
    setPanel(false);
    setDigits('');
    if (!source) return;
    if (item.id === channel?.id) {
      setTip(true);
      if (trouble) retry();
    } else setPicked({ source: source.key, id: item.id });
  };
  const typed = digits ? channels?.[Number(digits) - 1] : undefined;
  const watchTyped = () => {
    if (typed) watch(typed);
    else setDigits('');
  };

  const typedRef = useRef(watchTyped);
  typedRef.current = watchTyped;
  useEffect(() => {
    if (!digits) return undefined;
    const timer = window.setTimeout(() => typedRef.current(), DIGITS_MS);
    return () => window.clearTimeout(timer);
  }, [digits]);

  /** 沒有台可以看：讀不到、沒有來源、來源是空的 */
  const empty = Boolean(
    error || (sources && !sources.length) || (channels && !channels.length)
  );
  const failed = trouble === 'format' || (trouble === 'lost' && tries >= 3);
  const waiting = !empty && !failed && (!stream || loading || Boolean(trouble));
  /** 瀏覽器擋下自動播放，要按一下才會開始 */
  const stopped = !empty && !failed && !waiting && !playing;
  const next = channel ? channels?.[channel.number] : undefined;

  useTVKeys((key, { repeat }) => {
    if (/^\d$/.test(key)) {
      if (!channels || document.activeElement instanceof HTMLInputElement)
        return false;
      setDigits((text) => `${text}${key}`.slice(-4));
      return true;
    }
    if (panel || choosing) return false;
    const way = { up: -1, PageUp: -1, down: 1, PageDown: 1 }[key];
    if (way) {
      if (!channel || !channels) return false;
      const now = performance.now();
      if (repeat && now - lastRepeatRef.current < REPEAT_MS) return true;
      lastRepeatRef.current = now;
      const other = channels[channel.number - 1 + way];
      if (other) watch(other);
      return true;
    }
    if (key === 'ok' && digits) {
      watchTyped();
      return true;
    }
    if (empty) return false;
    if (key === 'menu') {
      setPanel(Boolean(source));
      return true;
    }
    // 播不出來時有按鈕可以選
    if (failed) return false;
    if (key === 'left' || key === 'right') volume.step(key === 'left' ? -1 : 1);
    else if (key !== 'ok') return false;
    else if (stopped) videoRef.current?.play().catch(() => undefined);
    else setPanel(Boolean(source));
    return true;
  });

  const back = <TVBtn onClick={() => goBack(router, '/tv')}>返回</TVBtn>;
  const now = guide.rows.find((row) => row.on);

  return (
    <TVLayout bare className='ui-tv-pl'>
      {stream && channel && (
        <TVNativeVideo
          key={`${round}:${stream.url}`}
          videoRef={videoRef}
          url={stream.url}
          sourceType={stream.type}
          live
          title={channel.name}
          volume={volume.volume}
          muted={volume.muted}
          onError={() => setTrouble('lost')}
          onLoadingChange={setLoading}
          onPlayingChange={setPlaying}
          onBufferingChange={setBuffering}
        />
      )}

      {buffering && !waiting && !failed && !panel && <TVBuffering />}

      {waiting && (
        <TVWait
          title={channel ? `正在打開${channel.name}` : '正在讀取頻道'}
          text={
            trouble || tries
              ? `剛才連不上，正在再連第 ${Math.min(
                  MAX_TRIES,
                  tries + (trouble ? 1 : 0)
                )} 次`
              : undefined
          }
          note={source ? `直播來源是${source.name}` : undefined}
        />
      )}

      {failed && channel && !panel && (
        <TVFail
          title={
            trouble === 'format'
              ? `這台電視放不了${channel.name}`
              : `${channel.name}現在播不出來`
          }
          text={
            trouble === 'format' ? (
              '這一台的影片格式在這裡沒辦法播，先看別台吧。'
            ) : (
              <>
                已經自動再連 <span className='ui-num'>{MAX_TRIES}</span>{' '}
                次，還是連不上。可以先看別台，晚點再回來。
              </>
            )
          }
        >
          {next && (
            <TVBtn icon={ChevronDown} onClick={() => watch(next)}>
              看下一台
            </TVBtn>
          )}
          <TVBtn icon={RefreshCw} onClick={retry}>
            再連一次
          </TVBtn>
          <TVBtn
            data-tv-first={openedFrom === channel.id || undefined}
            onClick={() => {
              setOpenedFrom(channel.id);
              setPanel(true);
            }}
          >
            打開頻道表
          </TVBtn>
          {back}
        </TVFail>
      )}

      {empty && (
        <TVFail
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
        >
          <TVBtn icon={RefreshCw} onClick={reload}>
            重新整理
          </TVBtn>
          {sources && sources.length > 1 && (
            <TVBtn icon={Radio} onClick={() => setChoosing(true)}>
              換直播來源
            </TVBtn>
          )}
          {back}
        </TVFail>
      )}

      {digits ? (
        <TVBanner number={digits} name={typed?.name ?? '沒有這一台'} />
      ) : (
        channel &&
        tip &&
        !failed &&
        !panel && (
          <TVBanner
            number={channel.number}
            name={channel.name}
            note={
              now
                ? ['現在播', now.title].join('　')
                : guide.state === 'loading'
                ? '正在讀取節目表'
                : channel.group
            }
          />
        )
      )}
      {volume.showing && !panel && <TVVolume level={volume.level} />}
      {channel && (tip || waiting || stopped) && !failed && !panel && (
        <TVLowKeys>
          <TVKeyHint name='上下'>換台</TVKeyHint>
          <TVKeyHint name='左右'>調音量</TVKeyHint>
          <TVKeyHint name='確定'>{stopped ? '開始播' : '打開頻道表'}</TVKeyHint>
          <TVKeyHint name='返回'>離開播放</TVKeyHint>
        </TVLowKeys>
      )}

      {panel && source && (
        <TVLivePanel
          sources={sources || []}
          source={source}
          channels={channels}
          now={channel}
          level={volume.level}
          muted={volume.muted}
          onVolume={volume.step}
          onMute={volume.toggleMute}
          onPick={watch}
          onSource={pickSource}
          onClose={() => setPanel(false)}
        />
      )}
      {choosing && (
        <TVLiveSources
          sources={sources || []}
          now={source?.key}
          onPick={pickSource}
          onClose={() => setChoosing(false)}
        />
      )}
    </TVLayout>
  );
}

export default function TVLivePlayPage() {
  return (
    <Suspense fallback={null}>
      <TVLivePlay />
    </Suspense>
  );
}

'use client';

import { type RefObject, useEffect, useRef } from 'react';

import {
  createAdFilteringHlsLoader,
  loadCustomAdFilterCode,
} from '@/lib/hls-ad-filter.client';
import { seiFixLoader } from '@/lib/hls-sei-fix';

declare global {
  interface HTMLVideoElement {
    hls?: any;
    flv?: any;
  }
}

type SourceType = 'm3u8' | 'flv' | 'native';

function getSourceType(url: string, explicitType?: SourceType): SourceType {
  if (explicitType) return explicitType;
  const lower = url.toLowerCase();
  const path = lower.split('?')[0];
  // 代理地址通常是 /api/proxy/vod/m3u8?url=...，真实 m3u8 在 query 中；
  // 不能只看 ? 前路径，否则会被当成 native，浏览器只请求 index.m3u8 而不会交给 hls.js 拉 ts。
  if (
    path.includes('.m3u8') ||
    path.includes('.m3u') ||
    lower.includes('/m3u8') ||
    lower.includes('m3u8') ||
    lower.includes('.m3u')
  )
    return 'm3u8';
  if (path.endsWith('.flv') || lower.includes('.flv?')) return 'flv';
  return 'native';
}

/** 只有影片本身。讀取中、暫停、播不出來的畫面由播放頁依下面的通知自己畫 */
export default function TVNativeVideo({
  url,
  videoRef,
  poster,
  live = false,
  title,
  volume,
  muted,
  onTime,
  onEnded,
  onError: onPlaybackError,
  onPlayingChange,
  onBufferingChange,
  onLoadingChange,
  adFilterEnabled = false,
  playbackRate = 1,
  startTime = 0,
  sourceType,
}: {
  url: string;
  videoRef: RefObject<HTMLVideoElement>;
  poster?: string;
  live?: boolean;
  title?: string;
  /** 0 到 1 */
  volume: number;
  muted: boolean;
  onTime?: (current: number, duration: number) => void;
  onEnded?: () => void;
  onError?: () => void;
  onPlayingChange?: (playing: boolean) => void;
  onBufferingChange?: (buffering: boolean) => void;
  /** 第一個畫面出來之前都是 true */
  onLoadingChange?: (loading: boolean) => void;
  adFilterEnabled?: boolean;
  playbackRate?: number;
  startTime?: number;
  sourceType?: SourceType;
}) {
  const on = useRef({
    time: onTime,
    ended: onEnded,
    error: onPlaybackError,
    playing: onPlayingChange,
    buffering: onBufferingChange,
    loading: onLoadingChange,
  });
  on.current = {
    time: onTime,
    ended: onEnded,
    error: onPlaybackError,
    playing: onPlayingChange,
    buffering: onBufferingChange,
    loading: onLoadingChange,
  };
  const rateRef = useRef(playbackRate);
  rateRef.current = playbackRate;
  const bufferingTimerRef = useRef<number | null>(null);
  const bufferingStateRef = useRef(false);

  // 后台配的自定义去广告代码（和 /play、/duanju/play 共用同一份缓存）
  const customAdFilterCodeRef = useRef('');

  useEffect(() => {
    let cancelled = false;
    void loadCustomAdFilterCode().then((code) => {
      if (!cancelled) customAdFilterCodeRef.current = code;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = muted;
  }, [videoRef, volume, muted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return;
    const videoEl = video;

    let disposed = false;
    on.current.loading?.(true);
    bufferingStateRef.current = false;
    on.current.buffering?.(false);

    const cleanup = () => {
      if (videoEl.hls) {
        videoEl.hls.destroy();
        videoEl.hls = null;
      }
      if (videoEl.flv) {
        videoEl.flv.destroy();
        videoEl.flv = null;
      }
      videoEl.removeAttribute('src');
      videoEl.load();
    };

    const playSafely = () => {
      videoEl.play().catch(() => {
        // 浏览器阻止自动播放时，等待用户按 OK/点击播放
      });
    };

    const setBufferingState = (next: boolean) => {
      if (bufferingStateRef.current === next) return;
      bufferingStateRef.current = next;
      on.current.buffering?.(next);
    };

    const clearBuffering = () => {
      if (bufferingTimerRef.current) {
        window.clearTimeout(bufferingTimerRef.current);
        bufferingTimerRef.current = null;
      }
      setBufferingState(false);
    };

    const scheduleBuffering = () => {
      if (videoEl.paused || videoEl.ended || bufferingTimerRef.current) return;
      bufferingTimerRef.current = window.setTimeout(() => {
        bufferingTimerRef.current = null;
        if (
          !videoEl.paused &&
          !videoEl.ended &&
          videoEl.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
        ) {
          setBufferingState(true);
        }
      }, 700);
    };

    const onError = () => {
      if (disposed) return;
      on.current.loading?.(false);
      clearBuffering();
      on.current.error?.();
    };

    async function attach() {
      cleanup();
      const type = getSourceType(url, sourceType);

      try {
        if (
          type === 'm3u8' &&
          !videoEl.canPlayType('application/vnd.apple.mpegurl')
        ) {
          const HlsModule = await import('hls.js');
          if (disposed) return;
          const Hls = HlsModule.default;
          if (Hls.isSupported()) {
            const CustomLoader = adFilterEnabled
              ? createAdFilteringHlsLoader(
                  Hls,
                  () => '',
                  () => customAdFilterCodeRef.current
                )
              : undefined;
            const hls = new Hls({
              enableWorker: true,
              lowLatencyMode: live,
              backBufferLength: live ? 10 : 30,
              maxBufferLength: live ? 18 : 45,
              ...(CustomLoader ? { loader: CustomLoader } : {}),
              fLoader: seiFixLoader(Hls),
            });
            // hls.js 重試完還是失敗時，<video> 不會有 error 事件，要自己通知
            hls.on(Hls.Events.ERROR, (_event, data) => {
              if (data.fatal) onError();
            });
            hls.loadSource(url);
            hls.attachMedia(videoEl);
            videoEl.hls = hls;
          } else {
            videoEl.src = url;
          }
        } else if (type === 'flv') {
          const flvModule = await import('flv.js');
          if (disposed) return;
          const flvjs = flvModule.default;
          if (flvjs.isSupported()) {
            const flv = flvjs.createPlayer({ type: 'flv', url, isLive: live });
            flv.on(flvjs.Events.ERROR, onError);
            flv.attachMediaElement(videoEl);
            flv.load();
            videoEl.flv = flv;
          } else {
            videoEl.src = url;
          }
        } else {
          videoEl.src = url;
        }

        videoEl.setAttribute('playsinline', 'true');
        videoEl.setAttribute('webkit-playsinline', 'true');
        videoEl.playbackRate = rateRef.current;
        playSafely();
      } catch (err) {
        console.error('[TVNativeVideo] attach failed:', err);
        onError();
      }
    }

    attach();

    let triedInitialSeek = false;
    const seekToInitialTime = () => {
      if (live || triedInitialSeek || !startTime || startTime <= 1) return;
      if ((videoEl.currentTime || 0) > 1) {
        triedInitialSeek = true;
        return;
      }
      const duration = videoEl.duration || 0;
      const safeTime =
        duration > 30
          ? Math.min(startTime, Math.max(0, duration - 8))
          : startTime;
      try {
        videoEl.currentTime = safeTime;
        triedInitialSeek = true;
      } catch {
        // ignore unsupported seek state
      }
    };
    const onLoaded = () => {
      seekToInitialTime();
      on.current.loading?.(false);
      clearBuffering();
    };
    const onPlay = () => {
      clearBuffering();
      on.current.playing?.(true);
    };
    const onPause = () => {
      clearBuffering();
      on.current.playing?.(false);
    };
    const onTimeUpdate = () => {
      clearBuffering();
      // 畫面還沒出來也會送時間（一載入就失敗的網址是 0 秒），別拿它蓋掉要接著播的時間
      if (videoEl.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      on.current.time?.(videoEl.currentTime || 0, videoEl.duration || 0);
    };

    const onVideoEnded = () => on.current.ended?.();

    videoEl.addEventListener('loadedmetadata', seekToInitialTime);
    videoEl.addEventListener('loadeddata', onLoaded);
    videoEl.addEventListener('canplay', onLoaded);
    videoEl.addEventListener('canplaythrough', onLoaded);
    videoEl.addEventListener('play', onPlay);
    videoEl.addEventListener('playing', onPlay);
    videoEl.addEventListener('pause', onPause);
    videoEl.addEventListener('waiting', scheduleBuffering);
    videoEl.addEventListener('stalled', scheduleBuffering);
    videoEl.addEventListener('seeking', scheduleBuffering);
    videoEl.addEventListener('seeked', clearBuffering);
    videoEl.addEventListener('error', onError);
    videoEl.addEventListener('timeupdate', onTimeUpdate);
    videoEl.addEventListener('ended', onVideoEnded);

    return () => {
      disposed = true;
      videoEl.removeEventListener('loadedmetadata', seekToInitialTime);
      videoEl.removeEventListener('loadeddata', onLoaded);
      videoEl.removeEventListener('canplay', onLoaded);
      videoEl.removeEventListener('canplaythrough', onLoaded);
      videoEl.removeEventListener('play', onPlay);
      videoEl.removeEventListener('playing', onPlay);
      videoEl.removeEventListener('pause', onPause);
      videoEl.removeEventListener('waiting', scheduleBuffering);
      videoEl.removeEventListener('stalled', scheduleBuffering);
      videoEl.removeEventListener('seeking', scheduleBuffering);
      videoEl.removeEventListener('seeked', clearBuffering);
      videoEl.removeEventListener('error', onError);
      videoEl.removeEventListener('timeupdate', onTimeUpdate);
      videoEl.removeEventListener('ended', onVideoEnded);
      clearBuffering();
      cleanup();
    };
    // 速度不放進來：換速度不用重新載入，不然會跳回開始播的地方
  }, [videoRef, url, live, startTime, adFilterEnabled, sourceType]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.playbackRate = playbackRate;
  }, [videoRef, playbackRate]);

  return (
    <video
      ref={videoRef}
      poster={poster}
      controls={false}
      playsInline
      preload='auto'
      onClick={({ currentTarget: video }) => {
        if (video.paused) video.play().catch(() => undefined);
        else video.pause();
      }}
      aria-label={title || '影片'}
    />
  );
}

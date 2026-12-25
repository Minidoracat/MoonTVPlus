import { useCallback, useEffect, useRef, useState } from 'react';

import { BookTtsVoice } from '@/lib/book.types';
import {
  buildBookTtsCacheKey,
  enforceBookTtsCacheLimit,
  getCachedBookTtsChunk,
  putCachedBookTtsChunk,
  touchCachedBookTtsChunk,
} from '@/lib/book-tts-cache.client';
import {
  getBookTtsProgress,
  saveBookTtsProgress,
} from '@/lib/book-tts-progress.client';
import { claimMediaFocus, onMediaFocusLost } from '@/lib/media-focus';

interface TtsChunk {
  index: number;
  text: string;
  start: number;
  end: number;
}

export interface TtsSettings {
  voice: string;
  rate: string;
  pitch: string;
  volume: string;
  autoPlayNext: boolean;
}

interface TtsVoicesCache {
  voices: BookTtsVoice[];
  defaults?: Partial<TtsSettings>;
  savedAt: number;
}

/** done 是唸到章尾了，empty 是這一章沒有字，error 是朗讀服務沒有回應 */
export type TtsStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'done'
  | 'empty'
  | 'error';

export interface BookTts {
  open: boolean;
  status: TtsStatus;
  voices: BookTtsVoice[];
  settings: TtsSettings;
  index: number;
  total: number;
  time: number;
  duration: number;
  play: () => Promise<void>;
  toggle: () => void;
  skip: (step: 1 | -1) => void;
  seek: (value: number) => void;
  /** 改聲音或速度會先停下來，按播放才用新的唸 */
  change: (patch: Partial<TtsSettings>) => void;
  close: () => void;
}

const TTS_SETTINGS_STORAGE_KEY = 'books_tts_settings';
const TTS_VOICES_STORAGE_KEY = 'books_tts_voices_cache';
const DEFAULT_TTS_SETTINGS: TtsSettings = {
  voice: '',
  rate: '+0%',
  pitch: '+0Hz',
  volume: '+0%',
  autoPlayNext: true,
};

function loadTtsSettings(): TtsSettings {
  try {
    const raw = localStorage.getItem(TTS_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_TTS_SETTINGS;
    return {
      ...DEFAULT_TTS_SETTINGS,
      ...(JSON.parse(raw) as Partial<TtsSettings>),
    };
  } catch {
    return DEFAULT_TTS_SETTINGS;
  }
}

function loadCachedTtsVoices(): TtsVoicesCache | null {
  try {
    const raw = localStorage.getItem(TTS_VOICES_STORAGE_KEY);
    if (!raw) return null;
    const cache = JSON.parse(raw) as Partial<TtsVoicesCache>;
    if (!Array.isArray(cache.voices) || cache.voices.length === 0) return null;
    return {
      voices: cache.voices,
      defaults: cache.defaults || {},
      savedAt: typeof cache.savedAt === 'number' ? cache.savedAt : 0,
    };
  } catch {
    return null;
  }
}

async function fetchTtsVoices(): Promise<Omit<TtsVoicesCache, 'savedAt'>> {
  const res = await fetch('/api/books/tts/voices');
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || '拿不到朗讀的聲音清單');
  const result = { voices: json.voices || [], defaults: json.defaults || {} };
  if (result.voices.length > 0) {
    localStorage.setItem(
      TTS_VOICES_STORAGE_KEY,
      JSON.stringify({ ...result, savedAt: Date.now() })
    );
  }
  return result;
}

function applyTtsDefaults(
  settings: TtsSettings,
  defaults?: Partial<TtsSettings>
): TtsSettings {
  return {
    ...settings,
    voice: settings.voice || defaults?.voice || '',
    rate: settings.rate || defaults?.rate || '+0%',
    pitch: settings.pitch || defaults?.pitch || '+0Hz',
    volume: settings.volume || defaults?.volume || '+0%',
  };
}

function sanitizeTtsText(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function chunkTtsText(text: string, maxChars: number): TtsChunk[] {
  const normalized = sanitizeTtsText(text);
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
  const chunks: TtsChunk[] = [];
  let buffer = '';
  let start = 0;
  let cursor = 0;

  const flush = () => {
    const value = buffer.trim();
    if (!value) return;
    chunks.push({
      index: chunks.length,
      text: value,
      start,
      end: start + value.length,
    });
    cursor = start + value.length;
    buffer = '';
    start = cursor;
  };

  const appendPiece = (piece: string) => {
    const trimmed = piece.trim();
    if (!trimmed) return;
    const next = buffer ? `${buffer}\n\n${trimmed}` : trimmed;
    if (next.length <= maxChars) {
      if (!buffer) start = cursor;
      buffer = next;
      cursor += trimmed.length;
      return;
    }

    if (buffer) flush();
    if (trimmed.length <= maxChars) {
      buffer = trimmed;
      start = cursor;
      cursor += trimmed.length;
      return;
    }

    const sentences = trimmed
      .split(/(?<=[。！？!?；;])/)
      .map((item) => item.trim())
      .filter(Boolean);
    let local = '';
    let localStart = cursor;
    for (const sentence of sentences) {
      const maybe = local ? `${local}${sentence}` : sentence;
      if (maybe.length <= maxChars) {
        if (!local) localStart = cursor;
        local = maybe;
        cursor += sentence.length;
      } else {
        if (local) {
          chunks.push({
            index: chunks.length,
            text: local,
            start: localStart,
            end: localStart + local.length,
          });
          local = '';
        }
        if (sentence.length <= maxChars) {
          local = sentence;
          localStart = cursor;
          cursor += sentence.length;
        } else {
          for (let i = 0; i < sentence.length; i += maxChars) {
            const part = sentence.slice(i, i + maxChars);
            chunks.push({
              index: chunks.length,
              text: part,
              start: cursor,
              end: cursor + part.length,
            });
            cursor += part.length;
          }
        }
      }
    }
    if (local) {
      chunks.push({
        index: chunks.length,
        text: local,
        start: localStart,
        end: localStart + local.length,
      });
    }
  };

  for (const paragraph of paragraphs) {
    appendPiece(paragraph);
  }
  flush();
  return chunks;
}

function decodeBase64Audio(base64: string, mimeType: string) {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/mpeg' });
}

/** 聽書：一章切成幾段，一段一段唸；唸到章尾或換章就停 */
export function useBookTts({
  sourceId,
  bookId,
  chapterHref,
  chapterTitle,
  getText,
}: {
  sourceId: string;
  bookId: string;
  chapterHref: string;
  chapterTitle: string;
  /** 這一章的字；還沒載好回傳 null */
  getText: () => string | null;
}): BookTts {
  const [open, setOpen] = useState(false);
  const [voices, setVoices] = useState<BookTtsVoice[]>([]);
  const [settings, setSettings] = useState(loadTtsSettings);
  const [status, setStatus] = useState<TtsStatus>('idle');
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const statusRef = useRef<TtsStatus>('idle');
  const settingsRef = useRef(settings);
  const voicesReadyRef = useRef(false);
  const chunksRef = useRef<TtsChunk[]>([]);
  const indexRef = useRef(0);
  const hrefRef = useRef('');
  const urlsRef = useRef<Record<string, string>>({});
  const prefetchedFromRef = useRef<number | null>(null);
  const resumeTimeRef = useRef(0);
  /** 每次要唸或停就加一：等語音回來時號碼不同，代表已經按了別的 */
  const turnRef = useRef(0);
  const latest = useRef({ chapterTitle, getText });
  latest.current = { chapterTitle, getText };

  const mark = useCallback((next: TtsStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const persist = useCallback(
    (chunkIndex: number, currentTimeSec: number) => {
      const chunk = chunksRef.current[chunkIndex];
      const { voice, rate, pitch, volume } = settingsRef.current;
      if (!chunk || !hrefRef.current || !voice) return;
      saveBookTtsProgress({
        sourceId,
        bookId,
        chapterHref: hrefRef.current,
        chapterTitle: latest.current.chapterTitle,
        chunkIndex,
        charOffset: chunk.start,
        currentTimeSec,
        voice,
        rate,
        pitch,
        volume,
        saveTime: Date.now(),
      });
    },
    [sourceId, bookId]
  );

  const halt = useCallback(() => {
    turnRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      if (statusRef.current === 'playing' || statusRef.current === 'paused') {
        persist(indexRef.current, audio.currentTime);
      }
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    Object.values(urlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current = {};
    prefetchedFromRef.current = null;
    chunksRef.current = [];
    hrefRef.current = '';
    indexRef.current = 0;
    setIndex(0);
    setTotal(0);
    setTime(0);
    setDuration(0);
    mark('idle');
  }, [mark, persist]);

  const loadVoices = useCallback(async () => {
    const result = loadCachedTtsVoices() || (await fetchTtsVoices());
    voicesReadyRef.current = true;
    setVoices(result.voices);
    settingsRef.current = applyTtsDefaults(
      settingsRef.current,
      result.defaults
    );
    setSettings(settingsRef.current);
  }, []);

  useEffect(() => {
    // 沒開朗讀服務時，等按了「聽書」才說
    loadVoices().catch(() => undefined);
  }, [loadVoices]);

  const loadAudio = useCallback(
    async (chunk: TtsChunk) => {
      const href = hrefRef.current;
      const { voice, rate, pitch, volume } = settingsRef.current;
      const { cacheKey, textHash } = await buildBookTtsCacheKey({
        sourceId,
        bookId,
        chapterHref: href,
        chunkIndex: chunk.index,
        text: chunk.text,
        voice,
        rate,
        pitch,
        volume,
      });
      if (urlsRef.current[cacheKey]) return urlsRef.current[cacheKey];

      const persisted = await getCachedBookTtsChunk(cacheKey).catch(() => null);
      if (persisted?.audioBlob) {
        const url = URL.createObjectURL(persisted.audioBlob);
        urlsRef.current[cacheKey] = url;
        void touchCachedBookTtsChunk(cacheKey).catch(() => undefined);
        return url;
      }

      const response = await fetch('/api/books/tts/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceId,
          bookId,
          chapterHref: href,
          text: chunk.text,
          voice,
          rate,
          pitch,
          volume,
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || '語音沒有產生出來');
      const blob = decodeBase64Audio(
        json.audioBase64 || '',
        json.mimeType || 'audio/mpeg'
      );
      const url = URL.createObjectURL(blob);
      urlsRef.current[cacheKey] = url;
      void putCachedBookTtsChunk({
        cacheKey,
        sourceId,
        bookId,
        chapterHref: href,
        chunkIndex: chunk.index,
        textHash,
        voice,
        rate,
        pitch,
        volume,
        textPreview: chunk.text.slice(0, 80),
        mimeType: json.mimeType || 'audio/mpeg',
        audioBlob: blob,
        size: blob.size,
        createdAt: Date.now(),
        lastAccessAt: Date.now(),
      })
        .then(() => enforceBookTtsCacheLimit())
        .catch(() => undefined);
      return url;
    },
    [sourceId, bookId]
  );

  const playChunk = useCallback(
    async (next: number) => {
      const chunk = chunksRef.current[next];
      const audio = audioRef.current;
      if (!chunk || !audio) return;
      turnRef.current += 1;
      const turn = turnRef.current;
      indexRef.current = next;
      setIndex(next);
      setTime(0);
      setDuration(0);
      mark('loading');
      audio.pause();
      claimMediaFocus('read');
      try {
        const url = await loadAudio(chunk);
        if (turn !== turnRef.current) return;
        const saved = getBookTtsProgress(sourceId, bookId);
        resumeTimeRef.current =
          saved?.chapterHref === hrefRef.current &&
          saved.chunkIndex === next &&
          saved.voice === settingsRef.current.voice &&
          saved.rate === settingsRef.current.rate
            ? saved.currentTimeSec || 0
            : 0;
        audio.src = url;
        await audio.play();
        if (turn !== turnRef.current) return;
        mark('playing');
        persist(next, audio.currentTime);
      } catch (error) {
        if (turn !== turnRef.current) return;
        // 語音等太久，有的瀏覽器就不讓它自己出聲：停在這一段，再按一次播放就唸
        mark((error as Error).name === 'NotAllowedError' ? 'paused' : 'error');
      }
    },
    [loadAudio, mark, persist, sourceId, bookId]
  );

  const begin = useCallback(async () => {
    const text = latest.current.getText();
    if (text === null || !chapterHref) {
      mark('idle');
      return;
    }
    hrefRef.current = chapterHref;
    const chunks = chunkTtsText(text, 1200);
    if (chunks.length === 0) {
      mark('empty');
      return;
    }
    chunksRef.current = chunks;
    setTotal(chunks.length);
    const saved = getBookTtsProgress(sourceId, bookId);
    await playChunk(
      saved?.chapterHref === chapterHref
        ? Math.min(saved.chunkIndex, chunks.length - 1)
        : 0
    );
  }, [chapterHref, mark, playChunk, sourceId, bookId]);

  const play = useCallback(async () => {
    setOpen(true);
    const audio = audioRef.current;
    if (statusRef.current === 'paused' && audio) {
      claimMediaFocus('read');
      try {
        await audio.play();
        mark('playing');
      } catch {
        mark('error');
      }
      return;
    }
    if (!voicesReadyRef.current) {
      turnRef.current += 1;
      const turn = turnRef.current;
      mark('loading');
      try {
        await loadVoices();
      } catch {
        if (turn === turnRef.current) mark('error');
        return;
      }
      if (turn !== turnRef.current) return;
    }
    if (chunksRef.current.length > 0) await playChunk(indexRef.current);
    else await begin();
  }, [begin, loadVoices, mark, playChunk]);

  const pause = useCallback(() => {
    if (statusRef.current === 'loading') {
      turnRef.current += 1;
      audioRef.current?.pause();
      mark('idle');
    } else if (statusRef.current === 'playing' && audioRef.current) {
      audioRef.current.pause();
      mark('paused');
      persist(indexRef.current, audioRef.current.currentTime);
    }
  }, [mark, persist]);

  useEffect(() => onMediaFocusLost('read', pause), [pause]);

  useEffect(() => {
    if (chapterHref && chapterHref !== hrefRef.current) halt();
  }, [chapterHref, halt]);

  useEffect(() => {
    const audio = new Audio();
    audioRef.current = audio;
    const handlers = {
      ended: () => {
        const next = indexRef.current + 1;
        if (next < chunksRef.current.length) {
          void playChunk(next);
          return;
        }
        // 整章唸完：下次按播放從頭唸，不是從最後一秒接
        persist(0, 0);
        indexRef.current = 0;
        setIndex(0);
        mark('done');
      },
      pause: () => {
        if (!audio.ended && statusRef.current === 'playing') mark('paused');
      },
      timeupdate: () => {
        setTime(audio.currentTime || 0);
        setDuration(audio.duration || 0);
        const now = indexRef.current;
        const next = chunksRef.current[now + 1];
        if (
          next &&
          settingsRef.current.autoPlayNext &&
          prefetchedFromRef.current !== now &&
          audio.currentTime / audio.duration >= 0.6
        ) {
          prefetchedFromRef.current = now;
          void loadAudio(next).catch(() => undefined);
        }
      },
      loadedmetadata: () => {
        if (resumeTimeRef.current > 0 && audio.duration > 0) {
          audio.currentTime = Math.min(
            resumeTimeRef.current,
            Math.max(0, audio.duration - 0.25)
          );
        }
        resumeTimeRef.current = 0;
        setDuration(audio.duration || 0);
      },
    };
    const entries = Object.entries(handlers);
    entries.forEach(([name, handler]) => audio.addEventListener(name, handler));
    return () => {
      entries.forEach(([name, handler]) =>
        audio.removeEventListener(name, handler)
      );
      halt();
    };
  }, [halt, loadAudio, mark, persist, playChunk]);

  return {
    open,
    status,
    voices,
    settings,
    index,
    total,
    time,
    duration,
    play,
    toggle: () => {
      if (status === 'playing' || status === 'loading') pause();
      else void play();
    },
    skip: (step) => void playChunk(indexRef.current + step),
    seek: (value) => {
      if (audioRef.current) audioRef.current.currentTime = value;
      setTime(value);
    },
    change: (patch) => {
      halt();
      settingsRef.current = { ...settingsRef.current, ...patch };
      setSettings(settingsRef.current);
      localStorage.setItem(
        TTS_SETTINGS_STORAGE_KEY,
        JSON.stringify(settingsRef.current)
      );
    },
    close: () => {
      halt();
      setOpen(false);
    },
  };
}

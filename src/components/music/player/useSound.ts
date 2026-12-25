'use client';

import { type RefObject, useEffect, useRef, useState } from 'react';

import { toast } from '@/components/ui';

export const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

/** value 是存在瀏覽器裡的名稱，改了大家存好的設定就對不上 */
export const EQ_PRESETS = [
  { value: 'Flat', label: '原音', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { value: '流行', label: '流行', gains: [4, 3, -1, -2, 1, 2, 3, 2, 4, 3] },
  { value: '摇滚', label: '搖滾', gains: [5, 4, 2, 1, -1, -2, 2, 3, 4, 5] },
  { value: '古典', label: '古典', gains: [4, 3, 1, 1, 0, 1, -1, -2, -3, -4] },
  { value: '人声', label: '人聲', gains: [-3, -2, -1, 1, 3, 4, 3, 2, -1, -2] },
  { value: '电子', label: '電子', gains: [5, 4, 1, -2, -2, 0, 3, 4, 4, 3] },
  { value: '重低音', label: '重低音', gains: [7, 6, 4, 3, 1, 0, 0, 0, 0, 0] },
];
/** 自己拉過任何一段，就不算上面任何一種 */
export const EQ_CUSTOM = '自定义';

/** main 是原始音量、send 是環境音，選了就照這個比例設好 */
export const ROOMS = [
  {
    value: 'living',
    label: '浴室',
    file: 'living-bedroom-leveled.wav',
    main: 1.6,
    send: 2.1,
  },
  {
    value: 'spreader',
    label: '房間',
    file: 'spreader50-65ms.wav',
    main: 1,
    send: 2.5,
  },
  {
    value: 'dining',
    label: '餐廳',
    file: 'dining-living-true-stereo.wav',
    main: 0.6,
    send: 1.8,
  },
  {
    value: 'cinema',
    label: '電影院',
    file: 'cinema-diningroom.wav',
    main: 0.6,
    send: 2.3,
  },
  {
    value: 'hall',
    label: '大廳',
    file: 'bright-hall.wav',
    main: 0.8,
    send: 2.4,
  },
  {
    value: 'church',
    label: '教堂',
    file: 's2_r4_bd.wav',
    main: 1.8,
    send: 0.9,
  },
  {
    value: 'telephone',
    label: '電話',
    file: 'filter-telephone.wav',
    main: 0,
    send: 3,
  },
  {
    value: 'stereo',
    label: '左右拉開',
    file: 'cardiod-35-10-spread.wav',
    main: 1.8,
    send: 0.6,
  },
  {
    value: 'matrix1',
    label: '四周圍繞',
    file: 'matrix-reverb1.wav',
    main: 1.5,
    send: 0.9,
  },
  {
    value: 'matrix2',
    label: '四周圍繞，重一點',
    file: 'matrix-reverb2.wav',
    main: 1.3,
    send: 1,
  },
  {
    value: 'magnetic',
    label: '淡淡的回音',
    file: 'tim-omni-35-10-magnetic.wav',
    main: 1,
    send: 0.2,
  },
  {
    value: 'spring',
    label: '彈簧回音',
    file: 'feedback-spring.wav',
    main: 1.8,
    send: 0.8,
  },
];

export interface Sound {
  eq: boolean;
  gains: number[];
  preset: string;
  /** 加強人聲和細節 */
  loud: boolean;
  reverb: boolean;
  room: string;
  main: number;
  mix: number;
  pitch: number;
  surround: boolean;
  speed: number;
  distance: number;
}

const DEFAULT: Sound = {
  eq: false,
  gains: EQ_PRESETS[0].gains,
  preset: 'Flat',
  loud: false,
  reverb: false,
  room: 'none',
  main: 100,
  mix: 12,
  pitch: 1,
  surround: false,
  speed: 25,
  distance: 5,
};

const KEYS: Record<keyof Sound, string> = {
  eq: 'musicEqEnabled',
  gains: 'musicEqGains',
  preset: 'musicEqPreset',
  loud: 'musicLoudnessEnabled',
  reverb: 'musicReverbEnabled',
  room: 'musicReverbPreset',
  main: 'musicReverbMainGain',
  mix: 'musicReverbMix',
  pitch: 'musicPitchRate',
  surround: 'musicSurroundEnabled',
  speed: 'musicSurroundSpeed',
  distance: 'musicSurroundDistance',
};

const readSound = (): Sound => {
  const flag = (key: keyof Sound) => localStorage.getItem(KEYS[key]) === '1';
  const number = (
    key: 'main' | 'mix' | 'pitch' | 'speed' | 'distance',
    min: number,
    max: number
  ) => {
    const saved = parseFloat(localStorage.getItem(KEYS[key]) ?? '');
    return Number.isFinite(saved)
      ? Math.min(max, Math.max(min, saved))
      : DEFAULT[key];
  };
  try {
    const gains = JSON.parse(localStorage.getItem(KEYS.gains) || 'null');
    const saved = localStorage.getItem(KEYS.room);
    // 「立體聲」和「心形擴散」聽起來一樣，合成一個了
    const room = saved === 'cardiod' ? 'stereo' : saved ?? 'none';
    return {
      eq: flag('eq'),
      gains:
        Array.isArray(gains) && gains.length === BANDS.length
          ? gains.map((gain) => Math.min(12, Math.max(-12, Number(gain) || 0)))
          : DEFAULT.gains,
      preset: localStorage.getItem(KEYS.preset) || DEFAULT.preset,
      loud: flag('loud'),
      reverb: flag('reverb') && ROOMS.some(({ value }) => value === room),
      room,
      main: number('main', 0, 150),
      mix: number('mix', 0, 100),
      pitch: number('pitch', 0.5, 1.5),
      surround: flag('surround'),
      speed: number('speed', 5, 60),
      distance: number('distance', 1, 10),
    };
  } catch {
    return DEFAULT;
  }
};

const saveSound = (sound: Sound) => {
  try {
    for (const [key, name] of Object.entries(KEYS)) {
      const value = sound[key as keyof Sound];
      const plain = typeof value === 'boolean' ? Number(value) : value;
      localStorage.setItem(
        name,
        typeof plain === 'string' ? plain : JSON.stringify(plain)
      );
    }
  } catch {
    // 存不進去就只在這次生效
  }
};

interface Graph {
  context: AudioContext;
  bands: BiquadFilterNode[];
  dry: GainNode;
  wet: GainNode;
  echo: ConvolverNode;
  squeeze: DynamicsCompressorNode;
  lift: GainNode;
  panner: PannerNode;
  analyser: AnalyserNode;
}

const buildGraph = (audio: HTMLAudioElement): Graph => {
  const context = new AudioContext();
  const bands = BANDS.map((frequency) => {
    const band = context.createBiquadFilter();
    band.type = 'peaking';
    band.frequency.value = frequency;
    band.Q.value = 1.4;
    return band;
  });
  const dry = context.createGain();
  const wet = context.createGain();
  const echo = context.createConvolver();
  const squeeze = context.createDynamicsCompressor();
  squeeze.attack.value = 0.003;
  squeeze.release.value = 0.25;
  const lift = context.createGain();
  const panner = context.createPanner();
  panner.distanceModel = 'inverse';
  panner.refDistance = 1;
  panner.maxDistance = 20;
  panner.rolloffFactor = 0.5;
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.8;

  const last = bands.reduce<AudioNode>(
    (from, to) => from.connect(to),
    context.createMediaElementSource(audio)
  );
  last.connect(dry).connect(squeeze);
  last.connect(echo).connect(wet).connect(squeeze);
  squeeze
    .connect(lift)
    .connect(panner)
    .connect(analyser)
    .connect(context.destination);
  return { context, bands, dry, wet, echo, squeeze, lift, panner, analyser };
};

export interface SoundControl {
  sound: Sound;
  change: (patch: Partial<Sound>) => void;
  reset: () => void;
  /** 音譜圖從這裡讀；音訊線路還沒接上就沒有 */
  analyser?: AnalyserNode;
  /** 播放前叫醒：瀏覽器沒有人按過之前會讓它睡著，來電之後也會 */
  wake: () => void;
}

/** 音效設定，和把設定套到聲音上。usable 是 false 時（直接連音源）只剩原本的聲音 */
export function useSound(
  audioRef: RefObject<HTMLAudioElement>,
  spectrum: boolean,
  usable: boolean
): SoundControl {
  const [sound, setSound] = useState(readSound);
  const [graph, setGraph] = useState<Graph | null>(null);

  const change = (patch: Partial<Sound>) => {
    const next = { ...sound, ...patch };
    setSound(next);
    saveSound(next);
  };
  // 環境音檔要等一下才回來，那時設定可能又改過了，要改的是最新的
  const latest = useRef(change);
  latest.current = change;

  // 都沒開就讓瀏覽器自己播：手機切到背景、鎖住螢幕時最不會斷。接上去就拆不掉了
  const needed =
    usable &&
    (spectrum || sound.eq || sound.loud || sound.reverb || sound.surround);
  useEffect(() => {
    if (!needed || graph || !audioRef.current) return;
    try {
      const built = buildGraph(audioRef.current);
      void built.context.resume();
      setGraph(built);
    } catch (error) {
      console.warn('這個瀏覽器不能用音效', error);
    }
  }, [audioRef, graph, needed]);
  useEffect(() => () => void graph?.context.close(), [graph]);

  useEffect(() => {
    if (!graph) return;
    graph.bands.forEach((band, index) => {
      band.gain.value = sound.eq ? sound.gains[index] : 0;
    });
    graph.squeeze.threshold.value = sound.loud ? -24 : 0;
    graph.squeeze.knee.value = sound.loud ? 12 : 0;
    graph.squeeze.ratio.value = sound.loud ? 2 : 1;
    graph.lift.gain.value = sound.loud ? 1.04 : 1;
    graph.dry.gain.value = sound.reverb ? sound.main / 100 : 1;
    graph.wet.gain.value = sound.reverb ? sound.mix / 100 : 0;
  }, [graph, sound]);

  const file = ROOMS.find(({ value }) => value === sound.room)?.file;
  useEffect(() => {
    if (!graph) return undefined;
    if (!sound.reverb || !file) {
      // 留著的話，沒開也會一直算
      graph.echo.buffer = null;
      return undefined;
    }
    let stale = false;
    fetch(`/music/effects/${file}`)
      .then((response) => response.arrayBuffer())
      .then((data) => graph.context.decodeAudioData(data))
      .then((buffer) => {
        if (!stale) graph.echo.buffer = buffer;
      })
      .catch((error) => {
        if (stale) return;
        console.warn('環境音讀不到', error);
        // 「電話」把原本的聲音關到 0，不關掉環境音就什麼都聽不到
        latest.current({ reverb: false });
        toast('環境音載入失敗，先關掉了。再打開會重試', { bad: true });
      });
    return () => {
      stale = true;
    };
  }, [file, graph, sound.reverb]);

  const { surround, speed, distance } = sound;
  useEffect(() => {
    if (!graph || !surround) return undefined;
    const { panner } = graph;
    let angle = 0;
    const turn = () => {
      angle = (angle + 36 / speed) % 360;
      const radians = (angle * Math.PI) / 180;
      panner.positionX.value = Math.sin(radians) * distance;
      panner.positionZ.value = Math.cos(radians) * distance;
    };
    // HRTF 就算聲音在正中間也會改到音色，沒開環繞時不用
    panner.panningModel = 'HRTF';
    turn();
    const timer = window.setInterval(turn, 100);
    return () => {
      window.clearInterval(timer);
      panner.panningModel = 'equalpower';
      panner.positionX.value = 0;
      panner.positionZ.value = 0;
    };
  }, [distance, graph, speed, surround]);

  const pitch = usable ? sound.pitch : 1;
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.preservesPitch = false;
    // 換歌時瀏覽器會把速度重設成 defaultPlaybackRate
    audio.defaultPlaybackRate = pitch;
    audio.playbackRate = pitch;
  }, [audioRef, pitch]);

  return {
    sound,
    change,
    reset: () => change(DEFAULT),
    analyser: graph?.analyser,
    wake: () => void graph?.context.resume(),
  };
}

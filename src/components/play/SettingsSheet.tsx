import type Artplayer from 'artplayer';
import clsx from 'clsx';
import { FileUp, RotateCcw } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  Btn,
  Chip,
  Field,
  Fold,
  List,
  Sel,
  Sheet,
  Sw,
  Tabs,
} from '@/components/ui';

import { usePlayer } from './PlayerBar';

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
const SUBTITLE_SIZES = [
  { value: '1em', label: '小' },
  { value: '2em', label: '中' },
  { value: '3em', label: '大' },
  { value: '4em', label: '超大' },
];
const FLIPS: { value: Artplayer['flip']; label: string }[] = [
  { value: 'normal', label: '正常' },
  { value: 'horizontal', label: '左右相反' },
  { value: 'vertical', label: '上下相反' },
];
const SHARPEN = [
  { value: 'ModeA', label: '快速' },
  { value: 'ModeB', label: '平衡' },
  { value: 'ModeC', label: '品質' },
  { value: 'ModeAA', label: '增強快速' },
  { value: 'ModeBB', label: '增強平衡' },
  { value: 'ModeCA', label: '最高品質' },
];
const SCALES = ['1.5', '2', '3', '4'].map((value) => ({
  value,
  label: `${value} 倍`,
}));

/** 打字時先不存：離開這一格、按 Enter 或關掉面板才算數 */
function Seconds({
  value,
  min,
  onSave,
  ...field
}: {
  label: string;
  hint?: string;
  right?: ReactNode;
  value: number;
  min: 0 | 1;
  onSave: (seconds: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = useRef(() => undefined as void);
  save.current = () => {
    if (draft === null) return;
    const seconds = Math.floor(Number(draft));
    if (draft.trim() && seconds >= min && seconds !== value) onSave(seconds);
  };
  useEffect(() => () => save.current(), []);
  const done = () => {
    save.current();
    setDraft(null);
  };
  return (
    <Field
      {...field}
      type='number'
      inputMode='numeric'
      min={min}
      step={1}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={done}
      onKeyDown={(event) => {
        if (event.key === 'Enter') done();
      }}
    />
  );
}

export interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  art: Artplayer;
  /** 跟著房主看的人不能改倍速 */
  guest: boolean;
  onRate: (rate: number) => void;
  subtitles: { label: string; on: boolean; onPick: () => void }[];
  onAddSubtitle: () => void;
  skip: { enable: boolean; intro_time: number; outro_time: number };
  onSkip: (skip: SettingsSheetProps['skip']) => void;
  seekSeconds: number;
  onSeekSeconds: (seconds: number) => void;
  jumpSeconds: number;
  onJumpSeconds: (seconds: number) => void;
  qualities: { name: string; url: string }[];
  /** 換清晰度，回傳有沒有換成功 */
  onQuality: (url: string) => Promise<boolean>;
  sharpen: {
    /** 這台裝置跑不跑得動 */
    supported: boolean;
    on: boolean;
    mode: string;
    scale: number;
    onChange: (on: boolean) => void;
    onMode: (mode: string) => void;
    onScale: (scale: number) => void;
  };
}

export function Rates({
  value,
  disabled,
  onRate,
}: {
  value: number;
  disabled?: boolean;
  onRate: (rate: number) => void;
}) {
  return (
    <div
      className='ui-pa-g ui-pa-spd'
      role='group'
      aria-label='倍速'
      style={{ '--c': 4, '--s': 4 } as CSSProperties}
    >
      {RATES.map((rate) => (
        <button
          key={rate}
          type='button'
          className={clsx('ui-num', rate === value && 'ui-on')}
          aria-pressed={rate === value}
          disabled={disabled}
          onClick={() => onRate(rate)}
        >
          {rate} 倍
        </button>
      ))}
    </div>
  );
}

function Body({
  art,
  guest,
  onRate,
  subtitles,
  onAddSubtitle,
  skip,
  onSkip,
  seekSeconds,
  onSeekSeconds,
  jumpSeconds,
  onJumpSeconds,
  qualities,
  onQuality,
  sharpen,
}: Omit<SettingsSheetProps, 'open' | 'onClose'>) {
  usePlayer(art);
  const [size, setSize] = useState(
    () => localStorage.getItem('subtitleSize') || '2em'
  );
  const [quality, setQuality] = useState(
    () =>
      (qualities.find(({ url }) => art.option.url === url) ?? qualities[0])?.url
  );
  const now = Math.floor(art.currentTime);
  const left = Math.floor(art.duration - art.currentTime);

  return (
    <>
      <div className='ui-pa-c2'>
        <div>
          <h3 className='ui-lt'>倍速</h3>
          <Rates value={art.playbackRate} disabled={guest} onRate={onRate} />
          {guest && (
            <p className='ui-dim ui-pa-t'>一起看的時候，倍速由房主決定。</p>
          )}
        </div>
        <div>
          <h3 className='ui-lt'>字幕</h3>
          <div className='ui-stack'>
            <div className='ui-row'>
              {subtitles.map(({ label, on, onPick }, index) => (
                <Chip key={index} on={on} onClick={onPick}>
                  {label}
                </Chip>
              ))}
              <Chip icon={FileUp} onClick={onAddSubtitle}>
                加入字幕檔
              </Chip>
            </div>
            <p className='ui-fd-l ui-pa-sz'>字幕大小</p>
            <Tabs
              seg
              label='字幕大小'
              items={SUBTITLE_SIZES}
              value={size}
              onChange={(next) => {
                setSize(next);
                localStorage.setItem('subtitleSize', next);
                art.subtitle.style({ fontSize: next });
              }}
            />
          </div>
        </div>
      </div>
      <div className='ui-pa-mo'>
        <Fold
          title='更多播放設定'
          sub='跳過片頭片尾、快轉秒數、畫面方向、畫質加強'
        >
          <div className='ui-pa-c2'>
            <div>
              <List title='跳過片頭片尾'>
                <Sw
                  name='自動跳過'
                  sub='只對這部片有效'
                  checked={skip.enable}
                  onChange={(enable) => onSkip({ ...skip, enable })}
                />
              </List>
              <div className='ui-stack ui-pa-t'>
                <Seconds
                  label='片頭有幾秒'
                  min={0}
                  value={skip.intro_time}
                  onSave={(seconds) => onSkip({ ...skip, intro_time: seconds })}
                  right={
                    <Btn
                      kind='q'
                      className='ui-pa-fb'
                      disabled={now <= 0}
                      onClick={() => onSkip({ ...skip, intro_time: now })}
                    >
                      用現在時間
                    </Btn>
                  }
                />
                <Seconds
                  label='片尾有幾秒'
                  min={0}
                  value={Math.abs(skip.outro_time)}
                  onSave={(seconds) =>
                    onSkip({ ...skip, outro_time: seconds ? -seconds : 0 })
                  }
                  right={
                    <Btn
                      kind='q'
                      className='ui-pa-fb'
                      disabled={now <= 0 || !(left > 0)}
                      onClick={() => onSkip({ ...skip, outro_time: -left })}
                    >
                      用現在時間
                    </Btn>
                  }
                />
              </div>
              <Btn
                kind='q'
                icon={RotateCcw}
                disabled={!skip.enable && !skip.intro_time && !skip.outro_time}
                onClick={() =>
                  onSkip({ enable: false, intro_time: 0, outro_time: 0 })
                }
              >
                清掉跳過時間
              </Btn>
              <h3 className='ui-lt'>快轉一次跳幾秒</h3>
              <div className='ui-pa-two'>
                <Seconds
                  label='一般快轉'
                  hint='左右鍵、點兩側按鈕'
                  min={1}
                  value={seekSeconds}
                  onSave={onSeekSeconds}
                />
                <Seconds
                  label='大步快轉'
                  hint={`P 鍵、「跳 ${jumpSeconds} 秒」按鈕`}
                  min={1}
                  value={jumpSeconds}
                  onSave={onJumpSeconds}
                />
              </div>
            </div>
            <div>
              <h3 className='ui-lt'>畫面方向</h3>
              <Tabs
                seg
                label='畫面方向'
                items={FLIPS}
                value={art.flip}
                onChange={(flip) => {
                  art.flip = flip;
                }}
              />
              <h3 className='ui-lt'>清晰度</h3>
              {quality && (
                <Tabs
                  seg
                  label='清晰度'
                  items={qualities.map(({ name, url }) => ({
                    value: url,
                    label: name,
                  }))}
                  value={quality}
                  onChange={async (url) => {
                    setQuality(url);
                    if (!(await onQuality(url))) setQuality(art.option.url);
                  }}
                />
              )}
              <p className='ui-dim ui-pa-t'>
                小雅、OpenList 的影片才能在這裡選，其他的到「換來源」挑。
              </p>
              <List title='畫質加強'>
                <Sw
                  name='讓動漫畫面更清楚'
                  sub='比較耗電；裝置太舊時會變灰不能開'
                  checked={sharpen.on}
                  disabled={!sharpen.supported}
                  onChange={sharpen.onChange}
                />
              </List>
              {sharpen.supported && (
                <div className='ui-stack ui-pa-t'>
                  <Sel
                    label='加強方式'
                    value={sharpen.mode}
                    options={SHARPEN}
                    onChange={sharpen.onMode}
                  />
                  <Tabs
                    seg
                    label='放大倍數'
                    items={SCALES}
                    value={String(sharpen.scale)}
                    onChange={(scale) => sharpen.onScale(Number(scale))}
                  />
                </div>
              )}
            </div>
          </div>
        </Fold>
      </div>
    </>
  );
}

export default function SettingsSheet({
  open,
  onClose,
  ...body
}: SettingsSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='播放設定'
      sub='改了馬上生效'
      wide
    >
      <Body {...body} />
    </Sheet>
  );
}

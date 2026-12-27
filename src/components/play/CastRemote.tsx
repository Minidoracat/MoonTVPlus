import clsx from 'clsx';
import {
  type LucideIcon,
  FastForward,
  Pause,
  Play,
  Rewind,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';

import { type Casting, type CastRemote as Tv, castAt } from '@/hooks/useCastTV';

import { clock } from '@/components/play/clock';
import { Rates } from '@/components/play/SettingsSheet';
import { Btn, List, Note, Opts, Range, Sheet, Sw } from '@/components/ui';

/** 手離開進度條、停下來不再按快轉多久才送：每跳一次電視都要重新讀取 */
const SETTLE_MS = 400;
const STEP = 10;

function Key({
  icon: Icon,
  label,
  big,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  big?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type='button'
      className={clsx(big && 'ui-big')}
      aria-label={label}
      title={label}
      disabled={disabled || !onClick}
      onClick={onClick}
    >
      <Icon className='ui-ic' aria-hidden />
    </button>
  );
}

/** 投到電視時蓋在播放器那一格的遙控 */
export default function CastRemote({
  tv: { order, stop, busy },
  casting,
  finished,
  moving,
  problem,
  onRetry,
  onPrev,
  onNext,
  onHere,
}: {
  tv: Tv;
  casting: Casting;
  /** 播到最後才停的 */
  finished: boolean;
  /** 頁面上已經換集或換來源，電視還沒換過去 */
  moving: boolean;
  /** 沒換過去的原因 */
  problem: string;
  onRetry: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  /** 回來在這裡看 */
  onHere: () => void;
}) {
  const { name, online, phase, why } = casting;
  const now = casting.now;
  const [open, setOpen] = useState(false);
  /** 拖到一半、連按快轉時要去的地方 */
  const [aim, setAim] = useState<number | null>(null);
  const [, tick] = useState(0);
  const running = phase === 'on' && now?.status === 'playing';

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (aim === null) return undefined;
    const timer = window.setTimeout(() => {
      order({ at: aim });
      setAim(null);
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只看有沒有再動；換了一部就不算了
  }, [aim]);
  // 電視自己接到下一集時 id 不變
  useEffect(() => setAim(null), [casting.id, now?.index]);

  if (phase === 'over') {
    const stopped = now ? `電視停在 ${clock(now.at)}` : '電視沒有在播';
    return (
      <div className='ui ui-pl ui-pa-m' role='status'>
        <h2>{finished ? '電視播完了' : stopped}</h2>
        {(problem || why) && <p>{problem || why}</p>}
        <div className='ui-acts'>
          {finished && onNext && (
            <Btn kind='p' icon={SkipForward} busy={busy} onClick={onNext}>
              在電視播下一集
            </Btn>
          )}
          <Btn
            kind={finished && onNext ? undefined : 'p'}
            icon={Play}
            disabled={busy}
            onClick={onHere}
          >
            {finished ? '在這裡看' : '在這裡接著看'}
          </Btn>
          <Btn busy={busy} onClick={onRetry}>
            {finished ? '在電視重看' : '再投到電視'}
          </Btn>
        </div>
      </div>
    );
  }

  const duration = now?.duration ?? 0;
  const at = aim ?? castAt(casting);
  const stuck = !online || moving;
  const canSeek = !stuck && duration > 0 && now?.status !== 'error';
  const jump = (by: number) =>
    setAim(Math.min(Math.max(at + by, 0), Math.max(duration - 1, 0)));
  const paused = now?.status === 'paused' || now?.status === 'error';
  const text = !online
    ? `連不上「${name}」，等它回來`
    : problem
    ? '電視還沒換過去'
    : moving
    ? '正在幫電視換過去'
    : now?.status === 'error'
    ? `「${name}」播不出來`
    : now?.status === 'paused'
    ? `「${name}」暫停中`
    : now?.status === 'buffering'
    ? `「${name}」正在讀取`
    : `正在「${name}」上播`;
  const reason =
    problem ||
    (now?.status === 'error' &&
      !moving &&
      `按播放再試一次，或換一個來源。（${now.error}）`);
  const qualities = now?.qualities ?? [];

  return (
    <div className='ui ui-pl ui-pa-m ui-pa-tv'>
      <h2 role='status'>{text}</h2>
      {reason && <p>{reason}</p>}
      <div className='ui-pa-tv-s ui-num'>
        <span>{clock(at)}</span>
        <span className='ui-rg'>
          <input
            type='range'
            aria-label='播放進度'
            aria-valuetext={`${clock(at)}，共 ${clock(duration)}`}
            min={0}
            max={Math.max(Math.floor(duration), 1)}
            value={duration ? Math.floor(at) : 0}
            disabled={!canSeek}
            style={
              {
                '--p': `${duration ? (at / duration) * 100 : 0}%`,
              } as CSSProperties
            }
            onChange={(event) => setAim(Number(event.target.value))}
          />
        </span>
        <span>{duration ? clock(duration) : '--:--'}</span>
      </div>
      <div className='ui-pa-tv-b' role='group' aria-label='電視遙控'>
        {(onPrev || onNext) && (
          <Key
            icon={SkipBack}
            label='上一集'
            disabled={busy || !online}
            onClick={onPrev}
          />
        )}
        <Key
          icon={Rewind}
          label={`倒退 ${STEP} 秒`}
          disabled={!canSeek}
          onClick={() => jump(-STEP)}
        />
        <Key
          icon={paused ? Play : Pause}
          label={
            now?.status === 'error' ? '重新載入' : paused ? '播放' : '暫停'
          }
          big
          disabled={stuck}
          onClick={() => order({ paused: !paused })}
        />
        <Key
          icon={FastForward}
          label={`快轉 ${STEP} 秒`}
          disabled={!canSeek}
          onClick={() => jump(STEP)}
        />
        {(onPrev || onNext) && (
          <Key
            icon={SkipForward}
            label='下一集'
            disabled={busy || !online}
            onClick={onNext}
          />
        )}
      </div>
      <div className='ui-acts'>
        {problem ? (
          <Btn kind='p' sm busy={busy} onClick={onRetry}>
            再試一次
          </Btn>
        ) : (
          <Btn sm disabled={stuck} onClick={() => setOpen(true)}>
            電視設定
          </Btn>
        )}
        <Btn sm onClick={stop}>
          停止投放
        </Btn>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title='電視設定'>
        {now && (
          <div className='ui-stack'>
            {now.next !== undefined && (
              <List>
                <Sw
                  name='自動播下一集'
                  sub='這台電視會記住'
                  checked={now.next}
                  disabled={!online}
                  onChange={(next) => order({ next })}
                />
              </List>
            )}
            <div>
              <h3 className='ui-lt'>
                {now.label ? `畫質（現在 ${now.label}）` : '畫質'}
              </h3>
              {qualities.length > 1 ? (
                <Opts
                  label='電視的畫質'
                  value={String(now.quality)}
                  options={[
                    { value: '0', label: '自動', sub: '跟著網路快慢換' },
                    { value: '-1', label: '最高' },
                    ...qualities.map(({ height, label }) => ({
                      value: String(height),
                      label,
                    })),
                  ]}
                  onChange={(value) => order({ quality: Number(value) })}
                />
              ) : (
                <Note title='這個來源只有一種畫質'>
                  想換畫質，換一個來源，電視會從現在的地方接著播。
                </Note>
              )}
            </div>
            <div>
              <h3 className='ui-lt'>倍速</h3>
              <Rates
                value={now.speed}
                disabled={!online}
                onRate={(speed) => order({ speed })}
              />
            </div>
            <Range
              label='MoonTV 的音量'
              value={Math.round(now.volume * 100)}
              min={0}
              max={100}
              step={5}
              show={`${Math.round(now.volume * 100)}%`}
              hint='只能調小這個 App 的聲音。要更大聲，用電視的遙控器。'
              disabled={!online}
              onChange={(value) => order({ volume: value / 100 })}
            />
          </div>
        )}
      </Sheet>
    </div>
  );
}

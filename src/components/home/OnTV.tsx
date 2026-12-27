'use client';

import { Pause, Play, Square, Tv } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

import type { CastOrder } from '@/lib/tv-cast';
import { askTV, castAt, OFFLINE } from '@/hooks/useCastTV';
import type { PlayingTV } from '@/hooks/useOnTV';

import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import { clock } from '@/components/play/clock';
import { Bar, Btn, toast } from '@/components/ui';

const TVPanel = dynamic(() => import('@/components/home/TVPanel'));

const STATUS = {
  playing: '正在播',
  buffering: '正在讀取',
  paused: '暫停中',
  error: '播不出來',
};

/** 首頁最上面：這台電視正在播什麼，不用先點進那部片就能暫停、停止、開遙控 */
export default function OnTV({
  tv,
  look,
}: {
  tv: PlayingTV;
  /** 馬上再問一次電視的狀態 */
  look: () => Promise<void>;
}) {
  const { id, name, owner, online, now, nowAt } = tv;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'paused' | 'stop' | ''>('');
  const [, tick] = useState(0);
  const running = online && now.status === 'playing';
  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const order = async (key: 'paused' | 'stop', set: CastOrder) => {
    setBusy(key);
    const reply = await askTV('PATCH', { id, cast: now.id, set });
    if (reply.status !== 'ok') toast(reply.error || OFFLINE, { bad: true });
    await look();
    setBusy('');
  };

  const halted = now.status === 'paused' || now.status === 'error';
  const at = castAt({ now, nowAt, phase: online ? 'on' : 'over' });
  const film = now.hidden ? '電視使用中' : now.title;

  return (
    <section className='ui-ot' aria-label={`「${name}」正在播的片`}>
      <p className='ui-ot-w'>
        <Tv className='ui-ic' aria-hidden />
        <span>
          {owner && `${owner} 的`}「{name}」
          {online ? STATUS[now.status] : '斷線了，等它回來'}
          {now.by && now.by !== owner && `，${now.by} 投的`}
        </span>
      </p>
      <h2>
        {film}
        {now.episode && <small>{now.episode}</small>}
      </h2>
      {now.duration > 0 && (
        <div className='ui-ot-b ui-num'>
          <span>{clock(at)}</span>
          <Bar value={at / now.duration} label='電視的播放進度' />
          <span>{clock(now.duration)}</span>
        </div>
      )}
      <div className='ui-acts'>
        <Btn
          kind='p'
          sm
          icon={halted ? Play : Pause}
          busy={busy === 'paused'}
          disabled={!online || Boolean(busy)}
          onClick={() => void order('paused', { paused: !halted })}
        >
          {halted ? '播放' : '暫停'}
        </Btn>
        <Btn sm disabled={!online} onClick={() => setOpen(true)}>
          開遙控
        </Btn>
        <Btn
          sm
          icon={Square}
          busy={busy === 'stop'}
          disabled={!online || Boolean(busy)}
          onClick={() => void order('stop', { stop: true })}
        >
          停止
        </Btn>
      </div>
      {open && (
        <LazyPanelBoundary>
          <TVPanel
            isOpen
            tv={tv}
            onClose={() => {
              setOpen(false);
              void look();
            }}
          />
        </LazyPanelBoundary>
      )}
    </section>
  );
}

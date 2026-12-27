import { Tv, TvMinimal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { CastMedia, CastTV } from '@/lib/tv-cast';

import { RowsSkel } from '@/components/account/RowsSkel';
import { Btn, Li, List, Note, Sheet, toast } from '@/components/ui';

/** 電視沒開時，伺服器把影片留多久（tv-cast-hub.js 的 WAIT_MS） */
const WAIT_MS = 60_000;

/** 把這一集送到電視的 MoonTV App。只有一台就直接送，不用再選 */
export default function CastSheet({
  open,
  onClose,
  getMedia,
  onPlaying,
}: {
  open: boolean;
  onClose: () => void;
  /** 送出那一刻才拿，秒數才是現在的 */
  getMedia: () => Omit<CastMedia, 'id'> | null;
  /** 電視收到了 */
  onPlaying: () => void;
}) {
  const [tvs, setTvs] = useState<CastTV[] | null>(null);
  const [sent, setSent] = useState<{ id: string; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = useRef(true);
  const castId = useRef('');
  const openNow = useRef(open);
  openNow.current = open;

  const done = (name: string) => {
    toast(`已經送到「${name}」`);
    onPlaying();
    onClose();
  };

  const send = async (tv: CastTV) => {
    const media = getMedia();
    if (!media) {
      setError('這個來源的影片電視讀不到，換一個來源再投。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/tv-cast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: tv.id,
          media: { ...media, id: castId.current },
        }),
      });
      const data = await response.json().catch(() => null);
      if (data?.status === 'playing') done(tv.name);
      else if (data?.status === 'waiting') {
        setSent({ id: tv.id, at: Date.now() });
      } else if (data?.status === 'missing') {
        setError('找不到這台電視，請在電視上重新打開 MoonTV。');
      } else setError(data?.error || '請再試一次。');
    } catch {
      setError('連不上網站，檢查網路後再試一次。');
    }
    setBusy(false);
  };

  const look = async () => {
    try {
      const response = await fetch('/api/tv-cast');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      // 等的時候面板關掉了，不能再自己送出去
      if (!openNow.current) return;
      const list = data.tvs as CastTV[];
      setTvs(list);
      if (first.current && list.length === 1) void send(list[0]);
      first.current = false;
      const waiting = list.find((tv) => tv.id === sent?.id);
      // 等的那台打開後，伺服器會自己把影片送過去。連上了不算，要電視回答這一次才算
      const answer =
        waiting?.last?.id === castId.current ? waiting.last : undefined;
      if (waiting && answer?.status === 'playing') done(waiting.name);
      else if (answer) {
        setSent(null);
        setError(answer.error || '請再試一次。');
      } else if (sent && Date.now() - sent.at > WAIT_MS) {
        setSent(null);
        setError('等了 1 分鐘，電視還是沒有回應。');
      }
    } catch (reason) {
      setTvs((now) => now ?? []);
      setError((reason as Error).message || '請再試一次。');
    }
  };
  const lookNow = useRef(look);
  lookNow.current = look;

  useEffect(() => {
    if (!open) return undefined;
    first.current = true;
    castId.current = `${Date.now()}-${Math.random()}`;
    setTvs(null);
    setSent(null);
    setError('');
    void lookNow.current();
    const timer = window.setInterval(() => void lookNow.current(), 3000);
    return () => window.clearInterval(timer);
  }, [open]);

  const waiting = tvs?.find((tv) => tv.id === sent?.id);
  return (
    <Sheet open={open} onClose={onClose} title='投到電視'>
      {!tvs && <RowsSkel count={1} />}
      {waiting && (
        <Note
          title={`「${waiting.name}」${waiting.online ? '還沒有回應' : '沒有開著 MoonTV'}`}
        >
          {waiting.online
            ? '等它一下。1 分鐘後還沒開始，就在電視上重新打開 MoonTV。'
            : '現在去打開電視上的 MoonTV，1 分鐘內會自動開始播。'}
        </Note>
      )}
      {error && (
        <Note kind='bad' title='沒有投出去'>
          {error}
        </Note>
      )}
      {tvs?.length === 0 && !error && (
        <Note title='還沒有電視'>
          在 Fire TV 打開 MoonTV
          App，用手機掃畫面上的碼登入，電視就會出現在這裡。
        </Note>
      )}
      {tvs && tvs.length > 0 && (
        <div className={waiting || error ? 'ui-pa-t' : undefined}>
          <List>
            {tvs.map((tv) => (
              <Li
                key={tv.id}
                icon={tv.online ? Tv : TvMinimal}
                name={tv.name}
                sub={tv.online ? '開著' : '沒有開著 MoonTV'}
                right={
                  <Btn
                    kind={tv.online ? 'p' : undefined}
                    busy={busy}
                    onClick={() => void send(tv)}
                  >
                    {tv.id === sent?.id ? '再送一次' : '投過去'}
                  </Btn>
                }
                plain
              />
            ))}
          </List>
        </div>
      )}
    </Sheet>
  );
}

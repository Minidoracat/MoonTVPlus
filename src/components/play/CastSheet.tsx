import { Tv, TvMinimal } from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { CastRemote } from '@/hooks/useCastTV';

import { RowsSkel } from '@/components/account/RowsSkel';
import { Btn, Li, List, Note, Sheet } from '@/components/ui';

/** 選要投到哪一台。只有一台就直接送，不用再選 */
export default function CastSheet({
  open,
  onClose,
  tv: { tvs, casting, error, busy, cast },
}: {
  open: boolean;
  onClose: () => void;
  tv: CastRemote;
}) {
  const auto = useRef(false);
  useEffect(() => {
    if (!open) auto.current = false;
    else if (tvs && !auto.current) {
      auto.current = true;
      if (tvs.length === 1 && casting?.phase !== 'waiting') void cast(tvs[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只看打開後第一次拿到的名單
  }, [open, tvs]);

  // 送到了就關，遙控在播放器那一格
  const sent = useRef(false);
  const phase = casting?.phase;
  useEffect(() => {
    if (!open || error) sent.current = false;
    else if (busy || phase === 'waiting') sent.current = true;
    else if (sent.current) {
      sent.current = false;
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onClose 每次都是新的
  }, [open, error, busy, phase]);

  const waiting =
    casting?.phase === 'waiting'
      ? tvs?.find((tv) => tv.id === casting.tv)
      : undefined;
  return (
    <Sheet open={open} onClose={onClose} title='投到電視'>
      {!tvs && <RowsSkel count={1} />}
      {waiting && (
        <Note
          title={`「${waiting.name}」${
            waiting.online ? '還沒有回應' : '沒有開著 MoonTV'
          }`}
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
                sub={
                  !tv.online
                    ? '沒有開著 MoonTV'
                    : tv.now
                    ? `正在播「${tv.now.title}」`
                    : '開著'
                }
                right={
                  <Btn
                    kind={tv.online ? 'p' : undefined}
                    busy={busy}
                    onClick={() => void cast(tv)}
                  >
                    {tv.id === waiting?.id ? '再送一次' : '投過去'}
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

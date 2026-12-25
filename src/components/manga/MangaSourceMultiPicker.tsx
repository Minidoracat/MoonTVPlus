'use client';

import { useEffect, useRef, useState } from 'react';

import type { MangaSource, MangaSourceProbeSummary } from '@/lib/manga.types';
import { rememberMangaSourceId } from '@/lib/manga-source-groups';
import {
  type MangaSourceHealth,
  formatMangaSearchStatus,
} from '@/lib/manga-source-health';

import {
  mangaSourceName,
  MangaSourceSpeed,
  useMangaSourceFinder,
} from '@/components/manga/MangaSourceFinder';
import { Btn, Sheet } from '@/components/ui';

export interface MangaSourceMultiPickerProps {
  sources: MangaSource[];
  /** 勾了哪些來源；空的就是全部 */
  value: string[];
  onChange: (sourceIds: string[]) => void;
  /** 一次搜尋實際會找幾個（後端的上限） */
  maxActive?: number;
  /** 這台裝置之前搜尋時量到的快慢 */
  health: Record<string, MangaSourceHealth>;
  /** 管理員最近一次測試的結果，優先於上面那個 */
  probe: Record<string, MangaSourceProbeSummary>;
}

/** 勾選來源的清單。電腦版直接放在搜尋頁，手機放在面板裡 */
export function MangaSourceChecks({
  sources,
  value,
  onChange,
  maxActive,
  health,
  probe,
}: MangaSourceMultiPickerProps) {
  const { visible, note, finder } = useMangaSourceFinder(sources);
  /** 滑鼠按住滑過去：null 是沒在滑，true 一路勾起來，false 一路取消 */
  const dragRef = useRef<boolean | null>(null);
  /** 按下去的那一刻就勾了，後面跟來的 click 不能再切一次 */
  const pressedRef = useRef<string | null>(null);

  useEffect(() => {
    const end = () => {
      dragRef.current = null;
      // click 在放開之後才來；滑到別列才放開就不會有 click，要自己清掉
      setTimeout(() => {
        pressedRef.current = null;
      });
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, []);

  const pick = (id: string, on: boolean) => {
    if (on === value.includes(id)) return;
    if (on) rememberMangaSourceId(id);
    onChange(on ? [...value, id] : value.filter((item) => item !== id));
  };
  const visibleIds = visible.map((source) => source.id);

  return (
    <>
      {finder}
      <div className='ui-row ui-mg-gap ui-mg-n'>
        <Btn
          sm
          onClick={() =>
            onChange(Array.from(new Set([...value, ...visibleIds])))
          }
        >
          全選
        </Btn>
        {value.length > 0 && (
          <>
            <Btn
              sm
              onClick={() =>
                onChange(value.filter((id) => !visibleIds.includes(id)))
              }
            >
              取消選取
            </Btn>
            {/* 換了分類或打了名稱時，上面那顆只管列出來的 */}
            {value.some((id) => !visibleIds.includes(id)) && (
              <Btn sm onClick={() => onChange([])}>
                改回全部
              </Btn>
            )}
          </>
        )}
        <b role='status'>
          {value.length > 0 ? `勾了 ${value.length} 個` : '找全部來源'}
        </b>
      </div>
      {visible.length > 0 ? (
        <div
          className='ui-list ui-mg-cg'
          onPointerLeave={() => {
            dragRef.current = null;
          }}
        >
          {visible.map((source) => {
            const checked = value.includes(source.id);
            return (
              <label
                key={source.id}
                className='ui-li'
                onPointerDown={(event) => {
                  // 手指要能捲動，所以滑過去勾選只給滑鼠
                  if (event.pointerType !== 'mouse' || event.button !== 0) {
                    return;
                  }
                  dragRef.current = !checked;
                  pressedRef.current = source.id;
                  pick(source.id, !checked);
                }}
                onPointerEnter={() => {
                  if (dragRef.current !== null) {
                    pick(source.id, dragRef.current);
                  }
                }}
              >
                <input
                  type='checkbox'
                  className='ui-cb'
                  checked={checked}
                  onChange={() => {
                    if (pressedRef.current === source.id) {
                      pressedRef.current = null;
                    } else {
                      pick(source.id, !checked);
                    }
                  }}
                />
                <span className='ui-li-t'>
                  <b>{mangaSourceName(source)}</b>
                  <small>{note(source)}</small>
                </span>
                <MangaSourceSpeed
                  status={formatMangaSearchStatus(
                    probe[source.id],
                    health[source.id]
                  )}
                />
              </label>
            );
          })}
        </div>
      ) : (
        <p role='status' className='ui-dim ui-mg-gap'>
          沒有這個來源，換個名稱或分類看看。
        </p>
      )}
      {maxActive && sources.length > maxActive && (
        <p className='ui-dim ui-mg-gap'>
          一次最多找 {maxActive} 個來源，選更多時只會找前面 {maxActive}{' '}
          個，先挑快的比較好。
        </p>
      )}
    </>
  );
}

/** 選要在哪些來源找。按「開始找」才算數，開著時才掛載 */
export default function MangaSourceMultiPicker({
  value,
  onChange,
  onClose,
  action,
  ...rest
}: MangaSourceMultiPickerProps & {
  onClose: () => void;
  /** 右下那顆的字：有關鍵字就會馬上開始找 */
  action: string;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <Sheet
      open
      onClose={onClose}
      title='在哪些來源找'
      sub='一個都不勾就是找全部來源，下次會記住'
      foot={
        <>
          <Btn onClick={onClose}>取消</Btn>
          <Btn
            kind='p'
            onClick={() => {
              onClose();
              onChange(draft);
            }}
          >
            {action}
          </Btn>
        </>
      }
    >
      <MangaSourceChecks {...rest} value={draft} onChange={setDraft} />
    </Sheet>
  );
}

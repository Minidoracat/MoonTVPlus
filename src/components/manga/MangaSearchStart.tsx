'use client';

import { History } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import {
  readRecentMangaSourceIds,
  rememberMangaSourceId,
} from '@/lib/manga-source-groups';

import { mangaSourceName } from '@/components/manga/MangaSourceFinder';
import {
  type MangaSourceMultiPickerProps,
  MangaSourceChecks,
} from '@/components/manga/MangaSourceMultiPicker';
import { Chip, Sec } from '@/components/ui';

/** 還沒打關鍵字時：上次找的、要在哪些來源找（電腦直接攤開勾，手機點常用的） */
export default function MangaSearchStart({
  last,
  onLast,
  ready,
  ...picker
}: MangaSourceMultiPickerProps & {
  /** 上次找的那一次，寫關鍵字和範圍 */
  last: ReactNode;
  onLast: () => void;
  /** 來源清單問完了沒（問不到也算） */
  ready: boolean;
}) {
  const { sources, value, onChange } = picker;
  const [recentIds] = useState(readRecentMangaSourceIds);
  const recent = sources.filter((source) => recentIds.includes(source.id));

  return (
    <>
      {last && (
        <Sec title='上次找的'>
          <div className='ui-row'>
            <Chip icon={History} onClick={onLast}>
              {last}
            </Chip>
          </div>
        </Sec>
      )}
      {!last && recent.length === 0 && sources.length > 0 && (
        <p className='ui-dim ui-mg-gap ui-only-m'>
          打幾個字按「搜尋」，會在全部來源一起找。只想找其中幾個，先按「在哪裡找」。
        </p>
      )}
      {recent.length > 0 && (
        <Sec title='常用來源' className='ui-only-m'>
          <p className='ui-dim'>只想找其中幾個，就點起來。下次會記住你選的。</p>
          <div className='ui-row ui-mg-gap'>
            {recent.map(({ id, ...source }) => {
              const on = value.includes(id);
              return (
                <Chip
                  key={id}
                  on={on}
                  onClick={() => {
                    if (!on) rememberMangaSourceId(id);
                    onChange(
                      on ? value.filter((item) => item !== id) : [...value, id]
                    );
                  }}
                >
                  {mangaSourceName({ id, ...source })}
                </Chip>
              );
            })}
          </div>
        </Sec>
      )}
      {sources.length > 0 ? (
        <Sec title='在哪些來源找' className='ui-only-d'>
          <p className='ui-dim'>都不勾就是找全部來源。下次會記住你選的。</p>
          <MangaSourceChecks {...picker} />
        </Sec>
      ) : (
        <p role='status' className='ui-dim ui-mg-gap'>
          {ready
            ? '現在讀不到來源清單。還是可以找，會找全部來源。'
            : '正在讀取來源清單'}
        </p>
      )}
    </>
  );
}

'use client';

import { ChevronDown } from 'lucide-react';

import { canFindAll, sourceName } from '@/lib/music/browse';
import { musicSources } from '@/lib/music/shared';
import type { MusicSource } from '@/lib/music/types';

import { Opts, Sheet } from '@/components/ui';

/** 「來源」和打開來的選單。open 放在頁面，讀不到時的「選別的來源」也能打開 */
export default function SourcePicker({
  source,
  onChange,
  open,
  setOpen,
}: {
  source: MusicSource;
  onChange: (source: MusicSource) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  return (
    <>
      <button
        type='button'
        className='ui-sel'
        aria-haspopup='dialog'
        onClick={() => setOpen(true)}
      >
        <span>來源</span>
        <b>{sourceName(source)}</b>
        <ChevronDown className='ui-ic' aria-hidden />
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title='換來源'
        sub='每個來源的歌不太一樣，找不到就換一個'
      >
        <Opts
          label='來源'
          value={source}
          options={musicSources.map(({ key }) => ({
            value: key,
            label: sourceName(key),
            sub: canFindAll(key) ? '歌曲、歌手、專輯都能找' : '只能找歌曲',
          }))}
          onChange={(next) => {
            setOpen(false);
            onChange(next);
          }}
        />
      </Sheet>
    </>
  );
}

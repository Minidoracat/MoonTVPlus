'use client';

import { saveMangaChapterNewestFirst } from '@/lib/manga-reader';

import { Tabs } from '@/components/ui';

/** 章節排序（介紹頁與閱讀器共用）。選擇會記住，下次進任何作品都沿用 */
export default function MangaChapterOrderToggle({
  newestFirst,
  onChange,
}: {
  newestFirst: boolean;
  onChange: (newestFirst: boolean) => void;
}) {
  return (
    <Tabs
      seg
      label='章節排序'
      items={[
        { value: 'oldest', label: '第 1 話在前' },
        { value: 'newest', label: '最新在前' },
      ]}
      value={newestFirst ? 'newest' : 'oldest'}
      onChange={(value) => {
        saveMangaChapterNewestFirst(value === 'newest');
        onChange(value === 'newest');
      }}
    />
  );
}

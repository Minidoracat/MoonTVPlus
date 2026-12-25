'use client';

import { ChevronDown, Library, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import type { MangaSource } from '@/lib/manga.types';
import { shortSourceName } from '@/lib/manga-alternative';
import {
  type MangaSourceCategoryId,
  filterMangaSources,
  getMangaSourceCategories,
  getMangaSourceCategory,
  getMangaSourceLabel,
  readRecentMangaSourceIds,
  sourcesInCategory,
} from '@/lib/manga-source-groups';
import type { MangaSourceStatusLabel } from '@/lib/manga-source-health';

import { useMangaAdultView } from '@/components/manga/MangaSafeMode';
import { Act, Chip, Field, ScrollRow } from '@/components/ui';

export const mangaSourceName = (source: MangaSource) =>
  shortSourceName(getMangaSourceLabel(source));

const languages = new Intl.DisplayNames(['zh-TW'], { type: 'language' });

const languageName = (lang: string) => {
  if (lang === 'all') return '多種語言';
  try {
    return languages.of(lang) ?? lang;
  } catch {
    return lang;
  }
};

const ADULT_LABELS: Partial<Record<MangaSourceCategoryId, string>> = {
  adult: '成人',
  mixed: '部分成人',
};

/** 長得像下拉、按了開面板：首頁的「來源」、搜尋頁的「在哪裡找」 */
export function MangaSourceSelect({
  label,
  value,
  onClick,
}: {
  label: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <Act className='ui-sel' aria-haspopup='dialog' onClick={onClick}>
      <Library className='ui-ic' aria-hidden />
      <span>{label}</span>
      <b>{value}</b>
      <ChevronDown className='ui-ic' aria-hidden />
    </Act>
  );
}

const TONE = { good: 'ui-ok', slow: 'ui-warn-t', bad: 'ui-bad-t' };

/** 快、慢、連不上、還沒測 */
export function MangaSourceSpeed({
  status,
}: {
  status: MangaSourceStatusLabel | null;
}) {
  return (
    <small className={`ui-mg-nb ${status ? TONE[status.tone] : 'ui-dim'}`}>
      {status?.label ?? '還沒測'}
    </small>
  );
}

/** 找名稱、選分類之後剩哪些來源；單選和多選的面板共用 */
export function useMangaSourceFinder(sources: MangaSource[]) {
  // 沒開放成人來源的帳號，連「部分成人」這種字都不出現
  const tellAdult = useMangaAdultView() !== 'none';
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MangaSourceCategoryId>('all');
  const [recentIds] = useState(readRecentMangaSourceIds);
  const visible = useMemo(
    () =>
      filterMangaSources(
        sourcesInCategory(sources, category, recentIds),
        query
      ),
    [category, query, recentIds, sources]
  );
  const categories = getMangaSourceCategories(sources, recentIds).filter(
    ({ id }) => tellAdult || !ADULT_LABELS[id]
  );
  return {
    visible,
    recentIds,
    /** 名稱下面那行：語言、有沒有成人內容 */
    note: (source: MangaSource) =>
      [
        source.lang && languageName(source.lang),
        tellAdult && ADULT_LABELS[getMangaSourceCategory(source)],
      ]
        .filter(Boolean)
        .join('　'),
    finder: (
      <>
        <div className='ui-mg-fq'>
          <Field
            type='search'
            aria-label='找來源名稱'
            placeholder='找來源名稱'
            icon={Search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {categories.length > 1 && (
          <ScrollRow className='ui-mg-gap'>
            {categories.map(({ id, label, count }) => (
              <Chip
                key={id}
                on={id === category}
                count={count}
                onClick={() => setCategory(id)}
              >
                {label}
              </Chip>
            ))}
          </ScrollRow>
        )}
      </>
    ),
  };
}

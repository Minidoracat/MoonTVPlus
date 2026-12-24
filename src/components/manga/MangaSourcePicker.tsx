'use client';

import { Building2, Check, ChevronDown, Clock3, Layers, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  filterMangaSources,
  getMangaSourceCategories,
  getMangaSourceCategory,
  getMangaSourceLabel,
  readRecentMangaSourceIds,
  rememberMangaSourceId,
  sourcesInCategory,
  type MangaSourceCategoryId,
} from '@/lib/manga-source-groups';
import { formatMangaPopularStatus } from '@/lib/manga-source-health';
import type {
  MangaSource,
  MangaSourceEgress,
  MangaSourceProbeSummary,
} from '@/lib/manga.types';

import MangaSourceSheet from '@/components/manga/MangaSourceSheet';

interface MangaSourcePickerProps {
  sources: MangaSource[];
  value: string;
  onChange: (sourceId: string) => void;
  allowAll?: boolean;
  allLabel?: string;
  /** 管理員最近一次測試的結果（伺服器端快取），用來顯示燈號與延遲 */
  probe?: Record<string, MangaSourceProbeSummary>;
  /** 每個源目前的出口；只有管理員的 /api/manga/sources 回應會帶 */
  egress?: Record<string, MangaSourceEgress['route']>;
  className?: string;
}

const CATEGORY_ICON: Record<
  Exclude<MangaSourceCategoryId, 'all'>,
  typeof Layers
> = {
  recent: Clock3,
  safe: Layers,
  mixed: Building2,
  adult: ShieldAlert,
};

const EGRESS_LABEL: Record<
  MangaSourceEgress['route'],
  { label: string; className: string }
> = {
  warp: { label: 'WARP', className: 'text-sky-600 dark:text-sky-400' },
  direct: { label: '直连', className: 'text-gray-400 dark:text-gray-500' },
  mixed: { label: '混合', className: 'text-violet-600 dark:text-violet-400' },
};

export default function MangaSourcePicker({
  sources,
  value,
  onChange,
  allowAll = false,
  allLabel = '全部来源',
  probe,
  egress,
  className = '',
}: MangaSourcePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MangaSourceCategoryId>('all');
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setRecentIds(readRecentMangaSourceIds());
  }, []);

  const closePicker = () => {
    setOpen(false);
    setQuery('');
    setCategory('all');
  };

  const selected = sources.find((source) => source.id === value);
  const triggerLabel = value
    ? selected
      ? getMangaSourceLabel(selected)
      : value
    : allowAll
      ? allLabel
      : '请选择漫画源';

  const categories = useMemo(
    () => getMangaSourceCategories(sources, recentIds),
    [recentIds, sources]
  );

  const visibleSources = useMemo(() => {
    const byCategory = sourcesInCategory(sources, category, recentIds);
    return filterMangaSources(byCategory, query);
  }, [category, query, recentIds, sources]);

  const selectSource = (sourceId: string) => {
    if (sourceId) {
      setRecentIds(rememberMangaSourceId(sourceId));
    }
    onChange(sourceId);
    closePicker();
  };

  return (
    <div className={className}>
      <button
        ref={triggerRef}
        type='button'
        aria-haspopup='dialog'
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className='flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-2 text-left transition-colors duration-200 hover:border-sky-400 dark:border-gray-800 dark:bg-gray-950'
      >
        <span className='min-w-0'>
          <span className='block truncate text-sm font-medium text-gray-900 dark:text-gray-100'>
            {triggerLabel}
          </span>
          <span className='block text-xs text-gray-500 dark:text-gray-400'>
            {sources.length} 个源 · 点按搜索或分类
          </span>
        </span>
        <ChevronDown aria-hidden='true' className='h-4 w-4 shrink-0 text-gray-400' />
      </button>

      <MangaSourceSheet
        open={open}
        onClose={closePicker}
        title='选择漫画源'
        subtitle={`${sources.length} 个可用源，可搜索或按分类筛选`}
        filter={{
          query,
          onQueryChange: setQuery,
          searchInputId: 'manga-source-search',
          categories,
          activeCategory: category,
          onCategoryChange: setCategory,
        }}
        triggerRef={triggerRef}
      >
        <div className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
          {allowAll && category === 'all' && query.trim().length === 0 && (
            <button
              type='button'
              onClick={() => selectSource('')}
              className={`min-h-11 cursor-pointer rounded-2xl border px-3 py-2 text-left text-sm transition-colors duration-200 ${
                value === ''
                  ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
                  : 'border-gray-200 text-gray-700 dark:border-gray-800 dark:text-gray-200 [@media(hover:hover)]:hover:border-sky-400'
              }`}
            >
              {allLabel}
            </button>
          )}
          {visibleSources.map((source) => {
            const Icon = CATEGORY_ICON[getMangaSourceCategory(source)];
            const active = source.id === value;
            // 推薦頁看「熱門」能力：這個 picker 選的是要瀏覽哪一顆的熱門／最新，
            // 用搜尋的燈號會誤導（有來源搜不到但熱門正常）。
            // 為何沒有被動量測的 fallback，見 formatMangaPopularStatus 的說明。
            const status = formatMangaPopularStatus(probe?.[source.id]);
            const route = egress?.[source.id];
            const egressLabel = route ? EGRESS_LABEL[route] : undefined;
            return (
              <button
                key={source.id}
                type='button'
                aria-pressed={active}
                onClick={() => selectSource(source.id)}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border px-3 py-2 text-left transition-colors duration-200 ${
                  active
                    ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
                    : 'border-gray-200 text-gray-700 dark:border-gray-800 dark:text-gray-200 [@media(hover:hover)]:hover:border-sky-400'
                }`}
              >
                <Icon aria-hidden='true' className='h-4 w-4 shrink-0 opacity-70' />
                <span className='min-w-0 flex-1 truncate text-sm font-medium'>
                  {getMangaSourceLabel(source)}
                </span>
                {egressLabel && (
                  <span
                    className={`shrink-0 text-[10px] font-medium ${egressLabel.className}`}
                    title='出口（仅管理员可见）'
                  >
                    {egressLabel.label}
                  </span>
                )}
                {status && (
                  <span
                    className={`shrink-0 text-[10px] tabular-nums ${
                      status.tone === 'bad'
                        ? 'text-red-500 dark:text-red-400'
                        : status.tone === 'slow'
                          ? 'text-amber-500 dark:text-amber-400'
                          : 'text-gray-400 dark:text-gray-500'
                    }`}
                    title='管理員最近一次測試的熱門結果'
                  >
                    {status.tone === 'slow' ? `慢 ${status.label}` : status.label}
                  </span>
                )}
                {active && <Check aria-hidden='true' className='h-4 w-4 shrink-0' />}
              </button>
            );
          })}
        </div>
        {/* 打字篩選時焦點留在搜尋框，固定的播報區讓輔助科技知道剩幾個 */}
        <p role='status' className='sr-only'>
          找到 {visibleSources.length} 个漫画源
        </p>
        {visibleSources.length === 0 && (
          <div className='rounded-2xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500 dark:bg-gray-900/60 dark:text-gray-400'>
            没有匹配的漫画源，试试其他关键词或分类
          </div>
        )}
      </MangaSourceSheet>
    </div>
  );
}

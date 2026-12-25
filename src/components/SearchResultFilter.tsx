'use client';

import { SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';

import type { SearchResult } from '@/lib/types';

import {
  type FilterOption,
  type SearchFilter,
  filterOptions,
  NO_FILTER,
} from '@/components/search/filter';
import { Act, Btn, Chip, ScrollRow, Sel, Sheet, Sw } from '@/components/ui';

/** 篩選面板裡的全部設定：條件，加上結果怎麼排 */
export interface ResultView extends SearchFilter {
  merge: boolean;
  list: boolean;
  privateOnly: boolean;
}

const ALL: FilterOption = { value: 'all', label: '全部' };
const ORDERS: { value: SearchFilter['yearOrder']; label: string }[] = [
  { value: 'none', label: '照找到的順序' },
  { value: 'desc', label: '新的在前' },
  { value: 'asc', label: '舊的在前' },
];

/** 一排標籤選一個，太多的收在「更多幾個」 */
export function Group<T extends string>({
  title,
  options,
  value,
  limit = 6,
  onPick,
}: {
  title: string;
  options: { value: T; label: string }[];
  value: T;
  limit?: number;
  onPick: (value: T) => void;
}) {
  const chips = (list: typeof options) =>
    list.map((option) => (
      <Chip
        key={option.value}
        on={option.value === value}
        onClick={() => onPick(option.value)}
      >
        {option.label}
      </Chip>
    ));
  const rest = options.slice(limit);
  return (
    <section className='ui-fa-g'>
      <h3>{title}</h3>
      <div className='ui-row'>
        {chips(options.slice(0, limit))}
        {rest.length > 0 && (
          <details
            className='ui-fa-more'
            open={rest.some((option) => option.value === value)}
          >
            <summary className='ui-chip'>
              <span>
                更多 <span className='ui-num'>{rest.length}</span> 個
              </span>
            </summary>
            <div className='ui-row'>{chips(rest)}</div>
          </details>
        )}
      </div>
    </section>
  );
}

/** 「篩選搜尋結果」面板。按了下面的按鈕才套用 */
export default function SearchResultFilter({
  view,
  groups,
  canPrivate,
  onApply,
  onClose,
}: {
  view: ResultView;
  groups: SearchResult[][];
  /** 能不能只找私人影庫 */
  canPrivate: boolean;
  onApply: (view: ResultView) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(view);
  const change = (next: Partial<ResultView>) => setDraft({ ...draft, ...next });
  const options = filterOptions(groups, draft);
  const count = [
    draft.year !== 'all',
    draft.yearOrder !== 'none',
    draft.title !== 'all',
    draft.source !== 'all',
    draft.privateOnly,
  ].filter(Boolean).length;

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title='篩選搜尋結果'
      foot={
        <>
          <Btn onClick={() => change({ ...NO_FILTER, privateOnly: false })}>
            全部清除
          </Btn>
          <Btn
            kind='p'
            onClick={() => {
              onApply(draft);
              onClose();
            }}
          >
            {count ? `套用 ${count} 個條件` : '看全部結果'}
          </Btn>
        </>
      }
    >
      <Group
        title='年份'
        options={[ALL, ...options.year]}
        value={draft.year}
        onPick={(year) => change({ year })}
      />
      <Group
        title='先後'
        options={ORDERS}
        value={draft.yearOrder}
        onPick={(yearOrder) => change({ yearOrder })}
      />
      <Group
        title='片名'
        options={[ALL, ...options.title]}
        value={draft.title}
        onPick={(title) => change({ title })}
      />
      <Group
        title='來源'
        limit={7}
        options={[ALL, ...options.source]}
        value={draft.source}
        onPick={(source) => change({ source })}
      />
      <Group
        title='排法'
        options={[
          { value: 'list', label: '清單' },
          { value: 'card', label: '海報' },
        ]}
        value={draft.list ? 'list' : 'card'}
        onPick={(value) => change({ list: value === 'list' })}
      />
      <div className='ui-list'>
        <Sw
          name='同一部片合成一張'
          sub='關掉後，每個來源各列一張'
          checked={draft.merge}
          onChange={(merge) => change({ merge })}
        />
        {canPrivate && (
          <Sw
            name='只找私人影庫'
            sub='自己存的檔案，不找外面的來源'
            checked={draft.privateOnly}
            onChange={(privateOnly) => change({ privateOnly })}
          />
        )}
      </div>
    </Sheet>
  );
}

/** 選了哪些條件，一個一個拿得掉 */
export function PickedFilters({
  view,
  groups,
  onApply,
  onMore,
}: {
  view: ResultView;
  groups: SearchResult[][];
  onApply: (view: ResultView) => void;
  onMore: () => void;
}) {
  const picked: { label: string; off: Partial<ResultView> }[] = [];
  if (view.year !== 'all') {
    picked.push({
      label: view.year === 'unknown' ? '沒寫年份' : view.year,
      off: { year: 'all' },
    });
  }
  const order = ORDERS.find(({ value }) => value === view.yearOrder);
  if (order && order.value !== 'none') {
    picked.push({ label: order.label, off: { yearOrder: 'none' } });
  }
  if (view.title !== 'all') {
    picked.push({ label: view.title, off: { title: 'all' } });
  }
  if (view.source !== 'all') {
    const item = groups.flat().find(({ source }) => source === view.source);
    picked.push({
      label: item?.source_name ?? view.source,
      off: { source: 'all' },
    });
  }
  if (view.privateOnly) {
    picked.push({ label: '只找私人影庫', off: { privateOnly: false } });
  }
  if (!picked.length) return null;

  return (
    <ScrollRow className='ui-fa-on'>
      {picked.map(({ label, off }) => (
        <Act
          key={label}
          className='ui-chip ui-on'
          aria-label={`拿掉「${label}」`}
          onClick={() => onApply({ ...view, ...off })}
        >
          <span>{label}</span>
          <X className='ui-ic' aria-hidden />
        </Act>
      ))}
      <Btn kind='q' icon={SlidersHorizontal} onClick={onMore}>
        改條件
      </Btn>
      {picked.length > 1 && (
        <Btn
          kind='q'
          onClick={() =>
            onApply({ ...view, ...NO_FILTER, privateOnly: false })
          }
        >
          全部清除
        </Btn>
      )}
    </ScrollRow>
  );
}

/** 電腦位子夠，條件直接攤在結果上面 */
export function FilterBar({
  view,
  groups,
  onApply,
}: {
  view: ResultView;
  groups: SearchResult[][];
  onApply: (view: ResultView) => void;
}) {
  const options = filterOptions(groups, view);
  const pick = (key: 'year' | 'title' | 'source', label: string) =>
    (options[key].length > 1 || view[key] !== 'all') && (
      <Sel
        label={label}
        value={view[key]}
        options={[ALL, ...options[key]]}
        onChange={(value) => onApply({ ...view, [key]: value })}
      />
    );
  return (
    <div className='ui-fa-bar'>
      {pick('year', '年份')}
      <Sel
        label='先後'
        value={view.yearOrder}
        options={ORDERS}
        onChange={(yearOrder) => onApply({ ...view, yearOrder })}
      />
      {pick('title', '片名')}
      {pick('source', '來源')}
    </div>
  );
}

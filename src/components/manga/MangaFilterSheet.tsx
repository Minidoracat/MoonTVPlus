'use client';

import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';

import {
  type MangaFilterSelection,
  type MangaSourceFilterOption,
  upsertFilterSelection,
} from '@/lib/manga.types';
import {
  listMangaConditions,
  litMangaOptions,
  mangaFilterOptions,
  toggleMangaFilter,
} from '@/lib/manga-filters';

import { Btn, Chip, Field, List, Note, Sheet, Sw } from '@/components/ui';

/** 收起來時最多畫幾個 */
const COLLAPSED = 24;
/** 超過這麼多項才放組內搜尋（有來源一組 71 項） */
const SEARCHABLE = 30;

/** 一組條件。已選的排前面，收起來時也看得到自己選了什麼 */
function FilterGroup({
  filter,
  selections,
  onToggle,
  onClear,
}: {
  filter: MangaSourceFilterOption;
  selections: MangaFilterSelection[];
  onToggle: (position: number) => void;
  onClear: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const headingId = useId();

  const options = mangaFilterOptions(filter);
  const lit = litMangaOptions(filter, selections);
  const isLit = (position: number) => lit.includes(position);
  const keyword = query.trim().toLowerCase();
  const matched = options.filter((option) =>
    option.name.toLowerCase().includes(keyword)
  );
  const many = options.length > COLLAPSED;
  const sorted = many
    ? [
        ...matched.filter((option) => isLit(option.position)),
        ...matched.filter((option) => !isLit(option.position)),
      ]
    : matched;
  const shown =
    expanded || keyword
      ? sorted
      : sorted.slice(0, Math.max(COLLAPSED, lit.length));
  const picked = listMangaConditions([filter], selections).length > 0;

  return (
    <div className='ui-mg-fg' role='group' aria-labelledby={headingId}>
      <div className='ui-sec-h'>
        <h3 id={headingId}>
          {filter.name}
          {filter.kind === 'group' && '　可以選好幾個'}
        </h3>
        {picked && (
          <Btn kind='q' aria-label={`清除${filter.name}`} onClick={onClear}>
            清除
          </Btn>
        )}
      </div>
      {options.length > SEARCHABLE && (
        <div className='ui-mg-gap'>
          <Field
            type='search'
            icon={Search}
            aria-label={`在${filter.name}裡找`}
            placeholder={`在 ${options.length} 個裡面找`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}
      <div className='ui-row'>
        {shown.map(({ name, position }) => (
          <Chip
            key={position}
            on={isLit(position)}
            onClick={() => onToggle(position)}
          >
            {name}
          </Chip>
        ))}
        {shown.length === 0 && (
          <p className='ui-dim' role='status'>
            沒有符合的
          </p>
        )}
        {many && !keyword && (
          <Btn
            kind='q'
            icon={expanded ? ChevronUp : ChevronDown}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? '收起來'
              : `再看 ${options.length - shown.length} 個${filter.name}`}
          </Btn>
        )}
      </div>
    </div>
  );
}

/** 篩選面板：先在裡面選好，按「套用」才重新找。打開時才掛載 */
export default function MangaFilterSheet({
  sourceName,
  filters,
  error,
  onRetry,
  keyword: savedKeyword,
  selections: saved,
  onApply,
  onClose,
}: {
  sourceName: string;
  /** null 是還在讀 */
  filters: MangaSourceFilterOption[] | null;
  error: boolean;
  onRetry: () => void;
  keyword: string;
  selections: MangaFilterSelection[];
  onApply: (keyword: string, selections: MangaFilterSelection[]) => void;
  onClose: () => void;
}) {
  const [keyword, setKeyword] = useState(savedKeyword);
  const [selections, setSelections] = useState(saved);

  const switches =
    filters?.filter((filter) => filter.kind === 'checkbox') ?? [];
  const groups = filters?.filter((filter) => filter.kind !== 'checkbox') ?? [];
  const count =
    listMangaConditions(filters ?? [], selections).length +
    (keyword.trim() ? 1 : 0);
  // 方向（選或取消）在 updater 裡用最新的狀態判斷，清除後立刻點選才不會被當成取消
  const toggle = (filter: MangaSourceFilterOption, position: number) =>
    setSelections((prev) => toggleMangaFilter(prev, filter, position));

  const apply = (event?: FormEvent) => {
    event?.preventDefault();
    onApply(keyword.trim(), selections);
  };

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title='篩選'
      sub={`${sourceName}能選的條件，換來源會不一樣`}
      foot={
        <>
          <Btn
            onClick={() => {
              setKeyword('');
              setSelections([]);
            }}
          >
            全部清除
          </Btn>
          <Btn kind='p' onClick={() => apply()}>
            {count > 0 ? `套用 ${count} 個條件` : '看全部漫畫'}
          </Btn>
        </>
      }
    >
      <form onSubmit={apply}>
        <Field
          type='search'
          enterKeyHint='search'
          icon={Search}
          maxLength={200}
          aria-label={`在${sourceName}裡找書名或作者`}
          placeholder={`在${sourceName}裡找書名或作者`}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </form>
      {error ? (
        <div className='ui-mg-gap'>
          <Note
            kind='warn'
            title='這個來源的篩選條件讀不到'
            acts={<Btn onClick={onRetry}>再試一次</Btn>}
          >
            還是可以用上面的書名或作者找。
          </Note>
        </div>
      ) : !filters ? (
        <p className='ui-dim ui-mg-gap' role='status'>
          正在讀這個來源能選的條件…
        </p>
      ) : (
        <>
          {filters.length === 0 && (
            <p className='ui-dim ui-mg-gap'>這個來源沒有其他可以選的條件。</p>
          )}
          <div className='ui-mg-fgs'>
            {groups.map((filter) => (
              <FilterGroup
                key={
                  filter.kind === 'group_select'
                    ? `${filter.position}-${filter.innerPosition}`
                    : `${filter.position}-${filter.kind}`
                }
                filter={filter}
                selections={selections}
                onToggle={(position) => toggle(filter, position)}
                onClear={() =>
                  setSelections((prev) =>
                    upsertFilterSelection(prev, filter, null)
                  )
                }
              />
            ))}
          </div>
          {switches.length > 0 && (
            <List>
              {switches.map((filter) => (
                <Sw
                  key={filter.position}
                  name={filter.name}
                  checked={litMangaOptions(filter, selections).length > 0}
                  onChange={() => toggle(filter, 0)}
                />
              ))}
            </List>
          )}
        </>
      )}
    </Sheet>
  );
}

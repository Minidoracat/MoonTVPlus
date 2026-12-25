'use client';

import { shortSourceName } from '@/lib/manga-alternative';
import type {
  MangaResultSort,
  MangaResultView,
  MangaSourceBucket,
} from '@/lib/manga-search-view';

import { Chip, ScrollRow, Sel, Tabs } from '@/components/ui';

export const MANGA_RESULT_VIEWS: Array<{
  value: MangaResultView;
  label: string;
}> = [
  { value: 'merge', label: '同名合併' },
  { value: 'source', label: '依來源' },
  { value: 'all', label: '全部列出' },
];

const SORTS: Array<{ value: MangaResultSort; label: string }> = [
  { value: 'relevance', label: '最相關' },
  { value: 'chapters', label: '話數最多' },
  { value: 'arrival', label: '最快回應' },
  { value: 'source', label: '來源名稱' },
  { value: 'title', label: '書名' },
];

/** 搜尋結果的排法、排序、只看哪個來源；電腦在左欄，手機是一排下拉 */
export default function MangaResultTools({
  view,
  onView,
  sort,
  onSort,
  buckets,
  filter,
  onFilter,
}: {
  view: MangaResultView;
  onView: (view: MangaResultView) => void;
  sort: MangaResultSort;
  onSort: (sort: MangaResultSort) => void;
  /** 有結果的來源和各有幾部 */
  buckets: MangaSourceBucket[];
  /** 只看哪幾個來源；空的就是全部 */
  filter: string[];
  onFilter: (sourceIds: string[]) => void;
}) {
  return (
    <div className='ui-mg-ct'>
      <div className='ui-only-d'>
        <Tabs
          seg
          label='排法'
          items={MANGA_RESULT_VIEWS}
          value={view}
          onChange={onView}
        />
      </div>
      <ScrollRow>
        <Sel
          className='ui-only-m'
          label='排法'
          value={view}
          options={MANGA_RESULT_VIEWS}
          onChange={onView}
        />
        <Sel label='排序' value={sort} options={SORTS} onChange={onSort} />
        {buckets.length > 1 && (
          <Sel
            className='ui-only-m'
            label='只看'
            value={filter[0] ?? ''}
            options={[
              { value: '', label: '全部來源' },
              ...buckets.map(({ sourceId, sourceName, count }) => ({
                value: sourceId,
                label: `${shortSourceName(sourceName)}（${count}）`,
              })),
            ]}
            onChange={(id) => onFilter(id ? [id] : [])}
          />
        )}
      </ScrollRow>
      {buckets.length > 1 && (
        <div className='ui-only-d ui-mg-cl'>
          <h3>只看</h3>
          <Chip on={filter.length === 0} onClick={() => onFilter([])}>
            全部來源
          </Chip>
          {buckets.map(({ sourceId, sourceName, count }) => {
            const on = filter.includes(sourceId);
            return (
              <Chip
                key={sourceId}
                on={on}
                count={count}
                onClick={() =>
                  onFilter(
                    on
                      ? filter.filter((id) => id !== sourceId)
                      : [...filter, sourceId]
                  )
                }
              >
                {shortSourceName(sourceName)}
              </Chip>
            );
          })}
        </div>
      )}
    </div>
  );
}

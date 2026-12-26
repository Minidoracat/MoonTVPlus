'use client';

import clsx from 'clsx';
import { ServerCog } from 'lucide-react';

import type { MangaSource, MangaSourceProbeSummary } from '@/lib/manga.types';
import { rememberMangaSourceId } from '@/lib/manga-source-groups';
import { formatMangaPopularStatus } from '@/lib/manga-source-health';

import {
  useMangaAdultView,
  useSafeModeSwitch,
} from '@/components/manga/MangaSafeMode';
import {
  mangaSourceName,
  MangaSourceSpeed,
  useMangaSourceFinder,
} from '@/components/manga/MangaSourceFinder';
import { useSite } from '@/components/SiteProvider';
import { Li, List, Opts, Sheet, Sw } from '@/components/ui';

/** 推薦頁選一個來源；安全模式的開關和管理來源的入口也在這裡 */
export default function MangaSourcePicker({
  sources,
  value,
  probe,
  onChange,
  onClose,
}: {
  sources: MangaSource[];
  value: string;
  /** 管理員最近一次測試的結果；這裡看的是「熱門」那一項 */
  probe: Record<string, MangaSourceProbeSummary>;
  onChange: (source: MangaSource) => void;
  onClose: () => void;
}) {
  const { features } = useSite();
  const adultView = useMangaAdultView();
  const { busy, change } = useSafeModeSwitch();
  const { visible, recentIds, note, finder } = useMangaSourceFinder(sources);

  const groups = [
    {
      title: '常用',
      list: visible.filter((source) => recentIds.includes(source.id)),
    },
    {
      title: '其他',
      list: visible.filter((source) => !recentIds.includes(source.id)),
    },
  ].filter(({ list }) => list.length > 0);

  return (
    <Sheet open onClose={onClose} title='選來源' sub='推薦頁會記住你選的來源'>
      <div className='ui-mg-hide'>{finder}</div>
      {adultView !== 'none' && (
        <List>
          <Sw
            name='安全模式'
            sub='旁邊有人時打開，先藏起成人漫畫和影片'
            checked={adultView === 'hidden'}
            disabled={busy}
            onChange={change}
          />
        </List>
      )}
      <div className={clsx('ui-mg-hide', groups.length === 1 && 'ui-mg-gap')}>
        {groups.map(({ title, list }) => (
          <div key={title}>
            {groups.length > 1 && <h3 className='ui-lt'>{title}</h3>}
            <Opts
              label={title === '常用' ? '常用的來源' : '來源'}
              value={value}
              options={list.map((source) => ({
                value: source.id,
                label: mangaSourceName(source),
                sub: note(source),
                right: (
                  <MangaSourceSpeed
                    status={formatMangaPopularStatus(probe[source.id])}
                  />
                ),
              }))}
              onChange={(id) => {
                const picked = list.find((source) => source.id === id);
                if (!picked) return;
                rememberMangaSourceId(id);
                onChange(picked);
              }}
            />
          </div>
        ))}
        {groups.length === 0 && (
          <p className='ui-dim ui-mg-gap' role='status'>
            沒有這個來源，換個名稱或分類看看。
          </p>
        )}
      </div>
      {features.admin && (
        <List title='管理員'>
          <Li
            icon={ServerCog}
            name='管理來源'
            sub='開關、測試速度、線路，家人看不到這一列'
            href='/admin?s=manga&p=sources'
          />
        </List>
      )}
    </Sheet>
  );
}

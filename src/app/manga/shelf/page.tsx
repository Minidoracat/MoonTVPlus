'use client';

import {
  BookImage,
  Bookmark,
  BookmarkMinus,
  CloudOff,
  Heart,
  RefreshCw,
  Replace,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  fetchStaleMangaShelf,
  getAllMangaReadRecords,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import type { MangaReadRecord, MangaShelfItem } from '@/lib/manga.types';
import {
  type MangaAlternativeResult,
  findMangaAlternative,
  searchMangaAlternative,
  shortSourceName,
} from '@/lib/manga-alternative';
import { mangaReadRatio } from '@/lib/manga-chapter-name';
import { buildMangaDetailHref, buildMangaReadHref } from '@/lib/manga-reader';
import { mangaVersionKey } from '@/lib/manga-search-view';
import {
  type ShelfTab,
  selectShelfEntries,
  SHELF_TABS,
  shelfLines,
  staleSubtitle,
} from '@/lib/manga-shelf';
import { useMangaShelf } from '@/hooks/useMangaShelf';

import MangaFrame from '@/components/manga/MangaFrame';
import MangaMore, { MangaPress } from '@/components/manga/MangaMore';
import {
  MangaSafeModeButton,
  MangaSafeModeNotice,
} from '@/components/manga/MangaSafeMode';
import MangaSwapSheet from '@/components/manga/MangaSwapSheet';
import {
  Act,
  Badge,
  Bar,
  Btn,
  Chip,
  Empty,
  Li,
  List,
  Pic,
  ScrollRow,
  Sec,
  Sheet,
  Skel,
  toast,
} from '@/components/ui';

/** 分頁裡沒有書時的說明；「全部」沒有書就是空書架，另外寫 */
const EMPTY_TAB: Record<string, [title: string, text: string]> = {
  favorite: [
    '還沒有最愛的漫畫',
    '在書的「更多」裡按「加到最愛」，就會出現在這裡。',
  ],
  ongoing: ['沒有連載中的漫畫', '書架上的都完結了。'],
  completed: ['沒有已完結的漫畫', '書架上的都還在連載。'],
};

/**
 * staleKey＝從哪一本連不上的書過去，介紹頁據此提供「書架換成這一本」。
 * 放在 returnTo 裡，先試讀再返回介紹頁也還在。
 */
function shelfDetailHref(
  item: {
    id: string;
    sourceId: string;
    title: string;
    cover: string;
    sourceName: string;
  },
  staleKey?: string
) {
  return buildMangaDetailHref({
    mangaId: item.id,
    sourceId: item.sourceId,
    title: item.title,
    cover: item.cover,
    sourceName: item.sourceName,
    returnTo: staleKey
      ? `/manga/shelf?${new URLSearchParams({ replace: staleKey })}`
      : '/manga/shelf',
  });
}

type ShelfAlternative = MangaAlternativeResult | 'searching';

/** 連不上的那本可以怎麼辦 */
function StaleHelp({
  staleKey,
  title,
  result,
}: {
  staleKey: string;
  title: string;
  result?: ShelfAlternative;
}) {
  if (!result) return null;
  if (typeof result !== 'object') {
    return (
      <small role='status'>
        {result === 'searching'
          ? '正在其他來源找…'
          : result === 'none'
          ? '其他來源也沒有，書會先留著'
          : '現在問不到其他來源，書會先留著'}
      </small>
    );
  }
  const source = shortSourceName(result.version.sourceName);
  return (
    <>
      {result.similar && <small>可能是同一部</small>}
      <Btn
        icon={Replace}
        href={shelfDetailHref(result.version, staleKey)}
        aria-label={`改看${source}，共 ${result.count} 話：「${title}」`}
      >
        {[`改看${source}`, `${result.count} 話`].join('　')}
      </Btn>
    </>
  );
}

export default function MangaShelfPage() {
  const { shelf, failed, reload, put, remove } = useMangaShelf();
  const [history, setHistory] = useState<Record<string, MangaReadRecord>>({});
  const [stale, setStale] = useState<Record<string, number>>({});
  const [alternatives, setAlternatives] = useState<
    Record<string, ShelfAlternative>
  >({});
  const searchedRef = useRef<string[]>([]);
  const lookedUpRef = useRef(new Set<string>());
  const lookupQueueRef = useRef(Promise.resolve());
  const searchQueueRef = useRef(Promise.resolve());
  const shelfRef = useRef<Record<string, MangaShelfItem>>({});
  const leftRef = useRef(false);
  const [selectedTab, setTab] = useState<ShelfTab>('all');
  const [panel, setPanel] = useState<{
    kind: 'more' | 'swap';
    key: string;
    item: MangaShelfItem;
  } | null>(null);

  useEffect(() => {
    // 讀不到紀錄就用書架自己記的進度
    getAllMangaReadRecords()
      .then(setHistory)
      .catch(() => undefined);
    // 查不到就不標，書架照常顯示
    fetchStaleMangaShelf()
      .then((result) => {
        searchedRef.current = result.searched;
        setStale(result.stale);
      })
      .catch(() => undefined);
    return subscribeToDataUpdates<Record<string, MangaReadRecord>>(
      'mangaHistoryUpdated',
      setHistory
    );
  }, []);

  // 失效的書一次只找一本：整個來源倒掉時可能有幾十本。
  // 書架可能先給舊快取、稍後才補齊，所以書架一變就把還沒找過的排進去；找過的不重找。
  useEffect(() => {
    if (!shelf) return undefined;
    leftRef.current = false;
    shelfRef.current = shelf;
    for (const key of Object.keys(stale)) {
      const item = shelf[key];
      if (!item || lookedUpRef.current.has(key)) continue;
      lookedUpRef.current.add(key);
      const stopped = () => leftRef.current || !shelfRef.current[key];
      const show = (result: ShelfAlternative) =>
        setAlternatives((prev) => ({ ...prev, [key]: result }));

      lookupQueueRef.current = lookupQueueRef.current
        .then(async () => {
          if (stopped()) return;
          const found = await findMangaAlternative(item, stale);
          if (typeof found === 'object' || searchedRef.current.includes(key)) {
            show(found);
            return;
          }
          // 去各來源搜尋要十幾秒，另外排，不擋其他書的推薦
          searchQueueRef.current = searchQueueRef.current
            .then(async () => {
              if (stopped()) return;
              // 排隊時可能已經搜到了：同一部有兩個版本失效，或在別的分頁搜過
              const known = await findMangaAlternative(item, stale);
              if (typeof known === 'object') {
                show(known);
                return;
              }
              show('searching');
              show(await searchMangaAlternative(item, stale, stopped));
            })
            .catch(() => show('unconfirmed'));
        })
        // 查不到就不推薦，換來源照常可用
        .catch(() => undefined);
    }
    return () => {
      leftRef.current = true;
    };
  }, [shelf, stale]);

  const staleCount = useMemo(
    () => selectShelfEntries(shelf ?? {}, 'stale', stale).length,
    [shelf, stale]
  );
  // 最後一本連不上的書處理完後，分頁跟著消失，回到全部
  const tab = selectedTab === 'stale' && !staleCount ? 'all' : selectedTab;
  const tabs: typeof SHELF_TABS = staleCount
    ? [...SHELF_TABS, { key: 'stale', label: '連不上' }]
    : SHELF_TABS;
  const entries = useMemo(
    () => selectShelfEntries(shelf ?? {}, tab, stale),
    [shelf, tab, stale]
  );
  const total = Object.keys(shelf ?? {}).length;

  const isNew = ([, item]: [string, MangaShelfItem]) =>
    (item.unreadChapterCount ?? 0) > 0;
  const sections = [
    { title: '有更新', list: entries.filter(isNew) },
    { title: '沒有新的更新', list: entries.filter((entry) => !isNew(entry)) },
  ].filter((section) => section.list.length > 0);

  const linesOf = (key: string, item: MangaShelfItem) =>
    shelfLines(item, history[key]?.chapterName);

  const book = ([key, item]: [string, MangaShelfItem]) => {
    const record = history[key];
    const chapterId = record?.chapterId ?? item.lastChapterId;
    const chapterName = record?.chapterName ?? item.lastChapterName;
    const lines = linesOf(key, item);
    const ratio = mangaReadRatio(chapterName, item.latestChapterName);
    const openMore = () => setPanel({ kind: 'more', key, item });
    return (
      <MangaPress key={key} className='ui-mg-bk' onMore={openMore}>
        <Act
          href={
            // 讀過就直接接著讀；還沒讀過的先看介紹
            chapterId
              ? buildMangaReadHref({
                  mangaId: item.mangaId,
                  sourceId: item.sourceId,
                  chapterId,
                  title: item.title,
                  cover: item.cover,
                  sourceName: item.sourceName,
                  chapterName: chapterName ?? '',
                  returnTo: '/manga/shelf',
                  startAt: 'resume',
                })
              : shelfDetailHref({ ...item, id: item.mangaId })
          }
        >
          <Pic src={item.cover} />
          <span className='ui-tx'>
            <b>{item.title}</b>
            <small>
              {lines.map((line) => (
                <span key={line} className='ui-mg-sm'>
                  {line}
                </span>
              ))}
              {key in stale && (
                <span className='ui-mg-sm ui-bad-t'>
                  {staleSubtitle(stale[key])}
                </span>
              )}
            </small>
            {ratio !== null && <Bar value={ratio} label='已讀進度' />}
          </span>
        </Act>
        <div className='ui-ft'>
          {item.unreadChapterCount ? (
            <Badge kind='on'>新增 {item.unreadChapterCount} 話</Badge>
          ) : (
            item.favorite && <Badge icon={Heart}>最愛</Badge>
          )}
          <MangaMore name={item.title} onClick={openMore} />
        </div>
      </MangaPress>
    );
  };

  // 開著面板時書架可能被改過（加到最愛、別的裝置移出），用最新的那一筆
  const opened = panel && (shelf?.[panel.key] ?? panel.item);

  return (
    <MangaFrame right={<MangaSafeModeButton />}>
      <MangaSafeModeNotice />
      {!shelf ? (
        failed ? (
          <Empty
            icon={CloudOff}
            title='書架讀不到'
            acts={
              <Btn kind='p' icon={RefreshCw} onClick={reload}>
                再試一次
              </Btn>
            }
          >
            看看網路是不是斷了。書都還在，連上就會出現。
          </Empty>
        ) : (
          <Skel count={12} />
        )
      ) : total === 0 ? (
        <Empty
          icon={Bookmark}
          title='書架上還沒有漫畫'
          acts={
            <>
              <Btn kind='p' href='/manga'>
                去看推薦
              </Btn>
              <Btn href='/manga/history'>從紀錄裡找</Btn>
            </>
          }
        >
          看到喜歡的漫畫，按「加入書架」。有更新會通知你。
        </Empty>
      ) : (
        <>
          <ScrollRow className='ui-mg-tb'>
            {tabs.map(({ key, label }) => (
              <Chip
                key={key}
                on={tab === key}
                count={
                  key === 'all'
                    ? total
                    : key === 'stale'
                    ? staleCount
                    : undefined
                }
                onClick={() => setTab(key)}
              >
                {label}
              </Chip>
            ))}
          </ScrollRow>
          {tab === 'stale' ? (
            <>
              <p className='ui-dim ui-mg-gap'>
                連續 3
                天讀不到章節的書會列在這裡。我們會幫你找同一部的其他來源。
              </p>
              <div className='ui-mg-los'>
                {entries.map(([key, item]) => (
                  <div key={key} className='ui-mg-lo'>
                    <Pic src={item.cover} />
                    <div>
                      <b>{item.title}</b>
                      <small>
                        {linesOf(key, item)[0]}
                        <span className='ui-mg-sm ui-bad-t'>
                          {staleSubtitle(stale[key])}
                        </span>
                      </small>
                      <StaleHelp
                        staleKey={key}
                        title={item.title}
                        result={alternatives[key]}
                      />
                    </div>
                    <MangaMore
                      name={item.title}
                      onClick={() => setPanel({ kind: 'more', key, item })}
                    />
                  </div>
                ))}
              </div>
            </>
          ) : entries.length === 0 ? (
            <Empty
              icon={Bookmark}
              title={EMPTY_TAB[tab][0]}
              acts={<Btn onClick={() => setTab('all')}>看全部的書</Btn>}
            >
              {EMPTY_TAB[tab][1]}
            </Empty>
          ) : (
            sections.map(({ title, list }) => (
              <Sec key={title} title={title}>
                <div className='ui-mg-sh'>{list.map(book)}</div>
              </Sec>
            ))
          )}
        </>
      )}

      {panel?.kind === 'more' && opened && (
        <Sheet
          open
          onClose={() => setPanel(null)}
          title={opened.title}
          sub={linesOf(panel.key, opened).join('　')}
        >
          <List>
            <Li
              icon={BookImage}
              name='看介紹和章節'
              href={shelfDetailHref({ ...opened, id: opened.mangaId })}
            />
            <Li
              icon={Heart}
              name={opened.favorite ? '從最愛拿掉' : '加到最愛'}
              sub={
                opened.favorite ? '書還會留在書架上' : '會出現在書架的「最愛」'
              }
              right={false}
              onClick={async () => {
                setPanel(null);
                // shortcut: 整筆存回去，和更新排程同時寫時後寫的算數；真的掉過標記再改成只存最愛
                if (await put({ ...opened, favorite: !opened.favorite })) {
                  toast(opened.favorite ? '已從最愛拿掉' : '已加到最愛');
                }
              }}
            />
            <Li
              icon={Replace}
              name='換來源'
              sub={`現在看${shortSourceName(opened.sourceName)}`}
              onClick={() => setPanel({ ...panel, kind: 'swap' })}
            />
            <Li
              icon={BookmarkMinus}
              name='移出書架'
              sub='讀到哪會留在紀錄裡'
              right={false}
              onClick={() => {
                setPanel(null);
                void remove(opened);
              }}
            />
          </List>
        </Sheet>
      )}
      {panel?.kind === 'swap' && opened && (
        <MangaSwapSheet
          // 不帶書架存的話數：那是上次檢查時的，和其他來源的最新話數擺在一起會比錯
          current={{
            id: opened.mangaId,
            sourceId: opened.sourceId,
            sourceName: opened.sourceName,
            title: opened.title,
            cover: opened.cover,
            author: opened.author,
            status: opened.status,
          }}
          hrefFor={(version) =>
            shelfDetailHref(
              version,
              // 換成另一本也連不上的沒有意義
              panel.key in stale && !(mangaVersionKey(version) in stale)
                ? panel.key
                : undefined
            )
          }
          shelf={shelf}
          put={put}
          remove={remove}
          onClose={() => setPanel(null)}
        />
      )}
    </MangaFrame>
  );
}

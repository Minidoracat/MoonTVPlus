'use client';

import clsx from 'clsx';
import {
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CloudOff,
  Ellipsis,
  ListStart,
  RefreshCw,
  Replace,
  Shield,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  fetchStaleMangaShelf,
  getAllMangaReadRecords,
  saveMangaShelf,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import type {
  MangaChapter,
  MangaDetail,
  MangaReadRecord,
  MangaShelfItem,
} from '@/lib/manga.types';
import { spaced } from '@/lib/film';
import type { MangaShelfSwap } from '@/lib/manga-alternative';
import {
  applyMangaShelfSwap,
  planMangaShelfSwap,
  shortSourceName,
  undoMangaShelfSwap,
} from '@/lib/manga-alternative';
import {
  buildMangaDetailHref,
  buildMangaReadHref,
  buildMangaShelfItem,
  getMangaChapterLabel,
  isMangaChapterInProgress,
  orderMangaChapters,
  readMangaChapterNewestFirst,
  splitMangaChapters,
} from '@/lib/manga-reader';
import {
  type MangaCreatorRole,
  getMangaCreatorGroups,
} from '@/lib/manga-search-view';
import { staleSubtitle } from '@/lib/manga-shelf';
import { useMangaShelf } from '@/hooks/useMangaShelf';

import MangaChapterList, {
  formatChapterDate,
} from '@/components/manga/MangaChapterList';
import MangaChapterOrderToggle from '@/components/manga/MangaChapterOrderToggle';
import MangaDetailFrame, {
  MangaDetailSkeleton,
} from '@/components/manga/MangaDetailFrame';
import {
  MANGA_SAFE_MODE_MESSAGE,
  MangaSafeModeOffButton,
} from '@/components/manga/MangaSafeMode';
import MangaSwapSheet from '@/components/manga/MangaSwapSheet';
import {
  Act,
  Bar,
  Btn,
  Empty,
  Li,
  List,
  Note,
  Pic,
  Sec,
  Sheet,
  Tabs,
  toast,
} from '@/components/ui';

/** 手機上簡介先收成三行，比這個長才需要「看全部」 */
const LONG_DESCRIPTION = 60;

function creatorSearchHref(
  sourceId: string,
  creator: string,
  role: MangaCreatorRole
): string {
  const params = new URLSearchParams({
    q: creator,
    sourceId,
    creator,
    creatorRole: role,
  });
  return `/manga/search?${params.toString()}`;
}

export default function MangaDetailPage() {
  const searchParams = useSearchParams();
  const mangaId = searchParams.get('mangaId') || '';
  const sourceId = searchParams.get('sourceId') || '';
  // 換來源只換查詢字串，用 key 整個重來，上一本的狀態才不會留著
  return (
    <Detail
      key={`${sourceId}+${mangaId}`}
      mangaId={mangaId}
      sourceId={sourceId}
    />
  );
}

function Detail({ mangaId, sourceId }: { mangaId: string; sourceId: string }) {
  const searchParams = useSearchParams();
  const returnTo = searchParams.get('returnTo') || '/manga';
  const [detail, setDetail] = useState<MangaDetail | null>(null);
  const [detailError, setDetailError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [history, setHistory] = useState<Record<string, MangaReadRecord>>({});
  // 不跟著書架更新：下方清零 effect 會廣播 unread=0，一跟就把本頁要保留的「新增」抹掉
  const books = useMangaShelf({ live: false });
  const { shelf, setShelf, failed, reload, add, remove } = books;
  // 預設最早在前（從第一話往下看）；使用者改過就記住，閱讀器的章節面板也沿用
  const [newestFirst, setNewestFirst] = useState(false);
  const [pickedKind, setPickedKind] = useState<'talks' | 'volumes'>();
  const [fullText, setFullText] = useState(false);
  const [panel, setPanel] = useState<'more' | 'swap' | null>(null);
  const clearedRef = useRef(false);
  const [stale, setStale] = useState<Record<string, number>>({});
  const swapRef = useRef<MangaShelfSwap | null>(null);
  const [swapping, setSwapping] = useState(false);
  const shelfButtonRef = useRef<HTMLElement>(null);

  const key = `${sourceId}+${mangaId}`;
  const record: MangaReadRecord | undefined = history[key];
  // 從書架上連不上的書過來時，網址帶著那一本
  const replaceKey =
    new URLSearchParams(returnTo.split('?')[1]).get('replace') || '';

  useEffect(() => {
    if (!mangaId || !sourceId) {
      setDetailError('網址不完整，不知道是哪一部漫畫。');
      return;
    }

    const params = new URLSearchParams({ mangaId, sourceId });
    for (const name of [
      'title',
      'cover',
      'sourceName',
      'description',
      'author',
      'status',
    ]) {
      params.set(name, searchParams.get(name) || '');
    }

    setDetailError('');
    fetch(`/api/manga/detail?${params.toString()}`)
      .then(async (res) => {
        const data = await res.json();
        // 403（來源被管理員停用）或其他錯誤不可當成 MangaDetail 塞進 state，
        // 否則會顯示一個沒有章節、沒有標題的壞頁面。書架裡的舊項目就會走到這。
        if (!res.ok) {
          throw new Error(
            data?.code === 'safe_mode'
              ? MANGA_SAFE_MODE_MESSAGE
              : data?.error || ''
          );
        }
        setDetail(data);
      })
      .catch((err) => {
        setDetail(null);
        setDetailError(
          // 斷線時瀏覽器給的是英文，看不懂也沒用
          err instanceof Error && !(err instanceof TypeError) && err.message
            ? err.message
            : '看看網路是不是斷了，再試一次。'
        );
      });

    getAllMangaReadRecords()
      .then(setHistory)
      .catch(() => undefined);
  }, [attempt, mangaId, searchParams, sourceId]);

  // 訂閱 history 讓「接著讀」第一次進頁就出現（快取先回舊快照、背景抓完才廣播）
  useEffect(
    () =>
      subscribeToDataUpdates<Record<string, MangaReadRecord>>(
        'mangaHistoryUpdated',
        setHistory
      ),
    []
  );

  useEffect(() => {
    setNewestFirst(readMangaChapterNewestFirst());
  }, []);

  useEffect(() => {
    // 再問一次：從瀏覽紀錄打開的舊連結，那本可能已經恢復了
    if (replaceKey) {
      fetchStaleMangaShelf()
        .then((result) => setStale(result.stale))
        .catch(() => undefined);
    }
  }, [replaceKey]);

  const chapters = useMemo(
    () => orderMangaChapters(detail?.chapters || []),
    [detail?.chapters]
  );
  const { talks, volumes } = useMemo(
    () => splitMangaChapters(chapters),
    [chapters]
  );
  const latestChapter = chapters[chapters.length - 1];
  // 「開始讀」永遠指向第一話，和排序無關
  const firstChapter = talks[0] ?? volumes[0];

  const shelved = shelf?.[key];
  const unreadCount = shelved?.unreadChapterCount || 0;
  const newIds = useMemo(
    () =>
      new Set(
        unreadCount > 0
          ? chapters.slice(-unreadCount).map((chapter) => chapter.id)
          : []
      ),
    [chapters, unreadCount]
  );
  const countNew = (list: MangaChapter[]) =>
    list.filter((chapter) => newIds.has(chapter.id)).length;

  /** 看過最新的章節清單之後，書架那一筆該有的樣子 */
  const asSeen = (item: MangaShelfItem): MangaShelfItem =>
    latestChapter
      ? {
          ...item,
          latestChapterId: latestChapter.id,
          latestChapterName: latestChapter.name,
          latestChapterCount: chapters.length,
          unreadChapterCount: 0,
        }
      : item;

  useEffect(() => {
    if (!shelved || !latestChapter || !unreadCount || clearedRef.current) {
      return;
    }
    clearedRef.current = true;
    // 只在背景清零，這一頁保留進來時看到的更新提示，重新整理後再消失
    saveMangaShelf(sourceId, mangaId, asSeen(shelved)).catch(() => {
      clearedRef.current = false;
    });
  });

  const buildShelfItem = (detail: MangaDetail) =>
    buildMangaShelfItem({
      detail,
      currentChapter: record && {
        id: record.chapterId,
        name: record.chapterName,
      },
    });

  const toggleShelf = async () => {
    if (!detail) return;
    if (shelved) {
      void remove(asSeen(shelved));
    } else if (await add(buildShelfItem(detail))) {
      toast('已加入書架，有更新會通知你');
    }
  };

  const staleItem =
    replaceKey in stale && replaceKey !== key && firstChapter
      ? shelf?.[replaceKey]
      : undefined;

  const undoSwap = async (swap: MangaShelfSwap) => {
    try {
      await undoMangaShelfSwap(swap);
    } catch {
      toast('沒有復原成功，看看網路是不是斷了', {
        bad: true,
        act: '再試一次',
        onAct: () => void undoSwap(swap),
      });
      return;
    }
    swapRef.current = null;
    setShelf((prev) => {
      const { [key]: current, ...rest } = prev ?? {};
      return {
        ...rest,
        [replaceKey]: swap.removed,
        // 換的時候把舊那本的最愛帶了過來，要一起拿掉
        ...(swap.previous &&
          current && {
            [key]: { ...current, favorite: swap.previous.favorite },
          }),
      };
    });
    toast('書架已改回原本那一本');
  };

  const swapStale = async () => {
    if (!detail || !staleItem) return;
    setSwapping(true);
    try {
      // 存到一半失敗時，再按一次要接著同一份計畫做
      const swap = (swapRef.current ??= await planMangaShelfSwap(
        staleItem,
        buildShelfItem(detail)
      ));
      await applyMangaShelfSwap(swap);
      setShelf((prev) => {
        const { [replaceKey]: _removed, ...rest } = prev ?? {};
        return {
          ...rest,
          // 本頁留著進來時的「新增」提示
          [key]: {
            ...swap.added,
            ...rest[key],
            favorite: swap.added.favorite,
          },
        };
      });
      toast(`書架已換成${spaced(shortSourceName(detail.sourceName))}`, {
        act: '復原',
        onAct: () => void undoSwap(swap),
      });
      // 按鈕跟著提示一起消失，焦點先移走
      shelfButtonRef.current?.focus({ preventScroll: true });
    } catch {
      toast('書架沒有換成功，再試一次，或重新整理這一頁', { bad: true });
    } finally {
      setSwapping(false);
    }
  };

  const readHref = (
    chapter: Pick<MangaChapter, 'id' | 'name'>,
    startAt: 'first' | 'resume'
  ) =>
    buildMangaReadHref({
      mangaId,
      sourceId,
      chapterId: chapter.id,
      title: detail?.title || '',
      cover: detail?.cover || '',
      sourceName: detail?.sourceName || '',
      chapterName: chapter.name,
      returnTo,
      startAt,
    });

  /** 打不開時也能換來源，書名用網址帶來的 */
  const title = detail?.title || searchParams.get('title') || '';
  const swapSheet = panel === 'swap' && (
    <MangaSwapSheet
      here
      current={{
        id: mangaId,
        sourceId,
        sourceName:
          detail?.sourceName ||
          searchParams.get('sourceName') ||
          '現在這個來源',
        title,
        cover: detail?.cover || searchParams.get('cover') || '',
        author: detail?.author,
        status: detail?.status,
        description: detail?.description,
        ...(detail && {
          // 和這一頁上面寫的一樣，只算話，不算單行本
          latestChapterCount: talks.length || volumes.length,
          latestChapterName: (talks.length ? talks : volumes).slice(-1)[0]
            ?.name,
        }),
      }}
      hrefFor={(version) =>
        buildMangaDetailHref({
          mangaId: version.id,
          sourceId: version.sourceId,
          title: version.title,
          cover: version.cover,
          sourceName: version.sourceName,
          returnTo,
        })
      }
      {...books}
      onClose={() => setPanel(null)}
    />
  );

  if (detailError === MANGA_SAFE_MODE_MESSAGE) {
    return (
      <MangaDetailFrame back={returnTo}>
        <Empty
          icon={Shield}
          title={MANGA_SAFE_MODE_MESSAGE}
          acts={
            <>
              <Btn kind='p' href='/manga/shelf'>
                回書架
              </Btn>
              <MangaSafeModeOffButton />
            </>
          }
        >
          關閉安全模式就看得到。
        </Empty>
      </MangaDetailFrame>
    );
  }

  if (detailError) {
    return (
      <MangaDetailFrame back={returnTo}>
        <Empty
          icon={CloudOff}
          title='這部漫畫現在打不開'
          acts={
            <>
              <Btn
                kind='p'
                icon={RefreshCw}
                onClick={() => setAttempt((prev) => prev + 1)}
              >
                再試一次
              </Btn>
              {title && (
                <Btn icon={Replace} onClick={() => setPanel('swap')}>
                  換來源
                </Btn>
              )}
            </>
          }
        >
          {detailError}
        </Empty>
        {swapSheet}
      </MangaDetailFrame>
    );
  }

  if (!detail) {
    return (
      <MangaDetailFrame back={returnTo}>
        <MangaDetailSkeleton />
      </MangaDetailFrame>
    );
  }

  const inList = (list: MangaChapter[]) =>
    list.findIndex((chapter) => chapter.id === record?.chapterId);
  const currentKind =
    talks.length === 0 || inList(volumes) >= 0 ? 'volumes' : 'talks';
  const lists = { talks, volumes };
  const kind = pickedKind ?? currentKind;

  // 讀到哪只跟同一種比：讀單行本時，後面還有幾卷才有意義
  const currentList = lists[currentKind];
  const unit = currentKind === 'talks' ? '話' : '卷';
  const currentIndex = inList(currentList);
  const left = currentList.length - 1 - currentIndex;
  const leftNew = Math.min(left, countNew(currentList));
  const updatedAt = Math.max(
    0,
    ...chapters.map((chapter) => chapter.uploadDate ?? 0)
  );
  const updatedText = formatChapterDate(updatedAt);
  const sourceName = shortSourceName(detail.sourceName);
  const longText = (detail.description?.length ?? 0) > LONG_DESCRIPTION;

  return (
    <MangaDetailFrame back={returnTo}>
      {staleItem && (
        <div className='ui-mg-gap'>
          <Note
            kind='warn'
            title='書架上的那本連不上了'
            acts={
              <Btn
                kind='p'
                icon={Replace}
                busy={swapping}
                onClick={() => void swapStale()}
              >
                書架換成這一本
              </Btn>
            }
          >
            {`${shortSourceName(staleItem.sourceName)} ${staleSubtitle(
              stale[replaceKey]
            )}。`}
            {shelved
              ? '這一本已經在書架上，換過來會把連不上的那本移走，最愛會留著。'
              : `${sourceName}也有這一部，換過來後，書架位置和最愛都會留著。`}
          </Note>
        </div>
      )}
      <div className='ui-fa-dt'>
        <div className='ui-fa-po'>
          <Pic src={detail.cover} eager />
        </div>
        <div className='ui-fa-hd'>
          <h1>{detail.title}</h1>
          <div className='ui-mg-by'>
            {getMangaCreatorGroups(detail).flatMap((group) =>
              group.creators.map((creator, index) => (
                <Act
                  key={`${group.role}${creator}`}
                  href={creatorSearchHref(sourceId, creator, group.role)}
                  aria-label={`${group.label}${creator}，找這個人的其他漫畫`}
                >
                  {index === 0 && <span className='ui-dim'>{group.label}</span>}
                  {creator}
                  <ChevronRight className='ui-ic' aria-hidden />
                </Act>
              ))
            )}
          </div>
          <p>
            {[
              detail.status,
              chapters.length > 0 &&
                `共 ${talks.length || volumes.length} ${
                  talks.length ? '話' : '卷'
                }`,
            ]
              .filter(Boolean)
              .join('　')}
          </p>
          <p className='ui-dim'>
            {[sourceName, updatedText && `${updatedText} 更新`]
              .filter(Boolean)
              .join('　')}
          </p>
        </div>
        <div className='ui-fa-ac'>
          {(record || firstChapter) && (
            <div className='ui-fa-go'>
              <Btn
                // 書架要換書時，那顆才是這一頁最該按的
                kind={staleItem ? undefined : 'p'}
                icon={BookOpen}
                href={
                  record
                    ? readHref(
                        { id: record.chapterId, name: record.chapterName },
                        'resume'
                      )
                    : readHref(firstChapter, 'first')
                }
              >
                {(record
                  ? ['接著讀', getMangaChapterLabel(record.chapterName)]
                  : ['開始讀', getMangaChapterLabel(firstChapter.name)]
                ).join('　')}
              </Btn>
              {record && (
                <div className='ui-fa-pr'>
                  {currentIndex >= 0 && (
                    <Bar
                      value={(currentIndex + 1) / currentList.length}
                      label='整部看到哪'
                    />
                  )}
                  <small>
                    {[
                      `看到第 ${record.pageIndex + 1} 頁`,
                      currentIndex >= 0 &&
                        (left > 0
                          ? `後面還有 ${left} ${unit}`
                          : `已經是最後一${unit}`),
                      leftNew > 0 && `其中 ${leftNew} ${unit}是新的`,
                    ]
                      .filter(Boolean)
                      .join('，')}
                  </small>
                </div>
              )}
            </div>
          )}
          <div className='ui-fa-tw'>
            {failed ? (
              <Btn ref={shelfButtonRef} icon={RefreshCw} onClick={reload}>
                重新讀取書架
              </Btn>
            ) : (
              <Btn
                ref={shelfButtonRef}
                icon={shelved ? Check : BookmarkPlus}
                on={Boolean(shelved)}
                disabled={!shelf || swapping}
                onClick={() => void toggleShelf()}
              >
                {shelved ? '已在書架' : '加入書架'}
              </Btn>
            )}
            {record ? (
              <Btn icon={Ellipsis} onClick={() => setPanel('more')}>
                更多
              </Btn>
            ) : (
              <Btn icon={Replace} onClick={() => setPanel('swap')}>
                換來源
              </Btn>
            )}
          </div>
        </div>
        {detail.description && (
          <div
            className={clsx(
              'ui-fa-in',
              longText && 'ui-ds',
              fullText && 'ui-all'
            )}
          >
            <p>{detail.description}</p>
            {longText && (
              <Btn
                kind='q'
                className='ui-only-m'
                icon={fullText ? ChevronUp : ChevronDown}
                onClick={() => setFullText(!fullText)}
              >
                {fullText ? '收起簡介' : '看全部簡介'}
              </Btn>
            )}
          </div>
        )}
        <div className='ui-fa-rs ui-chs'>
          <Sec
            title='章節'
            extra={
              chapters.length > 0 && (
                <>
                  {chapters.length > 1 && (
                    <MangaChapterOrderToggle
                      newestFirst={newestFirst}
                      onChange={setNewestFirst}
                    />
                  )}
                  {talks.length > 0 && volumes.length > 0 && (
                    <Tabs
                      label='看話或單行本'
                      items={[
                        {
                          value: 'talks',
                          label: ['話', talks.length].join('　'),
                        },
                        {
                          value: 'volumes',
                          label: ['單行本', volumes.length].join('　'),
                        },
                      ]}
                      value={kind}
                      onChange={(value) =>
                        setPickedKind(value as 'talks' | 'volumes')
                      }
                    />
                  )}
                </>
              )
            }
          >
            {chapters.length > 0 ? (
              <MangaChapterList
                key={kind}
                chapters={lists[kind]}
                newestFirst={newestFirst}
                current={
                  record
                    ? {
                        id: record.chapterId,
                        page: record.pageIndex,
                        pageCount: record.pageCount,
                      }
                    : null
                }
                newCount={countNew(lists[kind])}
                // 讀到一半的那一話接著讀；其他話從第 1 頁
                hrefFor={(chapter) =>
                  readHref(
                    chapter,
                    isMangaChapterInProgress(record, chapter.id)
                      ? 'resume'
                      : 'first'
                  )
                }
              />
            ) : (
              <Empty
                icon={BookOpen}
                title='這個來源還沒有章節'
                acts={
                  <Btn icon={Replace} onClick={() => setPanel('swap')}>
                    換來源
                  </Btn>
                }
              >
                可能是剛上架，也可以看看其他來源有沒有。
              </Empty>
            )}
          </Sec>
        </div>
      </div>

      <Sheet
        open={panel === 'more'}
        onClose={() => setPanel(null)}
        title={detail.title}
        sub={
          shelved ? '放在書架上，有更新會通知你' : '加入書架後，有更新會通知你'
        }
      >
        <List>
          <Li
            icon={Replace}
            name='換來源'
            sub={`現在看${sourceName}`}
            onClick={() => setPanel('swap')}
          />
          {firstChapter && (
            <Li
              icon={ListStart}
              name='從頭讀'
              sub={`從${getMangaChapterLabel(firstChapter.name)}第 1 頁開始`}
              href={readHref(firstChapter, 'first')}
            />
          )}
        </List>
      </Sheet>
      {swapSheet}
    </MangaDetailFrame>
  );
}

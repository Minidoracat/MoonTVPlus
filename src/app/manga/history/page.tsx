'use client';

import {
  BookImage,
  BookmarkMinus,
  BookmarkPlus,
  CloudOff,
  History,
  Image as ImageIcon,
  RefreshCw,
  Replace,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  deleteMangaReadRecord,
  getAllMangaReadRecords,
  saveMangaReadRecord,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import type { MangaReadRecord } from '@/lib/manga.types';
import { shortSourceName } from '@/lib/manga-alternative';
import {
  buildMangaDetailHref,
  buildMangaReadHref,
  getMangaChapterLabel,
} from '@/lib/manga-reader';
import { useMangaShelf } from '@/hooks/useMangaShelf';

import { daysAgo } from '@/components/books/books';
import ImageViewer from '@/components/ImageViewer';
import MangaFrame from '@/components/manga/MangaFrame';
import MangaMore, { MangaPress } from '@/components/manga/MangaMore';
import {
  MangaSafeModeButton,
  MangaSafeModeNotice,
} from '@/components/manga/MangaSafeMode';
import MangaSwapSheet from '@/components/manga/MangaSwapSheet';
import {
  Act,
  Bar,
  Btn,
  Empty,
  Li,
  List,
  Pic,
  Sheet,
  Skel,
  toast,
} from '@/components/ui';

type Records = Record<string, MangaReadRecord>;

const recordKey = (record: MangaReadRecord) =>
  `${record.sourceId}+${record.mangaId}`;

/** 今天和昨天只寫幾點；更早的連日期一起寫 */
function timeText(time: number) {
  const date = new Date(time);
  const [month, day, hour, minute] = [
    date.getMonth() + 1,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
  ].map((part) => String(part).padStart(2, '0'));
  const clock = `${hour}:${minute}`;
  if (daysAgo(time) < 2) return clock;
  const year = date.getFullYear();
  return `${
    year === new Date().getFullYear() ? '' : `${year}-`
  }${month}-${day} ${clock}`;
}

const placeText = (record: MangaReadRecord) =>
  [
    getMangaChapterLabel(record.chapterName),
    `第 ${record.pageIndex + 1} 頁，共 ${record.pageCount} 頁`,
  ].join('　');

export default function MangaHistoryPage() {
  /** null 是還沒讀到 */
  const [history, setHistory] = useState<Records | null>(null);
  const [failed, setFailed] = useState(false);
  const books = useMangaShelf();
  const { shelf, add, remove } = books;
  const [panel, setPanel] = useState<{
    kind: 'more' | 'swap' | 'cover';
    record: MangaReadRecord;
  } | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    getAllMangaReadRecords({ throwOnError: true }).then(setHistory, () =>
      setFailed(true)
    );
  }, []);

  useEffect(() => {
    load();
    return subscribeToDataUpdates<Records>('mangaHistoryUpdated', setHistory);
  }, [load]);

  const days = useMemo(() => {
    const records = Object.values(history ?? {}).sort(
      (a, b) => b.saveTime - a.saveTime
    );
    return ['今天', '昨天', '更早']
      .map((title, index) => ({
        title,
        records: records.filter(
          (record) => Math.min(daysAgo(record.saveTime), 2) === index
        ),
      }))
      .filter((day) => day.records.length > 0);
  }, [history]);
  const total = Object.keys(history ?? {}).length;

  const removeRecord = async (record: MangaReadRecord) => {
    setPanel(null);
    const key = recordKey(record);
    const removed = deleteMangaReadRecord(record.sourceId, record.mangaId);
    setHistory((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    try {
      await removed;
    } catch {
      // db.client 已經提示；把畫面改回伺服器上的樣子
      load();
      return;
    }
    toast(`已刪除「${record.title}」的紀錄`, {
      act: '復原',
      onAct: () => {
        setHistory((prev) => ({ ...prev, [key]: record }));
        saveMangaReadRecord(record.sourceId, record.mangaId, record).then(
          () => toast('紀錄已放回來'),
          load
        );
      },
    });
  };

  const detailHref = (item: {
    mangaId: string;
    sourceId: string;
    title: string;
    cover: string;
    sourceName: string;
  }) =>
    buildMangaDetailHref({
      mangaId: item.mangaId,
      sourceId: item.sourceId,
      title: item.title,
      cover: item.cover,
      sourceName: item.sourceName,
      returnTo: '/manga/history',
    });

  const record = panel?.record;
  const shelved = record && shelf?.[recordKey(record)];

  return (
    <MangaFrame right={<MangaSafeModeButton />}>
      <MangaSafeModeNotice />
      {!history ? (
        failed ? (
          <Empty
            icon={CloudOff}
            title='閱讀紀錄讀不到'
            acts={
              <Btn kind='p' icon={RefreshCw} onClick={load}>
                再試一次
              </Btn>
            }
          >
            看看網路是不是斷了。紀錄都還在，連上就會出現。
          </Empty>
        ) : (
          <Skel count={12} />
        )
      ) : total === 0 ? (
        <Empty
          icon={History}
          title='還沒有讀過漫畫'
          acts={
            <Btn kind='p' href='/manga'>
              去看推薦
            </Btn>
          }
        >
          開始讀之後，這裡會記住你讀到哪一話、哪一頁。
        </Empty>
      ) : (
        <div className='ui-mg-hs'>
          {days.map((day) => (
            <section key={day.title}>
              <List title={day.title}>
                {day.records.map((item) => (
                  <MangaPress
                    key={recordKey(item)}
                    className='ui-li ui-mg-row'
                    onMore={() => setPanel({ kind: 'more', record: item })}
                  >
                    <Act
                      href={buildMangaReadHref({
                        mangaId: item.mangaId,
                        sourceId: item.sourceId,
                        chapterId: item.chapterId,
                        title: item.title,
                        cover: item.cover,
                        sourceName: item.sourceName,
                        chapterName: item.chapterName,
                        returnTo: '/manga/history',
                        startAt: 'resume',
                      })}
                    >
                      <Pic src={item.cover}>
                        {!item.cover && (
                          <span className='ui-mg-nm' aria-hidden>
                            {item.title}
                          </span>
                        )}
                      </Pic>
                      <span className='ui-li-t'>
                        <b>{item.title}</b>
                        <small>{placeText(item)}</small>
                        <Bar
                          value={
                            (item.pageIndex + 1) / Math.max(item.pageCount, 1)
                          }
                          label='這一話看到哪'
                        />
                        <small>
                          {shortSourceName(item.sourceName)}
                          {'　'}
                          <span className='ui-num'>
                            {timeText(item.saveTime)}
                          </span>
                        </small>
                      </span>
                    </Act>
                    <MangaMore
                      name={item.title}
                      onClick={() => setPanel({ kind: 'more', record: item })}
                    />
                  </MangaPress>
                ))}
              </List>
            </section>
          ))}
          <p className='ui-dim ui-mg-gap'>
            共 <span className='ui-num'>{total}</span> 筆閱讀紀錄
          </p>
        </div>
      )}

      {panel?.kind === 'more' && record && (
        <Sheet
          open
          onClose={() => setPanel(null)}
          title={record.title}
          sub={placeText(record)}
        >
          <List>
            <Li
              icon={BookImage}
              name='看介紹和章節'
              href={detailHref(record)}
            />
            <Li
              icon={Replace}
              name='換來源'
              sub='用書名找其他來源'
              onClick={() => setPanel({ kind: 'swap', record })}
            />
            {shelved ? (
              <Li
                icon={BookmarkMinus}
                name='移出書架'
                sub='讀到哪會留在紀錄裡'
                right={false}
                onClick={() => {
                  setPanel(null);
                  void remove(shelved);
                }}
              />
            ) : !shelf && books.failed ? (
              <Li
                icon={RefreshCw}
                name='重新讀取書架'
                sub='書架讀不到，先不能加入'
                right={false}
                onClick={books.reload}
              />
            ) : (
              <Li
                icon={BookmarkPlus}
                name='加入書架'
                sub='有更新會通知你'
                right={false}
                disabled={!shelf}
                onClick={async () => {
                  setPanel(null);
                  const saved = await add({
                    title: record.title,
                    cover: record.cover,
                    sourceId: record.sourceId,
                    sourceName: record.sourceName,
                    mangaId: record.mangaId,
                    saveTime: Date.now(),
                    lastChapterId: record.chapterId,
                    lastChapterName: record.chapterName,
                  });
                  if (saved) toast('已加入書架');
                }}
              />
            )}
            {record.cover && (
              <Li
                icon={ImageIcon}
                name='看大張封面'
                right={false}
                onClick={() => setPanel({ kind: 'cover', record })}
              />
            )}
            <Li
              icon={Trash2}
              className='ui-bad-t ui-mg-dt'
              name='刪除這筆紀錄'
              sub='讀到哪會一起刪掉'
              right={false}
              onClick={() => void removeRecord(record)}
            />
          </List>
        </Sheet>
      )}
      {panel?.kind === 'swap' && record && (
        <MangaSwapSheet
          current={{
            id: record.mangaId,
            sourceId: record.sourceId,
            sourceName: record.sourceName,
            title: record.title,
            cover: record.cover,
          }}
          hrefFor={(version) => detailHref({ ...version, mangaId: version.id })}
          {...books}
          onClose={() => setPanel(null)}
        />
      )}
      {panel?.kind === 'cover' && record && (
        <ImageViewer
          isOpen
          onClose={() => setPanel(null)}
          imageUrl={record.cover}
          alt={`${record.title}的封面`}
        />
      )}
    </MangaFrame>
  );
}

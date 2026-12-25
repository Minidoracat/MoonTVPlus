'use client';

import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  ExternalLink,
  ImageOff,
  RefreshCw,
  Shield,
  Unplug,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type ComponentProps,
  type MouseEvent,
  useEffect,
  useState,
} from 'react';

import '@/styles/ui/manga.css';

import {
  fetchMangaChapterSummaries,
  fetchMangaVersions,
} from '@/lib/db.client';
import { goBack } from '@/lib/layers';
import type { MangaChapter, MangaSearchItem } from '@/lib/manga.types';
import { shortSourceName } from '@/lib/manga-alternative';
import {
  buildMangaAlternateSearchHref,
  buildMangaDetailHref,
  getMangaChapterLabel,
  isMangaVolumeChapter,
  splitMangaChapters,
} from '@/lib/manga-reader';
import { mangaVersionKey } from '@/lib/manga-search-view';
import {
  formatMangaSearchStatus,
  readMangaSourceHealth,
} from '@/lib/manga-source-health';

import MangaLoadingStatus from '@/components/manga/MangaLoadingStatus';
import {
  MANGA_SAFE_MODE_MESSAGE,
  MangaSafeModeOffButton,
} from '@/components/manga/MangaSafeMode';
import PageLayout from '@/components/PageLayout';
import { Bar, Btn, Empty, Li, List } from '@/components/ui';

type Go = (event: MouseEvent<HTMLElement>, href: string) => void;

/** 沒帶話數的來源最多當場問幾個，避免一次敲太多來源網站 */
const MAX_COUNT_ASK = 4;

/** 整話還沒打開：路由的 loading 和閱讀器自己都用這個，接手時畫面不會換 */
export function MangaReadWait({
  back = '/manga',
  ...status
}: Omit<ComponentProps<typeof MangaLoadingStatus>, 'handoff'> & {
  back?: string;
}) {
  const router = useRouter();
  return (
    <>
      <Btn
        kind='q'
        icon={ArrowLeft}
        className='ui-mg-bk1'
        onClick={() => goBack(router, back)}
      >
        返回
      </Btn>
      <div className='ui-mg-ct1'>
        <MangaLoadingStatus {...status} handoff='manga-read' />
      </div>
    </>
  );
}

/** 同一部在其他來源的版本，按了去那個來源的介紹頁 */
export function MangaOtherSources({
  title,
  sourceId,
  mangaId,
  returnTo,
  onGo,
}: {
  title: string;
  sourceId: string;
  mangaId: string;
  returnTo: string;
  onGo: Go;
}) {
  const [result, setResult] = useState<
    { versions: MangaSearchItem[]; similar: boolean } | 'loading' | 'error'
  >('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setResult('loading');
    const load = async () => {
      const { versions, similar } = await fetchMangaVersions(
        title,
        `${sourceId}+${mangaId}`
      );
      const others = versions.filter(
        (version) => version.sourceId !== sourceId
      );
      if (cancelled) return;
      setResult({ versions: others, similar });
      const unknown = others
        .filter((version) => version.latestChapterCount === undefined)
        .slice(0, MAX_COUNT_ASK);
      if (!unknown.length) return;
      // 問不到話數不影響換來源，那一列就不寫
      const summaries = await fetchMangaChapterSummaries(
        unknown.map((version) => ({
          sourceId: version.sourceId,
          mangaId: version.id,
        }))
      ).catch(() => ({}));
      if (cancelled) return;
      setResult({
        versions: others.map((version) => ({
          ...version,
          latestChapterCount:
            version.latestChapterCount ??
            (summaries as Record<string, { count: number }>)[
              mangaVersionKey(version)
            ]?.count,
        })),
        similar,
      });
    };
    load().catch(() => {
      if (!cancelled) setResult('error');
    });
    return () => {
      cancelled = true;
    };
  }, [attempt, mangaId, sourceId, title]);

  if (result === 'loading') {
    return (
      <p className='ui-dim ui-mg-gap' role='status'>
        正在看哪些來源也有這一部
      </p>
    );
  }
  const searchHref = buildMangaAlternateSearchHref(title);
  if (result === 'error' || !result.versions.length) {
    return (
      <div className='ui-mg-gap' role='status'>
        <p className='ui-dim'>
          {result === 'error'
            ? '其他來源的清單讀不到，看看網路是不是斷了。'
            : '已知的其他來源都沒有這一部，可以重新找一次。'}
        </p>
        <div className='ui-acts ui-mg-mid-a'>
          {result === 'error' ? (
            <Btn onClick={() => setAttempt((value) => value + 1)}>
              再找一次其他來源
            </Btn>
          ) : (
            <Btn href={searchHref} onClick={(event) => onGo(event, searchHref)}>
              到全部來源找
            </Btn>
          )}
        </div>
      </div>
    );
  }
  const health = readMangaSourceHealth();
  return (
    <List
      title={
        result.similar
          ? '這幾個來源有書名很像的，可能不是同一部'
          : '這幾個來源也有這一部'
      }
    >
      {result.versions.map((version) => {
        const status = formatMangaSearchStatus(
          undefined,
          health[version.sourceId]
        );
        const count = version.latestChapterCount;
        const href = buildMangaDetailHref({
          mangaId: version.id,
          sourceId: version.sourceId,
          title: version.title,
          cover: version.cover,
          sourceName: version.sourceName,
          returnTo,
        });
        return (
          <Li
            key={mangaVersionKey(version)}
            href={href}
            onClick={(event: MouseEvent<HTMLElement>) => onGo(event, href)}
            name={shortSourceName(version.sourceName)}
            sub={
              <>
                {result.similar && `${version.title}\u3000`}
                {count !== undefined &&
                  (count > 0 ? `共 ${count} 話` : '現在讀不到章節')}
              </>
            }
            right={
              <>
                {status && (
                  <small
                    className={
                      { good: 'ui-ok', slow: 'ui-warn-t', bad: 'ui-bad-t' }[
                        status.tone
                      ]
                    }
                  >
                    {status.label}
                  </small>
                )}
                <ChevronRight className='ui-ic ui-chev' aria-hidden />
              </>
            }
          />
        );
      })}
    </List>
  );
}

/** 整話打不開的原因；safe 是安全模式擋下、params 是網址不完整 */
export type MangaReadError =
  | 'safe'
  | 'params'
  | 'network'
  | 'empty'
  | 'denied'
  | 'source';

/** 整話打不開：再試一次、回介紹頁，下面列其他也有這一部的來源 */
export function MangaReadFail({
  error,
  title,
  chapterLabel,
  sourceName,
  savedPage,
  detailHref,
  onRetry,
  onGo,
  onDetail,
  others,
}: {
  error: MangaReadError;
  /** 安全模式開著時不要傳，書名不能露出來 */
  title: string;
  chapterLabel: string;
  sourceName: string;
  /** 上次讀到第幾頁（從 1 起算） */
  savedPage: number | null;
  detailHref: string;
  onRetry: () => void;
  onGo: Go;
  onDetail: (event: MouseEvent<HTMLElement>) => void;
  others: Omit<ComponentProps<typeof MangaOtherSources>, 'onGo'>;
}) {
  const reason = {
    network: '網路斷了，圖沒有載下來。',
    empty: `${sourceName}沒有給這一話的圖。`,
    denied: `這個帳號現在不能看${sourceName}，可能是登入過期，或站長把這個來源關掉了。`,
    source: `${sourceName}現在連不上。`,
  };
  return (
    <PageLayout
      className='ui-mg'
      title={title}
      back={error === 'params' ? '/manga' : detailHref}
      find='/manga/search'
      placeholder='找漫畫'
    >
      <div className='ui-mg-mid'>
        {error === 'safe' ? (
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
        ) : error === 'params' ? (
          <Empty
            icon={Unplug}
            title='這個網址少了資料'
            acts={
              <Btn kind='p' href='/manga'>
                回漫畫
              </Btn>
            }
          >
            不知道要打開哪一話。從書架或介紹頁再點一次就好。
          </Empty>
        ) : (
          <>
            <Empty
              icon={Unplug}
              title={`${chapterLabel}打不開`}
              acts={
                <>
                  <Btn kind='p' icon={RefreshCw} onClick={onRetry}>
                    再試一次
                  </Btn>
                  <Btn href={detailHref} onClick={onDetail}>
                    回漫畫介紹
                  </Btn>
                </>
              }
            >
              {reason[error]}
              {savedPage !== null && (
                <>
                  你看到第 <span className='ui-num'>{savedPage}</span>{' '}
                  頁，進度還在。
                </>
              )}
            </Empty>
            {others.title && <MangaOtherSources {...others} onGo={onGo} />}
          </>
        )}
      </div>
    </PageLayout>
  );
}

/** 只有這一頁沒載到；其他頁照樣能看 */
export function MangaPageFail({
  page,
  onRetry,
}: {
  page: number;
  onRetry: () => void;
}) {
  return (
    <div className='ui-mg-bad'>
      <Empty
        icon={ImageOff}
        title={`第 ${page} 頁沒有載入`}
        acts={
          <Btn kind='p' icon={RefreshCw} onClick={onRetry}>
            重新載入這一頁
          </Btn>
        }
      >
        其他頁都還在，可以先往下讀。
      </Empty>
    </div>
  );
}

/** 最後一頁後面那一塊：整部看到哪、讀下一話 */
export function MangaReadEnd({
  chapterId,
  chapterName,
  chapters,
  next,
  nextHref,
  loading,
  error,
  commentsUrl,
  detailHref,
  onNext,
  onRetry,
  onDetail,
}: {
  chapterId: string;
  chapterName: string;
  /** 由舊到新；還在讀或讀不到時是空的 */
  chapters: MangaChapter[];
  next: MangaChapter | null;
  nextHref?: string;
  loading: boolean;
  error: string;
  commentsUrl?: string;
  detailHref: string;
  onNext: (event: MouseEvent<HTMLElement>) => void;
  onRetry: () => void;
  onDetail: (event: MouseEvent<HTMLElement>) => void;
}) {
  const inVolumes = isMangaVolumeChapter(chapterName);
  const unit = inVolumes ? '卷' : '話';
  const { talks, volumes } = splitMangaChapters(chapters);
  const list = inVolumes ? volumes : talks;
  const read = list.findIndex((chapter) => chapter.id === chapterId) + 1;
  const left = list.length - read;
  return (
    <div className='ui-mg-eb'>
      <div role='status'>
        <h2>{getMangaChapterLabel(chapterName)}讀完了</h2>
        <p className='ui-dim'>
          {loading ? (
            '正在確認後面還有沒有。'
          ) : error ? (
            `${error}後面還有沒有，現在不知道。`
          ) : read > 0 && left > 0 ? (
            <>
              後面還有 <span className='ui-num'>{left}</span> {unit}。
            </>
          ) : next ? (
            '後面還有。'
          ) : (
            `這是最新的一${unit}，後面還沒有。`
          )}
        </p>
      </div>
      {read > 0 && <Bar value={read / list.length} label='整部看到哪' />}
      {loading ? (
        <Btn kind='p' wide busy>
          正在確認下一話
        </Btn>
      ) : error ? (
        <Btn kind='p' wide icon={RefreshCw} onClick={onRetry}>
          再確認一次
        </Btn>
      ) : (
        next && (
          <Btn kind='p' wide icon={BookOpen} href={nextHref} onClick={onNext}>
            {`讀下一${
              isMangaVolumeChapter(next.name) === inVolumes ? unit : '個'
            }\u3000${getMangaChapterLabel(next.name)}`}
          </Btn>
        )
      )}
      <div className='ui-mg-e2'>
        <Btn href={detailHref} onClick={onDetail}>
          回漫畫介紹
        </Btn>
        {commentsUrl && (
          <Btn icon={ExternalLink} href={commentsUrl} newTab>
            看來源網站的留言
          </Btn>
        )}
      </div>
    </div>
  );
}

'use client';

import clsx from 'clsx';
import {
  ArrowLeft,
  Check,
  Heart,
  Play,
  RefreshCw,
  Replace,
  Search,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import {
  deleteFavorites,
  generateStorageKey,
  saveFavorite,
} from '@/lib/db.client';
import { isDubSet, isOtherDub, sameFile } from '@/lib/dub';
import { isRemake } from '@/lib/film';
import { goBack } from '@/lib/layers';
import { recordProgress, resumeSpot } from '@/lib/play-link';
import {
  type TVDetailMetadata,
  fetchTVDetailMetadata,
} from '@/lib/tv-detail-metadata';
import { getTVSearchType, getTVSearchYear } from '@/lib/tv-search';
import {
  getActiveTVBoxBridgeLine,
  getTVBoxBridgeLines,
  isTVBoxBridgeSource,
} from '@/lib/tvbox-bridge.shared';
import type { SearchResult } from '@/lib/types';
import { isAdultType } from '@/lib/yellow';
import { useFavorites, usePlayRecords } from '@/hooks/useMine';

import { loadTVDetail } from '@/components/tv/loadDetail';
import {
  getTVEpisodeName,
  getTVErrorMessage,
} from '@/components/tv/player/utils';
import TVLayout from '@/components/tv/TVLayout';
import TVSources, {
  loadPlayable,
  sortSources,
  sourceKey,
  useSourceTests,
} from '@/components/tv/TVSources';
import { TVBtn, TVChip, TVHead, TVPane } from '@/components/tv/ui';
import { Act, Bar, Pic, Rate } from '@/components/ui';

/** 一次列幾集。六格一排，三十集剛好五排 */
const SEGMENT = 30;

const savedKey = (item: SearchResult) =>
  generateStorageKey(item.source, item.id);

function TVDetail() {
  const router = useRouter();
  const search = useSearchParams();
  const asked = {
    source: search.get('source'),
    id: search.get('id'),
    title: search.get('title'),
    fileName: search.get('fileName'),
    line: search.get('line'),
    year: search.get('year'),
    stype: search.get('stype'),
    searchQuery: search.get('q'),
  };
  const [found, setFound] = useState<SearchResult[] | null>(null);
  /** 還有別的來源沒回話 */
  const [searching, setSearching] = useState(true);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  const [metadata, setMetadata] = useState<TVDetailMetadata | null>(null);
  const [badArt, setBadArt] = useState<string[]>([]);
  /** 自己挑的來源和線路；沒挑就用看過的那個，再來是測起來最順的（best） */
  const [picked, setPicked] = useState('');
  /** 那個來源放了幾種配音時，挑的是第幾個檔 */
  const [pickedFile, setPickedFile] = useState<number>();
  const [best, setBest] = useState('');
  const [pickedLine, setPickedLine] = useState('');
  const [pane, setPane] = useState(false);
  /** 換來源面板裡，線路打開的是哪個來源 */
  const [open, setOpen] = useState('');
  const [linesState, setLinesState] = useState<
    'loading' | 'error' | 'empty' | undefined
  >();
  const latestOpen = useRef('');
  const episodeList = useRef<HTMLElement>(null);
  const [segment, setSegment] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const { tests, testing, run } = useSourceTests();
  const records = usePlayRecords();
  const favorites = useFavorites();

  const query = search.toString();
  useEffect(() => {
    const quit = new AbortController();
    setFound(null);
    setSearching(true);
    setError('');
    setPicked('');
    setPickedFile(undefined);
    setPickedLine('');
    setBest('');
    setSegment(null);
    run([], true);
    loadTVDetail(
      asked,
      (sources) => {
        // 已經補過線路的那幾個留著
        setFound((now) =>
          sources.map(
            (item) =>
              now?.find((old) => sourceKey(old) === sourceKey(item)) ?? item
          )
        );
        run(sources);
      },
      quit.signal
    )
      .catch((reason) => {
        if (!quit.signal.aborted) {
          setError(getTVErrorMessage(reason, '現在讀不到這部片，等一下再試'));
        }
      })
      .finally(() => {
        if (!quit.signal.aborted) setSearching(false);
      });
    return () => quit.abort();
    // asked 每次都是新的物件，看網址有沒有變就好
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, run, round]);

  const detail = found?.[0];
  const title = asked.title?.trim() || detail?.title.trim() || '';
  useEffect(() => {
    let alive = true;
    setMetadata(null);
    setBadArt([]);
    fetchTVDetailMetadata(title).then((data) => {
      if (alive) setMetadata(data);
    });
    return () => {
      alive = false;
    };
  }, [title]);

  // 測速時會順便補齊集數和線路
  const sources = (found ?? []).map((item) => {
    const tested = tests.get(sourceKey(item))?.item;
    return tested?.episodes?.length ? tested : item;
  });
  const keys = sources.map(savedKey);
  const record = records?.find(({ key }) => keys.includes(key));
  const saved = favorites?.filter(({ key }) => keys.includes(key)) ?? [];

  // 其他配音版列出來給人選，不自動換過去
  const same = sources.filter((item) => !isOtherDub(item, title));
  const [smoothest] = sortSources(same.length ? same : sources, tests);
  const smoothestKey = smoothest && sourceKey(smoothest);
  useEffect(() => {
    // 正在選集數的時候不換來源，集數才不會在眼前變掉
    if (
      smoothestKey &&
      !episodeList.current?.contains(document.activeElement)
    ) {
      setBest(smoothestKey);
    }
  }, [smoothestKey]);
  const current =
    sources.find((item) => sourceKey(item) === picked) ??
    // 影庫裡點的是某一個檔案，不能自己換成別的來源，看過別的來源也一樣
    (asked.fileName ? sources[0] : undefined) ??
    sources.find((item) => savedKey(item) === record?.key) ??
    sources.find((item) => sourceKey(item) === best) ??
    sources[0];
  const currentKey = current && sourceKey(current);
  const wantedLine =
    pickedLine ||
    (current?.source === asked.source && current?.id === asked.id
      ? asked.line
      : '') ||
    (current && savedKey(current) === record?.key ? record?.line : '');
  const line =
    current &&
    getActiveTVBoxBridgeLine({
      ...current,
      activeLine: wantedLine || current.activeLine,
    });
  const episodes = line?.episodes ?? current?.episodes ?? [];
  const names = line?.episodes_titles ?? current?.episodes_titles ?? [];

  const film =
    (asked.stype || (current && getTVSearchType(current))) === 'movie';
  /** 電影只有一個檔案，不用選集 */
  const solo = film && episodes.length < 2;
  const first = current?.initialEpisodeIndex ?? 0;
  /** 紀錄裡的第幾集，在現在選的來源是第幾個檔 */
  const fileOf = (index: number) =>
    sameFile(
      episodes.length,
      index,
      sources.find((item) => savedKey(item) === record?.key)?.episodes_titles
    );
  const watched = record ? fileOf(record.index - 1) : -1;
  // 看完一種配音，下次不接另一種
  const last =
    record &&
    resumeSpot(
      record,
      isDubSet(names) ? record.index : episodes.length || undefined
    );
  const spot = last && { ...last, index: fileOf(last.index) };
  /** 上次那一集看完了：打勾，從下一集開始 */
  const done = spot?.done;
  // 影庫裡點的是某一個檔案，就播那一個，不管上次看到哪
  const wanted = pickedFile ?? (spot && !asked.fileName ? spot.index : first);
  // 換到的來源集數可能比較少
  const start = episodes.length
    ? Math.min(wanted, episodes.length - 1)
    : wanted;
  const resume = watched === start;
  const shown = segment ?? Math.floor(Math.max(0, start) / SEGMENT);

  const openLines = async (item: SearchResult) => {
    const key = sourceKey(item);
    latestOpen.current = key;
    setOpen(key);
    setLinesState(undefined);
    if (getTVBoxBridgeLines(item).length) return;
    setLinesState('loading');
    let state: typeof linesState;
    try {
      const full = await loadPlayable(item);
      setFound(
        (now) =>
          now?.map((other) => (sourceKey(other) === key ? full : other)) ?? null
      );
      if (!getTVBoxBridgeLines(full).length) state = 'empty';
    } catch {
      state = 'error';
    }
    if (latestOpen.current === key) setLinesState(state);
  };

  const pick = (item: SearchResult, name = '', file?: number) => {
    if (isTVBoxBridgeSource(item.source) && !name) {
      void openLines(item);
      return;
    }
    setPicked(sourceKey(item));
    setPickedFile(file);
    setPickedLine(name);
    setSegment(null);
    setPane(false);
  };

  /** 沒給 index 就是接著看 */
  const play = (index?: number) => {
    if (!current) return;
    const params = new URLSearchParams({
      source: current.source,
      id: current.id,
      title: current.title,
      // 片單寫的年份對不上來源時，用來源的，播放頁才列得出其他來源
      year:
        asked.year && !isRemake(asked.year, current.year)
          ? asked.year
          : getTVSearchYear(current),
      stype: asked.stype || getTVSearchType(current),
    });
    if (asked.searchQuery) params.set('q', asked.searchQuery);
    if (index !== undefined) params.set('index', String(index));
    else if (
      spot &&
      (savedKey(current) !== record.key || pickedFile !== undefined)
    ) {
      // 換了來源，播放頁找不到它的紀錄。先寫一筆的話，來源是壞的也會留下來，所以帶在網址上
      params.set('index', String(pickedFile ?? spot.index));
      params.set('t', String(Math.floor(spot.at)));
    } else if (pickedFile !== undefined) {
      params.set('index', String(pickedFile));
    }
    if (line) params.set('line', line.name);
    // 播出來之後，原本那個來源的紀錄要搬過來。這裡集數不夠、自己選了別集時不搬，原本看到哪裡要留著
    if (
      spot &&
      savedKey(current) !== record.key &&
      (index === undefined || spot.index < episodes.length)
    ) {
      params.set('from', record.key);
    }
    if (
      asked.fileName &&
      current.source === asked.source &&
      current.id === asked.id
    ) {
      params.set('fileName', asked.fileName);
    }
    router.push(`/tv/play?${params}`);
  };

  const toggleFavorite = async () => {
    if (!current) return;
    setSaving(true);
    setSaveError(false);
    try {
      if (saved.length) {
        await deleteFavorites(saved.map(({ key }) => key));
      } else {
        await saveFavorite(current.source, current.id, {
          title,
          source_name: current.source_name || current.source,
          year:
            asked.year ||
            metadata?.releaseDate?.slice(0, 4) ||
            getTVSearchYear(current),
          cover: current.poster || metadata?.poster || '',
          total_episodes: episodes.length || 1,
          save_time: Date.now(),
          search_title: asked.searchQuery || title,
          vod_remarks: current.vod_remarks,
          is_adult: isAdultType(current.type_name) || undefined,
        });
      }
    } catch {
      setSaveError(true);
    }
    setSaving(false);
  };

  const back = (
    <TVBtn sm icon={ArrowLeft} onClick={() => goBack(router, '/tv')}>
      返回
    </TVBtn>
  );

  if (error) {
    return (
      <TVLayout bare className='ui-tv-dt'>
        <div className='ui-tv-dtx'>
          {back}
          <h1>{title || '讀不到這部片'}</h1>
          <p className='ui-tv-desc' role='alert'>
            {error}
          </p>
          <div className='ui-tv-btns' data-tv-row data-tv-first>
            <TVBtn
              icon={RefreshCw}
              onClick={() => setRound((value) => value + 1)}
            >
              再試一次
            </TVBtn>
            <TVBtn
              icon={Search}
              href={`/tv/search?q=${encodeURIComponent(title)}`}
            >
              用片名搜尋
            </TVBtn>
          </div>
        </div>
      </TVLayout>
    );
  }

  const arts = [metadata?.backdrop, metadata?.poster, detail?.poster].filter(
    (url): url is string => Boolean(url)
  );
  const art =
    arts.find((url) => !badArt.includes(url)) ?? arts[arts.length - 1];
  const year = [
    metadata?.releaseDate?.slice(0, 4),
    detail?.year,
    asked.year,
  ].find((value) => value && /^\d{4}$/.test(value));
  let count = /更新/.test(current?.vod_remarks ?? '')
    ? `更新到第 ${episodes.length} 集`
    : `全 ${episodes.length} 集`;
  if (film) count = '電影';
  // 搜尋給的結果有的沒附集數，測試時才會補上
  else if (!episodes.length) count = '劇集';
  const from =
    current &&
    ['目前用', current.source_name || current.source, line && '　', line?.name]
      .filter(Boolean)
      .join('');
  const kinds =
    metadata?.genres
      ?.slice(0, 3)
      .map(({ name }) => name)
      .join('　') || detail?.type_name;
  let go = film ? '播放' : `播放第 ${start + 1} 集`;
  if (resume) go = film ? '接著看' : `從第 ${start + 1} 集接著看`;
  if (resume && done) go = '再看一次';
  const desc = (metadata?.overview || detail?.desc || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const opened = sources.find((item) => sourceKey(item) === open);

  return (
    <TVLayout
      bare
      // 紀錄也到了才停上去，主按鈕的字才不會在眼前換掉
      ready={Boolean(found && records)}
      className={clsx('ui-tv-dt', solo && 'ui-solo')}
    >
      <div
        className='ui-tv-art'
        onErrorCapture={() => art && setBadArt((urls) => [...urls, art])}
      >
        {art && <Pic key={art} src={art} kind='b' eager />}
      </div>
      <main className='ui-tv-dtx' aria-busy={!found}>
        {back}
        <h1 className={clsx(Array.from(title).length > 8 && 'ui-long')}>
          {title}
        </h1>
        <p className='ui-tv-meta'>
          <Rate value={metadata?.rating} />
          {kinds && <span>{kinds}</span>}
          {year && <span className='ui-num'>{year}</span>}
          {found && <span>{count}</span>}
        </p>
        {found ? (
          <p className='ui-tv-desc'>{desc}</p>
        ) : (
          <p className='ui-tv-desc' role='status'>
            正在找這部片的來源
          </p>
        )}
        {found && records && (
          <div className='ui-tv-btns' data-tv-row data-tv-first>
            <TVBtn
              className='ui-tv-play'
              icon={Play}
              // 集數不夠時由播放頁決定先播哪一集，原本看到哪裡才不會被蓋掉
              onClick={() =>
                play(record && asked.fileName && !resume ? start : undefined)
              }
            >
              {go}
            </TVBtn>
            <TVBtn
              icon={Replace}
              onClick={() => {
                setOpen(currentKey ?? '');
                setLinesState(undefined);
                setPane(true);
              }}
            >
              換來源
            </TVBtn>
            <TVBtn
              className='ui-tv-heart'
              icon={Heart}
              on={saved.length > 0}
              busy={saving || !favorites}
              onClick={toggleFavorite}
            >
              {saved.length ? '已收藏' : '收藏'}
            </TVBtn>
          </div>
        )}
        {saveError && (
          <p className='ui-tv-bad' role='alert'>
            收藏沒有存成功，再按一次試試。
          </p>
        )}
        {solo && from && <p className='ui-tv-note ui-tv-one'>{from}</p>}
      </main>

      {found && !solo && episodes.length > 0 && (
        <section ref={episodeList} className='ui-tv-dep' aria-label='選集'>
          <TVHead
            right={
              <>
                {episodes.length > SEGMENT && (
                  <div className='ui-tv-segs' data-tv-row>
                    {Array.from(
                      { length: Math.ceil(episodes.length / SEGMENT) },
                      (_, at) => (
                        <TVChip
                          key={at}
                          on={at === shown}
                          onClick={() => setSegment(at)}
                        >
                          {at * SEGMENT + 1}–
                          {Math.min((at + 1) * SEGMENT, episodes.length)}
                        </TVChip>
                      )
                    )}
                  </div>
                )}
                <span className='ui-tv-note'>{from}</span>
              </>
            }
          >
            選集
          </TVHead>
          <div className='ui-tv-eps'>
            {episodes
              .slice(shown * SEGMENT, (shown + 1) * SEGMENT)
              .map((_, place) => {
                const at = shown * SEGMENT + place;
                const name = getTVEpisodeName(names[at], at);
                const on = at === watched;
                const seen = at < watched || (on && done);
                return (
                  <Act
                    key={at}
                    data-tv-key={`episode-${at}`}
                    aria-current={on || undefined}
                    className={clsx(
                      'ui-tv-ep',
                      seen && 'ui-seen',
                      on && 'ui-on'
                    )}
                    onClick={() =>
                      // 剛在換來源選了別的配音，又回來點這一個，以這一個為準
                      play(
                        on && !done && pickedFile === undefined ? undefined : at
                      )
                    }
                  >
                    {name ? (
                      <>
                        <span className='ui-num'>{at + 1}</span>
                        <b>{name}</b>
                      </>
                    ) : (
                      <b>第 {at + 1} 集</b>
                    )}
                    {seen && (
                      <>
                        <Check className='ui-ic' aria-hidden />
                        <span className='ui-vh'>看過了</span>
                      </>
                    )}
                    {on && !done && record && (
                      <Bar
                        value={recordProgress(record).progress}
                        label='看到哪裡'
                      />
                    )}
                  </Act>
                );
              })}
          </div>
        </section>
      )}

      {pane && (
        <TVPane title='換來源' onClose={() => setPane(false)}>
          <TVSources
            sources={sources}
            current={currentKey}
            file={start}
            open={open}
            tests={tests}
            testing={testing}
            onRetest={() => run(sources, true)}
            note={searching && `找到 ${sources.length} 個來源，還在找`}
            onPick={(item, file) => pick(item, '', file)}
            lines={opened && getTVBoxBridgeLines(opened)}
            line={line?.name}
            linesState={linesState}
            onPickLine={(name) => opened && pick(opened, name)}
            onRetryLines={() => opened && openLines(opened)}
          />
        </TVPane>
      )}
    </TVLayout>
  );
}

export default function TVDetailPage() {
  return (
    <Suspense fallback={null}>
      <TVDetail />
    </Suspense>
  );
}

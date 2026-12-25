'use client';

import clsx from 'clsx';
import { ListVideo, RefreshCw, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { loadTraditionalToSimplifiedConverter } from '@/lib/danmaku/traditional-to-simplified';
import { addSearchHistory, getSearchHistory } from '@/lib/db.client';
import {
  getTVSearchGroupKey,
  getTVSearchType,
  getTVSearchYear,
  uniqueTVSearchSources,
} from '@/lib/tv-search';
import { parseTVBoxBridgeEpisodeCount } from '@/lib/tvbox-bridge.shared';
import type { SearchResult } from '@/lib/types';

import { focusTV } from '@/components/tv/keys';
import {
  cacheTVSearchResults,
  getCachedSearchResults,
} from '@/components/tv/player/utils';
import { namedLike, searchTV } from '@/components/tv/searchStream';
import TVCard from '@/components/tv/TVCard';
import TVLayout from '@/components/tv/TVLayout';
import { tvBlanks } from '@/components/tv/TVRow';
import { sourceKey } from '@/components/tv/TVSources';
import { TVBtn, TVHead, TVKeyHint, TVQr } from '@/components/tv/ui';
import { usePhoneRemote } from '@/components/tv/usePhoneRemote';
import { Act } from '@/components/ui';

const HOT = [
  '慶餘年',
  '流浪地球',
  '繁花',
  '甄嬛傳',
  '鬼滅之刃',
  '歌手',
  '三體',
  '權力的遊戲',
];
const WAIT_MS = 600;

interface Found {
  text: string;
  /** 真的拿去問來源的字，詳情頁用同一個字才拿得到快取 */
  query: string;
  /** null 是一部都還沒找到 */
  results: SearchResult[] | null;
  /** 來源給的全部，片名對不上的也在：找演員名字時會用到 */
  all?: SearchResult[];
  state: 'busy' | 'done' | 'failed';
}

/** 同一部片的不同來源併成一張卡 */
const toCards = ({ results, query }: Found) => {
  const groups = new Map<string, SearchResult[]>();
  results?.forEach((item) => {
    const key = getTVSearchGroupKey(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  });
  return Array.from(groups, ([key, items]) => {
    const group = uniqueTVSearchSources(items);
    const [first] = group;
    const type = getTVSearchType(first);
    const year = group.map(getTVSearchYear).find((y) => y !== 'unknown');
    const episodes = Math.max(
      ...group.map((item) =>
        Math.max(
          item.episodes?.length ?? 0,
          item.vod_total ?? 0,
          parseTVBoxBridgeEpisodeCount(item.vod_remarks)
        )
      )
    );
    const running = group.some((item) => /更新/.test(item.vod_remarks ?? ''));
    return {
      item: {
        id: key,
        title: first.title,
        poster: group.find((item) => item.poster)?.poster,
      },
      href: `/tv/detail?${new URLSearchParams({
        title: first.title,
        year: year ?? 'unknown',
        stype: type,
        q: query,
        source: first.source,
        id: first.id,
      })}`,
      meta:
        type === 'movie'
          ? '電影'
          : episodes < 2
          ? '劇集'
          : running
          ? `更新到第 ${episodes} 集`
          : `劇集\u3000全 ${episodes} 集`,
      more: [year, `${group.length} 個來源`].filter(Boolean).join('　'),
    };
  });
};

const setUrl = (text: string) =>
  window.history.replaceState(
    window.history.state,
    '',
    text ? `/tv/search?q=${encodeURIComponent(text)}` : '/tv/search'
  );

function Words({
  words,
  onPick,
}: {
  words: string[];
  onPick: (word: string) => void;
}) {
  return (
    <div className='ui-tv-words'>
      {words.map((word) => (
        <Act key={word} className='ui-tv-w' onClick={() => onPick(word)}>
          <span>{word}</span>
        </Act>
      ))}
    </div>
  );
}

export default function TVSearchPage() {
  const [text, setText] = useState('');
  /** 正在打字：片子排成一列，留下半個畫面給鍵盤 */
  const [typing, setTyping] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const remote = usePhoneRemote();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const empty = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const stop = useRef<AbortController>();
  /** 按了完成或點了詞：找到之後直接停在第一部，沒找到就停在底下的按鈕 */
  const toFirst = useRef(false);

  const cards = useMemo(() => (found ? toCards(found) : []), [found]);

  const run = async (value: string, first = false) => {
    window.clearTimeout(timer.current);
    stop.current?.abort();
    stop.current = new AbortController();
    const { signal } = stop.current;
    toFirst.current = first;
    const wanted = value.trim();
    setUrl(wanted);
    if (!wanted) {
      setFound(null);
      return;
    }
    if (first) addSearchHistory(wanted).catch(() => undefined);
    const show = (
      query: string,
      results: SearchResult[] | null,
      state: Found['state'] = 'busy',
      all?: SearchResult[]
    ) => {
      if (!signal.aborted)
        setFound({ text: wanted, query, results, state, all });
    };
    show(wanted, null);
    try {
      const simplify =
        (await loadTraditionalToSimplifiedConverter()) ??
        ((value: string) => value);
      const plain = simplify(wanted);
      const find = async (query: string) => {
        const all = await searchTV(
          query,
          (some) => {
            const named = namedLike(some, plain, simplify);
            show(query, named.length ? named : null);
          },
          signal
        );
        return { query, all, named: namedLike(all, plain, simplify, true) };
      };
      let { query, named, all } = await find(plain);
      // 少數來源的片名本來就是繁體
      if (!named.length && plain !== wanted) {
        try {
          const other = await find(wanted);
          if (other.named.length || !all.length) ({ query, named } = other);
          const seen = new Set(all.map(sourceKey));
          all = all.concat(
            other.all.filter((item) => !seen.has(sourceKey(item)))
          );
          // 詳情頁用同一個字找來源，兩次找到的都要在裡面
          if (getCachedSearchResults(query)) cacheTVSearchResults(query, all);
        } catch (reason) {
          // 第一次有找到東西，這次沒找成功也還有得看
          if (!all.length) throw reason;
        }
      }
      show(query, named, 'done', all);
    } catch {
      show(wanted, null, 'failed');
    }
  };

  /** 停手一下再找。只打一個字太多片，要按完成才找 */
  const runSoon = (value: string) => {
    window.clearTimeout(timer.current);
    const wanted = value.trim();
    if (!wanted) run('');
    else if (Array.from(wanted).length > 1 && wanted !== found?.text) {
      timer.current = window.setTimeout(() => run(wanted), WAIT_MS);
    }
  };

  const pick = (word: string) => {
    setText(word);
    setTyping(false);
    run(word, true);
    input.current?.focus();
  };

  useEffect(() => {
    getSearchHistory()
      .then((words) => setHistory(words.slice(0, 20)))
      .catch(() => undefined);
    const word = new URLSearchParams(window.location.search).get('q');
    if (word) {
      setText(word);
      run(word);
    }
    return () => {
      stop.current?.abort();
      window.clearTimeout(timer.current);
    };
    // 只在進頁時看一次網址
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const over = found && found.state !== 'busy';
    if (!toFirst.current || !(cards.length || over)) return;
    toFirst.current = false;
    // 等的時候已經自己移開了，就不要搶
    if (document.activeElement !== input.current) return;
    const first = (list.current ?? empty.current)?.querySelector<HTMLElement>(
      'a, button'
    );
    if (first) focusTV(first);
  }, [cards, found]);

  const phase = !found ? 'idle' : typing ? 'typing' : 'results';
  const failed = found?.state === 'failed';
  const none = found && found.state !== 'busy' && !found.results?.length;
  const status = failed
    ? '沒有找成功'
    : !found?.results
    ? '正在找'
    : `找到 ${cards.length} 部${found.state === 'busy' ? '，還在找' : ''}`;

  return (
    <TVLayout
      className={clsx(phase === 'typing' && 'ui-tv-typing')}
      ready={!found || found.results !== null || failed}
    >
      <div
        className={clsx(
          phase === 'idle' && 'ui-tv-find',
          phase === 'typing' && 'ui-tv-ty'
        )}
      >
        <div className={clsx(phase === 'results' && 'ui-tv-top')}>
          {phase === 'idle' && <h1>想看什麼？</h1>}
          <form
            role='search'
            onSubmit={(event) => {
              event.preventDefault();
              setTyping(false);
              const card = list.current?.querySelector<HTMLElement>('a');
              if (text.trim() === found?.text && card) focusTV(card);
              else run(text, true);
            }}
          >
            <label className='ui-tv-in'>
              <Search className='ui-ic' aria-hidden />
              <input
                ref={input}
                data-tv-first={found ? undefined : true}
                data-tv-key='input'
                value={text}
                aria-label='片名'
                placeholder='輸入片名'
                enterKeyHint='search'
                autoComplete='off'
                onChange={(event) => {
                  setText(event.target.value);
                  setTyping(true);
                  // 注音、拼音還沒選好字
                  if (!(event.nativeEvent as InputEvent).isComposing) {
                    runSoon(event.target.value);
                  }
                }}
                onCompositionEnd={(event) => runSoon(event.currentTarget.value)}
                onBlur={() => setTyping(false)}
              />
            </label>
          </form>
          {phase === 'idle' && (
            <p className='ui-tv-note'>
              按確定打開鍵盤，邊打邊出現結果，繁體、簡體都找得到。鍵盤沒出來的話，用手機打字。
            </p>
          )}
          {phase === 'idle' && (
            <div className='ui-tv-hand'>
              <TVQr data={remote.url} size={264} label='用手機打字的 QR 碼' />
              <div>
                <h2>用手機打字</h2>
                <p>
                  {remote.lan
                    ? '手機和電視連同一個 Wi-Fi，掃這個碼，在手機上打片名。'
                    : '手機登入同一個帳號，掃這個碼，在手機上打片名。'}
                </p>
              </div>
            </div>
          )}
          {found && !(none && phase === 'results') && (
            <p className='ui-tv-count' role='status'>
              {status}
            </p>
          )}
          {phase === 'typing' && (
            <TVKeyHint name='完成'>收起鍵盤，去選片</TVKeyHint>
          )}
        </div>

        {phase === 'idle' && (
          <div>
            {history.length > 0 && (
              <>
                <TVHead>最近找過</TVHead>
                <Words words={history} onPick={pick} />
              </>
            )}
            <TVHead>大家在找</TVHead>
            <Words words={HOT} onPick={pick} />
          </div>
        )}
        {found && !none && (
          <div
            ref={list}
            className={phase === 'typing' ? 'ui-tv-row' : 'ui-tv-grid'}
            data-tv-row
            data-tv-first
            aria-busy={found.state === 'busy'}
            onClick={() => {
              addSearchHistory(found.text).catch(() => undefined);
            }}
          >
            {found.results
              ? cards.map((card) => <TVCard key={card.item.id} {...card} />)
              : tvBlanks(12)}
          </div>
        )}
        {found && none && (
          <div ref={empty} className='ui-tv-none'>
            <h1>{failed ? '沒有找成功' : `找不到「${found.text}」`}</h1>
            <p role='alert'>
              {failed
                ? '看看電視有沒有連上網路，再找一次。'
                : '看看有沒有打錯字，或只打片名的前兩個字。'}
            </p>
            {phase === 'results' && (
              <>
                <div className='ui-tv-btns' data-tv-row data-tv-first>
                  {failed && (
                    <TVBtn
                      icon={RefreshCw}
                      onClick={() => {
                        input.current?.focus();
                        run(found.text, true);
                      }}
                    >
                      再找一次
                    </TVBtn>
                  )}
                  <TVBtn
                    icon={Search}
                    onClick={() => {
                      input.current?.focus();
                      input.current?.select();
                    }}
                  >
                    改一下再找
                  </TVBtn>
                  {Boolean(found.all?.length) && (
                    <TVBtn
                      icon={ListVideo}
                      onClick={() => {
                        input.current?.focus();
                        toFirst.current = true;
                        setFound({ ...found, results: found.all ?? [] });
                      }}
                    >
                      片名對不上的也看看
                    </TVBtn>
                  )}
                </div>
                <TVHead>大家在找</TVHead>
                <Words words={HOT} onPick={pick} />
              </>
            )}
          </div>
        )}
      </div>
    </TVLayout>
  );
}

'use client';

import clsx from 'clsx';
import { Check, Gauge, RefreshCw } from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { dubLabel, playsOf } from '@/lib/dub';
import {
  type TVBoxBridgeLine,
  getTVBoxBridgeLines,
  isTVBoxBridgeSource,
} from '@/lib/tvbox-bridge.shared';
import type { SearchResult } from '@/lib/types';
import { useDubs } from '@/hooks/useDubs';

import { Act } from '@/components/ui';

import { probeTVSource } from './player/probe';
import { fetchTVSourceDetail, getTVErrorMessage } from './player/utils';
import { TVBtn, TVChip } from './ui';

export interface SourceTest {
  status: 'wait' | 'ok' | 'unknown' | 'bad';
  quality?: string;
  /** 每秒幾 KB；0 是測不出來 */
  speed: number;
  ping: number;
  score: number;
  /** 連不上或測不出來的原因 */
  reason?: string;
  /** 測得通的那條線路 */
  line?: string;
  /** 補齊集數和線路之後的來源 */
  item: SearchResult;
}

export const sourceKey = (item: Pick<SearchResult, 'source' | 'id'>) =>
  `${item.source}-${item.id}`;

const QUALITY: Record<string, number> = {
  '4K': 100,
  '2K': 85,
  '1080p': 75,
  '720p': 60,
  '480p': 40,
  SD: 20,
};

const toKBps = (text: string) => {
  const value = parseFloat(text);
  if (!(value > 0)) return 0;
  return text.endsWith('MB/s') ? value * 1024 : value;
};

const loading = new Map<string, Promise<SearchResult>>();

/** 搜尋結果可能沒有集數或線路，缺了才去問那個來源 */
export const loadPlayable = (item: SearchResult) => {
  const full = isTVBoxBridgeSource(item.source)
    ? getTVBoxBridgeLines(item).length
    : item.episodes?.length;
  if (full) return Promise.resolve(item);
  const key = sourceKey(item);
  const pending =
    loading.get(key) ??
    fetchTVSourceDetail({
      source: item.source,
      id: item.id,
      title: item.title,
      line: item.activeLine,
    })
      .then((detail) => ({ ...item, ...detail }))
      .finally(() => loading.delete(key));
  loading.set(key, pending);
  return pending;
};

const testOne = async (source: SearchResult): Promise<SourceTest> => {
  let item = source;
  const failed = { speed: 0, ping: 0, score: 0 };
  try {
    item = await loadPlayable(source);
    const found = await probeTVSource(item);
    if (found.status !== 'ok') {
      return {
        ...failed,
        item: found.item,
        status: found.status === 'fail' ? 'bad' : 'unknown',
        reason: getTVErrorMessage(found.reason, '這個來源現在連不上'),
        line: found.line,
      };
    }
    const { quality, loadSpeed, pingTime } = found.result;
    return {
      status: 'ok',
      quality: QUALITY[quality] ? quality : undefined,
      speed: toKBps(loadSpeed),
      ping: pingTime,
      score: 0,
      line: found.line,
      item: found.item,
    };
  } catch (error) {
    return {
      ...failed,
      item,
      status: 'bad',
      reason: getTVErrorMessage(error, '這個來源現在連不上'),
    };
  }
};

/** 畫質 4 成、速度 4 成、反應 2 成，再加上站長給的權重 */
const withScores = (tests: Map<string, SourceTest>) => {
  const good = Array.from(tests.values()).filter(
    (test) => test.status === 'ok'
  );
  const fastest = Math.max(1, ...good.map((test) => test.speed));
  const pings = good.map((test) => test.ping).filter((ping) => ping > 0);
  const nearest = Math.min(...pings);
  const spread = Math.max(...pings) - nearest;
  good.forEach((test) => {
    let reply = 0;
    if (test.ping > 0) {
      reply = spread ? 100 - ((test.ping - nearest) / spread) * 100 : 100;
    }
    test.score =
      (QUALITY[test.quality ?? ''] ?? 0) * 0.4 +
      (test.speed ? (test.speed / fastest) * 100 : 30) * 0.4 +
      reply * 0.2 +
      (test.item.weight ?? 0);
  });
  return tests;
};

/**
 * 測試每個來源順不順，一次最多四個。放在面板外面，關掉面板結果還在。
 * run 只測還沒測過的；force 是全部重測。
 */
export const useSourceTests = () => {
  const [tests, setTests] = useState(() => new Map<string, SourceTest>());
  const latest = useRef(tests);
  const round = useRef(0);
  /** 來源是陸續找到的，排同一個隊，才不會一次測太多個把電視卡住 */
  const queue = useRef<SearchResult[]>([]);
  const workers = useRef(0);
  useEffect(
    () => () => {
      round.current += 1;
    },
    []
  );

  const run = useCallback((sources: SearchResult[], force = false) => {
    if (force) {
      round.current += 1;
      latest.current = new Map();
      queue.current = [];
      workers.current = 0;
    }
    const mine = round.current;
    const fresh = sources.filter(
      (item) => !latest.current.has(sourceKey(item))
    );
    queue.current.push(...fresh);
    const put = (entries: [string, SourceTest][]) => {
      latest.current = withScores(
        new Map([...Array.from(latest.current), ...entries])
      );
      setTests(latest.current);
    };
    put(
      fresh.map((item) => [
        sourceKey(item),
        { status: 'wait', speed: 0, ping: 0, score: 0, item },
      ])
    );
    const worker = async () => {
      for (;;) {
        const item = queue.current.shift();
        if (!item) break;
        const test = await testOne(item);
        // 已經重測或離開，新的一輪從頭算人數
        if (mine !== round.current) return;
        put([[sourceKey(item), test]]);
      }
      workers.current -= 1;
    };
    while (workers.current < 4 && queue.current.length) {
      workers.current += 1;
      void worker();
    }
  }, []);

  return {
    tests,
    testing: Array.from(tests.values()).some((test) => test.status === 'wait'),
    run,
  };
};

/** 測試結果怎麼說。bad 是連不上，要寫紅字 */
export const speedText = (test?: SourceTest) => {
  if (!test) return { text: '還沒測試', bad: false };
  if (test.status === 'wait') return { text: '還在測試', bad: false };
  if (test.status === 'bad') return { text: '連不上', bad: true };
  if (test.status === 'unknown') return { text: '這台測不出來', bad: false };
  if (!test.speed) return { text: '可以播', bad: false };
  if (test.speed >= 3 * 1024) return { text: '很順', bad: false };
  return { text: test.speed >= 1024 ? '還可以' : '比較慢', bad: false };
};

const RANK = { ok: 0, wait: 1, unknown: 2, bad: 3 };

/** 測得好的在前面，連不上的在最後 */
export const sortSources = (
  sources: SearchResult[],
  tests: Map<string, SourceTest>
) =>
  [...sources].sort((a, b) => {
    const [first, second] = [a, b].map((item) => tests.get(sourceKey(item)));
    return (
      RANK[first?.status ?? 'wait'] - RANK[second?.status ?? 'wait'] ||
      (second?.score ?? 0) - (first?.score ?? 0) ||
      (b.weight ?? 0) - (a.weight ?? 0)
    );
  });

/** 換來源的清單，介紹頁和播放頁共用。線路接在 open 那個來源下面 */
export default function TVSources({
  sources,
  current,
  file = 0,
  open = current,
  tests,
  testing,
  onRetest,
  onPick,
  lines = [],
  line,
  linesState,
  onPickLine,
  onRetryLines,
  note,
}: {
  sources: SearchResult[];
  /** 現在用的來源（sourceKey） */
  current?: string;
  /** 現在用的是它的第幾個檔（0 起算） */
  file?: number;
  open?: string;
  tests: Map<string, SourceTest>;
  testing: boolean;
  onRetest: () => void;
  /** file：同一筆來源放了幾種配音時，選的是第幾個檔 */
  onPick: (source: SearchResult, file?: number) => void;
  lines?: TVBoxBridgeLine[];
  /** 現在用的線路 */
  line?: string;
  linesState?: 'loading' | 'error' | 'empty';
  onPickLine?: (name: string) => void;
  onRetryLines?: () => void;
  /** 取代「幾個來源，幾個可以看」那句 */
  note?: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const playing = sources.find((item) => sourceKey(item) === current);
  const plays = sources.flatMap((item) =>
    playsOf(item, file, playing?.episodes_titles).map((play) => ({
      ...play,
      item,
      key: [sourceKey(item), play.file]
        .filter((one) => one !== undefined)
        .join('-'),
    }))
  );
  const { heard, listening } = useDubs(plays, !testing);
  const rows = plays.map((play) => ({
    ...play,
    dub: play.dub ?? heard.get(play.listen ?? ''),
  }));
  /** 國語的在前面，連不上的還是在最後 */
  const arrange = () => {
    const smooth = sortSources(sources, tests).map(sourceKey);
    const rank = ({ item, dub }: (typeof rows)[number]) =>
      (tests.get(sourceKey(item))?.status === 'bad' ? 2 : 0) +
      (dub === 'zh' ? 0 : 1);
    return [...rows]
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          smooth.indexOf(sourceKey(a.item)) - smooth.indexOf(sourceKey(b.item))
      )
      .map(({ key }) => key);
  };
  // 順序開面板時排一次。測好、聽好了再排，但人正停在清單裡就不動，免得按到別的
  const [order, setOrder] = useState(arrange);
  const busy = testing || listening;
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (
      wasBusy.current &&
      !busy &&
      !list.current?.contains(document.activeElement)
    ) {
      setOrder(arrange());
    }
    wasBusy.current = busy;
    // 只看忙完了沒，排的時候用當下的
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  const place = (key: string) => {
    const at = order.indexOf(key);
    return at < 0 ? order.length : at;
  };
  const sorted = [...rows].sort((a, b) => place(a.key) - place(b.key));
  const good = sources.filter(
    (item) => tests.get(sourceKey(item))?.status === 'ok'
  ).length;

  return (
    <>
      <div className='ui-tv-line2'>
        <span className='ui-tv-note' role='status'>
          {note || `${sources.length} 個來源，${good} 個可以看`}
        </span>
        <TVBtn
          sm
          icon={Gauge}
          aria-disabled={testing}
          onClick={() => {
            if (!testing) onRetest();
          }}
        >
          {testing ? '正在測試' : '重新測試速度'}
        </TVBtn>
      </div>
      <div ref={list} className='ui-tv-srcs'>
        {sorted.map(({ item, key: rowKey, file: at, dub }) => {
          const key = sourceKey(item);
          const test = tests.get(key);
          const { text, bad } = speedText(test);
          const on = key === current && (at === undefined || at === file);
          // 標了配音就不用再寫檔名，一列放不下
          const name =
            at !== undefined &&
            !dub &&
            item.episodes.length > 1 &&
            item.episodes_titles[at];
          return (
            <div key={rowKey}>
              <Act
                aria-current={on || undefined}
                data-tv-first={on || undefined}
                data-tv-key={rowKey}
                className={clsx('ui-tv-li', on && 'ui-on', bad && 'ui-bad')}
                onClick={() => onPick(item, at)}
              >
                <span className='ui-tv-tick'>
                  <Check className='ui-ic' aria-hidden />
                </span>
                <b>{item.source_name || item.source}</b>
                {dub && (
                  <span className={clsx('ui-tv-dub', dub === 'zh' && 'ui-on')}>
                    {dubLabel(dub)}
                  </span>
                )}
                {test?.quality && (
                  <span className='ui-tv-q'>{test.quality}</span>
                )}
                <small>
                  {[
                    name,
                    text,
                    !name &&
                      test?.speed &&
                      `每秒 ${(test.speed / 1024).toFixed(1)} MB`,
                  ]
                    .filter(Boolean)
                    .join('　')}
                </small>
              </Act>
              {key === open && linesState === 'loading' && (
                <p className='ui-tv-lines ui-tv-note' role='status'>
                  正在拿線路
                </p>
              )}
              {key === open && linesState === 'error' && (
                <div className='ui-tv-lines'>
                  <p className='ui-tv-note' role='alert'>
                    拿不到線路
                  </p>
                  <TVBtn sm icon={RefreshCw} onClick={onRetryLines}>
                    再試一次
                  </TVBtn>
                </div>
              )}
              {key === open && linesState === 'empty' && (
                <p className='ui-tv-lines ui-tv-note' role='status'>
                  這個來源沒有線路可以選
                </p>
              )}
              {key === open && lines.length > 0 && test?.reason && (
                <p className='ui-tv-lines ui-tv-note'>{test.reason}</p>
              )}
              {key === open && lines.length > 0 && (
                <div className='ui-tv-lines' data-tv-row>
                  {lines.map(({ name, episodes }, at) => (
                    <TVChip
                      key={`${name}-${at}`}
                      on={on && name === line}
                      disabled={!episodes.length}
                      onClick={() => onPickLine?.(name)}
                    >
                      {name}
                      <small>
                        {episodes.length} 集
                        {test?.status === 'ok' &&
                          test.line === name &&
                          '，測過可以播'}
                      </small>
                    </TVChip>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

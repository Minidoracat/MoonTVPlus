'use client';

import {
  ChevronRight,
  Ellipsis,
  Eye,
  EyeOff,
  Gauge,
  Library,
  Search,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import '@/styles/ui/manga.css';

import { type MangaSourceEgress, isAdultMangaSource } from '@/lib/manga.types';

import { when } from '@/components/account/notice';
import { RowsSkel } from '@/components/account/RowsSkel';
import { AdminHead } from '@/components/admin/frame';
import { reason, sendJson } from '@/components/admin/kit';
import { RowSw } from '@/components/admin/rows';
import {
  Badge,
  Btn,
  Chip,
  confirmBox,
  Empty,
  Field,
  Kv,
  Li,
  List,
  Note,
  ScrollRow,
  Sheet,
  Tbl,
  toast,
} from '@/components/ui';

/** 單一能力（熱門／搜尋）的探測結果 */
interface ProbeOutcome {
  ok: boolean;
  elapsedMs: number;
  count: number;
  error?: string;
}

interface Probe {
  sourceId: string;
  popular: ProbeOutcome;
  search: ProbeOutcome;
  testedAt: number;
}

interface AdminMangaSource {
  id: string;
  name: string;
  displayName?: string;
  lang?: string;
  contentWarning?: 'SAFE' | 'MIXED' | 'NSFW';
  enabled: boolean;
  probe: Probe | null;
  /** 主機分流的出口；沒部署分流或還沒寫入就是 null */
  egress?: MangaSourceEgress | null;
}

const API = '/api/admin/manga-sources';
const nameOf = (source: AdminMangaSource) => source.displayName || source.name;

const languages = new Intl.DisplayNames(['zh-Hant'], { type: 'language' });
const languageOf = (code = '') => {
  if (!code) return '';
  if (code === 'all') return '各種語言';
  try {
    return languages.of(code) ?? code;
  } catch {
    return code; // 不是標準的語言代號就照原樣
  }
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`;

/** 未滿 1.5 秒是快、未滿 5 秒是慢，再久就是很慢 */
const Speed = ({ outcome }: { outcome?: ProbeOutcome }) => {
  if (!outcome) return <span className='ui-dim'>還沒測</span>;
  if (!outcome.ok) return <span className='ui-bad-t'>連不上</span>;
  const { elapsedMs } = outcome;
  const [tone, word] =
    elapsedMs < 1500
      ? ['ui-ok', '快']
      : elapsedMs < 5000
      ? ['ui-warn-t', '慢']
      : ['ui-bad-t', '很慢'];
  return (
    <span className={tone}>
      {word}
      {'　'}
      <span className='ui-num'>{seconds(elapsedMs)}</span>
    </span>
  );
};

/**
 * Suwayomi 的 GraphQL 錯誤通常帶 `Exception while fetching data (/fetchX) : ` 樣板前綴，
 * 會把真正的原因（No search、憑證失敗…）擠出可視範圍；顯示時剝掉，沒有前綴就原樣。
 */
const shortError = (error = '') =>
  error
    .split('\n')[0]
    .replace(/^Exception while fetching data \([^)]*\)\s*:\s*/, '')
    .trim();

/** 熱門和搜尋會各自壞掉，要分開說；原因一樣就合成一句 */
const whyOf = (probe: Probe | null) => {
  if (!probe) return [];
  const bad = (
    [
      ['熱門', probe.popular],
      ['搜尋', probe.search],
    ] as const
  ).filter(([, outcome]) => !outcome.ok);
  const errors = bad.map(([, outcome]) => shortError(outcome.error));
  const line = (what: string, error: string) =>
    error ? `${what}連不上，${error}` : `${what}連不上`;
  return bad.length === 2 && errors[0] === errors[1]
    ? [line('熱門和搜尋都', errors[0])]
    : bad.map(([what], index) => line(what, errors[index]));
};

const isFine = (probe: Probe) => probe.popular.ok && probe.search.ok;

const routeText = (egress: MangaSourceEgress) => {
  if (egress.warpDown) return '直連（WARP 不通）';
  if (egress.route === 'warp') return 'WARP';
  if (egress.route === 'direct') return '直連';
  return `混合（${egress.hosts.length} 個主機）`;
};

const FILTERS = [
  ['all', '全部', () => true],
  ['ok', '都正常', (probe: Probe | null) => !!probe && isFine(probe)],
  [
    'failed',
    '有連不上的',
    (probe: Probe | null) => !!probe && !isFine(probe),
  ],
  ['untested', '還沒測', (probe: Probe | null) => !probe],
] as const;

/** 漫畫來源：開關、測試速度、線路。站長和管理員用 */
export default function MangaSourceManagerPanel() {
  const [sources, setSources] = useState<AdminMangaSource[] | null>(null);
  const [failed, setFailed] = useState('');
  const [query, setQuery] = useState('');
  const [onlyEnabled, setOnlyEnabled] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  /** 最近一次「測試全部」的時間；null = 從沒測過 */
  const [probedAt, setProbedAt] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<'test' | 'switch' | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [menu, setMenu] = useState(false);
  const [route, setRoute] = useState<AdminMangaSource | null>(null);

  const markBusy = (ids: string[], busy: boolean) =>
    setBusyIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (busy ? next.add(id) : next.delete(id)));
      return next;
    });

  const load = useCallback(async () => {
    setFailed('');
    try {
      const response = await fetch(API);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSources(data.sources || []);
      setProbedAt(typeof data.probedAt === 'number' ? data.probedAt : null);
    } catch (error) {
      setFailed(reason(error));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setEnabled = (id: string, enabled: boolean) =>
    setSources(
      (prev) =>
        prev?.map((item) => (item.id === id ? { ...item, enabled } : item)) ??
        prev
    );

  const toggle = async (source: AdminMangaSource, enabled: boolean) => {
    markBusy([source.id], true);
    // 先換畫面：切換很常按，等伺服器回應會很鈍。失敗再換回來
    setEnabled(source.id, enabled);
    try {
      await sendJson(API, {
        action: enabled ? 'enable' : 'disable',
        sourceId: source.id,
      });
    } catch (error) {
      setEnabled(source.id, !enabled);
      toast(
        `「${nameOf(source)}」沒有${enabled ? '打開' : '關掉'}：${reason(
          error
        )}`,
        { bad: true }
      );
    } finally {
      markBusy([source.id], false);
    }
  };

  const switchAll = async (enabled: boolean) => {
    setMenu(false);
    if (
      !enabled &&
      !(await confirmBox({
        title: '全部來源都關掉？',
        text: '家人會看不到任何漫畫，書架上的也打不開。之後要一個一個開回來，或按「全部開啟」。',
        yes: `關掉 ${enabledCount} 個來源`,
        danger: true,
      }))
    ) {
      return;
    }
    setBulk('switch');
    try {
      await sendJson(API, { action: enabled ? 'enable_all' : 'disable_all' });
      await load();
      toast(
        enabled
          ? `${all.length} 個來源都打開了`
          : `${enabledCount} 個來源都關掉了`
      );
    } catch (error) {
      toast(`沒有${enabled ? '全部打開' : '全部關掉'}：${reason(error)}`, {
        bad: true,
      });
    } finally {
      setBulk(null);
    }
  };

  /** 測試來源；不給 ids 是全部。分批送出，看得到進度，也不會一次對太多網站發請求 */
  const runTest = async (ids?: string[]) => {
    const targets = ids ?? all.map((source) => source.id);
    const single = ids?.length === 1;
    if (!single) {
      setBulk('test');
      setProgress({ done: 0, total: targets.length });
    }
    try {
      const CHUNK = 8;
      for (let start = 0; start < targets.length; start += CHUNK) {
        const chunk = targets.slice(start, start + CHUNK);
        const last = start + CHUNK >= targets.length;
        markBusy(chunk, true);
        try {
          // fullRun 只在「測試全部」的最後一批送：後端看不出這一批是不是全部
          const data = await sendJson<{ results?: Probe[]; probedAt?: number }>(
            API,
            {
              action: 'test',
              sourceIds: chunk,
              ...(!ids && last ? { fullRun: true } : {}),
            }
          );
          const byId = new Map(
            data.results?.map((item) => [item.sourceId, item])
          );
          setSources(
            (prev) =>
              prev?.map((item) => ({
                ...item,
                probe: byId.get(item.id) ?? item.probe,
              })) ?? prev
          );
          if (typeof data.probedAt === 'number') setProbedAt(data.probedAt);
        } finally {
          markBusy(chunk, false);
          if (!single) {
            setProgress({
              done: start + chunk.length,
              total: targets.length,
            });
          }
        }
      }
      if (!single) toast(`${targets.length} 個來源測好了`);
    } catch (error) {
      toast(`沒有測完：${reason(error)}`, { bad: true });
    } finally {
      // 單獨測一個時不能清：同時進行的整批測試還沒完
      if (!single) setBulk(null);
    }
  };

  const all = useMemo(() => sources ?? [], [sources]);
  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const match = FILTERS.find(([value]) => value === filter)?.[2];
    return all.filter(
      (item) =>
        (!onlyEnabled || item.enabled) &&
        match?.(item.probe) &&
        [item.name, item.displayName, item.lang, languageOf(item.lang)].some(
          (text) => (text || '').toLowerCase().includes(keyword)
        )
    );
  }, [all, filter, onlyEnabled, query]);

  const enabledCount = all.filter((item) => item.enabled).length;
  const pickedIds = visible
    .map((item) => item.id)
    .filter((id) => picked.has(id));
  // 單獨測一個的時候也不能開始整批，不然會重複測
  const anyBusy = bulk !== null || busyIds.size > 0;

  const rows = visible.map((source) => {
    const { id, probe, egress } = source;
    const name = nameOf(source);
    return {
      id,
      label: name,
      cells: [
        <>
          {name}
          <small className='ui-mg-sm'>{languageOf(source.lang)}</small>
          {(isAdultMangaSource(source) ||
            source.contentWarning === 'MIXED') && (
            <Badge kind='warn'>
              {isAdultMangaSource(source) ? '成人' : '部分成人'}
            </Badge>
          )}
          {whyOf(probe).map((why) => (
            <small key={why} className='ui-mg-why ui-bad-t'>
              {why}
            </small>
          ))}
        </>,
        <RowSw
          key='on'
          label={`開放${name}`}
          checked={source.enabled}
          disabled={busyIds.has(id) || bulk === 'switch'}
          onChange={(enabled) => void toggle(source, enabled)}
        />,
        <Speed key='hot' outcome={probe?.popular} />,
        <Speed key='find' outcome={probe?.search} />,
        egress ? (
          <button
            key='net'
            type='button'
            className='ui-see'
            aria-label={`${name}走哪條線路：${routeText(egress)}`}
            onClick={() => setRoute(source)}
          >
            {routeText(egress)}
            <ChevronRight className='ui-ic' aria-hidden />
          </button>
        ) : (
          <span key='net' className='ui-dim'>
            沒有資料
          </span>
        ),
        <Btn
          key='test'
          sm
          busy={busyIds.has(id)}
          disabled={bulk !== null}
          aria-label={`測試${name}的速度`}
          onClick={() => void runTest([id])}
        >
          測試速度
        </Btn>,
      ],
    };
  });

  return (
    <>
      <AdminHead
        title='管理漫畫來源'
        sub={
          sources && (
            <>
              共 <span className='ui-num'>{all.length}</span> 個，開著{' '}
              <span className='ui-num'>{enabledCount}</span> 個{'　'}
              <span className='ui-mg-nb'>開關撥了就生效</span>
              {'　'}
              <span className='ui-mg-nb'>
                {probedAt ? `${when(probedAt)} 測過` : '還沒有全部測過'}
              </span>
            </>
          )
        }
      >
        {all.length > 0 && (
          <>
            <Btn
              kind='p'
              icon={Gauge}
              busy={bulk === 'test'}
              disabled={anyBusy}
              onClick={() => void runTest()}
            >
              {bulk === 'test'
                ? `測試中 ${progress.done}/${progress.total}`
                : '測試全部'}
            </Btn>
            <Btn
              icon={Ellipsis}
              disabled={anyBusy}
              onClick={() => setMenu(true)}
            >
              更多
            </Btn>
          </>
        )}
      </AdminHead>

      {failed && !sources && (
        <Empty
          icon={WifiOff}
          title='讀不到漫畫來源'
          acts={
            <>
              <Btn kind='p' onClick={() => void load()}>
                再試一次
              </Btn>
              <Btn href='/admin?s=manga'>檢查伺服器網址</Btn>
            </>
          }
        >
          {failed}。先確認漫畫伺服器開著，網址和登入方式也對。
        </Empty>
      )}
      {!failed && !sources && <RowsSkel count={6} />}
      {sources && !all.length && (
        <Empty
          icon={Library}
          title='伺服器裡還沒有來源'
          acts={<Btn onClick={() => void load()}>重新整理</Btn>}
        >
          到 Suwayomi 裡裝好漫畫擴充，再回來這裡挑要開放哪幾個。
        </Empty>
      )}
      {all.length > 0 && (
        <>
          <div className='ui-mg-af'>
            <Field
              type='search'
              icon={Search}
              aria-label='找來源名稱或語言'
              placeholder='找來源名稱或語言'
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <ScrollRow>
              {FILTERS.map(([value, label, match]) => (
                <Chip
                  key={value}
                  on={filter === value}
                  count={all.filter((item) => match(item.probe)).length}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </Chip>
              ))}
              <Chip
                icon={Eye}
                on={onlyEnabled}
                onClick={() => setOnlyEnabled(!onlyEnabled)}
              >
                只看開著的
              </Chip>
            </ScrollRow>
          </div>
          {rows.length ? (
            <div className='ui-mg-at'>
              <Tbl
                head={['來源', '開關', '熱門', '搜尋', '線路', '']}
                rows={rows}
                picked={picked}
                onPick={setPicked}
              />
            </div>
          ) : (
            <Empty
              icon={Search}
              title='沒有符合的來源'
              acts={
                <Btn
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                    setOnlyEnabled(false);
                  }}
                >
                  看全部來源
                </Btn>
              }
            >
              換一個字，或清掉上面的篩選。
            </Empty>
          )}
          {pickedIds.length > 0 && (
            <div className='ui-savebar ui-mg-bar'>
              <b>
                選了 <span className='ui-num'>{pickedIds.length}</span> 個
              </b>
              <span className='ui-sp' />
              <Btn
                sm
                onClick={() =>
                  setPicked(
                    pickedIds.length === visible.length
                      ? new Set()
                      : new Set(visible.map((item) => item.id))
                  )
                }
              >
                {pickedIds.length === visible.length ? '取消選取' : '全選'}
              </Btn>
              <Btn
                sm
                disabled={anyBusy}
                onClick={() => void runTest(pickedIds)}
              >
                測試速度
              </Btn>
            </div>
          )}
          <div className='ui-mg-more'>
            <Note
              title='成人來源誰看得到'
              acts={<Btn href='/admin?s=user'>去後台開放</Btn>}
            >
              站長一定看得到。家人要看，請到後台的「使用者」一個一個開放。
            </Note>
          </div>
        </>
      )}

      <Sheet
        open={menu}
        onClose={() => setMenu(false)}
        title='更多'
        sub='關掉的來源，其他人看不到，也讀不了裡面的漫畫'
      >
        <List>
          <Li
            icon={Eye}
            name='全部開啟'
            sub={`${all.length} 個來源都打開`}
            onClick={() => void switchAll(true)}
          />
          <Li
            icon={EyeOff}
            className='ui-bad-t ui-mg-dt'
            name='全部關閉'
            sub='家人會看不到任何漫畫，會先問一次'
            onClick={() => void switchAll(false)}
          />
        </List>
      </Sheet>

      <Sheet
        open={!!route}
        onClose={() => setRoute(null)}
        title={route && `${nameOf(route)}走哪條線路`}
        sub={
          route?.egress && (
            <>
              每個主機自己挑比較快的線路
              {route.egress.updatedAt && (
                <>
                  {'　'}
                  {when(route.egress.updatedAt)} 更新
                </>
              )}
            </>
          )
        }
      >
        {route?.egress?.warpDown && (
          <Note kind='warn' title='WARP 現在不通'>
            先全部改走直連，通了會自動換回來。
          </Note>
        )}
        <div className='ui-ab-net'>
          <Kv
            rows={(route?.egress?.hosts ?? []).map((host) => {
            const warp = host.route === 'warp';
            const [used, other] = warp
              ? [host.warpMs, host.directMs]
              : [host.directMs, host.warpMs];
            return [
              host.host,
              <>
                {warp ? 'WARP' : '直連'}
                {used !== undefined && (
                  <span className='ui-num'>
                    {'　'}
                    {seconds(used)}
                  </span>
                )}
                {other !== undefined && (
                  <>
                    <br />
                    <small>
                      改走{warp ? '直連' : ' WARP '}要{' '}
                      <span className='ui-num'>{seconds(other)}</span>
                    </small>
                  </>
                )}
              </>,
            ];
          })}
          />
        </div>
      </Sheet>
    </>
  );
}

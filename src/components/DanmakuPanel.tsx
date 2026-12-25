'use client';

import {
  ArrowDownUp,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  FileUp,
  List as ListIcon,
  MessageSquareText,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  type ChangeEvent,
  type FormEvent,
  Fragment,
  useEffect,
  useRef,
  useState,
} from 'react';

import { getEpisodes, searchAnime } from '@/lib/danmaku/api';
import { stripDanmakuSource } from '@/lib/danmaku/format';
import type {
  DanmakuAnime,
  DanmakuComment,
  DanmakuEpisode,
  DanmakuSelection,
  DanmakuSettings,
} from '@/lib/danmaku/types';
import { parseXmlDanmaku } from '@/lib/danmaku/xml-parser';
import { episodeLabel, splitDanmakuTitle } from '@/lib/play-panel';

import EpisodeCells, { Wait } from '@/components/EpisodeCells';
import {
  Btn,
  Chip,
  Empty,
  Field,
  Fold,
  Li,
  List,
  Note,
  Opts,
  Pic,
  Range,
  Sel,
  Sw,
  toast,
} from '@/components/ui';

/** 播放頁交給彈幕面板的狀態與動作 */
export interface DanmakuControls {
  shown: boolean;
  onShown: (shown: boolean) => void;
  /** 目前放的則數 */
  count: number;
  /** 超過上限時原本有幾則，沒超過是 0 */
  originalCount: number;
  loading: boolean;
  look: DanmakuSettings;
  onLook: (patch: Partial<DanmakuSettings>) => void;
  /** 在進度條標出熱鬧的段落；網站關掉這個功能時是 null */
  heat: boolean | null;
  onHeat: (heat: boolean) => void;
  /** 自動找到的幾份彈幕 */
  matches: DanmakuAnime[];
  onMatch: (anime: DanmakuAnime, index: number) => void;
  /** 有幾種字不會出現 */
  ruleCount: number;
  onRules: () => void;
}

interface DanmakuPanelProps {
  controls: DanmakuControls;
  videoTitle: string;
  /** 從 0 開始 */
  currentEpisodeIndex: number;
  onDanmakuSelect: (selection: DanmakuSelection) => void;
  currentSelection: DanmakuSelection | null;
  onUploadDanmaku?: (comments: DanmakuComment[]) => void;
  /** 選好一部後把它的集數交回去，選集的集名會用到 */
  onEpisodesLoaded?: (episodes: DanmakuEpisode[]) => void;
}

const AREAS: { bottom: DanmakuSettings['marginBottom']; name: string }[] = [
  { bottom: '75%', name: '最上面四分之一' },
  { bottom: '50%', name: '上半部' },
  { bottom: '25%', name: '上面四分之三' },
  { bottom: 10, name: '整個畫面' },
];
const KINDS = [
  { mode: 0, name: '滾動' },
  { mode: 1, name: '固定在上面' },
  { mode: 2, name: '固定在下面' },
] as const;
const PER_PAGE = 50;

const wordOf = (value: number, steps: [number, string][], last: string) =>
  steps.find(([limit]) => value <= limit)?.[1] ?? last;

/** 年份、類型、集數；同名的好幾份只差在來源，所以也寫出來 */
const aboutAnime = (anime: DanmakuAnime) => {
  const { year, kind, from } = splitDanmakuTitle(anime.animeTitle);
  return [
    anime.startDate?.slice(0, 4) || year,
    anime.typeDescription || kind || anime.type,
    anime.episodeCount ? `${anime.episodeCount} 集` : '',
    from,
  ]
    .filter(Boolean)
    .join('　');
};

/** 大小、透明度、範圍、要看哪幾種 */
function Look({ look, onLook, heat, onHeat }: DanmakuControls) {
  const modes = look.modes ?? [0, 1, 2];
  const area = AREAS.findIndex(({ bottom }) => bottom === look.marginBottom);
  const areaIndex = area < 0 ? AREAS.length - 1 : area;
  return (
    <>
      <Range
        label='文字大小'
        min={12}
        max={60}
        value={Math.min(60, look.fontSize)}
        show={wordOf(
          look.fontSize,
          [
            [18, '小'],
            [28, '中'],
            [40, '大'],
          ],
          '很大'
        )}
        onChange={(fontSize) => onLook({ fontSize })}
      />
      <Range
        label='透明度'
        min={10}
        max={100}
        step={5}
        value={Math.round(look.opacity * 100)}
        show={
          look.opacity >= 1 ? '不透明' : `${Math.round(look.opacity * 100)}%`
        }
        onChange={(value) => onLook({ opacity: value / 100 })}
      />
      {/* 外掛記的是飄過畫面要幾秒，數字越小越快，所以倒過來 */}
      <Range
        label='飄過的速度'
        min={1}
        max={10}
        step={0.5}
        value={11 - look.speed}
        show={wordOf(
          look.speed,
          [
            [2.5, '很快'],
            [4, '快'],
            [6.5, '普通'],
          ],
          '慢'
        )}
        onChange={(value) => onLook({ speed: 11 - value })}
      />
      <Range
        label='顯示範圍'
        min={0}
        max={AREAS.length - 1}
        value={areaIndex}
        show={AREAS[areaIndex].name}
        hint='從畫面最上面往下算'
        onChange={(index) => onLook({ marginBottom: AREAS[index].bottom })}
      />
      <div className='ui-pa-in' role='group' aria-label='要看哪幾種'>
        <b>要看哪幾種</b>
        <div className='ui-row'>
          {KINDS.map(({ mode, name }) => (
            <Chip
              key={mode}
              on={modes.includes(mode)}
              // 全部關掉等於不顯示彈幕，那要用上面的開關
              disabled={modes.length === 1 && modes[0] === mode}
              onClick={() =>
                onLook({
                  modes: KINDS.map((kind) => kind.mode).filter((item) =>
                    item === mode ? !modes.includes(item) : modes.includes(item)
                  ),
                })
              }
            >
              {name}
            </Chip>
          ))}
        </div>
      </div>
      <List>
        <Sw
          name='不要疊在一起'
          checked={look.antiOverlap !== false}
          onChange={(antiOverlap) => onLook({ antiOverlap })}
        />
        <Sw
          name='跟著倍速變快'
          checked={look.synchronousPlayback}
          onChange={(synchronousPlayback) => onLook({ synchronousPlayback })}
        />
        {heat !== null && (
          <Sw
            name='標出熱鬧的段落'
            sub='在進度條上畫出彈幕多的地方'
            checked={heat}
            onChange={onHeat}
          />
        )}
      </List>
    </>
  );
}

/** 用片名找彈幕：先選片，再選第幾集 */
function Find({
  videoTitle,
  currentEpisodeIndex,
  currentSelection,
  onBack,
  onPick,
}: {
  videoTitle: string;
  currentEpisodeIndex: number;
  currentSelection: DanmakuSelection | null;
  onBack: () => void;
  onPick: (selection: DanmakuSelection, episodes: DanmakuEpisode[]) => void;
}) {
  const [keyword, setKeyword] = useState(videoTitle);
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<DanmakuAnime[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<DanmakuAnime | null>(null);
  /** null 還在讀，'failed' 讀不到 */
  const [episodes, setEpisodes] = useState<DanmakuEpisode[] | null | 'failed'>(
    null
  );
  const [page, setPage] = useState(0);
  const [descending, setDescending] = useState(false);
  const [list, setList] = useState(false);
  /** 連按時只認最後一次 */
  const turn = useRef(0);

  const search = async (event?: FormEvent) => {
    event?.preventDefault();
    const text = keyword.trim();
    if (!text) return;
    const mine = ++turn.current;
    setSearching(true);
    setFailed(false);
    setFound(null);
    setOpen(null);
    const response = await searchAnime(text);
    if (mine !== turn.current) return;
    setSearching(false);
    setFailed(!response.success);
    setFound(response.success ? response.animes ?? [] : null);
  };

  const load = async (anime: DanmakuAnime) => {
    const mine = ++turn.current;
    setOpen(anime);
    setEpisodes(null);
    const response = await getEpisodes(anime.animeId).catch(() => null);
    if (mine !== turn.current) return;
    setEpisodes(
      response?.success ? response.bangumi?.episodes ?? [] : 'failed'
    );
    setPage(Math.floor(currentEpisodeIndex / PER_PAGE));
  };

  const ready = Array.isArray(episodes) ? episodes : [];
  const pages = Math.ceil(ready.length / PER_PAGE);
  const at = Math.min(page, Math.max(0, pages - 1));
  const cells = ready
    .slice(at * PER_PAGE, (at + 1) * PER_PAGE)
    .map((episode, index) => ({
      id: episode.episodeId,
      no: episodeLabel(
        stripDanmakuSource(episode.episodeTitle),
        at * PER_PAGE + index + 1
      ),
      name: stripDanmakuSource(episode.episodeTitle),
      on: episode.episodeId === currentSelection?.episodeId,
    }));
  if (descending) cells.reverse();

  return (
    <>
      <div className='ui-row'>
        <Btn kind='q' icon={ArrowLeft} onClick={onBack}>
          回到彈幕
        </Btn>
      </div>
      <form className='ui-pa-in' role='search' onSubmit={search}>
        <Field
          label='用片名找彈幕'
          icon={Search}
          value={keyword}
          enterKeyHint='search'
          autoComplete='off'
          autoCapitalize='off'
          spellCheck={false}
          onChange={(event) => setKeyword(event.target.value)}
          right={
            <Btn
              kind='q'
              type='submit'
              className='ui-pa-fb'
              disabled={!keyword.trim() || searching}
            >
              搜尋
            </Btn>
          }
        />
      </form>
      {searching && <Wait>正在找彈幕…</Wait>}
      {failed && (
        <Note
          kind='bad'
          title='連不上彈幕服務'
          acts={
            <Btn icon={RefreshCw} onClick={() => search()}>
              再找一次
            </Btn>
          }
        >
          晚一點再試，或加入自己的彈幕檔。
        </Note>
      )}
      {found?.length === 0 && (
        <Empty icon={Search} title='找不到這部片的彈幕'>
          換個寫法找找看，例如只打前幾個字，或用另一個譯名。
        </Empty>
      )}
      {!!found?.length && (
        <>
          <h3 className='ui-lt'>
            找到 <span className='ui-num'>{found.length}</span> 部，先選片再選集
          </h3>
          <List>
            {found.map((anime) => {
              const on = open?.animeId === anime.animeId;
              const Arrow = on ? ChevronUp : ChevronDown;
              return (
                <Fragment key={anime.animeId}>
                  <Li
                    thumb={<Pic kind='p' alt='' src={anime.imageUrl} />}
                    name={splitDanmakuTitle(anime.animeTitle).name}
                    sub={aboutAnime(anime)}
                    className={on ? 'ui-on' : undefined}
                    aria-expanded={on}
                    right={<Arrow className='ui-ic' aria-hidden />}
                    onClick={() => {
                      if (on) {
                        turn.current += 1;
                        setOpen(null);
                      } else {
                        load(anime);
                      }
                    }}
                  />
                  {on && (
                    <div className='ui-pa-pick'>
                      {episodes === null && <Wait>正在讀集數…</Wait>}
                      {episodes === 'failed' && (
                        <Note
                          kind='bad'
                          title='讀不到這部片的集數'
                          acts={
                            <Btn icon={RefreshCw} onClick={() => load(anime)}>
                              再讀一次
                            </Btn>
                          }
                        />
                      )}
                      {Array.isArray(episodes) && !episodes.length && (
                        <p>這部片沒有彈幕，選別部看看。</p>
                      )}
                      {ready.length > 0 && (
                        <>
                          <p>
                            選好第幾集，彈幕就會換過去。
                            {ready.length > 1 && (
                              <>
                                你現在看第{' '}
                                <span className='ui-num'>
                                  {currentEpisodeIndex + 1}
                                </span>{' '}
                                集。
                              </>
                            )}
                          </p>
                          {ready.length > 1 && (
                            <div className='ui-row'>
                              <Btn
                                kind='q'
                                icon={ArrowDownUp}
                                onClick={() => setDescending(!descending)}
                              >
                                {descending ? '最後一集在前' : '第 1 集在前'}
                              </Btn>
                              <Btn
                                kind='q'
                                icon={ListIcon}
                                onClick={() => setList(!list)}
                              >
                                {list ? '只看數字' : '看集名'}
                              </Btn>
                            </div>
                          )}
                          {pages > 1 && (
                            <div className='ui-row'>
                              <Sel
                                label='集數'
                                value={String(at)}
                                options={Array.from(
                                  { length: pages },
                                  (_, i) => ({
                                    value: String(i),
                                    label: `第 ${i * PER_PAGE + 1}–${Math.min(
                                      (i + 1) * PER_PAGE,
                                      ready.length
                                    )} 集`,
                                  })
                                )}
                                onChange={(value) => setPage(Number(value))}
                              />
                            </div>
                          )}
                          <EpisodeCells
                            key={at}
                            cells={cells}
                            list={list}
                            onText='使用中'
                            onPick={(episodeId) => {
                              const episode = ready.find(
                                (item) => item.episodeId === episodeId
                              );
                              if (!episode) return;
                              onPick(
                                {
                                  animeId: anime.animeId,
                                  episodeId,
                                  animeTitle: anime.animeTitle,
                                  episodeTitle: episode.episodeTitle,
                                  searchKeyword: keyword.trim() || undefined,
                                },
                                ready
                              );
                            }}
                          />
                        </>
                      )}
                    </div>
                  )}
                </Fragment>
              );
            })}
          </List>
        </>
      )}
    </>
  );
}

export default function DanmakuPanel({
  controls,
  videoTitle,
  currentEpisodeIndex,
  onDanmakuSelect,
  currentSelection,
  onUploadDanmaku,
  onEpisodesLoaded,
}: DanmakuPanelProps) {
  const [finding, setFinding] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const { count, originalCount, loading, matches, ruleCount } = controls;

  // 換集後回到主畫面，不停在上一集的搜尋結果
  useEffect(() => setFinding(false), [currentEpisodeIndex]);

  const copies = matches.map((anime, index) => ({
    value: String(anime.animeId),
    label: splitDanmakuTitle(anime.animeTitle).name,
    sub: aboutAnime(anime),
    pick: () => controls.onMatch(anime, index),
  }));
  // 自己找來的那一份不在自動找到的裡面，也要看得到
  if (
    currentSelection &&
    !matches.some((anime) => anime.animeId === currentSelection.animeId)
  ) {
    copies.unshift({
      value: String(currentSelection.animeId),
      label: splitDanmakuTitle(currentSelection.animeTitle).name,
      sub: stripDanmakuSource(currentSelection.episodeTitle),
      pick: () => undefined,
    });
  }

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const chosen = input.files?.[0];
    if (!chosen) return;
    try {
      if (!/\.xml$/i.test(chosen.name)) {
        toast('只收 XML 格式的彈幕檔，檔名最後是 .xml', { bad: true });
        return;
      }
      const comments = parseXmlDanmaku(await chosen.text());
      if (!comments.length) {
        toast('這個檔案裡沒有彈幕，換一個試試', { bad: true });
        return;
      }
      onUploadDanmaku?.(comments);
      toast(`加入了 ${comments.length.toLocaleString()} 則彈幕`);
    } catch {
      toast('這個檔案讀不出來，可能不是彈幕檔', { bad: true });
    } finally {
      // 清掉才能再選同一個檔
      input.value = '';
    }
  };

  if (finding) {
    return (
      <Find
        videoTitle={videoTitle}
        currentEpisodeIndex={currentEpisodeIndex}
        currentSelection={currentSelection}
        onBack={() => setFinding(false)}
        onPick={(selection, episodes) => {
          onEpisodesLoaded?.(episodes);
          onDanmakuSelect(selection);
          setFinding(false);
        }}
      />
    );
  }

  // 找到好幾份、還沒選過：先讓人選，不寫成沒有彈幕
  const choosing =
    !loading && count === 0 && !currentSelection && copies.length > 0;
  const none = !loading && count === 0 && !choosing;
  const title = choosing ? '選一份彈幕' : '換一份彈幕';
  const addFile = () => file.current?.click();
  let sub = '目前沒有彈幕可以放';
  if (loading) sub = '正在載入彈幕…';
  else if (choosing) sub = `找到 ${copies.length} 份，選一份就會開始放`;
  else if (originalCount > count) {
    sub = `放 ${count.toLocaleString()} 則，原本有 ${originalCount.toLocaleString()} 則`;
  } else if (count > 0) sub = `目前有 ${count.toLocaleString()} 則`;

  return (
    <>
      <List>
        <Sw
          name='顯示彈幕'
          sub={<span role='status'>{sub}</span>}
          checked={controls.shown}
          onChange={controls.onShown}
        />
        <Li
          name='不想看到的字'
          sub={ruleCount ? `有 ${ruleCount} 種不會出現` : '例如廣告、劇透'}
          onClick={controls.onRules}
        />
      </List>
      <Fold title='外觀' sub='大小、透明度、速度、顯示範圍'>
        <Look {...controls} />
      </Fold>

      {none && (
        <Empty
          icon={MessageSquareText}
          title='這一集還沒有彈幕'
          acts={
            <>
              <Btn icon={Search} onClick={() => setFinding(true)}>
                自己找
              </Btn>
              <Btn icon={FileUp} onClick={addFile}>
                加入彈幕檔
              </Btn>
            </>
          }
        >
          換個片名找找看，或加入自己的彈幕檔。
        </Empty>
      )}
      {(!none || copies.length > 0) && (
        <>
          <h3 className='ui-lt'>{title}</h3>
          {copies.length > 0 && (
            <Opts
              label={title}
              value={currentSelection ? String(currentSelection.animeId) : null}
              options={copies}
              onChange={(value) =>
                copies.find((copy) => copy.value === value)?.pick()
              }
            />
          )}
        </>
      )}
      {!none && (
        <List>
          <Li
            icon={Search}
            name={copies.length ? '都不對？自己找' : '自己找'}
            sub='用片名找，再選第幾集'
            onClick={() => setFinding(true)}
          />
          <Li
            icon={FileUp}
            name='加入彈幕檔'
            sub='自己電腦或手機裡的 XML 檔'
            onClick={addFile}
          />
        </List>
      )}
      <input
        ref={file}
        type='file'
        accept='.xml,text/xml,application/xml'
        hidden
        aria-label='選擇彈幕檔'
        onChange={readFile}
      />
    </>
  );
}

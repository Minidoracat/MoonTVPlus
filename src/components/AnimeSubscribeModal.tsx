'use client';

import { BellPlus, Globe, HardDrive, RefreshCw, Search } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import '@/styles/ui/film.css';

import {
  type FansubRecognizeResult,
  buildFilterTextFromRecognition,
} from '@/lib/anime-fansub-recognize';
import {
  ANIME_EXCLUDE_PRESETS,
  ANIME_FANSUB_PRESETS,
  applyFansubSingleSelect,
  isFansubPresetActive,
} from '@/lib/anime-filter-presets';
import { hasExprOperators, parseCommaKeywords } from '@/lib/anime-keyword-expr';
import { MAIN_SOURCE_NAME } from '@/lib/openlist-sources';

import {
  Badge,
  Btn,
  Chip,
  Field,
  Fold,
  Li,
  List,
  Note,
  Opts,
  Sel,
  Sheet,
  Sw,
} from '@/components/ui';

import {
  type ApiError,
  getJson,
  isLoggedOut,
  loginHref,
  RowSkel,
  useJson,
} from '@/app/private-library/load';

import type {
  AnimeSubscription,
  EpisodeTestResult,
} from '@/types/anime-subscription';

export interface AnimeSubscribeModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** 先填好的片名 */
  initialTitle: string;
  /** 從觀看紀錄打開時，先填好看到第幾集 */
  initialLastEpisode?: number;
  /** 加好了；提示由打開的人放 */
  onSuccess?: () => void;
}

const SITES: { value: AnimeSubscription['source']; label: string }[] = [
  { value: 'mikan', label: '蜜柑' },
  { value: 'acgrip', label: 'ACG.RIP' },
  { value: 'dmhy', label: '動漫花園' },
  { value: 'nyaa', label: 'Nyaa' },
];

const SKIPS = [
  { id: 'preview', name: '跳過預告片' },
  { id: 'raw', name: '跳過沒有字幕的' },
  { id: '720', name: '跳過低畫質', sub: '720p' },
].map((skip) => ({
  ...skip,
  words:
    ANIME_EXCLUDE_PRESETS.find(({ id }) => id === skip.id)?.insert.split('|') ??
    [],
}));

/** 不要有的字拆成一個一個；沒寫 | 時逗號也算分隔 */
const splitWords = (text: string) =>
  hasExprOperators(text)
    ? text
        .split(/[|｜]/)
        .map((word) => word.trim())
        .filter(Boolean)
    : parseCommaKeywords(text);

export const hasWords = (text: string, words: string[]) => {
  const now = splitWords(text);
  return words.every((word) => now.includes(word));
};

/** 開關一次加上或拿掉一組字，自己另外打的留著 */
export const toggleWords = (text: string, words: string[], on: boolean) =>
  [
    ...splitWords(text).filter((word) => !words.includes(word)),
    ...(on ? words : []),
  ].join('|');

/** 例：1–12、14 */
export const episodeRanges = (episodes: number[]) => {
  const ranges: [number, number][] = [];
  episodes.forEach((episode) => {
    const last = ranges[ranges.length - 1];
    if (last && episode === last[1] + 1) last[1] = episode;
    else ranges.push([episode, episode]);
  });
  return ranges
    .map(([from, to]) => {
      if (from === to) return `${from}`;
      return to === from + 1 ? `${from}、${to}` : `${from}–${to}`;
    })
    .join('、');
};

const post = <T,>(url: string, body: unknown) =>
  getJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const Num = ({ children }: { children: ReactNode }) => (
  <span className='ui-num'>{children}</span>
);

/** 檔名、關鍵字要照原本的字，全站自動轉繁體時跳過 */
const Raw = ({ children }: { children: ReactNode }) => (
  <span translate='no'>{children}</span>
);

type Problem = [title: ReactNode, text: string, acts?: ReactNode];

/** 後端回的原因換成看得懂的話；斷線或伺服器出錯才叫人再試 */
const explain = (error: ApiError, site: string, sending = false): Problem => {
  const { message, status } = error;
  if (isLoggedOut(error)) {
    return [
      '登入過期了',
      '重新登入會回到這一頁，再打開追番就好。',
      <Btn key='login' href={loginHref()}>
        重新登入
      </Btn>,
    ];
  }
  if (status === 403) {
    return ['只有站長和管理員可以追番', '請站長幫你加，或換管理員的帳號登入。'];
  }
  if (message.includes('已存在同名')) {
    return ['這部已經在追了', '要改字幕組或集數，請按下面的「看全部訂閱」。'];
  }
  if (message.includes('过滤关键词') || message.includes('排除关键词')) {
    const name = message.includes('排除') ? '不要有的字' : '片名一定要有的字';
    return [`「${name}」的寫法不對`, '在「進階」裡，看看括號有沒有成對。'];
  }
  if (message.includes('正则')) {
    return ['「怎麼認出第幾集」的寫法不對', '不會寫就清空，讓系統自動判斷。'];
  }
  const place = message.match(/未知的 OpenList 源：(.+)/)?.[1];
  if (place) {
    return [
      <>
        沒有叫「<Raw>{place}</Raw>」的存放位置
      </>,
      '在「進階」重新選「存到哪裡」；「放在哪個資料夾」開頭不要寫「名稱@」。',
    ];
  }
  if (status && status < 500) {
    return ['有地方填得不對', '看看動漫名稱、集數和「進階」裡填的，改好再試。'];
  }
  if (sending) return ['沒有加進去', '請再按一次「開始追這部」。'];
  if (!status) return ['沒有連上網路', '連上之後再試一次。'];
  return [`${site}現在連不上`, '等一下再試一次，或到「進階」換個網站找。'];
};

export default function AnimeSubscribeModal({
  isOpen,
  ...rest
}: AnimeSubscribeModalProps) {
  // 每張卡片都放了這個元件，打開才掛上來，沒打開不會送請求
  return isOpen ? <Panel {...rest} /> : null;
}

function Panel({
  onClose,
  initialTitle,
  initialLastEpisode = 0,
  onSuccess,
}: Omit<AnimeSubscribeModalProps, 'isOpen'>) {
  const [form, setForm] = useState({
    title: initialTitle,
    source: 'mikan' as AnimeSubscription['source'],
    filterText: '',
    /** 字幕組還沒有自己選過，找到之後先幫忙選第一個 */
    auto: true,
    excludeText: '',
    seen: String(Math.max(0, initialLastEpisode)),
    onePerEpisode: false,
    refillMissingEpisodes: false,
    episodeRegex: '',
    place: '',
    folder: '',
  });
  const set = (changes: Partial<typeof form>) =>
    setForm((now) => ({ ...now, ...changes }));

  const title = form.title.trim();
  const filterText = form.filterText.trim();
  const episodeRegex = form.episodeRegex.trim();
  const lastEpisode = Math.max(0, parseInt(form.seen, 10) || 0);
  const site =
    SITES.find(({ value }) => value === form.source)?.label ?? form.source;
  let regexBad = false;
  try {
    new RegExp(episodeRegex);
  } catch {
    regexBad = true;
  }

  const places = useJson<{ sources: string[] }>('/api/openlist/sources').data
    ?.sources;
  const place = form.place || places?.[0] || MAIN_SOURCE_NAME;

  // ── 有哪些字幕組 ──
  const groupKey = `${form.source} ${title}`;
  const [groups, setGroups] = useState<{
    key: string;
    total?: number;
    options?: { value: string; label: string; sub: ReactNode }[];
    error?: ApiError;
  }>();
  const [showAll, setShowAll] = useState(false);
  const wanted = useRef('');
  const findGroups = async () => {
    if (!title) return;
    wanted.current = groupKey;
    setGroups({ key: groupKey });
    setShowAll(false);
    try {
      const { fansubs, total } = await post<FansubRecognizeResult>(
        '/api/admin/anime-subscription/recognize',
        { title, source: form.source }
      );
      if (wanted.current !== groupKey) return;
      const options = new Map(
        fansubs.flatMap(({ fansub, fansubFilter, variants }) =>
          variants.map(({ filter, label, count }) => {
            const value = buildFilterTextFromRecognition(fansubFilter, filter);
            return [
              value,
              {
                value,
                label: fansub === '未识别字幕组' ? '沒寫字幕組' : fansub,
                sub: (
                  <>
                    {label}
                    {'　找到 '}
                    <Num>{count}</Num> 個檔案
                  </>
                ),
              },
            ];
          })
        )
      );
      const list = Array.from(options.values());
      setGroups({ key: groupKey, total, options: list });
      setForm((now) =>
        now.auto ? { ...now, filterText: list[0]?.value ?? '' } : now
      );
    } catch (error) {
      if (wanted.current !== groupKey) return;
      setGroups({ key: groupKey, error: error as ApiError });
    }
  };
  const findRef = useRef(findGroups);
  useEffect(() => void findRef.current(), []);

  // ── 試找、送出 ──
  const testBody = {
    title,
    filterText,
    excludeText: form.excludeText.trim(),
    source: form.source,
    episodeRegex,
    lastEpisode,
  };
  const testKey = JSON.stringify(testBody);
  const [busy, setBusy] = useState<'test' | 'send'>();
  const [advanced, setAdvanced] = useState(false);
  const [notice, setNotice] = useState<{
    /** 條件改過就不算數了 */
    key: string;
    result?: EpisodeTestResult;
    problem?: Problem;
  }>();
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) top.current?.scrollIntoView({ block: 'nearest' });
  }, [notice]);

  const run = async (kind: 'test' | 'send', action: () => Promise<void>) => {
    let problem: Problem | undefined;
    if (!title) problem = ['還沒填動漫名稱', '用這個名字去找新集數。'];
    else if (!filterText) {
      problem = [
        '還沒選字幕組',
        '從清單或「其他常用的字幕組」選一個，也可以在「進階」自己填片名一定要有的字。',
      ];
    } else if (regexBad) problem = explain(new Error('正则'), site);
    if (problem) {
      setNotice({ key: testKey, problem });
      if (regexBad) setAdvanced(true);
      return;
    }
    setBusy(kind);
    try {
      await action();
    } catch (error) {
      const problem = explain(error as ApiError, site, kind === 'send');
      setNotice({ key: testKey, problem });
      // 要改的欄位在裡面，先打開
      if (problem[1].includes('「進階」')) setAdvanced(true);
    } finally {
      setBusy(undefined);
    }
  };
  const test = () =>
    run('test', async () => {
      const result = await post<EpisodeTestResult>(
        '/api/admin/anime-subscription/test',
        testBody
      );
      setNotice({ key: testKey, result });
    });
  const send = () =>
    run('send', async () => {
      const folder = form.folder.trim();
      await post('/api/admin/anime-subscription', {
        ...testBody,
        enabled: true,
        onePerEpisode: form.onePerEpisode,
        refillMissingEpisodes: form.refillMissingEpisodes,
        // 主源不寫名字；別的地方就算沒填資料夾也要寫，才不會存錯地方
        downloadPath:
          place === MAIN_SOURCE_NAME ? folder : `${place}@${folder}`,
      });
      onSuccess?.();
      onClose();
    });

  const shown = notice?.key === testKey ? notice : undefined;
  const preset = ANIME_FANSUB_PRESETS.find((item) =>
    isFansubPresetActive(form.filterText, item)
  );
  const current = groups?.key === groupKey ? groups : undefined;

  let groupList: ReactNode;
  if (!title) groupList = <p className='ui-dim'>先填動漫名稱。</p>;
  else if (!current) {
    groupList = (
      <p className='ui-dim'>名稱或網站改過了，按「重新找」看有哪些字幕組。</p>
    );
  } else if (current.error) {
    const [name, text, acts] = explain(current.error, site);
    groupList = (
      <Note kind='bad' title={name} acts={acts}>
        {text}
      </Note>
    );
  } else if (!current.options) groupList = <RowSkel count={3} />;
  else if (!current.options.length) {
    groupList = current.total ? (
      <Note kind='warn' title='看不出有哪些字幕組'>
        找到 <Num>{current.total}</Num>{' '}
        個檔案，但檔名沒有寫清楚。可以從下面常用的裡面選，或在「進階」自己填片名一定要有的字。
      </Note>
    ) : (
      <Note kind='warn' title={`${site}上沒有找到這部`}>
        換成簡體或日文片名再找一次，或到「進階」換個網站。
      </Note>
    );
  } else {
    const { options } = current;
    groupList = (
      <>
        <Opts
          label='要哪個字幕組'
          value={filterText}
          options={showAll ? options : options.slice(0, 5)}
          onChange={(value) => set({ filterText: value, auto: false })}
        />
        {!showAll && options.length > 5 && (
          <Btn kind='q' onClick={() => setShowAll(true)}>
            再看 <Num>{options.length - 5}</Num> 種
          </Btn>
        )}
      </>
    );
  }

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title='追番訂閱'
      sub='有新集數就自動下載到私人影庫'
      foot={
        <>
          <Btn href='/admin?s=anime'>看全部訂閱</Btn>
          <Btn
            kind='p'
            icon={BellPlus}
            busy={busy === 'send'}
            disabled={!!busy}
            onClick={send}
          >
            開始追這部
          </Btn>
        </>
      }
    >
      <div ref={top} className={shown ? 'ui-fb-w0' : undefined}>
        {shown?.problem && (
          <Note kind='bad' title={shown.problem[0]} acts={shown.problem[2]}>
            {shown.problem[1]}
          </Note>
        )}
        {shown?.result && <Found result={shown.result} site={site} />}
      </div>
      <div className='ui-fb-f2'>
        <div className='ui-stack'>
          <Field
            label='動漫名稱'
            hint='用這個名字去找新集數'
            value={form.title}
            onChange={(event) => set({ title: event.target.value })}
          />
          <Field
            label='已經看到第幾集'
            type='number'
            inputMode='numeric'
            min={0}
            hint={
              <>
                從第 <Num>{lastEpisode + 1}</Num> 集開始自動下載
              </>
            }
            value={form.seen}
            onChange={(event) => set({ seen: event.target.value })}
          />
          <div>
            <div className='ui-fb-pick'>
              <h3>要哪個字幕組</h3>
              <Btn
                kind='q'
                sm
                icon={RefreshCw}
                busy={!!current && !current.options && !current.error}
                disabled={!title}
                onClick={findGroups}
              >
                重新找
              </Btn>
            </div>
            {groupList}
          </div>
          <Fold
            title='其他常用的字幕組'
            sub={
              <>
                上面沒有想要的，從 <Num>{ANIME_FANSUB_PRESETS.length}</Num>{' '}
                組裡選
              </>
            }
          >
            <div className='ui-stack ui-fb-gp'>
              <div className='ui-row'>
                {ANIME_FANSUB_PRESETS.map((item) => (
                  <Chip
                    key={item.id}
                    on={item === preset}
                    onClick={() =>
                      set({
                        filterText: applyFansubSingleSelect(
                          form.filterText,
                          item
                        ),
                        auto: false,
                      })
                    }
                  >
                    {item.label}
                  </Chip>
                ))}
              </div>
              {preset && (
                <p className='ui-dim' role='status'>
                  只抓片名同時有「
                  <Raw>{preset.insert.split('&').join('」和「')}</Raw>
                  」的檔案。{preset.hint}
                </p>
              )}
            </div>
          </Fold>
        </div>
        <div className='ui-stack'>
          <div>
            <h3 className='ui-fb-h'>要跳過哪些</h3>
            <List>
              {SKIPS.map(({ id, name, sub, words }) => (
                <Sw
                  key={id}
                  name={name}
                  sub={sub}
                  checked={hasWords(form.excludeText, words)}
                  onChange={(on) =>
                    set({
                      excludeText: toggleWords(form.excludeText, words, on),
                    })
                  }
                />
              ))}
            </List>
          </div>
          <List>
            <Sw
              name='同一集只下載一個'
              sub='好幾個版本時只抓第一個'
              checked={form.onePerEpisode}
              onChange={(onePerEpisode) => set({ onePerEpisode })}
            />
            <Sw
              name='中間缺的集數也補'
              sub='例如有 21、23 集，會再去找 22 集'
              checked={form.refillMissingEpisodes}
              onChange={(refillMissingEpisodes) =>
                set({ refillMissingEpisodes })
              }
            />
          </List>
          <Fold title='進階' sub='搜尋網站、關鍵字、存放位置' open={advanced}>
            <Sel
              label='去哪裡找'
              icon={Globe}
              value={form.source}
              options={SITES}
              onChange={(source) => set({ source })}
            />
            <Field
              label='片名一定要有的字'
              hint={
                <>
                  & 是都要有，| 是有一個就好。例如：
                  <Raw>喵萌奶茶屋&简日双语</Raw>
                </>
              }
              value={form.filterText}
              onChange={(event) =>
                set({ filterText: event.target.value, auto: false })
              }
            />
            <Field
              label='不要有的字'
              hint={
                <>
                  上面「要跳過哪些」打開的也會寫在這裡。例如：
                  <Raw>预告|PV</Raw>
                </>
              }
              value={form.excludeText}
              onChange={(event) => set({ excludeText: event.target.value })}
            />
            <Field
              label='怎麼認出第幾集'
              hint={
                regexBad ? (
                  '這個寫法不對，清空就會自動判斷'
                ) : (
                  <>
                    自動判斷錯了才要填，用正規表示式，括號裡是集數。例如：
                    <Raw>{'第(\\d{1,3})[话集]'}</Raw>
                  </>
                )
              }
              placeholder='留空就自動判斷'
              aria-invalid={regexBad}
              value={form.episodeRegex}
              onChange={(event) => set({ episodeRegex: event.target.value })}
            />
            {places && places.length > 1 && (
              <Sel
                label='存到哪裡'
                icon={HardDrive}
                value={place}
                options={places.map((name) => ({ value: name, label: name }))}
                onChange={(next) => set({ place: next })}
              />
            )}
            <Field
              label='放在哪個資料夾'
              hint={
                <>
                  填 /動漫 會存成 /動漫/<Raw>{title || '片名'}</Raw>。
                  {place === MAIN_SOURCE_NAME
                    ? '留空就用後台設定的位置'
                    : `留空就放在「${place}」的最外層`}
                </>
              }
              placeholder='/動漫'
              value={form.folder}
              onChange={(event) => set({ folder: event.target.value })}
            />
          </Fold>
          <Btn
            wide
            icon={Search}
            busy={busy === 'test'}
            disabled={!!busy}
            onClick={test}
          >
            {notice?.result ? '再試找一次' : '先試找一次'}
          </Btn>
        </div>
      </div>
    </Sheet>
  );
}

/** 試找的結果：會不會下載、下載哪幾集 */
function Found({ result, site }: { result: EpisodeTestResult; site: string }) {
  const { total, matched, episodes, newEpisodes, unparsed, items } = result;
  if (!total) {
    return (
      <Note kind='warn' title={`${site}上沒有找到這部`}>
        換成簡體或日文片名再找一次，或到「進階」換個網站。
      </Note>
    );
  }
  if (!matched) {
    return (
      <Note kind='warn' title='沒有符合的檔案'>
        找到 <Num>{total}</Num>{' '}
        個檔案，但都不符合。換一個字幕組，或少跳過幾種再試。
      </Note>
    );
  }
  const counts = (
    <>
      找到 <Num>{total}</Num> 個檔案，其中 <Num>{matched}</Num> 個符合。
      {unparsed > 0 && (
        <>
          有 <Num>{unparsed}</Num> 個看不出是第幾集，不會下載。
        </>
      )}
    </>
  );
  let note = (
    <Note
      kind='ok'
      title={
        <>
          會下載第 <Num>{episodeRanges(newEpisodes)}</Num> 集
        </>
      }
    >
      {counts}
    </Note>
  );
  if (!episodes.length) {
    note = (
      <Note kind='warn' title='看不出是第幾集，不會下載'>
        {counts}可以在「進階」填「怎麼認出第幾集」。
      </Note>
    );
  } else if (!newEpisodes.length) {
    note = (
      <Note kind='info' title='現在沒有新的集數'>
        {counts}最新到第 <Num>{episodes[episodes.length - 1]}</Num>{' '}
        集，之後有新的就會自動下載。
      </Note>
    );
  }
  // 集數大的排前面，看不出第幾集的留在最後
  const files = [...items].sort(
    (a, b) => (b.episode ?? -1) - (a.episode ?? -1)
  );
  return (
    <>
      {note}
      <Fold title='看是哪些檔案' sub='新的排前面'>
        <List>
          {files.map((item, index) => {
            let state = <Badge>看過了</Badge>;
            if (item.episode === null) {
              state = <Badge kind='warn'>不會下載</Badge>;
            } else if (newEpisodes.includes(item.episode)) {
              state = <Badge kind='ok'>會下載</Badge>;
            }
            return (
              <Li
                key={index}
                plain
                className='ui-fb-file'
                name={
                  item.episode === null ? (
                    '看不出第幾集'
                  ) : (
                    <>
                      第 <Num>{item.episode}</Num> 集
                    </>
                  )
                }
                sub={<Raw>{item.title}</Raw>}
                right={state}
              />
            );
          })}
        </List>
      </Fold>
    </>
  );
}

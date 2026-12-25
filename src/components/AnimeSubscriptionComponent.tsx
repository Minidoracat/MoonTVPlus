'use client';

import {
  BellPlus,
  ChevronDown,
  Download,
  Pencil,
  Plus,
  Trash2,
  WandSparkles,
} from 'lucide-react';
import { useState } from 'react';

import { AdminConfig } from '@/lib/admin.types';
import {
  type FansubRecognizeResult,
  buildFilterTextFromRecognition,
} from '@/lib/anime-fansub-recognize';
import {
  ANIME_EXCLUDE_PRESETS,
  ANIME_FANSUB_PRESETS,
  applyExcludeSingleSelect,
  applyFansubSingleSelect,
  isExcludePresetActive,
  isFansubPresetActive,
} from '@/lib/anime-filter-presets';
import { getOpenListSources, MAIN_SOURCE_NAME } from '@/lib/openlist-sources';

import { when } from '@/components/account/notice';
import { AdminHead } from '@/components/admin/frame';
import {
  Pick,
  sendJson,
  TestRow,
  Unit,
  useChecks,
  useEditing,
  useTask,
  useTest,
} from '@/components/admin/kit';
import { More, Row, RowSw } from '@/components/admin/rows';
import OpenListPathInput from '@/components/OpenListPathInput';
import {
  Badge,
  Btn,
  Chip,
  confirmBox,
  Empty,
  Field,
  Fold,
  List,
  Sel,
  Sheet,
  Sw,
  Tbl,
  toast,
} from '@/components/ui';

import {
  AnimeSubscription,
  AnimeSubscriptionDownloadTool,
  EpisodeTestResult,
} from '@/types/anime-subscription';

const API = '/api/admin/anime-subscription';
const SITES: { value: AnimeSubscription['source']; label: string }[] = [
  { value: 'mikan', label: '蜜柑計畫' },
  { value: 'acgrip', label: 'ACG.RIP' },
  { value: 'dmhy', label: '動漫花園' },
  { value: 'nyaa', label: 'Nyaa' },
];
const TOOLS: AnimeSubscriptionDownloadTool[] = [
  'aria2',
  'qBittorrent',
  'Transmission',
];
const EXCLUDE_NAMES: Record<string, string> = {
  preview: '預告和宣傳片',
  raw: '沒字幕的',
};

const EMPTY = {
  id: '',
  title: '',
  filterText: '',
  excludeText: '',
  source: 'mikan' as AnimeSubscription['source'],
  lastEpisode: '0',
  enabled: true,
  onePerEpisode: false,
  refillMissingEpisodes: false,
  episodeRegex: '',
  downloadPath: '',
};

/** 送出前先擋掉一定會失敗的，回傳哪裡不對 */
const problemOf = (form: typeof EMPTY) => {
  if (!form.title.trim()) return '先填動畫名稱';
  if (!form.filterText.trim()) return '先填「要符合什麼才下載」';
  try {
    new RegExp(form.episodeRegex.trim());
  } catch {
    return '「怎麼看出第幾集」的寫法不對，不會寫就清空';
  }
  return '';
};

const episodeText = (episodes: number[]) => `第 ${episodes.join('、')} 集`;

const describe = ({
  total,
  matched,
  newEpisodes,
  unparsed,
  lastEpisode,
}: EpisodeTestResult) => {
  if (!total) {
    return {
      ok: false,
      title: '沒有找到這部',
      sub: '換成簡體或日文片名，或換一個地方找',
    };
  }
  if (!matched) {
    return {
      ok: false,
      title: '沒有一筆符合',
      sub: `找到 ${total} 筆，但都不符合條件。換一個字幕組，或少排除幾種`,
    };
  }
  const skipped = unparsed ? `。另外有 ${unparsed} 筆看不出是第幾集` : '';
  return newEpisodes.length
    ? {
        title: `${matched} 筆符合，會下載${episodeText(newEpisodes)}`,
        sub: `已經有到第 ${lastEpisode} 集${skipped}`,
      }
    : {
        title: `${matched} 筆符合，現在沒有新的一集`,
        sub: `已經有到第 ${lastEpisode} 集${skipped}`,
      };
};

export default function AnimeSubscriptionComponent({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) {
  const saved = config?.AnimeSubscriptionConfig;
  const enabled = saved?.Enabled || false;
  const tool = saved?.DownloadTool || 'aria2';
  const subscriptions = saved?.Subscriptions || [];

  const { busy, run } = useTask();
  const { results, check } = useChecks();
  const editing = useEditing<typeof EMPTY>();
  const form = editing.draft;
  const [allGroups, setAllGroups] = useState(false);
  const [groups, setGroups] = useState<{
    key: string;
    data: FansubRecognizeResult;
  } | null>(null);
  const [tried, setTried] = useState<{
    key: string;
    data: EpisodeTestResult;
  } | null>(null);

  const groupKey = JSON.stringify([form?.title.trim(), form?.source]);
  const found = groups && groups.key === groupKey ? groups.data : null;
  const body = form && {
    title: form.title.trim(),
    filterText: form.filterText.trim(),
    excludeText: form.excludeText.trim(),
    source: form.source,
    episodeRegex: form.episodeRegex.trim(),
    lastEpisode: Math.max(0, parseInt(form.lastEpisode, 10) || 0),
  };
  const testKey = JSON.stringify(body);
  const test = useTest(testKey, '沒有試成');
  const items = tried && tried.key === testKey ? tried.data.items : [];

  const names = getOpenListSources(config).map((source) => source.name);
  const sourceNames = names.length ? names : [MAIN_SOURCE_NAME];

  const setAuto = (
    key: string,
    next: { enabled: boolean; downloadTool: AnimeSubscriptionDownloadTool }
  ) =>
    run(key, '沒有改成功', async () => {
      await sendJson(`${API}/toggle`, next, 'PUT');
      await refreshConfig();
    });

  const open = (sub?: AnimeSubscription) => {
    setAllGroups(false);
    editing.open(
      sub
        ? {
            id: sub.id,
            title: sub.title,
            filterText: sub.filterText,
            excludeText: sub.excludeText || '',
            source: sub.source,
            lastEpisode: String(sub.lastEpisode),
            enabled: sub.enabled,
            onePerEpisode: Boolean(sub.onePerEpisode),
            refillMissingEpisodes: Boolean(sub.refillMissingEpisodes),
            episodeRegex: sub.episodeRegex || '',
            downloadPath: sub.downloadPath || '',
          }
        : EMPTY
    );
  };

  const findGroups = () =>
    run('find', '沒有找成', async () => {
      const data = await sendJson<FansubRecognizeResult>(`${API}/recognize`, {
        title: body?.title,
        source: body?.source,
      });
      setGroups({ key: groupKey, data });
    });

  const tryOnce = () => {
    const problem = form && problemOf(form);
    if (problem) {
      toast(problem, { bad: true });
      return;
    }
    void test.run(async () => {
      const data = await sendJson<EpisodeTestResult>(`${API}/test`, body);
      setTried({ key: testKey, data });
      return describe(data);
    });
  };

  const handleSave = async () => {
    if (!form) return;
    const problem = problemOf(form);
    if (problem) {
      toast(problem, { bad: true });
      return;
    }
    const { id, ...rest } = form;
    await run('save', '沒有儲存成功', async () => {
      await sendJson(
        id ? `${API}/${id}` : API,
        { ...rest, ...body },
        id ? 'PUT' : 'POST'
      );
      editing.done();
      toast(`已經儲存「${form.title.trim()}」`);
      await refreshConfig();
    });
  };

  const toggle = (sub: AnimeSubscription) =>
    run(`on-${sub.id}`, `「${sub.title}」沒有改成功`, async () => {
      await sendJson(`${API}/${sub.id}`, { enabled: !sub.enabled }, 'PUT');
      await refreshConfig();
    });

  const checkNow = (sub: AnimeSubscription) =>
    void check(sub.id, async () => {
      const { found: count, downloaded } = await sendJson<{
        found: number;
        downloaded: number;
      }>(`${API}/${sub.id}/check`);
      await refreshConfig();
      return {
        title: count
          ? `找到 ${count} 集新的，下載 ${downloaded} 集`
          : '沒有新的一集',
      };
    });

  const remove = async (sub: AnimeSubscription) => {
    const yes = await confirmBox({
      title: `刪除「${sub.title}」的訂閱？`,
      text: '有新的一集時不會再自動下載。已經下載的不會動。只是暫時不追的話，關掉就好。',
      yes: '刪除訂閱',
      no: '先不要',
      danger: true,
    });
    if (!yes) return;
    await run('remove', '沒有刪除', async () => {
      await sendJson(`${API}/${sub.id}`, undefined, 'DELETE');
      toast('已經刪除訂閱');
      await refreshConfig();
    });
  };

  const editingSub = subscriptions.find((sub) => sub.id === form?.id);

  return (
    <>
      <AdminHead
        sub={
          <>
            有新的一集就自動下載{'　'}
            <span className='ui-aa-nb'>開關撥了就生效</span>
          </>
        }
      >
        <Btn kind='p' icon={Plus} onClick={() => open()}>
          新增訂閱
        </Btn>
      </AdminHead>
      <div className='ui-ab-b'>
        <List>
          <Sw
            name='自動追番'
            sub='關掉就不再檢查和下載'
            checked={enabled !== (busy === 'auto')}
            disabled={!!busy}
            onChange={(next) =>
              void setAuto('auto', { enabled: next, downloadTool: tool })
            }
          />
          <Row
            icon={Download}
            name='用什麼下載'
            sub='抓到新的一集時交給它。可以選 aria2、qBittorrent 或 Transmission'
          >
            <Sel
              label='下載工具'
              value={
                TOOLS.find((name) => busy === `tool-${name}`) ?? tool
              }
              disabled={!!busy}
              options={TOOLS.map((name) => ({ value: name, label: name }))}
              onChange={(downloadTool) =>
                void setAuto(`tool-${downloadTool}`, { enabled, downloadTool })
              }
            />
          </Row>
        </List>
        <h3 className='ui-lt'>訂閱</h3>
        {subscriptions.length ? (
          <div className='ui-ab-tb'>
            <Tbl
              head={['動畫', '下載條件', '抓到哪', '上次檢查', '開啟', '']}
              rows={subscriptions.map((sub) => {
                const checking = sub.id in results && !results[sub.id];
                const result = results[sub.id];
                return {
                  id: sub.id,
                  label: sub.title,
                  cells: [
                    <>
                      <span translate='no'>{sub.title}</span>
                      <small className='ui-aa-s'>
                        {SITES.find(({ value }) => value === sub.source)
                          ?.label ?? sub.source}
                        {sub.onePerEpisode && '　每集只抓一次'}
                        {sub.refillMissingEpisodes && '　自動補缺集'}
                      </small>
                    </>,
                    <span key='filter' className='ui-hide-m' translate='no'>
                      {sub.filterText}
                    </span>,
                    <span key='at'>
                      第 <span className='ui-num'>{sub.lastEpisode}</span> 集
                    </span>,
                    <span key='time' role='status'>
                      <span className='ui-num'>
                        {sub.lastCheckTime
                          ? when(sub.lastCheckTime)
                          : '還沒檢查過'}
                      </span>
                      {result && (
                        <small
                          className={
                            result.ok ? 'ui-aa-s ui-ok' : 'ui-aa-s ui-bad-t'
                          }
                        >
                          {result.ok
                            ? result.title
                            : `沒有檢查成：${result.sub}`}
                        </small>
                      )}
                    </span>,
                    <RowSw
                      key='on'
                      label={`開啟${sub.title}`}
                      checked={sub.enabled !== (busy === `on-${sub.id}`)}
                      disabled={!!busy}
                      onChange={() => void toggle(sub)}
                    />,
                    <>
                      <Btn
                        sm
                        busy={checking}
                        aria-label={`立即檢查${sub.title}`}
                        onClick={() => checkNow(sub)}
                      >
                        立即檢查
                      </Btn>
                      <More
                        name={sub.title}
                        items={[
                          {
                            icon: Pencil,
                            label: '編輯',
                            onClick: () => open(sub),
                          },
                          {
                            icon: Trash2,
                            label: '刪除…',
                            danger: true,
                            disabled: !!busy,
                            onClick: () => void remove(sub),
                          },
                        ]}
                      />
                    </>,
                  ],
                };
              })}
            />
          </div>
        ) : (
          <Empty icon={BellPlus} title='還沒有訂閱'>
            按「新增訂閱」，填動畫名稱和想要的字幕組，有新的一集就會自動下載。
          </Empty>
        )}
        <p className='ui-dim'>
          會存到 OpenList
          的「離線下載」資料夾，每部動畫一個子資料夾。那裡沒設好就下載不了。
        </p>
      </div>

      {form && (
        <Sheet
          open
          wide
          onClose={editing.close}
          title={form.id ? '編輯訂閱' : '新增訂閱'}
          sub={
            editingSub?.lastCheckTime
              ? `上次檢查：${when(editingSub.lastCheckTime)}`
              : undefined
          }
          foot={
            <Btn
              kind='p'
              wide
              busy={busy === 'save'}
              onClick={() => void handleSave()}
            >
              儲存
            </Btn>
          }
        >
          <div className='ui-ab-b'>
            <div className='ui-ab-f ui-c2'>
              <Field
                label='動畫名稱'
                hint='用這個名字去找'
                value={form.title}
                onChange={(event) => editing.set({ title: event.target.value })}
              />
              <div className='ui-aa-num'>
                <Unit
                  label='已經有到第幾集'
                  unit='集'
                  hint='只下載比這個新的，抓到後會自己往上加'
                  min={0}
                  value={form.lastEpisode}
                  onChange={(lastEpisode) => editing.set({ lastEpisode })}
                />
              </div>
            </div>
            <Pick
              label='去哪裡找'
              wrap
              value={form.source}
              options={SITES}
              onChange={(source) => editing.set({ source })}
            />
            <div className='ui-ab-f'>
              <Field
                label='要符合什麼才下載'
                hint='「&」是兩個都要，「|」是有一個就好，也可以加括號'
                placeholder='喵萌奶茶屋&(简日双语|简日内嵌)'
                translate='no'
                spellCheck={false}
                value={form.filterText}
                onChange={(event) =>
                  editing.set({ filterText: event.target.value })
                }
              />
              <div className='ui-row' translate='no'>
                {ANIME_FANSUB_PRESETS.filter(
                  (preset, index) =>
                    allGroups ||
                    index < 3 ||
                    isFansubPresetActive(form.filterText, preset)
                ).map((preset) => (
                  <Chip
                    key={preset.id}
                    on={isFansubPresetActive(form.filterText, preset)}
                    onClick={() =>
                      editing.set({
                        filterText: applyFansubSingleSelect(
                          form.filterText,
                          preset
                        ),
                      })
                    }
                  >
                    {preset.label}
                  </Chip>
                ))}
                {!allGroups && (
                  <Btn
                    sm
                    kind='q'
                    icon={ChevronDown}
                    onClick={() => setAllGroups(true)}
                  >
                    全部{' '}
                    <span className='ui-num'>
                      {ANIME_FANSUB_PRESETS.length}
                    </span>{' '}
                    個字幕組
                  </Btn>
                )}
              </div>
              <div>
                <Btn
                  sm
                  icon={WandSparkles}
                  busy={busy === 'find'}
                  disabled={!form.title.trim() || !!busy}
                  onClick={() => void findGroups()}
                >
                  幫我找有哪些字幕組
                </Btn>
              </div>
            </div>
            {found && (
              <div className='ui-ab-rec' role='status'>
                <div className='ui-ab-tl'>
                  <b>
                    {found.fansubs.length ? (
                      <>
                        找到 <span className='ui-num'>{found.total}</span>{' '}
                        筆，點一個就填進上面
                      </>
                    ) : (
                      '沒有找到。換成簡體或日文片名，或換一個地方找'
                    )}
                  </b>
                  <Btn sm kind='q' onClick={() => setGroups(null)}>
                    收起來
                  </Btn>
                </div>
                {found.fansubs.map(({ fansub, fansubFilter, variants }) => (
                  <div key={fansub} className='ui-row'>
                    <b translate='no'>
                      {fansub === '未识别字幕组' ? '沒寫字幕組' : fansub}
                    </b>
                    {variants.map((variant) => {
                      const filterText = buildFilterTextFromRecognition(
                        fansubFilter,
                        variant.filter
                      );
                      return (
                        <Chip
                          key={variant.id}
                          on={form.filterText === filterText}
                          count={variant.count}
                          title={variant.sampleTitle}
                          onClick={() => editing.set({ filterText })}
                        >
                          {variant.label}
                        </Chip>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
            <div className='ui-ab-f'>
              <Field
                label='有這些字就不要'
                hint='可以不填'
                placeholder='先行|预告|PV'
                translate='no'
                spellCheck={false}
                value={form.excludeText}
                onChange={(event) =>
                  editing.set({ excludeText: event.target.value })
                }
              />
              <div className='ui-row'>
                {ANIME_EXCLUDE_PRESETS.map((preset) => (
                  <Chip
                    key={preset.id}
                    on={isExcludePresetActive(form.excludeText, preset)}
                    onClick={() =>
                      editing.set({
                        excludeText: applyExcludeSingleSelect(
                          form.excludeText,
                          preset
                        ),
                      })
                    }
                  >
                    {EXCLUDE_NAMES[preset.id] ?? preset.label}
                  </Chip>
                ))}
              </div>
            </div>
            <TestRow
              label='試抓一次'
              idle='還沒試過'
              idleSub='照上面填的找一次，只看結果，不會下載'
              result={test.result}
              busy={test.busy}
              onTest={tryOnce}
            />
            <List>
              <Sw
                name='開啟這個訂閱'
                checked={form.enabled}
                onChange={(next) => editing.set({ enabled: next })}
              />
              <Sw
                name='每集只抓一次'
                sub='同一集有好幾個檔案時，只下載第一個'
                checked={form.onePerEpisode}
                onChange={(onePerEpisode) => editing.set({ onePerEpisode })}
              />
              <Sw
                name='自動補缺集'
                sub='發現中間少一集時，再單獨找那一集'
                checked={form.refillMissingEpisodes}
                onChange={(refillMissingEpisodes) =>
                  editing.set({ refillMissingEpisodes })
                }
              />
            </List>
            <Fold title='進階' sub='看集數的方式、存到哪裡'>
              <div className='ui-ab-f'>
                <Field
                  label='怎麼看出第幾集'
                  hint='看錯集數時才要填，用正規表示式寫，括號裡是集數'
                  placeholder='第(\d{1,3})[话集]'
                  translate='no'
                  spellCheck={false}
                  value={form.episodeRegex}
                  onChange={(event) =>
                    editing.set({ episodeRegex: event.target.value })
                  }
                />
              </div>
              <h3 className='ui-lt'>試抓的結果</h3>
              {items.length ? (
                <List>
                  {items.map((item, index) => {
                    const { episode } = item;
                    const isNew =
                      episode !== null &&
                      tried?.data.newEpisodes.includes(episode);
                    return (
                      <Row
                        key={index}
                        name={
                          episode === null ? (
                            '看不出第幾集'
                          ) : (
                            <>
                              第 <span className='ui-num'>{episode}</span> 集
                            </>
                          )
                        }
                        sub={<span translate='no'>{item.title}</span>}
                      >
                        <Badge
                          kind={
                            episode === null ? 'warn' : isNew ? 'ok' : undefined
                          }
                        >
                          {episode === null
                            ? '略過'
                            : isNew
                            ? '新的'
                            : '已經有了'}
                        </Badge>
                      </Row>
                    );
                  })}
                </List>
              ) : (
                <p className='ui-dim'>
                  按「試抓一次」後，找到的每一個檔案會列在這裡。
                </p>
              )}
              <h3 className='ui-lt'>改存到別的資料夾</h3>
              <div className='ui-ab-f'>
                <OpenListPathInput
                  label='改存到的資料夾路徑'
                  placeholder='/anime'
                  value={form.downloadPath}
                  sourceNames={sourceNames}
                  onChange={(downloadPath) => editing.set({ downloadPath })}
                />
                <p className='ui-dim'>
                  不填就用「離線下載」資料夾。填了會存到這裡，裡面再開一個動畫名稱的資料夾。
                </p>
              </div>
            </Fold>
          </div>
        </Sheet>
      )}
    </>
  );
}

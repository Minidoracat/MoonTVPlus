'use client';

import {
  Award,
  Image as ImageIcon,
  ImagePlus,
  Palette,
  Plus,
  SlidersHorizontal,
  Tv,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AdminConfig } from '@/lib/admin.types';

import {
  Area,
  Btn,
  Field,
  List,
  Pic,
  SaveBar,
  Sec,
  Split,
  toast,
} from '@/components/ui';

import { getPalette, PALETTES } from '@/styles/palettes';

import { AdminHead } from './frame';
import { bind, Choice, Tiles, useDraft } from './kit';

type Saved = NonNullable<AdminConfig['ThemeConfig']>;

/** 背景圖存成一行一個網址，這裡先拆成一張一張 */
export type ThemeSettings = Required<
  Omit<
    Saved,
    | 'cacheVersion'
    | 'loginBackgroundImage'
    | 'registerBackgroundImage'
    | 'homeBackgroundImage'
  >
> & { login: string[]; register: string[]; home: string[] };

interface PartProps {
  draft: ThemeSettings;
  set: (patch: Partial<ThemeSettings>) => void;
}

function Colors({ draft, set }: PartProps) {
  const f = bind(draft, set);
  return (
    <>
      <div className='ui-aa-cols'>
        <Choice
          title='配色來源'
          value={draft.enableBuiltInTheme ? 'palette' : 'css'}
          options={[
            {
              value: 'palette',
              label: '用現成的配色',
              sub: `${PALETTES.length} 種可以選`,
            },
            {
              value: 'css',
              label: '自己寫 CSS',
              sub: '用了就不能再選現成的配色',
            },
          ]}
          onChange={(value) => set({ enableBuiltInTheme: value === 'palette' })}
        />
        <div>
          <List title='載入速度'>
            {f.sw(
              'enableCache',
              '讓瀏覽器記住樣式',
              '打開網頁比較快，但改了樣式要等一下才看得到'
            )}
          </List>
          {draft.enableCache && (
            <div className='ui-aa-gap'>
              {f.num('cacheMinutes', '記住幾分鐘', {
                min: 1,
                max: 43200,
                hint: '1440 是一天，可以填 1 到 43200（30 天）',
              })}
            </div>
          )}
        </div>
      </div>
      <div className='ui-aa-gap'>
        {draft.enableBuiltInTheme ? (
          <>
            <Tiles
              label='配色'
              value={getPalette(draft.builtInTheme).id}
              options={PALETTES.map((palette) => ({
                value: palette.id,
                label: palette.name,
                pic: (
                  <i
                    style={{
                      background: `linear-gradient(135deg, ${palette.light.accent} 50%, ${palette.light.progress} 50%)`,
                    }}
                  />
                ),
              }))}
              onChange={(builtInTheme) => set({ builtInTheme })}
            />
            <p className='ui-dim ui-aa-tip'>
              {getPalette(draft.builtInTheme).note}
              。自己在「設定」選過配色的人不受影響。
            </p>
          </>
        ) : (
          <Area
            label='自己寫 CSS'
            className='ui-ab-code'
            rows={14}
            spellCheck={false}
            placeholder={':root {\n  --accent: teal;\n}'}
            value={draft.customCSS}
            onChange={(event) => set({ customCSS: event.target.value })}
          />
        )}
      </div>
    </>
  );
}

const isUrl = (url: string) => /^https?:\/\//.test(url.trim());

const PLACES = [
  { key: 'login', name: '登入頁' },
  { key: 'register', name: '註冊頁' },
  { key: 'home', name: '首頁' },
] as const;

function Backgrounds({ draft, set }: PartProps) {
  return (
    <>
      <p className='ui-dim'>
        放了好幾張，每次打開會隨機出現一張。網址要用 http 或 https 開頭。
      </p>
      {PLACES.map(({ key, name }) => {
        const urls = draft[key];
        const put = (next: string[]) => set({ [key]: next });
        return (
          <Sec
            key={key}
            title={name}
            extra={
              <Btn sm icon={Plus} onClick={() => put([...urls, ''])}>
                加一張
              </Btn>
            }
          >
            <div className='ui-stack'>
              {!urls.length && (
                <p className='ui-dim'>還沒有圖，現在用預設背景。</p>
              )}
              {urls.map((url, index) => (
                <div key={index} className='ui-aa-bg'>
                  <Pic
                    // 換了網址就重新讀，不留上一張的「讀不到」
                    key={url}
                    kind='b'
                    src={isUrl(url) ? url.trim() : undefined}
                  />
                  <Btn
                    sm
                    aria-label={`移除${name}第 ${index + 1} 張背景圖`}
                    onClick={() => {
                      put(urls.filter((_, at) => at !== index));
                      if (url) {
                        toast('已經移除，按儲存才會生效', {
                          act: '復原',
                          onAct: () => put(urls),
                        });
                      }
                    }}
                  >
                    移除
                  </Btn>
                  <Field
                    type='url'
                    aria-label={`${name}第 ${index + 1} 張背景圖網址`}
                    placeholder='https://example.com/background.jpg'
                    value={url}
                    onChange={(event) =>
                      put(
                        urls.map((old, at) =>
                          at === index ? event.target.value : old
                        )
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </Sec>
        );
      })}
    </>
  );
}

const THUMBS = [
  { value: 'renako', label: '玲奈子' },
  { value: 'irena', label: '伊蕾娜' },
  { value: 'emilia', label: '愛蜜莉雅' },
];

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg
    viewBox='0 0 48 48'
    width='44'
    height='44'
    fill='none'
    stroke='currentColor'
    strokeWidth='2'
    aria-hidden
  >
    {children}
  </svg>
);

function Details({ draft, set }: PartProps) {
  const f = bind(draft, set);
  const url = draft.progressThumbCustomUrl;
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  return (
    <>
      <Sec title='播放進度條上的圖示'>
        <Tiles
          label='播放進度條上的圖示'
          value={
            draft.progressThumbType === 'preset'
              ? draft.progressThumbPresetId
              : draft.progressThumbType
          }
          options={[
            {
              value: 'default',
              label: '圓點',
              pic: (
                <Svg>
                  <circle cx='24' cy='24' r='9' fill='currentColor' />
                </Svg>
              ),
            },
            ...THUMBS.map((item) => ({
              ...item,
              pic: (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/icons/q/${item.value}.png`}
                  alt=''
                  width={44}
                  height={44}
                />
              ),
            })),
            {
              value: 'custom',
              label: '自己的圖',
              pic: <ImagePlus className='ui-ic' aria-hidden />,
            },
          ]}
          onChange={(value) =>
            set(
              value === 'default' || value === 'custom'
                ? { progressThumbType: value }
                : { progressThumbType: 'preset', progressThumbPresetId: value }
            )
          }
        />
        {draft.progressThumbType === 'custom' && (
          <div className='ui-aa-gap ui-aa-one'>
            {f.text('progressThumbCustomUrl', '圖片網址', {
              type: 'url',
              placeholder: 'https://example.com/icon.png',
              hint: 'PNG、JPG、GIF 或 WebP，建議 32×32',
              right: isUrl(url) && !broken && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={url}
                  alt='圖示預覽'
                  width={32}
                  height={32}
                  onError={() => setBroken(true)}
                />
              ),
            })}
            {broken && (
              <p className='ui-bad-t ui-aa-tip' role='alert'>
                讀不到這張圖。確認網址直接打開就看得到圖片，而且不用登入。
              </p>
            )}
          </div>
        )}
      </Sec>
      <Sec title='等待畫面'>
        <Tiles
          label='等待畫面'
          value={draft.loadingStyle}
          options={[
            {
              value: 'talisman',
              label: '魔法陣',
              pic: (
                <Svg>
                  <circle cx='24' cy='24' r='21' />
                  <circle cx='24' cy='24' r='15' strokeDasharray='3 3' />
                  <path d='M24 5l16 28H8zM24 43L8 15h32z' />
                </Svg>
              ),
            },
            {
              value: 'grid',
              label: '方格',
              pic: (
                <Svg>
                  <path fill='currentColor' d='M8 8h14v14H8zM26 8h14v14H26z' />
                  <path d='M8 26h14v14H8zM26 26h14v14H26z' />
                </Svg>
              ),
            },
            {
              value: 'classic',
              label: '舊版',
              pic: <Tv className='ui-ic' aria-hidden />,
            },
          ]}
          onChange={(loadingStyle) => set({ loadingStyle })}
        />
        <p className='ui-dim ui-aa-tip'>
          打開播放頁和直播頁時，影片還沒出來前看到的動畫。
        </p>
      </Sec>
      <Sec title='海報上的評分'>
        <Tiles
          label='海報上的評分'
          value={draft.rateBadgeStyle}
          options={[
            {
              value: 'default',
              label: '圓點',
              pic: <span className='ui-aa-r ui-c ui-num'>8.5</span>,
            },
            {
              value: 'flag',
              label: '錦旗',
              pic: <span className='ui-aa-r ui-f ui-num'>8.5</span>,
            },
            {
              value: 'medal',
              label: '勳章',
              pic: (
                <span className='ui-aa-r ui-c ui-num'>
                  <Award className='ui-ic' aria-hidden />
                  8.5
                </span>
              ),
            },
          ]}
          onChange={(rateBadgeStyle) => set({ rateBadgeStyle })}
        />
      </Sec>
    </>
  );
}

const PARTS = [
  { value: '', label: '配色', icon: Palette, Body: Colors, wide: true },
  { value: 'bg', label: '背景圖', icon: ImageIcon, Body: Backgrounds },
  {
    value: 'style',
    label: '小地方的樣子',
    icon: SlidersHorizontal,
    Body: Details,
  },
];

/** 外觀：配色、背景圖、小地方的樣子 */
export function ThemeForm({
  saved,
  onSave,
}: {
  saved: ThemeSettings;
  onSave: (settings: ThemeSettings, settle: () => void) => Promise<void>;
}) {
  const p = useSearchParams().get('p');
  const { Body, wide, value } =
    PARTS.find((part) => part.value === p) ?? PARTS[0];
  const { draft, set, changes, reset, settle } = useDraft(saved, value);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    for (const { key, name } of PLACES) {
      const wrong = draft[key].findIndex((url) => url.trim() && !isUrl(url));
      if (wrong >= 0) {
        toast(
          `${name}第 ${wrong + 1} 張背景圖的網址要用 http:// 或 https:// 開頭`,
          { bad: true }
        );
        return;
      }
    }
    const minutes = draft.cacheMinutes;
    const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= 43200;
    if (draft.enableCache && !valid) {
      toast('「記住幾分鐘」要填 1 到 43200 的整數', { bad: true });
      return;
    }
    setBusy(true);
    // 關掉時欄位收起來了，裡面填錯的就用原本存的
    await onSave(
      { ...draft, cacheMinutes: valid ? minutes : saved.cacheMinutes },
      settle
    );
    setBusy(false);
  };
  return (
    <>
      <AdminHead sub='全站的樣子，所有人都會看到。儲存後這一頁會重新整理' />
      <Split
        label='外觀的分段'
        value={value}
        items={PARTS.map((part) => ({
          value: part.value,
          label: part.label,
          icon: part.icon,
          href: part.value
            ? `/admin?s=theme&p=${part.value}`
            : '/admin?s=theme',
        }))}
      >
        <div className={wide ? undefined : 'ui-aa-solo'}>
          <Body draft={draft} set={set} />
          <SaveBar
            changes={changes}
            busy={busy}
            onSave={save}
            onReset={reset}
          />
        </div>
      </Split>
    </>
  );
}

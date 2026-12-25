import clsx from 'clsx';
import {
  ArrowLeft,
  BookX,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Library,
  List,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

import { goBack, useLayer } from '@/lib/layers';

import {
  Act,
  Bar,
  Btn,
  Empty,
  Fold,
  Note,
  Pic,
  Range,
  Sel,
  Sheet,
  Tabs,
  toast,
} from '@/components/ui';

import { ReaderMode, ReaderSettings, ReaderTheme } from './settings';
import { tocChapters, TocItem } from './toc';
import { BookTts, TtsSettings } from './useBookTts';

type Panel = 'menu' | 'toc' | 'settings' | 'voice';

export interface ReaderPanel {
  panel: Panel | null;
  setPanel: (panel: Panel | null) => void;
  /** 點內文：兩側翻頁、中間開關工具列；點連結或正在選字都不算 */
  tap: (event: MouseEvent) => void;
}

/** 工具列和各個面板，同時只開一樣 */
export function useReaderPanel(
  flow: boolean,
  turnPage: (step: 1 | -1) => void
): ReaderPanel {
  const [panel, setPanel] = useState<Panel | null>(null);
  const tap = (event: MouseEvent) => {
    const target = event.target as Element;
    if (
      window.matchMedia('(min-width: 900px)').matches ||
      target.closest('a[href], button, input') ||
      target.ownerDocument.getSelection()?.toString()
    ) {
      return;
    }
    // EPUB 的字在 iframe 裡，座標要加上它在畫面上的位置
    const frame = target.ownerDocument.defaultView?.frameElement;
    const left = frame?.getBoundingClientRect().left ?? 0;
    const x = (left + event.clientX) / window.innerWidth;
    if (panel) setPanel(null);
    else if (!flow && x < 0.28) turnPage(-1);
    else if (!flow && x > 0.72) turnPage(1);
    else setPanel('menu');
  };
  return { panel, setPanel, tap };
}

/** 剛打開時說一次怎麼叫出選單；電腦的工具列一直都在，不用說 */
export function openHint(resumed: boolean) {
  const text = [
    resumed && '從上次讀的地方開始',
    !window.matchMedia('(min-width: 900px)').matches &&
      '點一下畫面中間，會出現選單',
  ].filter(Boolean);
  if (text.length > 0) toast(text.join('。'));
}

export interface Reading {
  ui: ReaderPanel;
  /** 讀到哪，0–100 */
  percent: number;
  chapterNo?: number;
  chapterCount: number;
  turnPage: (step: 1 | -1) => void;
  /** 沒有就是已經到頭 */
  onPrev?: () => void;
  onNext?: () => void;
  tts: BookTts;
}

/** 閱讀頁的外框：平常只有字，工具列點中間才出來（電腦一直都在）。沒有 reading 就是 PDF、打開中、打不開 */
export function ReaderFrame({
  title,
  sub,
  backHref,
  tools,
  settings,
  reading,
  children,
}: {
  title: string;
  sub?: string;
  /** 直接用網址打開、沒有上一頁時回到哪 */
  backHref: string;
  tools?: ReactNode;
  /** 紙的底色、字級、行距；PDF 用不到 */
  settings?: ReaderSettings;
  reading?: Reading;
  children: ReactNode;
}) {
  const router = useRouter();
  const menu = reading?.ui.panel === 'menu';
  useLayer(menu, () => reading?.ui.setPanel(null), true);

  const leave = () => {
    // 工具列也佔一筆瀏覽紀錄，等它退掉再返回，不然只會把工具列收起來
    if (window.history.state?.uiLayer) {
      reading?.ui.setPanel(null);
      window.setTimeout(leave, 30);
      return;
    }
    goBack(router, backHref);
  };

  const { ui, tts } = reading ?? {};
  const flow = settings?.mode === 'scrolled';
  const buttons = reading && (
    <>
      <Btn kind='q' icon={List} onClick={() => ui?.setPanel('toc')}>
        目錄
      </Btn>
      <Btn
        kind='q'
        icon={Headphones}
        on={tts?.open}
        onClick={() => {
          ui?.setPanel(null);
          if (!tts?.open) void tts?.play();
        }}
      >
        聽書
      </Btn>
      <Btn kind='q' icon={Settings} onClick={() => ui?.setPanel('settings')}>
        設定
      </Btn>
    </>
  );
  const percent = Math.round(reading?.percent ?? 0);

  return (
    <div
      className={clsx(
        'ui ui-bk-r',
        menu && 'ui-menu',
        flow && 'ui-flow',
        !reading && 'ui-file',
        tts?.open && 'ui-lis'
      )}
      data-paper={settings?.theme}
      style={
        settings &&
        ({
          '--fs': settings.fontSize / 100,
          '--lh': settings.lineHeight,
        } as CSSProperties)
      }
    >
      <header className='ui-bk-top'>
        <Btn kind='q' icon={ArrowLeft} onClick={leave}>
          返回
        </Btn>
        <div>
          <b>{title}</b>
          {sub && <small>{sub}</small>}
        </div>
        <nav aria-label='閱讀工具'>{buttons || tools}</nav>
      </header>

      <main
        className='ui-page'
        onClick={ui && ((event) => ui.tap(event.nativeEvent))}
      >
        {children}
      </main>

      {reading && ui && tts && (
        <>
          {!flow && (
            <button
              type='button'
              className='ui-bk-z ui-l'
              onClick={() => reading.turnPage(-1)}
            >
              <ChevronLeft className='ui-ic' aria-hidden />
              <span>上一頁</span>
            </button>
          )}
          <button
            type='button'
            className='ui-bk-z ui-c'
            aria-label={menu ? '收起選單' : '打開選單'}
            aria-expanded={menu}
            onClick={() => ui.setPanel(menu ? null : 'menu')}
          />
          {!flow && (
            <button
              type='button'
              className='ui-bk-z ui-r'
              onClick={() => reading.turnPage(1)}
            >
              <span>下一頁</span>
              <ChevronRight className='ui-ic' aria-hidden />
            </button>
          )}
          {tts.open ? (
            <ListenBar tts={tts} onVoice={() => ui.setPanel('voice')} />
          ) : (
            <footer className='ui-bk-ft'>
              <span>{sub}</span>
              <Bar value={percent / 100} label='讀到哪' />
              <b className='ui-num'>{percent}%</b>
            </footer>
          )}
          {(!tts.open || menu) && (
            <footer className='ui-bk-bot'>
              <p className='ui-dim ui-bk-tap'>再點一下畫面就收起來</p>
              <div className='ui-bk-ch3'>
                <Btn
                  sm
                  icon={ChevronLeft}
                  disabled={!reading.onPrev}
                  onClick={reading.onPrev}
                >
                  上一章
                </Btn>
                <div>
                  <Bar value={percent / 100} label='讀到哪' />
                  <small className='ui-num'>
                    {reading.chapterNo && (
                      <span className='ui-bk-d'>
                        第 {reading.chapterNo} 章，共 {reading.chapterCount} 章
                        {'　'}
                      </span>
                    )}
                    讀到 {percent}%
                  </small>
                </div>
                <Btn
                  sm
                  className='ui-bk-nx'
                  disabled={!reading.onNext}
                  onClick={reading.onNext}
                >
                  下一章
                  <ChevronRight className='ui-ic' aria-hidden />
                </Btn>
              </div>
              <nav className='ui-bk-tl' aria-label='閱讀工具'>
                {buttons}
              </nav>
            </footer>
          )}
        </>
      )}
    </div>
  );
}

/** 上下捲動時，章尾的上一章、下一章 */
export function ChapterEnd({
  onPrev,
  onNext,
  nextTitle,
}: Pick<Reading, 'onPrev' | 'onNext'> & { nextTitle?: string }) {
  return (
    <div className='ui-bk-end'>
      <Btn icon={ChevronLeft} disabled={!onPrev} onClick={onPrev}>
        上一章
      </Btn>
      <Btn kind='p' icon={ChevronRight} disabled={!onNext} onClick={onNext}>
        下一章
      </Btn>
      <p className='ui-dim'>{onNext ? nextTitle : '已經是最後一章'}</p>
    </div>
  );
}

function Step({
  name,
  value,
  less,
  more,
  onLess,
  onMore,
}: {
  name: string;
  value: string;
  less: string;
  more: string;
  /** 沒有就是已經到底了 */
  onLess?: () => void;
  onMore?: () => void;
}) {
  return (
    <div className='ui-bk-st'>
      <b>{name}</b>
      <span>
        <Btn sm disabled={!onLess} onClick={onLess}>
          {less}
        </Btn>
        <em className='ui-num' role='status'>
          {value}
        </em>
        <Btn sm disabled={!onMore} onClick={onMore}>
          {more}
        </Btn>
      </span>
    </div>
  );
}

const PAPERS: { value: ReaderTheme; label: string; className?: string }[] = [
  { value: 'site', label: '跟網站' },
  { value: 'light', label: '淺色', className: 'ui-l' },
  { value: 'sepia', label: '護眼', className: 'ui-w' },
  { value: 'dark', label: '深色', className: 'ui-k' },
];

export function SettingsSheet({
  ui,
  settings,
  onChange,
  stored,
}: {
  ui: ReaderPanel;
  settings: ReaderSettings;
  onChange: (patch: Partial<ReaderSettings>) => void;
  /** 整本書已經存在這台裝置 */
  stored?: boolean;
}) {
  const { fontSize, lineHeight } = settings;
  const setLine = (tenths: number) =>
    onChange({ lineHeight: (Math.round(lineHeight * 10) + tenths) / 10 });
  return (
    <Sheet
      open={ui.panel === 'settings'}
      onClose={() => ui.setPanel(null)}
      title='閱讀設定'
      className='ui-bk-clear'
    >
      <h3 className='ui-lt'>怎麼翻頁</h3>
      <Tabs<ReaderMode>
        seg
        label='怎麼翻頁'
        value={settings.mode}
        onChange={(mode) => onChange({ mode })}
        items={[
          { value: 'paginated', label: '左右翻頁' },
          { value: 'scrolled', label: '上下捲動' },
        ]}
      />
      <h3 className='ui-lt'>底色</h3>
      <div className='ui-bk-ps' role='radiogroup' aria-label='底色'>
        {PAPERS.map((paper) => (
          <label
            key={paper.value}
            className={clsx('ui-bk-pa', paper.className)}
          >
            <input
              type='radio'
              name='reader-paper'
              checked={settings.theme === paper.value}
              onChange={() => onChange({ theme: paper.value })}
            />
            <b>文</b>
            <span>{paper.label}</span>
          </label>
        ))}
      </div>
      <Step
        name='字的大小'
        value={`${fontSize}%`}
        less='小一點'
        more='大一點'
        onLess={
          fontSize > 85 ? () => onChange({ fontSize: fontSize - 5 }) : undefined
        }
        onMore={
          fontSize < 140
            ? () => onChange({ fontSize: fontSize + 5 })
            : undefined
        }
      />
      <Step
        name='行距'
        value={lineHeight.toFixed(1)}
        less='密一點'
        more='鬆一點'
        onLess={lineHeight > 1.4 ? () => setLine(-1) : undefined}
        onMore={lineHeight < 2.2 ? () => setLine(1) : undefined}
      />
      <p className='ui-dim ui-bk-tip'>
        調好會記在這台裝置，換一本書也一樣。
        {stored && '這本書已經存在這台裝置，下次打開不用再下載。'}
      </p>
    </Sheet>
  );
}

interface Toc {
  items: TocItem[];
  /** 正在讀的那一章 */
  current?: TocItem;
  onOpen: (item: TocItem) => void;
}

function TocRows({ items, current, onOpen }: Toc) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'center' });
  }, []);
  const numbers = new Map(tocChapters(items).map((item, i) => [item, i + 1]));

  const rows = (list: TocItem[]): ReactNode =>
    list.map((item, i) => {
      if (item.subitems?.length) {
        const chapters = tocChapters(item.subitems);
        const first = numbers.get(chapters[0]);
        const last = numbers.get(chapters[chapters.length - 1]);
        const here =
          item === current || (!!current && chapters.includes(current));
        return (
          <Fold
            key={i}
            open={here}
            title={item.label}
            sub={`第 ${first === last ? first : `${first}–${last}`} 章${
              here ? '　讀到這一部' : ''
            }`}
          >
            {rows(item.subitems)}
          </Fold>
        );
      }
      const on = item === current;
      return (
        <Act
          key={i}
          className={clsx('ui-ep', on && 'ui-on')}
          aria-current={on || undefined}
          disabled={!item.href}
          onClick={() => onOpen(item)}
        >
          <span className='ui-n ui-num'>{numbers.get(item)}</span>
          <span className='ui-t'>{item.label}</span>
          {on && <span className='ui-s'>讀到這裡</span>}
        </Act>
      );
    });

  return (
    <div className='ui-bk-toc' ref={ref}>
      {rows(items)}
    </div>
  );
}

export function TocSheet({
  ui,
  bookTitle,
  items,
  current,
  onOpen,
}: Toc & { ui: ReaderPanel; bookTitle: string }) {
  return (
    <Sheet
      open={ui.panel === 'toc'}
      onClose={() => ui.setPanel(null)}
      title='目錄'
      sub={bookTitle}
      className='ui-bk-clear'
    >
      {items.length > 0 ? (
        <TocRows
          items={items}
          current={current}
          onOpen={(item) => {
            ui.setPanel(null);
            onOpen(item);
          }}
        />
      ) : (
        <Empty
          icon={List}
          title='這本書沒有附目錄'
          acts={<Btn onClick={() => ui.setPanel(null)}>回去讀</Btn>}
        >
          左右翻頁一樣可以讀完，下次會從停下來的地方開始。
        </Empty>
      )}
    </Sheet>
  );
}

const clock = (seconds: number) => {
  const total = Math.floor(seconds || 0);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

function ListenBar({ tts, onVoice }: { tts: BookTts; onVoice: () => void }) {
  const { status, index, total, time, duration } = tts;
  const stop = <Btn onClick={tts.close}>停止聽書</Btn>;
  if (status === 'error' || status === 'empty') {
    return (
      <section className='ui-bk-ls' aria-label='聽書'>
        {status === 'error' ? (
          <Note
            kind='bad'
            title='現在唸不出來'
            acts={
              <>
                <Btn kind='p' icon={RefreshCw} onClick={() => void tts.play()}>
                  再試一次
                </Btn>
                {stop}
              </>
            }
          >
            朗讀的服務沒有回應，書還是可以自己讀。
          </Note>
        ) : (
          <Note title='這一章沒有字可以唸' acts={stop}>
            可能整章都是圖片，換一章再按聽書就好。
          </Note>
        )}
      </section>
    );
  }

  const where = `第 ${index + 1} 段，共 ${total} 段`;
  const label = {
    idle: '按播放開始唸',
    loading: total ? `正在準備${where}` : '正在準備',
    playing: `正在唸${where}`,
    paused: `停在${where}`,
    done: '這一章唸完了',
  }[status];
  const active = status === 'playing' || status === 'loading';
  return (
    <section className='ui-bk-ls' aria-label='聽書'>
      <Range
        label={label}
        value={Math.min(time, duration || 0)}
        min={0}
        max={duration || 1}
        step={0.1}
        show={duration ? `${clock(time)} / ${clock(duration)}` : ''}
        disabled={!duration}
        onChange={tts.seek}
      />
      <div>
        <button
          type='button'
          aria-label='上一段'
          disabled={index === 0}
          onClick={() => tts.skip(-1)}
        >
          <SkipBack className='ui-ic ui-f' aria-hidden />
        </button>
        <button
          type='button'
          className='ui-pp'
          aria-label={active ? '暫停' : '播放'}
          aria-busy={status === 'loading'}
          onClick={tts.toggle}
        >
          {status === 'loading' ? (
            <LoaderCircle className='ui-ic ui-spin' aria-hidden />
          ) : active ? (
            <Pause className='ui-ic ui-f' aria-hidden />
          ) : (
            <Play className='ui-ic ui-f' aria-hidden />
          )}
        </button>
        <button
          type='button'
          aria-label='下一段'
          disabled={index + 1 >= total}
          onClick={() => tts.skip(1)}
        >
          <SkipForward className='ui-ic ui-f' aria-hidden />
        </button>
        <span className='ui-sp ui-vh' role='status'>
          {label}
        </span>
        <span className='ui-sp' />
        <Btn icon={SlidersHorizontal} onClick={onVoice}>
          聲音
        </Btn>
        <Btn onClick={tts.close}>停止</Btn>
      </div>
    </section>
  );
}

const VOICE_STEPS: {
  key: 'rate' | 'pitch' | 'volume';
  name: string;
  less: string;
  more: string;
  unit: string;
  steps: number[];
}[] = [
  {
    key: 'rate',
    name: '速度',
    less: '慢一點',
    more: '快一點',
    unit: '%',
    steps: [-20, -10, 0, 10, 20, 35],
  },
  {
    key: 'pitch',
    name: '高低',
    less: '低一點',
    more: '高一點',
    unit: 'Hz',
    steps: [-10, 0, 10, 20],
  },
  {
    key: 'volume',
    name: '音量',
    less: '小聲點',
    more: '大聲點',
    unit: '%',
    steps: [-10, 0, 10, 20],
  },
];

export function VoiceSheet({ ui, tts }: { ui: ReaderPanel; tts: BookTts }) {
  const { settings, voices } = tts;
  return (
    <Sheet
      open={ui.panel === 'voice'}
      onClose={() => ui.setPanel(null)}
      title='聽書的聲音'
      sub={tts.total ? `唸到第 ${tts.index + 1} 段` : undefined}
      className='ui-bk-clear'
    >
      {voices.length > 0 && (
        <Sel
          label='誰來唸'
          icon={Headphones}
          value={settings.voice}
          options={voices.map((voice) => ({
            value: voice.shortName,
            label: voice.displayName || voice.shortName,
          }))}
          onChange={(voice) => tts.change({ voice })}
        />
      )}
      {VOICE_STEPS.map(({ key, name, less, more, unit, steps }) => {
        const value = parseInt(settings[key], 10) || 0;
        const set = (next: number) => {
          const patch: Partial<TtsSettings> = {
            [key]: `${next < 0 ? '' : '+'}${next}${unit}`,
          };
          tts.change(patch);
        };
        const lower = steps.filter((step) => step < value).pop();
        const higher = steps.find((step) => step > value);
        return (
          <Step
            key={key}
            name={name}
            value={
              value === 0
                ? '正常'
                : `${value > 0 ? '+' : ''}${value}${unit === '%' ? '%' : ''}`
            }
            less={less}
            more={more}
            onLess={lower === undefined ? undefined : () => set(lower)}
            onMore={higher === undefined ? undefined : () => set(higher)}
          />
        );
      })}
      <p className='ui-dim ui-bk-tip'>改了會先停下來，按播放就用新的聲音唸。</p>
    </Sheet>
  );
}

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** 書還沒好之前的畫面 */
export function Opening({
  title,
  cover,
  heading,
  received,
  total,
  children,
}: {
  title: string;
  cover?: string;
  heading: string;
  received?: number;
  total?: number | null;
  children?: ReactNode;
}) {
  return (
    <div className='ui-bk-wait' role='status'>
      {cover ? (
        <Pic src={cover} eager />
      ) : (
        <span className='ui-im ui-p ui-bk-nc'>
          <span>{title}</span>
        </span>
      )}
      <h2>{heading}</h2>
      {!!received && (
        <>
          {!!total && <Bar value={received / total} label='下載進度' />}
          <span className='ui-num'>
            已經下載 {megabytes(received)}
            {!!total && `，共 ${megabytes(total)}`}
          </span>
        </>
      )}
      {children && <p className='ui-dim'>{children}</p>}
    </div>
  );
}

export function ReadFailed({
  title,
  onRetry,
  children,
}: {
  title: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  return (
    <Empty
      icon={BookX}
      title={title}
      acts={
        <>
          <Btn kind='p' icon={RefreshCw} onClick={onRetry}>
            再試一次
          </Btn>
          <Btn icon={Library} href='/books'>
            換別本書
          </Btn>
        </>
      }
    >
      {children}
    </Empty>
  );
}

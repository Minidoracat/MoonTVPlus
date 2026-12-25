'use client';

import {
  type LucideIcon,
  ChevronRight,
  Download,
  ExternalLink,
  Globe,
  LoaderCircle,
  PanelRightClose,
  PictureInPicture2,
  Play,
  Radio,
  SquareArrowOutUpRight,
  Unplug,
} from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useState } from 'react';

import { isIOSStandaloneWebApp } from '@/lib/ios-pwa';

import LoadingStyle, {
  type LoadingStep,
  LoadingErrorStyle,
} from '@/components/LoadingStyle';
import PageLayout, { Zone } from '@/components/PageLayout';
import PwaSafariPrompt from '@/components/PwaSafariPrompt';
import { useSite } from '@/components/SiteProvider';
import {
  Empty,
  Fold,
  Kv,
  Li,
  List,
  Opts,
  Sheet,
  Sw,
  Tabs,
  toast,
} from '@/components/ui';

/** 捲到畫面上、停住了才去問；快速捲過去的不問。問不到就是 undefined，捲回來再問 */
export const useSeen = <T,>(
  ref: RefObject<HTMLElement>,
  /** 換了就重新問 */
  key: string,
  known: () => T | undefined,
  load: () => Promise<T>
) => {
  const [found, setFound] = useState(known);
  useEffect(() => {
    const ready = known();
    setFound(() => ready);
    if (!ref.current || ready) return undefined;
    let timer = 0;
    let gone = false;
    const watcher = new IntersectionObserver((entries) => {
      window.clearTimeout(timer);
      if (!entries[entries.length - 1].isIntersecting) return;
      timer = window.setTimeout(() => {
        load().then(
          (value) => {
            watcher.disconnect();
            if (!gone) setFound(value);
          },
          () => undefined
        );
      }, 250);
    });
    watcher.observe(ref.current);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      watcher.disconnect();
    };
    // known、load 每次都是新的函式，換的是 key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, key]);
  return found;
};

/**
 * 電視直播、網路直播共用的外框。兩種都開著才有切換：
 * 手機放在頂欄標題的位置，電腦放在大標題旁邊。
 */
export function LiveFrame({
  value,
  className = '',
  children,
}: {
  value: 'live' | 'webLive';
  className?: string;
  children: ReactNode;
}) {
  const { features } = useSite();
  const both = features.live && features.webLive;
  const tabs = both && (
    <Tabs
      seg
      label='直播種類'
      value={value}
      items={[
        {
          value: 'live',
          href: '/live',
          label: (
            <>
              電視
              <wbr />
              直播
            </>
          ),
        },
        {
          value: 'webLive',
          href: '/web-live',
          label: (
            <>
              網路
              <wbr />
              直播
            </>
          ),
        },
      ]}
    />
  );
  const title = value === 'live' ? '電視直播' : '網路直播';
  return (
    <PageLayout
      wide
      active='live'
      title={both ? '直播' : title}
      sub={tabs}
      zone={<Zone title={both ? '直播' : title} tabs={tabs} />}
      className={`ui-pb-w ui-pb-lv ${className}`}
    >
      {children}
    </PageLayout>
  );
}

/** 後台可以換讀取動畫的樣式，這是它要走的步驟 */
export type Stage = 'loading' | 'fetching' | 'ready';
const STAGES: Stage[] = ['loading', 'fetching', 'ready'];
const STEPS: LoadingStep[] = [
  { label: '開始', icon: <Radio /> },
  { label: '讀取', icon: <Download /> },
  { label: '好了', icon: <Play /> },
];
const PLAYER_STEPS: LoadingStep[] = [
  { label: '讀取', icon: <LoaderCircle /> },
  { label: '播放', icon: <Play /> },
];

/** 一進來的讀取畫面。children 是樣式選「經典」時看到的灰底格子 */
export function LiveLoading({
  stage,
  message,
  children,
}: {
  stage: Stage;
  message: string;
  children: ReactNode;
}) {
  return (
    <>
      <div className='mtv-load-overlay ui-pb-wait'>
        <LoadingStyle
          steps={STEPS}
          activeStepIdx={STAGES.indexOf(stage)}
          message={message}
          legacy={null}
        />
      </div>
      <div className='mtv-load mtv-load-classic'>{children}</div>
    </>
  );
}

/** 整頁都讀不到 */
export function LiveError({
  stage,
  title,
  acts,
  children,
}: {
  stage: Stage;
  title: string;
  acts: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className='ui-pb-err'>
      <LoadingErrorStyle
        steps={STEPS}
        activeStepIdx={STAGES.indexOf(stage)}
        message={title}
        legacy={null}
      />
      <Empty icon={Unplug} title={title} acts={acts}>
        {children}
      </Empty>
    </div>
  );
}

/** 蓋在播放器上，等第一個畫面 */
export function PlayerWait() {
  return (
    <div className='ui-pb-load' role='status'>
      <LoadingStyle
        onDark
        steps={PLAYER_STEPS}
        activeStepIdx={0}
        message='正在讀取畫面'
        legacy={
          <p>
            <LoaderCircle className='ui-ic ui-spin' aria-hidden />
            正在讀取畫面
          </p>
        }
      />
    </div>
  );
}

/** 沒有畫面時，播放器的位置改放說明和下一步 */
export function Off({
  icon: Icon = Unplug,
  title,
  acts,
  children,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  acts?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className='ui-pb-off' role='alert'>
      <Icon className='ui-ic' aria-hidden />
      <h2>{title}</h2>
      <p>{children}</p>
      {acts && <div className='ui-acts'>{acts}</div>}
    </div>
  );
}

const PLAYERS: [
  name: string,
  where: string,
  link: (url: string, title: string) => string
][] = [
  ['PotPlayer', 'Windows', (url) => `potplayer://${url}`],
  ['VLC', '電腦和手機都能用', (url) => `vlc://${url}`],
  ['MPV', '電腦', (url) => `mpv://${url}`],
  ['IINA', 'Mac', (url) => `iina://weblink?url=${encodeURIComponent(url)}`],
  ['nPlayer', 'iPhone、iPad', (url) => `nplayer-${url}`],
  [
    'MX Player',
    'Android',
    (url, title) =>
      `intent://${url}#Intent;package=com.mxtech.videoplayer.ad;S.title=${encodeURIComponent(
        title
      )};end`,
  ],
];

/** 畫質增強的方式，照原本 anime4k 的代號存 */
const MODES = {
  ModeA: '快速',
  ModeB: '平衡',
  ModeC: '高畫質',
  ModeAA: '加強快速',
  ModeBB: '加強平衡',
  ModeCA: '最高畫質',
};
// 寫成 2.0：整數的鍵會被排到 1.5 前面
const SCALES = {
  '1.5': '1.5 倍',
  '2.0': '2 倍',
  '3.0': '3 倍',
  '4.0': '4 倍',
};
const FLIPS = {
  normal: '正常',
  horizontal: '左右相反',
  vertical: '上下相反',
};

export type Flip = keyof typeof FLIPS;
export type Panel = '' | 'more' | 'mode' | 'scale' | 'flip' | 'open' | 'safari';

function Choose<T extends string>({
  open,
  onClose,
  title,
  names,
  value,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  names: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <Opts
        label={title}
        value={value}
        options={(Object.keys(names) as T[]).map((key) => ({
          value: key,
          label: names[key],
        }))}
        onChange={onChange}
      />
    </Sheet>
  );
}

/** 有的頻道網址是站內轉送的相對路徑，外面的程式要完整網址。來源給的網址可能是壞的 */
const toFull = (url: string) => {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return undefined;
  }
};

/** 「更多」和它打開的面板。一次只開一張，關掉裡面那張就回到「更多」 */
export function LiveMore({
  panel,
  onPanel,
  name,
  url,
  webUrl,
  video,
  enhance,
  flip,
  folded,
  foldName,
  onFold,
}: {
  panel: Panel;
  onPanel: (panel: Panel) => void;
  name: string;
  /** 給外部播放器的網址；在觀影室裡不給 */
  url?: string;
  /** 平台上原本那一頁 */
  webUrl?: string;
  video: () => HTMLVideoElement | undefined;
  /** 裝置撐得住才給 */
  enhance?: {
    on: boolean;
    mode: string;
    scale: number;
    onToggle: (on: boolean) => void;
    onMode: (mode: string) => void;
    onScale: (scale: number) => void;
  };
  flip?: { value: Flip; onChange: (flip: Flip) => void };
  folded: boolean;
  foldName: string;
  onFold: () => void;
}) {
  const back = () => onPanel('more');
  const fullUrl = url && toFull(url);
  const row = (to: Panel, title: string, value: string, sub?: string) => (
    <Li
      name={title}
      sub={sub}
      onClick={() => onPanel(to)}
      right={
        <>
          <span className='ui-val'>{value}</span>
          <ChevronRight className='ui-ic ui-chev' aria-hidden />
        </>
      }
    />
  );
  const mode = (enhance?.mode ?? 'ModeA') as keyof typeof MODES;
  const scale = (enhance?.scale ?? 2).toFixed(1) as keyof typeof SCALES;

  const openPip = async () => {
    if (isIOSStandaloneWebApp()) {
      onPanel('safari');
      return;
    }
    onPanel('');
    const element = video();
    try {
      if (!element) throw new Error('沒有畫面');
      await element.requestPictureInPicture();
    } catch {
      toast(
        element?.videoWidth
          ? '這個瀏覽器開不了子母畫面'
          : '等畫面出來再開子母畫面',
        { bad: true }
      );
    }
  };

  return (
    <>
      <Sheet
        open={panel === 'more'}
        onClose={() => onPanel('')}
        title='更多'
        sub={name}
      >
        {(enhance || flip) && (
          <>
            <List>
              {enhance && (
                <>
                  <Sw
                    name='畫質增強'
                    sub='舊節目會清楚一點，也比較耗電。'
                    checked={enhance.on}
                    onChange={enhance.onToggle}
                  />
                  {row('mode', '增強方式', MODES[mode])}
                  {row('scale', '放大倍數', SCALES[scale])}
                </>
              )}
              {flip &&
                row(
                  'flip',
                  '畫面方向',
                  FLIPS[flip.value],
                  '畫面左右或上下相反時改'
                )}
            </List>
            <div className='ui-pb-gap' />
          </>
        )}
        <List>
          {webUrl && (
            <Li
              icon={Globe}
              name='到原本的網頁看'
              sub='開新分頁，到平台上的房間'
              href={webUrl}
              newTab
            />
          )}
          {fullUrl && (
            <Li
              icon={SquareArrowOutUpRight}
              name='用外部播放器開啟'
              sub={
                <>
                  手機和電腦共 <span className='ui-num'>{PLAYERS.length}</span>{' '}
                  種可選，要先裝好
                </>
              }
              onClick={() => onPanel('open')}
            />
          )}
          <Li
            icon={PictureInPicture2}
            name='開子母畫面'
            sub='邊看邊做別的事。加到 iPhone 主畫面的要改用 Safari'
            onClick={openPip}
          />
        </List>
        <div className='ui-only-d'>
          <div className='ui-pb-gap' />
          <List>
            <Li
              icon={PanelRightClose}
              name={folded ? `打開${foldName}` : `收起${foldName}`}
              sub={folded ? '播放器會變小' : '播放器會變大'}
              right={null}
              onClick={onFold}
            />
          </List>
          <div className='ui-pb-gap' />
          <Fold title='鍵盤按鍵'>
            <Kv
              rows={[
                ['空白鍵', '暫停或繼續'],
                ['上、下', '調音量'],
                ['F', '全螢幕'],
              ]}
            />
          </Fold>
        </div>
      </Sheet>
      <Choose
        open={panel === 'mode'}
        onClose={back}
        title='增強方式'
        names={MODES}
        value={mode}
        onChange={(value) => enhance?.onMode(value)}
      />
      <Choose
        open={panel === 'scale'}
        onClose={back}
        title='放大倍數'
        names={SCALES}
        value={scale}
        onChange={(value) => enhance?.onScale(Number(value))}
      />
      <Choose
        open={panel === 'flip'}
        onClose={back}
        title='畫面方向'
        names={FLIPS}
        value={flip?.value ?? 'normal'}
        onChange={(value) => flip?.onChange(value)}
      />
      <Sheet
        open={panel === 'open'}
        onClose={back}
        title='用外部播放器開啟'
        sub='要先裝好才打得開'
      >
        {/* 來源也可能給 rtsp:、javascript:，瀏覽器只開一般網址 */}
        {!webUrl && fullUrl && /^https?:/.test(fullUrl) && (
          <>
            <List>
              <Li
                icon={ExternalLink}
                name='在新分頁播放'
                sub='直接打開這一台的網址'
                href={fullUrl}
                newTab
              />
            </List>
            <div className='ui-pb-gap' />
          </>
        )}
        <List>
          {PLAYERS.map(([title, where, link]) => (
            <Li
              key={title}
              icon={ExternalLink}
              name={title}
              sub={where}
              onClick={() => window.open(link(fullUrl ?? '', name), '_blank')}
            />
          ))}
        </List>
      </Sheet>
      <PwaSafariPrompt live open={panel === 'safari'} onClose={back} />
    </>
  );
}

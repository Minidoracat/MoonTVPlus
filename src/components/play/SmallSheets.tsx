import {
  type LucideIcon,
  ExternalLink,
  Maximize,
  Monitor,
  Smartphone,
} from 'lucide-react';
import type { ComponentProps } from 'react';

import { useEpisodeLook } from '@/hooks/useEpisodeLook';

import EpisodeList from '@/components/EpisodeList';
import { Li, List, Sheet, Sw } from '@/components/ui';

interface SheetProps {
  open: boolean;
  onClose: () => void;
}

const KEYS: [string, [string[], string][]][] = [
  [
    '播放',
    [
      [['空白鍵'], '播放、暫停'],
      [['←', '→'], '倒退、快轉'],
      [['P'], '大步快轉'],
      [['↑', '↓'], '調整音量'],
      [['F'], '全螢幕'],
    ],
  ],
  [
    '換集和倍速',
    [
      [['Alt', '←'], '上一集'],
      [['Alt', '→'], '下一集'],
      [['＋', '－'], '加快、放慢（數字鍵盤）'],
      [['/'], '回到正常速度（數字鍵盤）'],
    ],
  ],
];

export function KeysSheet(props: SheetProps) {
  return (
    <Sheet {...props} title='鍵盤快捷鍵' wide>
      <div className='ui-pa-c2'>
        {KEYS.map(([title, rows]) => (
          <div key={title}>
            <h3 className='ui-lt'>{title}</h3>
            <dl className='ui-kv ui-pa-k'>
              {rows.map(([keys, does]) => (
                <div key={does}>
                  <dt>
                    {keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </dt>
                  <dd>{does}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

interface Player {
  icon?: LucideIcon;
  name: string;
  sub: string;
  /** App 開的是這一頁，不是影片網址 */
  app?: boolean;
  link: (url: string, title: string) => string;
}

const appLink = (scheme: string) => () =>
  `${scheme}://${`${window.location.pathname}${window.location.search}`.replace(
    /^\/+/,
    ''
  )}`;

const PLAYERS: [string, Player[]][] = [
  [
    '電腦',
    [
      {
        icon: Monitor,
        name: 'MoonTVPlus 電腦版',
        sub: 'Windows、Mac',
        app: true,
        link: appLink('moontvpluspc'),
      },
      {
        name: 'PotPlayer',
        sub: 'Windows',
        link: (url) => `potplayer://${url}`,
      },
      {
        name: 'VLC',
        sub: '電腦和手機都能用',
        link: (url) => `vlc://${url}`,
      },
      { name: 'MPV', sub: '電腦', link: (url) => `mpv://${url}` },
      {
        name: 'IINA',
        sub: 'Mac',
        link: (url) => `iina://weblink?url=${encodeURIComponent(url)}`,
      },
    ],
  ],
  [
    '手機、平板',
    [
      {
        icon: Smartphone,
        name: 'MoonTVPlus App',
        sub: 'Android',
        app: true,
        link: appLink('moontvplus'),
      },
      {
        name: 'nPlayer',
        sub: 'iPhone、iPad',
        link: (url) => `nplayer-${url}`,
      },
      {
        name: 'MX Player',
        sub: 'Android',
        link: (url, title) =>
          `intent://${url}#Intent;package=com.mxtech.videoplayer.ad;S.title=${encodeURIComponent(
            title
          )};end`,
      },
    ],
  ],
];

export function ExternalSheet({
  adBlock,
  onAdBlock,
  getUrl,
  title,
  ...sheet
}: SheetProps & {
  adBlock: boolean;
  onAdBlock: () => void;
  /** 拿不到網址時回空字串（已經跟使用者說過原因） */
  getUrl: () => Promise<string>;
  title: string;
}) {
  const openIn = async ({ app, link }: Player) => {
    const url = app ? '' : await getUrl();
    if (app || url) window.open(link(url, title), '_blank');
  };
  return (
    <Sheet
      {...sheet}
      title='用其他播放器開'
      sub='要先裝好。離開這裡看，不會記得看到哪'
      wide
    >
      <List>
        <Sw
          name='網址先去掉廣告'
          sub='複製影片網址和下載也會套用。播不出來就關掉'
          checked={adBlock}
          onChange={onAdBlock}
        />
      </List>
      <div className='ui-pa-c2 ui-pa-t'>
        {PLAYERS.map(([group, players]) => (
          <div key={group}>
            <List title={group}>
              {players.map((player) => (
                <Li
                  key={player.name}
                  icon={player.icon ?? ExternalLink}
                  name={player.name}
                  sub={player.sub}
                  onClick={() => openIn(player)}
                />
              ))}
            </List>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

/** iPhone 的瀏覽器一次只能選一種放大法，每種少掉的東西不一樣 */
export function FullscreenSheet({
  onPage,
  onNative,
  ...sheet
}: SheetProps & { onPage: () => void; onNative: () => void }) {
  // 用 iPhone 的播放器要在按下去的當下開，不能等面板關完
  const pick = (go: () => void) => () => {
    go();
    sheet.onClose();
  };
  return (
    <Sheet {...sheet} title='要怎麼放大' sub='把網站加到主畫面後，就不會再問'>
      <List>
        <Li
          icon={Maximize}
          name='放大到整個畫面'
          sub='建議。彈幕、倍速、選集都能用'
          onClick={pick(onPage)}
        />
        <Li
          icon={Smartphone}
          name='用 iPhone 的播放器'
          sub='畫面最乾淨，但沒有彈幕和選集'
          onClick={pick(onNative)}
        />
      </List>
    </Sheet>
  );
}

interface EpisodesProps
  extends Omit<
    ComponentProps<typeof EpisodeList>,
    'watched' | 'perPage' | 'list' | 'rawNames' | 'onSettings'
  > {
  source: string;
  id: string;
  /** 每集進度存在哪個鍵底下 */
  contentKey?: string;
}

/** 面板打開才掛上來，所以每次都讀到最新的排法和進度 */
function Episodes({ source, id, contentKey, ...episodes }: EpisodesProps) {
  const { watched, list, rawNames } = useEpisodeLook({
    source,
    id,
    contentKey,
    ...episodes,
  });
  return (
    <EpisodeList {...episodes} {...{ watched, list, rawNames }} perPage={50} />
  );
}

/** 全螢幕裡換集，看不到右邊的選集 */
export function EpisodesSheet({
  open,
  onClose,
  onPick,
  ...episodes
}: SheetProps & EpisodesProps) {
  return (
    <Sheet open={open} onClose={onClose} title='選集'>
      <Episodes
        {...episodes}
        onPick={(episode) => {
          onClose();
          onPick(episode);
        }}
      />
    </Sheet>
  );
}

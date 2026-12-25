'use client';

import {
  type LucideIcon,
  BellRing,
  CloudUpload,
  Database,
  Download,
  House,
  MessageSquareText,
  Play,
  RotateCcw,
  Search,
  Smartphone,
  Type,
  Users,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import {
  type ComponentType,
  type ReactNode,
  useState,
  useSyncExternalStore,
} from 'react';

import '@/styles/ui/sys.css';

import { downloadDB } from '@/lib/download-db';
import { settingsBackupMode } from '@/lib/local-settings-cloud.client';

import PageLayout, { Zone } from '@/components/PageLayout';
import { Btn, confirmBox, Li, List, Split, toast } from '@/components/ui';

import BackupSheet from './BackupSheet';
import DanmakuSettings from './DanmakuSettings';
import DownloadSettings from './DownloadSettings';
import HomeSettings from './HomeSettings';
import { LanguageRow, PaletteRow, TextSizeRow, ThemeRow } from './LookRows';
import MailSettings from './MailSettings';
import { LoadingRows } from './parts';
import PlaySettings from './PlaySettings';
import SearchSettings from './SearchSettings';
import { resetSettings, useSetting } from './settings';
import SourceSettings from './SourceSettings';

const LookSettings = () => (
  <List>
    <TextSizeRow />
    <ThemeRow />
    <PaletteRow />
    <LanguageRow />
  </List>
);

interface Category {
  id: string;
  label: string;
  icon: LucideIcon;
  sub: string;
  Body: ComponentType;
  /** 頁面上方那句的後半；null 是這一頁不放那句 */
  tip?: string | null;
}

const CATEGORIES: Category[] = [
  {
    id: 'look',
    label: '字和顏色',
    icon: Type,
    sub: '字的大小、深色或淺色、語言',
    Body: LookSettings,
    tip: null,
  },
  {
    id: 'play',
    label: '播放',
    icon: Play,
    sub: '挑來源、下一集、短劇',
    Body: PlaySettings,
  },
  {
    id: 'lang',
    label: '搜尋',
    icon: Search,
    sub: '繁體、簡體、各地片名一起找',
    Body: SearchSettings,
  },
  {
    id: 'danmaku',
    label: '彈幕',
    icon: MessageSquareText,
    sub: '自動載入、最多顯示幾則',
    Body: DanmakuSettings,
  },
  {
    id: 'home',
    label: '調整首頁',
    icon: House,
    sub: '要顯示哪些、順序怎麼排',
    Body: HomeSettings,
  },
  {
    id: 'down',
    label: '下載',
    icon: Download,
    sub: '放哪裡、同時下載幾集',
    Body: DownloadSettings,
  },
  {
    id: 'mail',
    label: '郵件與通知',
    icon: BellRing,
    sub: 'Email、這台裝置、Telegram',
    Body: MailSettings,
    tip: null,
  },
  {
    id: 'source',
    label: '資料來源',
    icon: Database,
    sub: '片單或海報出不來時才要改',
    Body: SourceSettings,
    tip: '平常不用動，片單或海報出不來時再換一個試試。',
  },
];

const DOWNLOAD_PLACES: Record<string, string> = {
  browser: '存成影片檔',
  indexeddb: '存在網站裡',
  filesystem: '存到我選的資料夾',
};

/** 手機先看到的分類清單 */
function Menu({ children }: { children: ReactNode }) {
  const [manual] = useSetting('disableAutoLoadDanmaku');
  const [limit] = useSetting('danmakuMaxCount');
  const [place] = useSetting('downloadMode');
  // 這兩類直接寫目前的設定；伺服器畫面還不知道，先用原本的說明
  const now: Record<string, ReactNode> = {
    danmaku: limit && (
      <>
        {manual === 'true' ? '自己選彈幕' : '自動載入'}，
        {limit === '0' ? (
          '不限則數'
        ) : (
          <>
            最多 <span className='ui-num'>{limit}</span> 則
          </>
        )}
      </>
    ),
    down: DOWNLOAD_PLACES[place],
  };
  return (
    <div className='ui-only-m ui-stack'>
      <div>
        <List>
          {CATEGORIES.map(({ id, label, icon, sub }) => (
            <Li
              key={id}
              href={`/settings/${id}`}
              icon={icon}
              name={label}
              sub={now[id] || sub}
            />
          ))}
        </List>
      </div>
      <div>
        <List>{children}</List>
      </div>
    </div>
  );
}

const noChange = () => () => undefined;

export default function SettingsPage({ page }: { page?: string }) {
  // 設定存在這台裝置，伺服器不知道；畫面接手後才畫得出來
  const ready = useSyncExternalStore(
    noChange,
    () => true,
    () => false
  );
  const mode = ready ? settingsBackupMode() : 'off';
  const [backupOpen, setBackupOpen] = useState(page === 'backup');
  const { setTheme } = useTheme();
  const chosen = CATEGORIES.find(({ id }) => id === page);

  const openBackup = () => setBackupOpen(true);
  const reset = async () => {
    const yes = await confirmBox({
      title: '這台裝置恢復預設？',
      text: `字的大小、深淺色、配色、播放、快轉秒數、搜尋、彈幕、首頁、下載和資料來源都會變回一開始的樣子，${
        mode === 'auto' ? '你的其他裝置也會跟著變' : '只影響這台'
      }。介面語言、收藏和紀錄不會動。`,
      yes: '恢復預設',
      danger: true,
    });
    if (!yes) return;
    setTheme('system');
    resetSettings();
    // 畫面會寫「還沒選」，真的也要忘掉，免得下次默默存進舊資料夾
    downloadDB.clearDownloadDir().catch(() => undefined);
    toast('這台裝置恢復預設了');
  };

  const carry = mode === 'manual' && (
    <>
      要帶到別台，用「
      <button type='button' onClick={openBackup}>
        備份設定
      </button>
      」。
    </>
  );
  const tipOf = ({ tip }: Category) => {
    if (tip === null) return null;
    const synced = mode === 'auto';
    const Icon = synced ? Users : Smartphone;
    return (
      <p className='ui-sa-tip'>
        <Icon className='ui-ic' aria-hidden />
        <span>
          {synced ? '改了會跟著帳號同步到其他裝置。' : '只改這台裝置。'}
          {tip ?? carry}
        </span>
      </p>
    );
  };

  const show = (category: Category) => (
    <Split
      label='設定分類'
      value={category.id}
      items={CATEGORIES.map(({ id, label, icon }) => ({
        value: id,
        label,
        icon,
        href: `/settings/${id}`,
      }))}
    >
      <div className='ui-stack'>
        <h2 className='ui-only-d'>{category.label}</h2>
        {ready ? (
          <>
            {tipOf(category)}
            <category.Body />
          </>
        ) : (
          <LoadingRows count={5} />
        )}
      </div>
    </Split>
  );

  return (
    <PageLayout
      className='ui-sa'
      title={chosen?.label ?? '設定'}
      back={chosen ? '/settings' : '/more'}
      zone={
        <Zone
          title='設定'
          right={
            <>
              {mode === 'manual' && (
                <Btn sm icon={CloudUpload} onClick={openBackup}>
                  備份設定
                </Btn>
              )}
              <Btn sm icon={RotateCcw} onClick={reset}>
                這台裝置恢復預設
              </Btn>
            </>
          }
        />
      }
    >
      {chosen ? (
        show(chosen)
      ) : (
        <>
          <Menu>
            {mode === 'manual' && (
              <Li
                icon={CloudUpload}
                name='備份設定'
                sub='要帶到別台，先在這裡備份'
                onClick={openBackup}
              />
            )}
            <Li
              icon={RotateCcw}
              name='這台裝置恢復預設'
              sub={
                mode === 'auto'
                  ? '變回一開始的樣子，其他裝置也會跟著變'
                  : '變回一開始的樣子，其他裝置不變'
              }
              onClick={reset}
            />
          </Menu>
          <div className='ui-only-d'>{show(CATEGORIES[1])}</div>
        </>
      )}
      <BackupSheet
        open={backupOpen && mode === 'manual'}
        onClose={() => setBackupOpen(false)}
      />
    </PageLayout>
  );
}

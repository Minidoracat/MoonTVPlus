import {
  Airplay,
  Bot,
  Camera,
  Copy,
  ExternalLink,
  GalleryVerticalEnd,
  HardDrive,
  Keyboard,
  ListVideo,
  MonitorPlay,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  PictureInPicture2,
  Settings,
} from 'lucide-react';

import { Li, List, Sheet, Sw } from '@/components/ui';

type Go = () => void;

/** 沒給的那一列就不出現：這部片或這台裝置用不到 */
export interface MoreSheetProps {
  open: boolean;
  onClose: Go;
  adBlock: { on: boolean; onChange: Go };
  /** iPhone、Safari、鴻蒙才能選 */
  native?: { on: boolean; onChange: (on: boolean) => void };
  onTranscode?: Go;
  transcoding: boolean;
  onEpisodeSettings?: Go;
  onFixTitle?: Go;
  onCopyUrl?: Go;
  onExternal?: Go;
  onNetdisk?: Go;
  onAsk?: Go;
  onSettings?: Go;
  onAirplay?: Go;
  onPip?: Go;
  onShot?: Go;
  onVertical?: Go;
  collapsed: boolean;
  onCollapse?: Go;
  onKeys: Go;
}

export default function MoreSheet({
  open,
  onClose,
  adBlock,
  native,
  onTranscode,
  transcoding,
  onEpisodeSettings,
  onFixTitle,
  onCopyUrl,
  onExternal,
  onNetdisk,
  onAsk,
  onSettings,
  onAirplay,
  onPip,
  onShot,
  onVertical,
  collapsed,
  onCollapse,
  onKeys,
}: MoreSheetProps) {
  // 先收起這張再做事，下一張面板會接在同一個位置
  const then = (go: Go) => () => {
    onClose();
    go();
  };
  return (
    <Sheet open={open} onClose={onClose} title='更多' wide>
      <div className='ui-pa-c3'>
        <div>
          <List title='看不順時'>
            <Sw
              name='去廣告'
              sub='畫面亂跳或播不出來時，關掉試試'
              checked={adBlock.on}
              onChange={adBlock.onChange}
            />
            {native && (
              <Sw
                name='用內建方式播放'
                sub='iPhone 一直轉圈，或要用 AirPlay 時打開'
                checked={native.on}
                onChange={native.onChange}
              />
            )}
          </List>
          {(onTranscode || onEpisodeSettings || onFixTitle) && (
            <div className='ui-pa-t'>
              <List>
                {onTranscode && (
                  <Li
                    icon={MonitorPlay}
                    name={transcoding ? '正在準備轉檔' : '轉檔再播'}
                    sub='網盤的影片沒畫面或沒聲音時用。自己的電腦要先開著轉檔程式'
                    disabled={transcoding}
                    onClick={onTranscode}
                  />
                )}
                {onEpisodeSettings && (
                  <Li
                    icon={ListVideo}
                    name='選集設定'
                    sub='換成格子、隱藏預告、修正集名'
                    onClick={then(onEpisodeSettings)}
                  />
                )}
                {onFixTitle && (
                  <Li
                    icon={Pencil}
                    name='片名不對'
                    sub='小雅的影片才有，重新選正確的片'
                    onClick={then(onFixTitle)}
                  />
                )}
              </List>
            </div>
          )}
        </div>
        <div>
          {(onCopyUrl || onExternal || onNetdisk) && (
            <List title='帶走或分享'>
              {onCopyUrl && (
                <Li
                  icon={Copy}
                  name='複製影片網址'
                  sub='貼到別的播放器就能播'
                  onClick={onCopyUrl}
                />
              )}
              {onExternal && (
                <Li
                  icon={ExternalLink}
                  name='用其他播放器開'
                  sub='PotPlayer、VLC、IINA 等'
                  onClick={then(onExternal)}
                />
              )}
              {onNetdisk && (
                <Li
                  icon={HardDrive}
                  name='找網盤'
                  sub='看有沒有人分享這部片'
                  onClick={then(onNetdisk)}
                />
              )}
            </List>
          )}
          {onAsk && (
            <List title='想多知道一點'>
              <Li
                icon={Bot}
                name='AI 問片'
                sub='邊看邊問劇情、演員，影片不會停'
                onClick={then(onAsk)}
              />
            </List>
          )}
        </div>
        <div>
          <List title='畫面'>
            {onSettings && (
              <Li
                icon={Settings}
                name='播放設定'
                sub='倍速、字幕、跳過片頭片尾'
                onClick={then(onSettings)}
              />
            )}
            {onAirplay && (
              <Li
                icon={Airplay}
                name='AirPlay'
                sub='送到支援 AirPlay 的電視'
                onClick={then(onAirplay)}
              />
            )}
            {onPip && (
              <Li
                icon={PictureInPicture2}
                name='小視窗播放'
                sub='一邊看，一邊做別的事'
                onClick={then(onPip)}
              />
            )}
            {onShot && (
              <Li
                icon={Camera}
                name='存下這個畫面'
                sub='存成一張圖片'
                onClick={onShot}
              />
            )}
            {onVertical && (
              <Li
                icon={GalleryVerticalEnd}
                name='直式播放'
                sub='短劇用，上下滑換集'
                onClick={onVertical}
              />
            )}
            {onCollapse && (
              <Li
                className='ui-pa-d'
                icon={collapsed ? PanelRightOpen : PanelRightClose}
                name={collapsed ? '縮回原來的大小' : '放大播放器'}
                sub={collapsed ? '右邊的選集會回來' : '收起右邊的選集'}
                onClick={then(onCollapse)}
              />
            )}
            <Li
              className='ui-pa-d'
              icon={Keyboard}
              name='鍵盤快捷鍵'
              sub='不用滑鼠也能操作'
              onClick={then(onKeys)}
            />
          </List>
        </div>
      </div>
    </Sheet>
  );
}

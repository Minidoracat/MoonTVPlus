import { ExternalLink, Pencil, Replace, Trash2, Undo2 } from 'lucide-react';

import { spaced } from '@/lib/film';

import { Li, List, Sheet } from '@/components/ui';

import { type Extra, ExtraRow } from './extras';

/** 詳情的「更多」。沒給的那一列就不畫 */
export default function DetailMore({
  title,
  playHref,
  onPlayTab,
  outside,
  swap,
  isAnime,
  onExtra,
  onFix,
  onUnfix,
  onRemove,
  onClose,
}: {
  title: string;
  playHref?: string;
  onPlayTab?: () => void;
  /** 資料來自哪個網站，可以過去看 */
  outside?: { name: string; href: string };
  /** 簡介和評分換成別的資料站 */
  swap?: { name: string; sub: string; onSwap: () => void };
  isAnime?: boolean;
  onExtra: (kind: Extra) => void;
  onFix: () => void;
  onUnfix?: () => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  /** 先收起來再做，接著開的面板才不會疊在這張上面 */
  const then = (act: () => void) => () => {
    onClose();
    act();
  };
  return (
    <Sheet open onClose={onClose} title={title}>
      <List>
        <ExtraRow kind='ai' onPick={onExtra} />
        {playHref && (
          <Li
            icon={ExternalLink}
            name='在新分頁播放'
            sub='這一頁會留著'
            href={playHref}
            newTab
            onClick={() => {
              onPlayTab?.();
              onClose();
            }}
          />
        )}
        {outside && (
          <Li
            icon={ExternalLink}
            name={`到${spaced(outside.name)}看這部片`}
            sub={`在新分頁打開${spaced(outside.name)}`}
            href={outside.href}
            newTab
            onClick={onClose}
          />
        )}
        <ExtraRow kind='follow' isAnime={isAnime} onPick={onExtra} />
      </List>
      <List>
        {swap && (
          <Li
            icon={Replace}
            name={swap.name}
            sub={swap.sub}
            onClick={then(swap.onSwap)}
          />
        )}
        <Li
          icon={Pencil}
          name='片名或海報不對'
          sub='找出正確的那一部來換'
          onClick={then(onFix)}
        />
        {onUnfix && (
          <Li
            icon={Undo2}
            name='換回原本的資料'
            sub='你換過這部片，這台裝置會變回沒換之前的樣子'
            onClick={then(onUnfix)}
          />
        )}
      </List>
      {onRemove && (
        <List>
          <Li
            className='ui-fa-del'
            icon={Trash2}
            name='移除這筆紀錄'
            sub='會忘記看到哪裡，收藏還在'
            onClick={then(onRemove)}
          />
        </List>
      )}
    </Sheet>
  );
}

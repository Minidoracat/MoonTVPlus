'use client';

import { Compass, Copy, Share2 } from 'lucide-react';

import { toSafariOpenUrl } from '@/lib/ios-pwa';

import { Btn, Sheet, toast } from './ui';

const copyUrl = async () => {
  try {
    await navigator.clipboard.writeText(window.location.href);
    toast('已經複製，打開 Safari 貼上就可以');
  } catch {
    toast('複製不了，請用「分享」把網址傳出去', { bad: true });
  }
};

const shareUrl = async () => {
  if (!navigator.share) return copyUrl();
  try {
    await navigator.share({ title: document.title, url: window.location.href });
  } catch (error) {
    // 自己按取消不算出錯
    if (error instanceof DOMException && error.name === 'AbortError') return;
    await copyUrl();
  }
};

const openInSafari = () => {
  const url = toSafariOpenUrl(window.location.href);
  if (url) window.location.href = url;
  else shareUrl();
};

/** 加到 iPhone 主畫面的網站不能開子母畫面，請他改用 Safari */
export default function PwaSafariPrompt({
  open,
  onClose,
  live,
}: {
  open: boolean;
  onClose: () => void;
  /** 直播沒有「接著播」 */
  live?: boolean;
}) {
  return (
    <Sheet open={open} onClose={onClose} title='子母畫面要用 Safari 開'>
      <div className='ui-stack'>
        <p>
          從主畫面打開的網站，iPhone 不給子母畫面。用 Safari 打開同一頁就可以
          {live ? '。' : '，會從現在的地方接著播。'}
        </p>
        <Btn kind='p' wide icon={Compass} onClick={openInSafari}>
          用 Safari 打開
        </Btn>
        <Btn wide icon={Copy} onClick={copyUrl}>
          複製網址
        </Btn>
        {typeof navigator !== 'undefined' && 'share' in navigator && (
          <Btn wide icon={Share2} onClick={shareUrl}>
            分享
          </Btn>
        )}
        <p>
          <small>按了沒反應，就複製網址，自己貼到 Safari。</small>
        </p>
      </div>
    </Sheet>
  );
}

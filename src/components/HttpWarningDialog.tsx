'use client';

import { useEffect, useState } from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

import { Btn, Sheet } from '@/components/ui';

const DISMISSED = 'httpWarningDismissed';

/** 站長用 http 網址打開網站時，說明哪些功能會被瀏覽器擋掉 */
export default function HttpWarningDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const { protocol, hostname } = window.location;
    setOpen(
      protocol === 'http:' &&
        !['localhost', '127.0.0.1'].includes(hostname) &&
        localStorage.getItem(DISMISSED) !== 'true' &&
        getAuthInfoFromBrowserCookie()?.role === 'owner'
    );
  }, []);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='這個網址少了加密'
      sub='只有站長看得到'
      className='ui-yb-one'
      foot={
        <>
          <Btn
            onClick={() => {
              localStorage.setItem(DISMISSED, 'true');
              onClose();
            }}
          >
            不再提醒
          </Btn>
          <Btn kind='p' onClick={onClose}>
            知道了
          </Btn>
        </>
      }
    >
      <p>網址開頭是 http，瀏覽器會擋掉這些功能：</p>
      <ul className='ui-yb-ul'>
        <li>AI 提高畫質</li>
        <li>麥克風講話</li>
        <li>手機推播通知</li>
        <li>其他需要安全連線的功能</li>
      </ul>
      <p className='ui-yb-gap'>
        幫網站裝上 HTTPS 憑證就都能用。看片不受影響。
      </p>
    </Sheet>
  );
}

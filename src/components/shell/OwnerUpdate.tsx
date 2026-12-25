'use client';

import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';

import { CURRENT_VERSION } from '@/lib/version';
import { UpdateStatus } from '@/lib/version_check';
import { useVersionCheck } from '@/hooks/useVersionCheck';

import { Btn, Kv, Sheet } from '@/components/ui';

import { type Release, latestRelease } from './release';

const CHANGELOG =
  'https://raw.githubusercontent.com/mtvpls/MoonTVPlus/main/CHANGELOG';
/** 看過的上游版本；同一版只提醒一次 */
const SEEN = 'upstreamVersionSeen';

/** 上游出了新版，請站長去主機安裝 */
export function OwnerUpdate() {
  const { updateStatus } = useVersionCheck();
  const [release, setRelease] = useState<Release | null>(null);

  useEffect(() => {
    if (updateStatus !== UpdateStatus.HAS_UPDATE) return;
    fetch(CHANGELOG)
      .then((response) => (response.ok ? response.text() : ''))
      .then((text) => {
        const latest = latestRelease(text);
        if (
          latest &&
          latest.version !== CURRENT_VERSION &&
          latest.version !== localStorage.getItem(SEEN) &&
          // 公告正開著就下次再說，不疊兩層
          !document.querySelector('.ui-layer')
        ) {
          setRelease(latest);
        }
      })
      .catch(() => undefined);
  }, [updateStatus]);

  if (!release) return null;
  const close = () => {
    localStorage.setItem(SEEN, release.version);
    setRelease(null);
  };
  return (
    <Sheet
      open
      onClose={close}
      title='有新版可以裝'
      sub='只有站長看得到'
      foot={
        <>
          <Btn href='/account/about' onClick={close}>
            看更新紀錄
          </Btn>
          <Btn
            kind='p'
            icon={ExternalLink}
            href='https://github.com/mtvpls/MoonTVPlus'
            newTab
            onClick={close}
          >
            打開下載頁
          </Btn>
        </>
      }
    >
      <Kv
        rows={[
          ['現在', CURRENT_VERSION],
          ['最新', release.version],
        ]}
      />
      {release.items.length > 0 && (
        <>
          <h3 className='ui-yb-gap'>這一版多了什麼</h3>
          <ul className='ui-yb-ul'>
            {release.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      <p className='ui-yb-gap ui-dim'>
        這要在主機上安裝，重新整理網頁不會更新。
      </p>
    </Sheet>
  );
}

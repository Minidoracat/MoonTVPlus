'use client';

import { ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { type ChangelogEntry, changelog } from '@/lib/changelog';
import { CURRENT_VERSION } from '@/lib/version';
import { compareVersions, UpdateStatus } from '@/lib/version_check';
import { useVersionCheck } from '@/hooks/useVersionCheck';

import { AccountFrame } from '@/components/account/AccountFrame';
import { parseChangelog } from '@/components/account/parse-changelog';
import { useNav } from '@/components/shell/nav';
import { Badge, Btn, Fold, Kv, Note, Sec } from '@/components/ui';

const PROJECT = 'https://github.com/mtvpls/MoonTVPlus';
const REMOTE_CHANGELOG =
  'https://raw.githubusercontent.com/mtvpls/MoonTVPlus/main/CHANGELOG';
/** 紀錄有上百版，先給最近幾版 */
const FIRST = 5;

function Entry({ version, date, added, changed, fixed }: ChangelogEntry) {
  const rows = [
    ...added.map((text) => ['新增', text]),
    ...changed.map((text) => ['改進', text]),
    ...fixed.map((text) => ['修好', text]),
  ];
  return (
    <div className='ui-sa-v'>
      <h3>
        <span className='ui-num'>{version}</span>
        <small className='ui-num'>{date}</small>
        {version === CURRENT_VERSION && <Badge kind='ok'>目前版本</Badge>}
      </h3>
      <ul>
        {rows.map(([kind, text], index) => (
          <li key={index}>
            <b>{kind}</b>
            {/* 原文夾著上色用的 <span>，只留字 */}
            {text.replace(/<[^>]*>/g, '')}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 新版改了什麼：只有站長和管理員、而且真的有新版時才讀 */
const useNews = (wanted: boolean) => {
  const [entries, setEntries] = useState<ChangelogEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch(REMOTE_CHANGELOG);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setEntries(
        parseChangelog(await response.text()).filter(
          ({ version }) => compareVersions(version) === UpdateStatus.HAS_UPDATE
        )
      );
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (wanted) void load();
  }, [wanted, load]);
  return { entries, failed, load };
};

function News({
  entries,
  failed,
  load,
}: {
  entries: ChangelogEntry[] | null;
  failed: boolean;
  load: () => void;
}) {
  let body = <p role='status'>正在讀取</p>;
  if (failed) {
    body = (
      <div>
        <p role='status'>讀不到新版的說明，可能是這裡連不上 GitHub。</p>
        <div className='ui-acts'>
          <Btn sm onClick={load}>
            再試一次
          </Btn>
        </div>
      </div>
    );
  } else if (entries) {
    body = entries.length ? (
      <div>
        {entries.map((entry) => (
          <Entry key={entry.version} {...entry} />
        ))}
      </div>
    ) : (
      <p>作者還沒寫這一版改了什麼。</p>
    );
  }
  return (
    <Fold title='新版改了什麼' open>
      {body}
    </Fold>
  );
}

export default function AboutPage() {
  const { admin } = useNav();
  const { updateStatus } = useVersionCheck();
  const hasNew = !!admin && updateStatus === UpdateStatus.HAS_UPDATE;
  const news = useNews(hasNew);
  const [all, setAll] = useState(false);
  const [storage, setStorage] = useState('');
  useEffect(() => {
    const config = window.RUNTIME_CONFIG;
    const type = config?.DISPLAY_STORAGE_TYPE || config?.STORAGE_TYPE;
    setStorage(
      !type || type === 'localstorage'
        ? '這台裝置的瀏覽器'
        : `網站的伺服器（${type}）`
    );
  }, []);

  return (
    <AccountFrame page='about'>
      <div className='ui-sa-two'>
        <div className='ui-stack'>
          {hasNew && (
            <Note
              kind='warn'
              title={
                <>
                  有新版{' '}
                  <span className='ui-num'>{news.entries?.[0]?.version}</span>
                </>
              }
            >
              要在主機上安裝，按網頁的重新整理不會更新。
            </Note>
          )}
          {admin && updateStatus === UpdateStatus.NO_UPDATE && (
            <Note kind='ok' title='已經是最新版本' />
          )}
          <div className='ui-card'>
            <Kv
              rows={[
                [
                  '目前版本',
                  <span key='version' className='ui-num'>
                    {CURRENT_VERSION}
                  </span>,
                ],
                [
                  '更新日期',
                  <span key='date' className='ui-num'>
                    {changelog[0]?.date}
                  </span>,
                ],
                ['資料存放', storage || '　'],
              ]}
            />
          </div>
          <div>
            <Btn icon={ExternalLink} href={PROJECT} newTab>
              看程式原始碼
            </Btn>
          </div>
        </div>
        <div className='ui-stack'>
          {hasNew && <News {...news} />}
          <Sec title='更新紀錄'>
            <div className='ui-card'>
              {changelog.slice(0, all ? undefined : FIRST).map((entry) => (
                <Entry key={entry.version} {...entry} />
              ))}
            </div>
            {!all && (
              <div className='ui-sa-out'>
                <Btn onClick={() => setAll(true)}>看更早的更新</Btn>
              </div>
            )}
          </Sec>
        </div>
      </div>
    </AccountFrame>
  );
}

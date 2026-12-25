'use client';

import {
  Activity,
  CloudOff,
  Copy,
  ExternalLink,
  FolderInput,
  RefreshCw,
  SearchX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  copyText,
  dayText,
  FileRow,
  FileSkel,
  postJson,
  SaveSheet,
  toastError,
  useMagnetHealth,
} from './search/files';
import { FoundBar } from './search/Results';
import { Btn, Chip, Empty, Li, List, ScrollRow, Sheet } from './ui';

interface AcgItem {
  title: string;
  /** 原本網站的頁面 */
  link: string;
  /** 磁力連結或種子檔 */
  torrentUrl: string;
  pubDate: string;
  image?: string;
}

interface AcgSearchProps {
  keyword: string;
  /** 值一變就重新找（true、false 都算） */
  triggerSearch?: boolean;
  /** 改去影片分頁 */
  onVideo?: () => void;
}

const SITES = [
  { value: 'acgrip', label: 'ACG.RIP' },
  { value: 'mikan', label: '蜜柑' },
  { value: 'dmhy', label: '動漫花園' },
  { value: 'nyaa', label: 'Nyaa' },
] as const;
type Site = (typeof SITES)[number]['value'];

const SITE_KEY = 'acgSearchSource';
const savedSite = (): Site =>
  SITES.find(({ value }) => value === localStorage.getItem(SITE_KEY))?.value ??
  'acgrip';

/** 只有 ACG.RIP 能一頁一頁拿，其他站一次給完 */
const hasPages = (site: Site) => site === 'acgrip';

/** 有些站的欄位解出來是物件，要拿裡面的字 */
function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  const { _, url, $ } = value as {
    _?: unknown;
    url?: unknown;
    $?: { url?: unknown };
  };
  const text = [_, url, $?.url].find((one) => typeof one === 'string');
  return text ? String(text).trim() : '';
}

interface Found {
  keyword: string;
  site: Site;
  items: AcgItem[];
  page: number;
  more: boolean;
}

// 去別頁再返回，畫面要跟離開前一樣，不用重找
let lastFound: Found | null = null;

export default function AcgSearch({
  keyword: rawKeyword,
  triggerSearch,
  onVideo,
}: AcgSearchProps) {
  const keyword = rawKeyword.trim();
  const [site, setSite] = useState<Site>('acgrip');
  const [found, setFound] = useState<Found | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [more, setMore] = useState<AcgItem>();
  const [saving, setSaving] = useState<AcgItem>();
  const health = useMagnetHealth();
  const searchNo = useRef(0);

  const load = async (from: Site, page: number): Promise<Found> => {
    const data = await postJson(`/api/acg/${from}`, { keyword, page });
    const items = ((data.items || []) as Record<string, unknown>[]).map(
      (item) => ({
        title: asText(item.title),
        link: asText(item.link),
        torrentUrl: asText(item.torrentUrl),
        pubDate: asText(item.pubDate),
        image: Array.isArray(item.images) ? asText(item.images[0]) : undefined,
      })
    );
    const more = hasPages(from) && items.length > 0;
    return { keyword, site: from, items, page, more };
  };

  const search = async (from: Site) => {
    const no = ++searchNo.current;
    setFound(null);
    setFailed(false);
    setLoadingMore(false);
    try {
      const next = await load(from, 1);
      if (no === searchNo.current) setFound(next);
    } catch {
      if (no === searchNo.current) setFailed(true);
    }
  };

  const loadMore = async () => {
    if (!found) return;
    const no = searchNo.current;
    setLoadingMore(true);
    try {
      const next = await load(found.site, found.page + 1);
      if (no !== searchNo.current) return;
      setFound({ ...next, items: [...found.items, ...next.items] });
    } catch (error) {
      if (no === searchNo.current) toastError(error);
    } finally {
      if (no === searchNo.current) setLoadingMore(false);
    }
  };

  const firstRun = useRef(true);
  useEffect(() => {
    const from = firstRun.current ? savedSite() : site;
    const kept =
      firstRun.current &&
      lastFound?.keyword === keyword &&
      lastFound.site === from;
    firstRun.current = false;
    setSite(from);
    if (kept) setFound(lastFound);
    else if (keyword) void search(from);
    // 只有 triggerSearch 變了才重找
  }, [triggerSearch]);

  useEffect(() => {
    if (found) lastFound = found;
  }, [found]);

  const changeSite = (next: Site) => {
    if (next === site) return;
    setSite(next);
    localStorage.setItem(SITE_KEY, next);
    void search(next);
  };

  const siteName = SITES.find(({ value }) => value === site)?.label;
  const acts = (
    <>
      <Btn icon={RefreshCw} onClick={() => search(site)}>
        重新整理
      </Btn>
      {onVideo && <Btn onClick={onVideo}>改找影片</Btn>}
    </>
  );
  const canSave =
    found && window.RUNTIME_CONFIG?.MAGNET_SAVE_PRIVATE_LIBRARY_ENABLED;
  const closeMore = () => setMore(undefined);

  let body;
  if (failed) {
    body = (
      <Empty icon={CloudOff} title={`${siteName} 現在連不上`} acts={acts}>
        可以換上面其他的站，或等一下再重新整理。
      </Empty>
    );
  } else if (!found) {
    body = (
      <>
        <FoundBar
          title={`正在 ${siteName} 找「${keyword}」`}
          sub='要等對方的網站回應，可能要幾秒'
        />
        <FileSkel />
      </>
    );
  } else if (!found.items.length) {
    body = (
      <Empty
        icon={SearchX}
        title={`${siteName} 找不到「${keyword}」`}
        acts={acts}
      >
        換上面其他的站，或用原文片名再找一次。
      </Empty>
    );
  } else {
    body = (
      <>
        <FoundBar
          title={`找到 ${found.items.length} 個檔案`}
          sub={
            canSave
              ? '按一下存到私人影庫。越多人分享，下載越快'
              : '按一下看怎麼下載。越多人分享，下載越快'
          }
        >
          <Btn sm icon={RefreshCw} onClick={() => search(site)}>
            重新整理
          </Btn>
        </FoundBar>
        <div className='ui-list'>
          {found.items.map((item, index) => (
            <FileRow
              // 同一站可能有網址一樣的檔案
              key={`${item.torrentUrl || item.link}#${index}`}
              icon={canSave && item.torrentUrl ? FolderInput : ExternalLink}
              say={canSave && item.torrentUrl ? '存到私人影庫' : '看怎麼下載'}
              title={item.title}
              sub={dayText(item.pubDate, true)}
              badge={item.torrentUrl && health.badge(item.torrentUrl)}
              image={item.image}
              aria-haspopup='dialog'
              onClick={() =>
                canSave && item.torrentUrl ? setSaving(item) : setMore(item)
              }
              onMore={() => setMore(item)}
            />
          ))}
        </div>
        {found.more && (
          <Btn className='ui-fa-wide' busy={loadingMore} onClick={loadMore}>
            {loadingMore ? '正在載入' : '載入更多'}
          </Btn>
        )}
      </>
    );
  }

  return (
    <>
      <ScrollRow className='ui-fa-on'>
        {SITES.map(({ value, label }) => (
          <Chip
            key={value}
            on={value === site}
            onClick={() => changeSite(value)}
          >
            {label}
          </Chip>
        ))}
      </ScrollRow>
      {body}

      {more && (
        <Sheet open onClose={closeMore} title={more.title} sub={siteName}>
          <List>
            {more.torrentUrl && (
              <Li
                icon={Activity}
                name='看有沒有人分享'
                sub={health.last(more.torrentUrl)}
                right={false}
                onClick={() => {
                  closeMore();
                  void health.check(more.torrentUrl);
                }}
              />
            )}
            {(more.torrentUrl || more.link) && (
              <Li
                icon={Copy}
                name='複製下載連結'
                sub='貼到自己的下載軟體'
                right={false}
                onClick={() => {
                  void copyText(more.torrentUrl || more.link, '複製好了');
                  closeMore();
                }}
              />
            )}
            {(more.link || more.torrentUrl) && (
              <Li
                icon={ExternalLink}
                name='看原本的頁面'
                sub='在新分頁打開，有檔案清單和說明'
                right={false}
                href={more.link || more.torrentUrl}
                newTab
                onClick={closeMore}
              />
            )}
          </List>
        </Sheet>
      )}
      {saving && (
        <SaveSheet
          url={saving.torrentUrl}
          name={keyword}
          onClose={() => setSaving(undefined)}
        />
      )}
    </>
  );
}

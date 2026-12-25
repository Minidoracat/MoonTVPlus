'use client';

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';

import { fetchMangaVersions } from '@/lib/db.client';
import type {
  MangaSearchItem,
  MangaShelfItem,
  MangaSourceProbeSummary,
} from '@/lib/manga.types';
import { buildMangaAlternateSearchHref } from '@/lib/manga-reader';
import { mangaVersionKey } from '@/lib/manga-search-view';
import { toMangaShelfItem } from '@/lib/manga-shelf';
import {
  formatMangaSearchStatus,
  readMangaSourceHealth,
} from '@/lib/manga-source-health';
import type { MangaShelfActions } from '@/hooks/useMangaShelf';

import MangaVersionSheet from '@/components/manga/MangaVersionSheet';
import { Btn } from '@/components/ui';

/**
 * 換來源（書架、紀錄、介紹頁共用）：先列目前這個，以前找到過的其他來源查到再接在後面。
 * 打開時才掛載。
 */
export default function MangaSwapSheet({
  current,
  here,
  hrefFor,
  shelf,
  put,
  remove,
  onClose,
}: MangaShelfActions & {
  current: MangaSearchItem;
  /** 已經在這個版本的介紹頁 */
  here?: boolean;
  hrefFor: (version: MangaSearchItem) => string;
  onClose: () => void;
}) {
  const currentKey = mangaVersionKey(current);
  // 只認打開當下的那本：外面重畫時不能重找一次
  const [{ title }] = useState(current);
  const [openedKey] = useState(currentKey);
  /** 打開當下的書架：在清單裡移出又加回來時，最愛與閱讀進度不能不見 */
  const [shelfAtOpen] = useState<Record<string, MangaShelfItem>>(shelf ?? {});
  /** null 是還在找 */
  const [found, setFound] = useState<{
    versions: MangaSearchItem[];
    similar: boolean;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [probe, setProbe] = useState<Record<string, MangaSourceProbeSummary>>(
    {}
  );
  const [health] = useState(readMangaSourceHealth);
  const [versions, setVersions] = useState([current]);

  useEffect(() => {
    let closed = false;
    fetchMangaVersions(title, openedKey).then(
      (result) => {
        if (closed) return;
        setFound(result);
        setVersions(([first]) => [first, ...result.versions]);
      },
      () => {
        if (!closed) setFailed(true);
      }
    );
    // 快慢只是參考，拿不到就寫「還沒測」
    fetch('/api/manga/sources')
      .then((res) => res.json())
      .then((data) => {
        if (!closed && data.probe) setProbe(data.probe);
      })
      .catch(() => undefined);
    return () => {
      closed = true;
    };
  }, [openedKey, title]);

  const count = new Set(versions.map((version) => version.sourceId)).size;

  return (
    <MangaVersionSheet
      title={title}
      versions={versions}
      loading={!found && !failed}
      similar={found?.similar}
      currentKey={currentKey}
      here={here}
      hrefFor={hrefFor}
      shelf={shelf}
      onToggleShelf={(version) => {
        const key = mangaVersionKey(version);
        const saved = shelf?.[key];
        if (saved) void remove(saved);
        else void put(shelfAtOpen[key] ?? toMangaShelfItem(version));
      }}
      statusOf={({ sourceId }) =>
        formatMangaSearchStatus(probe[sourceId], health[sourceId])
      }
      onClose={onClose}
      foot={
        <Btn icon={Search} href={buildMangaAlternateSearchHref(title)}>
          重新找全部來源
        </Btn>
      }
    >
      {(found || failed) && (
        <p role='status' className='ui-dim ui-mg-gap'>
          {failed
            ? '現在查不到其他來源，按下面重新找一次。'
            : count > 1
            ? `這裡只列以前找到過的 ${count} 個來源。`
            : '以前沒有在別的來源找到過這一部。'}
        </p>
      )}
    </MangaVersionSheet>
  );
}

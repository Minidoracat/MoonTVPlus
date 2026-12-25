'use client';

import { useEffect, useState } from 'react';

import { openListLabel } from '@/components/OpenListPathInput';
import { Sel } from '@/components/ui';

/** 「存到私人影庫」時臨時改存到哪一台。只有知道有哪幾台時才出現 */
export default function OpenListSourceSelect({
  value,
  onChange,
}: {
  /** 伺服器名稱，空的是照後台設好的下載資料夾 */
  value: string;
  onChange: (value: string) => void;
}) {
  const [sources, setSources] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/openlist/sources')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.sources)) {
          setSources(data.sources);
        }
      })
      .catch(() => {
        // 讀不到就不出現，會存到預設的地方
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!sources.length) return null;
  return (
    <Sel
      label='存到'
      value={value}
      options={[
        { value: '', label: '預設的地方' },
        ...sources.map((name) => ({ value: name, label: openListLabel(name) })),
      ]}
      onChange={onChange}
    />
  );
}

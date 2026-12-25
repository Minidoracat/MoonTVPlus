import { useCallback, useEffect, useState } from 'react';

/** 打開頁面就讀一個網址。failed 是「讀不到」，和「讀到了但沒有資料」分開；url 給 null 就不讀 */
export const useLoad = <T>(url: string | null) => {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (!url) return;
    setFailed(false);
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setData(await response.json());
    } catch {
      setFailed(true);
    }
  }, [url]);
  useEffect(() => void load(), [load]);
  return { data, setData, failed, load };
};

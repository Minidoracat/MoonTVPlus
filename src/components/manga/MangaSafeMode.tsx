'use client';

import { RefreshCw, Shield } from 'lucide-react';
import { usePathname } from 'next/navigation';
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';

import type { MangaAdultView } from '@/lib/manga.types';
import {
  MANGA_BROWSE_STATE_KEY,
  MANGA_SEARCH_STATE_KEY,
} from '@/lib/manga-browse-state';

import { type BtnProps, Btn, confirmBox, Note, toast } from '@/components/ui';

/** 介紹頁／閱讀頁收到 403 code=safe_mode 時顯示的訊息，也拿來判斷要不要給「關閉安全模式」 */
export const MANGA_SAFE_MODE_MESSAGE = '這部漫畫在安全模式下不顯示';

/** 切換後整頁會重新載入，結果要等新的一頁才說得出來 */
const RESULT_KEY = 'manga_safe_mode_result';

const AdultViewContext = createContext<MangaAdultView>('none');

/** 伺服器算好的狀態：第一次畫就是對的，書名不會先閃過去 */
export const useMangaAdultView = () => useContext(AdultViewContext);

export function MangaAdultViewProvider({
  value,
  children,
}: {
  value: MangaAdultView;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // 內容藏起來時換到別頁就恢復，那一頁會重新跟伺服器要
  useEffect(
    () => () => {
      delete document.documentElement.dataset.mgHide;
    },
    [pathname]
  );
  useEffect(() => {
    const result = sessionStorage.getItem(RESULT_KEY);
    if (!result) return undefined;
    // 等根版面的提示元件掛好才顯示得出來；顯示了才刪，開發模式重掛一次也不會漏掉
    const timer = window.setTimeout(() => {
      sessionStorage.removeItem(RESULT_KEY);
      toast(result);
    });
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <AdultViewContext.Provider value={value}>
      {children}
    </AdultViewContext.Provider>
  );
}

/** 存到帳號後整頁重新載入；列表與搜尋的暫存結果可能含被藏的漫畫，一起清掉 */
async function setSafeMode(enabled: boolean) {
  const response = await fetch('/api/manga/safe-mode', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  sessionStorage.removeItem(MANGA_BROWSE_STATE_KEY);
  sessionStorage.removeItem(MANGA_SEARCH_STATE_KEY);
  sessionStorage.setItem(
    RESULT_KEY,
    enabled ? '安全模式打開了' : '安全模式關了'
  );
  window.location.reload();
}

/** 開：按一下就生效。關：先問一次。busy 是正在存 */
export function useSafeModeSwitch() {
  const [busy, setBusy] = useState(false);
  const change = async (enabled: boolean) => {
    if (enabled) {
      // 旁邊有人時要立刻有效，不等伺服器；失敗也維持藏著，讓使用者再按一次
      document.documentElement.dataset.mgHide ??= '';
    } else if (
      !(await confirmBox({
        title: '關閉安全模式？',
        text: '成人來源的漫畫會重新出現在推薦、搜尋、書架和紀錄裡。',
        yes: '關閉安全模式',
      }))
    ) {
      return;
    }
    setBusy(true);
    try {
      await setSafeMode(enabled);
    } catch {
      setBusy(false);
      // 還藏著（沒換到別頁）才換成 MangaSafeModeRetry 那一塊
      const { dataset } = document.documentElement;
      if (dataset.mgHide !== undefined) dataset.mgHide = 'failed';
      toast(
        `安全模式${
          enabled ? '打不開' : '關不掉'
        }，看看網路是不是斷了，再試一次`,
        { bad: true }
      );
    }
  };
  return { busy, change };
}

/** 書架、紀錄頁標題右邊；沒開放成人來源的人看不到 */
export function MangaSafeModeButton() {
  const view = useMangaAdultView();
  const { busy, change } = useSafeModeSwitch();
  if (view !== 'shown') return null;
  return (
    <Btn kind='q' icon={Shield} busy={busy} onClick={() => change(true)}>
      安全模式
    </Btn>
  );
}

/**
 * 打不開安全模式時內容繼續藏著，頁面上只剩這一塊可以再按一次。
 * 開關可能在已經關掉的面板裡（推薦頁），所以每一頁都放著，平常由 manga.css 藏起來。
 */
export function MangaSafeModeRetry() {
  const view = useMangaAdultView();
  const { busy, change } = useSafeModeSwitch();
  if (view !== 'shown') return null;
  return (
    <div className='ui-mg-rt'>
      <Note
        kind='bad'
        title='安全模式還沒打開'
        acts={
          <Btn
            sm
            icon={RefreshCw}
            busy={busy}
            onClick={() => void change(true)}
          >
            再試一次
          </Btn>
        }
      >
        網站沒有回應，內容先藏起來了。不想開的話，重新整理這一頁就看得到。
      </Note>
    </div>
  );
}

/** 按了先問一次再關 */
export function MangaSafeModeOffButton({
  children = '關閉安全模式',
  ...rest
}: Pick<BtnProps, 'kind' | 'className'> & { children?: ReactNode }) {
  const { busy, change } = useSafeModeSwitch();
  return (
    <Btn {...rest} busy={busy} onClick={() => change(false)}>
      {children}
    </Btn>
  );
}

/** 書架、紀錄頁最上面的提示；字面不提「成人」 */
export function MangaSafeModeNotice() {
  if (useMangaAdultView() !== 'hidden') return null;
  return (
    <div className='ui-mg-gap'>
      <Note title='安全模式開著' acts={<MangaSafeModeOffButton />}>
        部分漫畫先藏起來了，書架上的書都還在。
      </Note>
    </div>
  );
}

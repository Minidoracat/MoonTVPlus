'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import NProgress from 'nprogress';
import { startTransition, useEffect, useRef, useState } from 'react';

import { finishNavigation, navigate } from '@/lib/layers';

/** 換頁時最上面的進度條。每次換頁都先經過 lib/layers.ts，處理開著的面板 */
export default function TopProgressBar() {
  const router = useRouter();
  const pathname = usePathname();
  const search = `${useSearchParams()}`;
  /** 第幾次換頁做完了；和 turn 不一樣就是還在載入 */
  const [done, setDone] = useState(0);
  const turn = useRef(0);
  const painted = useRef({ pathname, search });

  useEffect(() => {
    NProgress.configure({
      showSpinner: false,
      trickleSpeed: 200,
      minimum: 0.08,
      easing: 'ease',
      speed: 200,
    });

    /** 換到別頁才顯示；播放頁和直播換集、換台也顯示。又回到現在這頁就收掉 */
    const show = ({ pathname, searchParams }: URL) => {
      const now = painted.current;
      const byParams = pathname === '/play' || pathname === '/live';
      if (
        pathname !== now.pathname ||
        (byParams && `${searchParams}` !== now.search)
      ) {
        NProgress.start();
      } else NProgress.done();
    };

    const { push, replace } = router;
    const through =
      (isPush: boolean) =>
      (...args: Parameters<typeof push>) => {
        const target = new URL(args[0], window.location.href);
        show(target);
        navigate(target, isPush, (cover) => {
          turn.current += 1;
          const id = turn.current;
          startTransition(() => {
            // 和路由器同一批更新：新的頁畫出來，或這次換頁被取消，才會變
            setDone(id);
            (cover ? replace : push)(...args);
          });
        });
      };
    router.push = through(true);
    router.replace = through(false);

    // 這時候網址已經是要去的那一頁
    const handlePopState = () => show(new URL(window.location.href));
    window.addEventListener('popstate', handlePopState);
    return () => {
      router.push = push;
      router.replace = replace;
      window.removeEventListener('popstate', handlePopState);
    };
  }, [router]);

  useEffect(() => {
    if (done !== turn.current) return;
    NProgress.done();
    finishNavigation(painted.current.pathname !== pathname);
    painted.current = { pathname, search };
  }, [done, pathname, search]);

  return null;
}

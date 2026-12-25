import { useEffect, useRef } from 'react';

const scrollerOf = (node: HTMLElement) => {
  let box = node.parentElement;
  while (box && box !== document.body) {
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
    box = box.parentElement;
  }
  return document.body;
};

/**
 * 一直變長的對話：停在最下面時才跟著捲，往上翻舊的時候不動。
 * content 是內容有沒有變，mine 是自己送了幾則（自己剛送出一定捲到底）。
 * 回傳的 ref 放在對話最後面。
 */
export const useFollowBottom = (content: unknown, mine: number) => {
  const end = useRef<HTMLDivElement>(null);
  const near = useRef(true);

  useEffect(() => {
    if (!end.current) return undefined;
    const box = scrollerOf(end.current);
    const track = () => {
      near.current = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
    };
    box.addEventListener('scroll', track, { passive: true });
    return () => box.removeEventListener('scroll', track);
  }, []);

  useEffect(() => {
    near.current = true;
  }, [mine]);

  useEffect(() => {
    if (!content || !near.current || !end.current) return;
    const box = scrollerOf(end.current);
    box.scrollTop = box.scrollHeight;
  }, [content]);

  return end;
};

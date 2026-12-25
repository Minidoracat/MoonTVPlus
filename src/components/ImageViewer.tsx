'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import '@/styles/ui/film.css';

import ProxyImage from '@/components/ProxyImage';
import { Btn, Sheet } from '@/components/ui';

interface ImageViewerProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  alt?: string;
  /** 給了就能左右滑，從 imageUrl 那一張開始 */
  images?: string[];
}

function Viewer({
  imageUrl,
  alt,
  images,
}: Pick<ImageViewerProps, 'imageUrl' | 'alt' | 'images'>) {
  const list = images?.length ? images : [imageUrl];
  const [at, setAt] = useState(() => Math.max(0, list.indexOf(imageUrl)));
  const start = useRef(at);
  const track = useRef<HTMLDivElement>(null);
  const settle = useRef(0);

  useEffect(() => {
    const row = track.current;
    if (row) row.scrollLeft = start.current * row.clientWidth;
  }, []);

  const step = (direction: number) => {
    const row = track.current;
    if (!row) return;
    // 連按時從正要去的那一張再往下，不是從還沒捲到的位置算
    const next = Math.min(Math.max(at + direction, 0), list.length - 1);
    setAt(next);
    row.scrollTo({ left: next * row.clientWidth, behavior: 'smooth' });
  };
  useEffect(() => {
    const move = (event: KeyboardEvent) => {
      const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!direction) return;
      event.preventDefault();
      step(direction);
    };
    window.addEventListener('keydown', move);
    return () => window.removeEventListener('keydown', move);
  });

  return (
    <>
      <div
        ref={track}
        className='ui-fa-lb-r'
        onScroll={({ currentTarget: row }) => {
          // 停下來才算換張；Safari 還沒有 scrollend
          window.clearTimeout(settle.current);
          settle.current = window.setTimeout(
            () => setAt(Math.round(row.scrollLeft / (row.clientWidth || 1))),
            120
          );
        }}
      >
        {list.map((src, index) => (
          <div key={src} className='ui-fa-lb-s' aria-hidden={index !== at}>
            <p>這張圖載不出來</p>
            {Math.abs(index - at) < 2 && (
              <ProxyImage
                originalSrc={src}
                alt={alt || '放大的圖'}
                loading='eager'
                referrerPolicy='no-referrer'
                onLoad={({ currentTarget }) => {
                  currentTarget.parentElement?.removeAttribute('data-bad');
                }}
                onError={({ currentTarget }) => {
                  currentTarget.parentElement?.setAttribute('data-bad', '');
                }}
              />
            )}
          </div>
        ))}
      </div>
      {list.length > 1 && (
        <div className='ui-fa-lb-n'>
          <Btn icon={ChevronLeft} disabled={!at} onClick={() => step(-1)}>
            上一張
          </Btn>
          <span className='ui-num' aria-live='polite'>
            {at + 1}／{list.length}
          </span>
          <Btn
            icon={ChevronRight}
            disabled={at === list.length - 1}
            onClick={() => step(1)}
          >
            下一張
          </Btn>
        </div>
      )}
    </>
  );
}

/** 整個畫面看一張大圖；有很多張時可以左右滑，也能用鍵盤的左右鍵 */
export default function ImageViewer({
  isOpen,
  onClose,
  alt,
  ...rest
}: ImageViewerProps) {
  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      title={alt || '看大圖'}
      className='ui-fa-lb'
    >
      <Viewer {...rest} alt={alt} />
    </Sheet>
  );
}

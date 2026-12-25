'use client';

import { ArrowUp, ChevronDown, Gauge, Library, RefreshCw } from 'lucide-react';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { Badge, Btn, Note, Opts } from '@/components/ui';

import {
  type Site,
  type SourceSpeeds,
  type Speed,
  bestOther,
  testedAt,
} from './source-speed';

/** 整頁捲的是 body，有些瀏覽器是 documentElement */
export const getPageScrollTop = () =>
  document.body.scrollTop || document.documentElement.scrollTop || 0;

export const scrollPageTo = (top: number) => {
  document.body.scrollTop = top;
  document.documentElement.scrollTop = top;
};

/** 還原位置要在畫出來之前做完，才不會先閃一下最上面 */
export const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;

const SPEED: Record<Speed, { text: string; kind?: 'ok' | 'warn' | 'bad' }> = {
  fast: { text: '快', kind: 'ok' },
  fair: { text: '普通' },
  slow: { text: '慢', kind: 'warn' },
  down: { text: '連不上', kind: 'bad' },
  closed: { text: '連不上', kind: 'bad' },
  unknown: { text: '測不出來' },
};

/** 選來源的清單，每個旁邊寫快慢 */
export function SourceList({
  sites,
  value,
  onChange,
  speeds,
}: {
  sites: Site[];
  value: string;
  onChange: (key: string) => void;
  speeds: SourceSpeeds;
}) {
  return (
    <Opts
      label='來源'
      value={value}
      onChange={onChange}
      options={sites.map(({ key, name }) => {
        const speed = speeds.speeds[key];
        let badge = speed && SPEED[speed];
        if (speeds.testing.includes(key)) badge = { text: '測試中' };
        // 一個都還沒測過時不用每一列都寫
        else if (!badge && speeds.at) badge = { text: '沒測過' };
        return {
          value: key,
          label: name,
          right: badge && <Badge kind={badge.kind}>{badge.text}</Badge>,
        };
      })}
    />
  );
}

/** 按下去把列出來的來源都測一次 */
export function SpeedButton({
  sites,
  speeds,
}: {
  sites: Site[];
  speeds: SourceSpeeds;
}) {
  const left = speeds.testing.length;
  return (
    <Btn
      icon={Gauge}
      busy={left > 0}
      disabled={!sites.length}
      onClick={() => speeds.test(sites.map((site) => site.key))}
    >
      {left ? (
        <span role='status'>
          還有 <span className='ui-num'>{left}</span> 個
        </span>
      ) : (
        '測試速度'
      )}
    </Btn>
  );
}

export function TestedAt({ at }: Pick<SourceSpeeds, 'at'>) {
  if (!at) return <>還沒測過速度</>;
  return (
    <>
      上次測試速度{'　'}
      <span className='ui-num'>{testedAt(at)}</span>
    </>
  );
}

/** 寫著目前來源的按鈕，按下去換 */
export function SourceButton({
  name,
  onClick,
}: {
  name: string;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      className='ui-sel'
      aria-haspopup='dialog'
      onClick={onClick}
    >
      <Library className='ui-ic' aria-hidden />
      <span>來源</span>
      <b>{name}</b>
      <ChevronDown className='ui-ic' aria-hidden />
    </button>
  );
}

/** 來源打不開：先給最快的那個換 */
export function SourceDown({
  sites,
  current,
  speeds,
  onSwitch,
  onRetry,
}: {
  sites: Site[];
  current: string;
  speeds: SourceSpeeds;
  onSwitch: (key: string) => void;
  onRetry: () => void;
}) {
  const other = bestOther(sites, current, speeds.speeds);
  const name = sites.find((site) => site.key === current)?.name;
  return (
    <Note
      kind='bad'
      title={`${name ?? '這個來源'}現在連不上`}
      acts={
        <>
          {other && (
            <Btn kind='p' icon={Library} onClick={() => onSwitch(other.key)}>
              換到{other.name}
            </Btn>
          )}
          <Btn icon={RefreshCw} onClick={onRetry}>
            再試一次
          </Btn>
        </>
      }
    >
      可能是對方暫時關站，或這裡的網路連不過去。
      {other && '換一個來源最快。'}
    </Note>
  );
}

/** 清單結尾：快捲到底時載下一頁，也能回到最上面 */
export function ListEnd({
  count,
  hasMore,
  loading,
  failed,
  onMore,
  onRetry,
}: {
  count: number;
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onMore: () => void;
  onRetry: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!ref.current || !hasMore || loading || failed) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onMore();
      },
      { rootMargin: '240px 0px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [hasMore, loading, failed, onMore]);

  useEffect(() => {
    const onScroll = () => setScrolled(getPageScrollTop() > 300);
    onScroll();
    // body 捲動的事件不會冒泡，在捕捉階段接
    window.addEventListener('scroll', onScroll, {
      passive: true,
      capture: true,
    });
    return () => window.removeEventListener('scroll', onScroll, true);
  }, []);

  const total = <span className='ui-num'>{count}</span>;
  let text: ReactNode = <>{total} 部都列出來了</>;
  if (failed) text = <>已經列出 {total} 部，後面的這次沒有讀到</>;
  else if (hasMore) text = <>已經列出 {total} 部，往下滑會繼續載入</>;
  return (
    <div ref={ref} className='ui-fb-end' aria-busy={loading}>
      <small role='status'>{text}</small>
      {failed && (
        <Btn icon={RefreshCw} onClick={onRetry}>
          再試一次
        </Btn>
      )}
      {scrolled && (
        <Btn
          kind='q'
          icon={ArrowUp}
          onClick={() => {
            document.body.scrollTo({ top: 0, behavior: 'smooth' });
            document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          回到最上面
        </Btn>
      )}
    </div>
  );
}

'use client';

import { MessageSquare, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import '@/styles/ui/film.css';

import { dayText } from '@/lib/film';
import { useEnableComments } from '@/hooks/useEnableComments';

import { Act, Avatar, Btn, Empty, Note, Rate, Sec } from '@/components/ui';

interface DoubanComment {
  id: string;
  userName: string;
  userAvatar: string;
  userUrl: string;
  rating: number | null;
  content: string;
  time: string;
  votes: number;
}

interface DoubanCommentsProps {
  doubanId: number;
  /** 給了就自己帶標題和總則數；外面已經有標題的不用給 */
  title?: string;
}

const LIMIT = 20;

export default function DoubanComments({
  doubanId,
  title,
}: DoubanCommentsProps) {
  const enableComments = useEnableComments();
  const [comments, setComments] = useState<DoubanComment[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // 換片或關掉面板後，還在路上的回應不要寫進來
  const request = useRef<AbortController | null>(null);

  const fetchComments = useCallback(
    async (start: number) => {
      request.current?.abort();
      const abort = new AbortController();
      request.current = abort;
      setLoading(true);
      setFailed(false);
      try {
        const response = await fetch(
          `/api/douban-comments?id=${doubanId}&start=${start}&limit=${LIMIT}`,
          { signal: abort.signal }
        );
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (abort.signal.aborted) return;
        setComments((prev) =>
          start && prev ? [...prev, ...data.comments] : data.comments
        );
        setTotal(data.total);
        setHasMore(data.hasMore);
      } catch {
        if (abort.signal.aborted) return;
        setFailed(true);
      }
      setLoading(false);
    },
    [doubanId]
  );

  // 捲到附近才載入，沒看到這裡的人不用等
  useEffect(() => {
    if (!enableComments || !top.current) return undefined;
    setComments(null);
    setTotal(0);
    setHasMore(false);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        void fetchComments(0);
      },
      { rootMargin: '300px' }
    );
    observer.observe(top.current);
    return () => {
      observer.disconnect();
      request.current?.abort();
    };
  }, [enableComments, fetchComments]);

  if (!enableComments) return null;

  const count = total > 0 && (
    <small className='ui-dim ui-num'>共 {total.toLocaleString()} 則</small>
  );
  const body = (
    <div ref={top} aria-busy={loading}>
      {!title && count}
      {!comments && !failed && (
        <div className='ui-fa-ln' role='status' aria-label='正在載入短評'>
          <i className='ui-sk' />
          <i className='ui-sk' />
          <i className='ui-sk' />
        </div>
      )}
      {comments?.length === 0 && (
        <Empty icon={MessageSquare} title='還沒有人寫短評' />
      )}
      {!!comments?.length && (
        <div className='ui-fa-cm'>
          {comments.map((comment) => (
            <div key={comment.id} className='ui-cm'>
              <Avatar name={comment.userName} />
              <div>
                <p className='ui-cm-h'>
                  <Act
                    className='ui-fa-cn'
                    href={comment.userUrl}
                    newTab
                    aria-label={`在新分頁打開${comment.userName}的豆瓣頁`}
                  >
                    <b>{comment.userName}</b>
                  </Act>
                  <Rate value={comment.rating} />
                  <small className='ui-num'>{dayText(comment.time)}</small>
                  {comment.votes > 0 && (
                    <small className='ui-num'>{comment.votes} 人覺得有用</small>
                  )}
                </p>
                <p>{comment.content}</p>
              </div>
            </div>
          ))}
        </div>
      )}
      {failed && (
        <Note
          kind='bad'
          title='拿不到豆瓣短評'
          acts={
            <Btn
              sm
              icon={RotateCw}
              onClick={() => fetchComments(comments?.length ?? 0)}
            >
              重新整理
            </Btn>
          }
        >
          豆瓣現在連不上，過一下再試。
        </Note>
      )}
      {hasMore && !failed && (
        <Btn
          className='ui-fa-wide'
          busy={loading}
          onClick={() => fetchComments(comments?.length ?? 0)}
        >
          看更多短評
        </Btn>
      )}
    </div>
  );
  return title ? (
    <Sec title={title} extra={count}>
      {body}
    </Sec>
  ) : (
    body
  );
}

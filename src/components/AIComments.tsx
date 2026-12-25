'use client';

import { Bot, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Btn, Cmt, Note, Sec } from '@/components/ui';

interface AIComment {
  id: string;
  userName: string;
  userAvatar: string;
  rating: number | null;
  content: string;
  time: string;
  votes: number;
  isAiGenerated: true;
}

interface AICommentsProps {
  movieName: string;
  movieInfo?: string;
}

export default function AIComments({ movieName, movieInfo }: AICommentsProps) {
  const [comments, setComments] = useState<AIComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  /** 換片之後，上一部才寫好的就不要了 */
  const turn = useRef(0);

  useEffect(() => {
    turn.current += 1;
    setComments([]);
    setLoading(false);
    setFailed(false);
  }, [movieName]);

  const write = useCallback(async () => {
    const mine = ++turn.current;
    setLoading(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({
        name: movieName,
        count: '10',
        _t: Date.now().toString(),
      });
      if (movieInfo) params.append('info', movieInfo);
      const response = await fetch(`/api/ai-comments?${params.toString()}`, {
        cache: 'no-store',
      });
      // 寫的時候伺服器會先送空白避免逾時，JSON 前面的空白會被忽略
      const data = await response.json();
      if (mine !== turn.current) return;
      if (response.ok && data.comments?.length) setComments(data.comments);
      else setFailed(true);
    } catch {
      if (mine === turn.current) setFailed(true);
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, [movieName, movieInfo]);

  return (
    <Sec title='AI 評論'>
      <p className='ui-dim'>AI 看過劇情和網路資料後寫的，只供參考。</p>
      {comments.map((comment) => (
        <Cmt
          key={comment.id}
          name={comment.userName}
          stars={comment.rating ?? undefined}
          time={comment.time}
          right={
            comment.votes > 0 && (
              <small className='ui-num'>有用 {comment.votes}</small>
            )
          }
        >
          {comment.content}
        </Cmt>
      ))}
      <div className='ui-pa-ai' aria-live='polite'>
        {failed && (
          <Note
            kind='bad'
            title='AI 沒有寫成'
            acts={
              <Btn icon={RefreshCw} onClick={write}>
                再試一次
              </Btn>
            }
          >
            晚一點再試試。如果一直不行，請站長檢查後台的 AI 設定。
          </Note>
        )}
        {!failed && (
          <Btn
            wide
            icon={comments.length ? RefreshCw : Bot}
            busy={loading}
            onClick={write}
          >
            {loading
              ? 'AI 正在寫，請等一下'
              : comments.length
              ? '重新寫幾則'
              : '請 AI 寫幾則評論'}
          </Btn>
        )}
      </div>
    </Sec>
  );
}

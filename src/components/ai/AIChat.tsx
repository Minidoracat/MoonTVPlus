'use client';

import clsx from 'clsx';
import {
  Check,
  LoaderCircle,
  RefreshCw,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  type ReactNode,
  Children,
  memo,
  useEffect,
  useRef,
  useState,
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';

import '@/styles/ui/play.css';

import {
  type ChatMessage,
  chatProblem,
  filmIn,
  mentioned,
  splitAnswer,
  toMarkdown,
  toolText,
} from '@/lib/ai-chat';
import { goPlay, playHref } from '@/lib/play-link';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import type { AIChat } from '@/hooks/useAIChat';
import { useFollowBottom } from '@/hooks/useFollowBottom';

import LazyPanelBoundary from '@/components/LazyPanelBoundary';
import { Act, Btn, confirmBox, Li, List, Note, Pic } from '@/components/ui';

const DetailPanel = dynamic(() => import('@/components/DetailPanel'));

export const ABOUT = ['劇情在講什麼', '大家評價如何', '有沒有續集'];

interface Film {
  title: string;
  poster?: string;
  year?: string;
  tmdbId?: number;
  type?: 'movie' | 'tv';
}

const films = new Map<string, Promise<Film>>();
let noTmdb = false;

/** AI 只給片名：查 TMDB 補海報和編號，查不到就只有片名，按了一樣開得了詳情 */
const lookUp = (title: string): Promise<Film> => {
  const known = films.get(title);
  if (known) return known;
  if (noTmdb) return Promise.resolve({ title });
  const looking = (async (): Promise<Film> => {
    const response = await fetch(
      `/api/tmdb/search?query=${encodeURIComponent(title)}`
    );
    // 站長沒填 TMDB 金鑰，後面的片也不用問了
    if (response.status === 400) noTmdb = true;
    const results = response.ok ? (await response.json()).results ?? [] : [];
    const found =
      results.find(
        (item: { title?: string; name?: string }) =>
          (item.title || item.name) === title
      ) ?? results[0];
    if (!found) return { title };
    return {
      title,
      poster: getTMDBImageUrl(found.poster_path, 'w342') || undefined,
      year: (found.release_date || found.first_air_date || '').slice(0, 4),
      tmdbId: found.id,
      type: found.media_type,
    };
  })().catch(() => {
    films.delete(title);
    return { title };
  });
  films.set(title, looking);
  return looking;
};

function FilmCard({
  title,
  note,
  ready,
  onOpen,
}: {
  title: string;
  note?: string;
  /** 答完才去查海報，不然片名還會變 */
  ready: boolean;
  onOpen: (film: Film) => void;
}) {
  const [film, setFilm] = useState<Film>({ title });
  useEffect(() => {
    if (!ready) return undefined;
    let shown = true;
    void lookUp(title).then((found) => shown && setFilm(found));
    return () => {
      shown = false;
    };
  }, [ready, title]);
  const kind = film.type === 'tv' ? '影集' : '電影';
  return (
    <Li
      thumb={<Pic src={film.poster} />}
      name={title}
      sub={note || (film.year && `${film.year}\u3000${kind}`)}
      onClick={() => onOpen({ ...film, title })}
    />
  );
}

/** ~~刪除線~~：react-markdown 本身不認得 */
const strike = (children: ReactNode) =>
  Children.map(children, (child) =>
    typeof child === 'string' && child.includes('~~')
      ? child
          .split(/~~([^~]+)~~/)
          .map((text, index) =>
            index % 2 ? <del key={index}>{text}</del> : text
          )
      : child
  );

function Markdown({
  children,
  onOpen,
  inline,
}: {
  children: string;
  onOpen?: (film: Film) => void;
  inline?: boolean;
}) {
  const components: Components = {
    a: ({ href = '', children: text }) => {
      const title = filmIn(href);
      if (title && onOpen) {
        return (
          <button type='button' onClick={() => onOpen({ title })}>
            {text}
          </button>
        );
      }
      // AI 讀過的網頁可能騙它寫出站內網址或別的協定，只有外面的網頁能按
      return /^https?:\/\//i.test(href) ? (
        <Act href={href} newTab>
          {text}
        </Act>
      ) : (
        <>{text}</>
      );
    },
    // 不自動載入回答裡的外部圖片
    img: ({ alt }) => <>{alt}</>,
    p: ({ children: text }) =>
      inline ? <>{strike(text)}</> : <p>{strike(text)}</p>,
    li: ({ children: text }) => <li>{strike(text)}</li>,
  };
  return (
    <ReactMarkdown components={components}>
      {toMarkdown(children, !!onOpen)}
    </ReactMarkdown>
  );
}

const Answer = memo(function Answer({
  message,
  running,
  about,
  onOpen,
  onRetry,
}: {
  message: ChatMessage;
  running: boolean;
  /** 正在聊的那部，不用再給一張卡片 */
  about?: string;
  /** 不給就是片名不能按 */
  onOpen?: (film: Film) => void;
  onRetry?: () => void;
}) {
  const { content, toolCalls = [], error, reason } = message;
  const parts = splitAnswer(content, !!onOpen);
  const more = onOpen && !running ? mentioned(content, parts, about) : [];
  const searching = toolCalls.some((call) => call.ok === undefined);
  const problem = error && chatProblem(reason);
  return (
    <div className='ui-pb-an'>
      {toolCalls.map((call, index) => {
        const waiting = running && call.ok === undefined;
        const Icon = call.ok === false ? X : Check;
        return (
          <p
            key={index}
            className={clsx('ui-pb-tc', call.ok === false && 'ui-off')}
          >
            {waiting ? (
              <LoaderCircle className='ui-ic ui-spin' aria-hidden />
            ) : (
              <Icon className='ui-ic' aria-hidden />
            )}
            <span>{toolText(call, waiting)}</span>
          </p>
        );
      })}
      {running && !searching && !content && (
        <p className='ui-pb-tc'>
          <LoaderCircle className='ui-ic ui-spin' aria-hidden />
          <span>{toolCalls.length ? '正在整理答案' : '正在想怎麼回答'}</span>
        </p>
      )}
      {parts.map((part, index) => {
        if (part.type === 'films') {
          return (
            <List key={index}>
              {part.films.map((film) => (
                <FilmCard
                  key={film.title}
                  {...film}
                  ready={!running}
                  onOpen={(found) => onOpen?.(found)}
                />
              ))}
            </List>
          );
        }
        if (part.type === 'table') {
          return (
            <div
              key={index}
              className='ui-pb-md ui-pb-tb'
              role='region'
              aria-label='表格，可以左右滑'
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    {part.header.map((cell, column) => (
                      <th
                        key={column}
                        style={{ textAlign: part.align[column] }}
                      >
                        <Markdown inline onOpen={onOpen}>
                          {cell}
                        </Markdown>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {part.rows.map((row, line) => (
                    <tr key={line}>
                      {row.map((cell, column) => (
                        <td
                          key={column}
                          style={{ textAlign: part.align[column] }}
                        >
                          <Markdown inline onOpen={onOpen}>
                            {cell}
                          </Markdown>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return (
          <div key={index} className='ui-pb-md'>
            <Markdown onOpen={onOpen}>{part.content}</Markdown>
          </div>
        );
      })}
      {onOpen && more.length > 0 && (
        <List>
          {more.map((title) => (
            <FilmCard key={title} title={title} ready onOpen={onOpen} />
          ))}
        </List>
      )}
      {problem && (
        <Note
          kind={reason === 'stopped' ? 'info' : 'bad'}
          title={problem.title}
          acts={
            problem.retry &&
            onRetry && (
              <Btn sm icon={RefreshCw} onClick={onRetry}>
                再問一次
              </Btn>
            )
          }
        >
          {problem.text}
        </Note>
      )}
    </div>
  );
});

/** 問過的和答過的；還沒問時什麼都不畫，開場由各頁自己放 */
export function AIMessages({
  chat,
  about,
  canOpen = true,
}: {
  chat: AIChat;
  about?: string;
  /** 播放頁片名不能按，免得影片被換掉 */
  canOpen?: boolean;
}) {
  const { messages, streaming, retry } = chat;
  const router = useRouter();
  const [film, setFilm] = useState<Film | null>(null);
  const said = messages.slice(1);
  // 答完那一刻也要再捲一次：片名卡片這時才出現
  const end = useFollowBottom(
    said.length > 0 && (streaming ? messages : messages.length),
    said.filter(({ role }) => role === 'user').length
  );
  return (
    <>
      <div
        className='ui-pb-log'
        role='log'
        aria-label='和 AI 的對話'
        aria-busy={streaming}
      >
        {said.map((message, index) => {
          const last = index === said.length - 1;
          return message.role === 'user' ? (
            <p key={index} className='ui-pb-me'>
              {message.content}
            </p>
          ) : (
            <Answer
              key={index}
              message={message}
              running={last && streaming}
              about={about}
              onOpen={canOpen ? setFilm : undefined}
              onRetry={last ? retry : undefined}
            />
          );
        })}
        <div ref={end} />
      </div>
      {film && (
        <LazyPanelBoundary>
          <DetailPanel
            isOpen
            onClose={() => setFilm(null)}
            title={film.title}
            poster={film.poster}
            tmdbId={film.tmdbId}
            type={film.type}
            year={film.year}
            onPlay={() => goPlay(router, playHref({ title: film.title }))}
          />
        </LazyPanelBoundary>
      )}
    </>
  );
}

export function AIAsk({
  chat,
  label,
  autoFocus,
}: {
  chat: AIChat;
  label: string;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const { streaming } = chat;

  // 換行多了就長高，最高到 CSS 的上限
  useEffect(() => {
    const area = box.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight}px`;
  }, [text]);

  const send = () => {
    if (streaming) return;
    if (!text.trim()) {
      box.current?.focus();
      return;
    }
    chat.ask(text);
    setText('');
  };

  return (
    <form
      className='ui-pb-in ui-pb-ask'
      onSubmit={(event) => {
        event.preventDefault();
        if (streaming) chat.stop();
        else send();
      }}
    >
      <span className='ui-fd-b'>
        <textarea
          ref={box}
          rows={1}
          value={text}
          autoFocus={autoFocus}
          // 不用 disabled：答完時游標還在這裡，可以直接打下一題
          readOnly={streaming}
          aria-label={label}
          placeholder={streaming ? '等它答完，或按停止' : label}
          enterKeyHint='send'
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // 注音、拼音選字時的 Enter 不是要送出
            if (
              event.key !== 'Enter' ||
              event.shiftKey ||
              event.nativeEvent.isComposing
            ) {
              return;
            }
            event.preventDefault();
            send();
          }}
        />
      </span>
      <Btn
        type='submit'
        kind={streaming ? undefined : 'p'}
        icon={streaming ? Square : Send}
        onClick={(event) => {
          // 連點兩下送出，第二下不要變成停止
          if (event.detail > 1) event.preventDefault();
        }}
      >
        {streaming ? '停止' : '送出'}
      </Btn>
    </form>
  );
}

export function AIClear({ chat }: { chat: AIChat }) {
  if (chat.messages.length < 2) return null;
  return (
    <Btn
      sm
      icon={Trash2}
      onClick={async () => {
        const sure = await confirmBox({
          title: '要清除這次對話嗎？',
          text: '問過的問題和回答都會消失，救不回來。收藏和觀看紀錄不受影響。',
          yes: '清除對話',
          danger: true,
        });
        if (sure) chat.clear();
      }}
    >
      清除對話
    </Btn>
  );
}

/** 查了哪些資料；整份跟著下一題送回伺服器，同一段對話才不會重查 */
export interface ToolCall {
  name: string;
  key?: string;
  args?: Record<string, unknown>;
  result?: string;
  /** 還沒有值就是還在查 */
  ok?: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  error?: boolean;
  /** 沒答完時要重送的問題 */
  retryMessage?: string;
  /** 沒答完的原因：stopped、timeout、network、left，或伺服器回的那句話 */
  reason?: string;
  toolCalls?: ToolCall[];
  /** 較早的對話被伺服器壓縮後的摘要，下一題要帶回去 */
  compressedSummaries?: string[];
}

/** 伺服器串流一則 data: 的內容 */
export interface ChatEvent {
  type?: string;
  text?: string;
  error?: string;
  name?: string;
  status?: string;
  args?: Record<string, unknown>;
  result?: string;
  ok?: boolean;
  summary?: string;
}

/** 一段一段收到的字不一定斷在行尾，剩下的半行留到下一段；最後呼叫時不給 chunk */
export const eventReader = () => {
  let rest = '';
  return (chunk?: string): ChatEvent[] => {
    const lines = (rest + (chunk ?? '')).split('\n');
    rest = chunk === undefined ? '' : lines.pop() ?? '';
    return lines.flatMap((line) => {
      if (!line.startsWith('data: ')) return [];
      try {
        return [JSON.parse(line.slice(6)) as ChatEvent];
      } catch {
        return []; // [DONE]
      }
    });
  };
};

const TOOLS: Record<string, [verb: string, what: string]> = {
  get_current_time: ['看', '今天的日期'],
  web_search: ['查', '網路上的資料'],
  fetch_page: ['讀', '網頁'],
  douban_lookup: ['查', '豆瓣'],
  tmdb_lookup: ['查', ' TMDB'],
  get_user_favorites: ['看', '你的收藏'],
  get_user_recent: ['看', '你的觀看紀錄'],
};

/** 用什麼字查的 */
export const toolKey = (name: string, args: Record<string, unknown> = {}) => {
  if (name === 'tmdb_lookup' && args.trending) return '熱門榜';
  const key = args.query || args.url;
  return typeof key === 'string' ? key : undefined;
};

export const toolText = ({ name, key, ok }: ToolCall, running: boolean) => {
  const [verb, what] = TOOLS[name] ?? ['查', '資料'];
  const short = key?.replace(/^https?:\/\/([^/]+).*/, '$1') ?? '';
  const words =
    short && `「${short.length > 40 ? `${short.slice(0, 40)}…` : short}」`;
  if (running) return `正在${verb}${what}${words}`;
  if (ok === false) return `${verb}了${what}${words}，沒有查到`;
  return `${verb}過${what}${words}`;
};

export interface ChatProblem {
  title: string;
  text: string;
  retry: boolean;
}

/** 服務說沒有這個模型：打錯字或下架，各家說法不同 */
export const modelGone = (reason: string) =>
  /not_found|unknown provider for model|model.{0,80}not (exist|found)/i.test(
    reason
  );

/** 服務多半回一整包 JSON，看得懂的只有 message 那一句 */
const said = (reason: string) =>
  (/"message"\s*:\s*"((?:\\.|[^"\\])+)/.exec(reason)?.[1] ?? reason).slice(
    0,
    160
  );

/** 沒答完的原因，寫成發生什麼、可以怎麼做 */
export const chatProblem = (reason = ''): ChatProblem => {
  if (reason === 'stopped') {
    return {
      title: '已經停止回答',
      text: '已經寫好的會留著。可以直接問下一題，或再問一次。',
      retry: true,
    };
  }
  if (reason === 'network') {
    return {
      title: '這次沒有答完',
      text: '網路斷了一下，你的問題還在。',
      retry: true,
    };
  }
  if (reason === 'left') {
    return {
      title: '這次沒有答完',
      text: '答到一半畫面就關掉了，你的問題還在。',
      retry: true,
    };
  }
  if (reason === 'timeout') {
    return {
      title: '等太久沒有回應',
      text: 'AI 的服務現在可能很忙。你的問題還在，再問一次通常就好。',
      retry: true,
    };
  }
  if (reason === 'Unauthorized') {
    return {
      title: '登入過期了',
      text: '重新登入以後再問一次，你的問題還在。',
      retry: true,
    };
  }
  if (reason.includes('无权限')) {
    return {
      title: '你的帳號不能用 AI 問片',
      text: '要用的話，請找站長打開。',
      retry: false,
    };
  }
  if (/未启用|未配置|不完整/.test(reason)) {
    return {
      title: 'AI 問片還沒設定好',
      text: `請告訴站長，AI 的設定不完整：${reason}`,
      retry: true,
    };
  }
  if (modelGone(reason)) {
    return {
      title: 'AI 的模型不能用了',
      text: '後台填的模型找不到，多半是服務把它下架了。請站長到後台的「AI」那一頁換一個，你的問題還在。',
      retry: true,
    };
  }
  // 服務沒開時，回的是中間那層的錯誤網頁，印出來沒人看得懂
  if (
    /<(!doctype|html)|fetch failed|API error: 50[234](?![\s\S]*"message")/i.test(
      reason
    )
  ) {
    return {
      title: 'AI 的服務現在連不上',
      text: '你的問題還在，過幾分鐘再問一次。一直這樣的話，請站長看看 AI 的服務有沒有開著。',
      retry: true,
    };
  }
  return {
    title: '這次沒有答完',
    text: reason
      ? `AI 的服務出了問題，你的問題還在。服務回的訊息：${said(reason)}`
      : 'AI 沒有回任何內容，你的問題還在。',
    retry: true,
  };
};

export interface AnswerFilm {
  title: string;
  note: string;
}

export type AnswerPart =
  | { type: 'markdown'; content: string }
  | {
      type: 'table';
      header: string[];
      align: Array<'left' | 'center' | 'right' | undefined>;
      rows: string[][];
    }
  | { type: 'films'; films: AnswerFilm[] };

const splitRow = (line: string): string[] => {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed
    .split(/(?<!\\)\|/)
    .map((cell) => cell.replace(/\\\|/g, '|').trim());
};

const isDelimiter = (cell: string) => /^:?-{3,}:?$/.test(cell);

const alignOf = (cell: string) => {
  if (!cell.endsWith(':')) return 'left';
  return cell.startsWith(':') ? 'center' : 'right';
};

// 條列而且一開頭就是片名：「1. **《片名》**（2021）98 分鐘」
const FILM_LINE =
  /^ {0,3}(?:\*\*)?(?:[-*+]|\d+[.、)])\s*(?:\*\*)?\s*《([^》]+)》(.*)$/;

/**
 * 回答切成一段段：react-markdown 不認得表格，要自己畫；
 * 一行一部片的條列換成片名卡片（films 為 false 時照原樣，播放頁不能換掉影片）。
 */
export const splitAnswer = (content: string, films: boolean): AnswerPart[] => {
  const lines = content.split('\n');
  const parts: AnswerPart[] = [];
  let text: string[] = [];
  let inFence = false;

  const flush = () => {
    const markdown = text.join('\n');
    if (markdown.trim()) parts.push({ type: 'markdown', content: markdown });
    text = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;

    const film = !inFence && films && line.match(FILM_LINE);
    // 下面還有縮排的細項就留給 markdown，不然細項會落單
    if (film && !/^\s{2,}\S/.test(lines[i + 1] ?? '')) {
      if (text.some((row) => row.trim())) flush();
      text = [];
      let last = parts[parts.length - 1];
      if (last?.type !== 'films') {
        last = { type: 'films', films: [] };
        parts.push(last);
      }
      last.films.push({
        title: film[1],
        note: film[2]
          .replace(/\*\*|__/g, '')
          .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
          .replace(/^[\s：:，,\-–—]+/, '')
          .replace(/\s+[-–—]+\s+/g, '\u3000')
          .trim(),
      });
      continue;
    }

    if (!inFence && line.includes('|') && i + 1 < lines.length) {
      const header = splitRow(line);
      const delimiter = splitRow(lines[i + 1]);
      if (header.length === delimiter.length && delimiter.every(isDelimiter)) {
        flush();
        const rows: string[][] = [];
        i += 1;
        while (lines[i + 1]?.trim() && lines[i + 1].includes('|')) {
          const row = splitRow(lines[i + 1]);
          rows.push(header.map((_, column) => row[column] ?? ''));
          i += 1;
        }
        parts.push({
          type: 'table',
          header,
          align: delimiter.map(alignOf),
          rows,
        });
        continue;
      }
    }

    text.push(line);
  }

  flush();
  return parts;
};

/** 回答裡提到、但還沒有自己一張卡片的片名 */
export const mentioned = (
  content: string,
  parts: AnswerPart[],
  except?: string
): string[] => {
  const shown = new Set(
    parts.flatMap((part) =>
      part.type === 'films' ? part.films.map(({ title }) => title) : []
    )
  );
  if (except) shown.add(except);
  const titles = Array.from(content.matchAll(/《([^》\n]+)》/g), ([, t]) => t);
  return Array.from(new Set(titles)).filter((title) => !shown.has(title));
};

const linkBare = (line: string) =>
  line.replace(
    /(https?:\/\/[^\s<>()]+|www\.[^\s<>()]+)/g,
    (match, _url: string, offset: number, source: string) => {
      const before = source.slice(Math.max(0, offset - 2), offset);
      const nextClose = source.indexOf(']', offset + match.length);
      const inLinkText =
        source.lastIndexOf('[', offset) > source.lastIndexOf(']', offset) &&
        nextClose >= 0 &&
        source.slice(nextClose, nextClose + 2) === '](';
      // 已經是 Markdown 連結的不再包一次
      if (before === '](' || source[offset - 1] === '<' || inLinkText) {
        return match;
      }
      const trailing = match.match(/[.,!?;:，。！？；：]+$/)?.[0] || '';
      const url = trailing ? match.slice(0, -trailing.length) : match;
      return `[${url}](${
        url.startsWith('www.') ? `https://${url}` : url
      })${trailing}`;
    }
  );

const FILM_HREF = '#film=';

/** 片名連結裡的片名。AI 自己也寫得出這種連結，編碼壞掉的就當成不是 */
export const filmIn = (href: string) => {
  if (!href.startsWith(FILM_HREF)) return '';
  try {
    return decodeURIComponent(href.slice(FILM_HREF.length));
  } catch {
    return '';
  }
};

/** 補上 react-markdown 沒有的：待辦清單、裸網址，還有片名連結（播放頁不要） */
export const toMarkdown = (content: string, films: boolean) => {
  let inFence = false;
  return content
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      const tasks = line.replace(
        /^(\s*[-*+]\s+)\[(x|X| )\]\s+/,
        (_match, prefix: string, checked: string) =>
          `${prefix}${checked.trim() ? '✓' : '☐'} `
      );
      const linked = linkBare(tasks);
      if (!films) return linked;
      return linked.replace(
        /《([^》]+)》/g,
        (match, title: string) =>
          // 括號會讓 Markdown 連結提早結束
          `[${match}](${FILM_HREF}${encodeURIComponent(title).replace(
            /[()]/g,
            (char) => `%${char.charCodeAt(0).toString(16)}`
          )})`
      );
    })
    .join('\n');
};

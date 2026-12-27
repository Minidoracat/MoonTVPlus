'use client';

import clsx from 'clsx';
import {
  Gauge,
  LoaderCircle,
  RefreshCw,
  Search,
  SearchX,
  SignalHigh,
  SignalLow,
  SignalMedium,
} from 'lucide-react';
import { memo, useState } from 'react';

import { dubLabel } from '@/lib/dub';
import { speedKBps, speedWord } from '@/lib/play-panel';
import { searchHref } from '@/lib/special-source.client';
import type { SearchResult, SourceVideoInfo } from '@/lib/types';

import { Wait } from '@/components/EpisodeCells';
import { Badge, Btn, Chip, Empty, Li, List, Note, Sw } from '@/components/ui';

export interface SourceLine {
  key: string;
  /** 只有一條線路的來源沒有名稱 */
  name?: string;
  active: boolean;
  testing: boolean;
  info?: SourceVideoInfo;
}

export interface SourceRow {
  source: SearchResult;
  /** 一筆來源放了幾種配音時一種一列，這是第幾個檔（0 起算） */
  file?: number;
  /** 哪種語言；還不知道就沒有 */
  dub?: string;
  current: boolean;
  /** 換過去會用的那條線路 */
  line: SourceLine;
  lines: SourceLine[];
  /** 每條線路都連不上 */
  bad: boolean;
  /** 有幾集，還不知道是 0 */
  episodes: number;
  /** 沒有現在要看的那一集 */
  missing: boolean;
  testing: boolean;
  /** 自己的影片庫（Emby 等）不用測 */
  testable: boolean;
}

interface SourceListProps {
  /** 已經排好：使用中的在最前面，連不上的在最後面 */
  rows: SourceRow[];
  /** 現在看第幾集 */
  episode: number;
  totalEpisodes: number;
  videoTitle?: string;
  /** 使用中的來源播不了 */
  failed?: boolean;
  /** 還在挑來源，按一個就直接播 */
  waiting?: boolean;
  loading: boolean;
  error: string | null;
  /** 背景還在找更多來源 */
  searching: boolean;
  testingAll: boolean;
  /** 正在聽沒寫配音的是哪種語言 */
  listening?: boolean;
  onPick: (source: SearchResult, file?: number) => void;
  onLine: (source: SearchResult, line: string) => void;
  onRetest: (source: SearchResult) => void;
  onRetestAll: () => void;
  onRetrySearch?: () => void;
}

const SIGNALS = { 快: SignalHigh, 普通: SignalMedium, 慢: SignalLow };
/** 測速工具量不到時填的字，不拿給人看 */
const known = (text?: string) =>
  text && !['未知', '错误', '測量中...', '测量中...'].includes(text)
    ? text
    : '';

const wordOf = (line: SourceLine) => {
  if (line.testing) return '測試中';
  if (line.info?.hasError) return '連不上';
  if (line.info?.unsupported) return '測不了速度';
  const kbps = speedKBps(line.info?.loadSpeed);
  return kbps ? speedWord(kbps) : '';
};

function Speed({ line, bad }: { line: SourceLine; bad?: string }) {
  if (line.testing) {
    return (
      <span className='ui-pa-sp ui-run'>
        <LoaderCircle className='ui-ic' aria-hidden />
        測試中
      </span>
    );
  }
  if (bad) return <span className='ui-pa-sp ui-bad-t'>{bad}</span>;
  const kbps = speedKBps(line.info?.loadSpeed);
  if (!kbps) return null;
  const word = speedWord(kbps);
  const Icon = SIGNALS[word];
  return (
    <span className='ui-pa-sp'>
      <Icon className='ui-ic' aria-hidden />
      {word}
    </span>
  );
}

/** 給想看數字的人：這條線路的速度，或為什麼沒有數字 */
const numbersOf = ({ info, testing }: SourceLine) => {
  if (testing) return '正在測試這條線路…';
  if (!info) return '還沒測試過。';
  if (info.unsupported) return '這條線路測不了速度，還是可以播播看。';
  if (info.hasError) {
    return info.errorType === 'timeout'
      ? '等了很久沒有回應。'
      : '打不開，可能是來源關了，或這部片被拿掉。';
  }
  return [
    known(info.loadSpeed) && `每秒下載 ${info.loadSpeed}`,
    info.pingTime > 0 && `反應 ${info.pingTime} 毫秒`,
    known(info.bitrate) && `畫面用量 ${info.bitrate}`,
  ]
    .filter(Boolean)
    .join('　');
};

export default memo(function SourceList({
  rows,
  episode,
  totalEpisodes,
  videoTitle,
  failed,
  waiting,
  loading,
  error,
  searching,
  testingAll,
  listening,
  onPick,
  onLine,
  onRetest,
  onRetestAll,
  onRetrySearch,
}: SourceListProps) {
  const [detail, setDetail] = useState(false);
  const playing = failed ? undefined : rows.find((row) => row.current);
  const others = rows.filter((row) => row !== playing);
  const findUrl = searchHref(videoTitle || '');

  const retry = onRetrySearch && (
    <Btn icon={RefreshCw} onClick={onRetrySearch}>
      再找一次
    </Btn>
  );

  const draw = (row: SourceRow) => {
    const { source, line, lines, bad, episodes, missing, testable } = row;
    const { file, dub } = row;
    const on = row === playing;
    const name = source.source_name || source.source;
    const titles = source.episodes_titles ?? [];
    let problem = '';
    if (bad) problem = row.current ? '剛剛連不上' : '連不上';
    else if (line.info?.hasError && !on) problem = '這條線路連不上';

    return (
      <div
        key={`${source.source}-${source.id}-${file ?? ''}`}
        className={clsx('ui-pa-s', bad && 'ui-bad')}
      >
        <Li
          on={on}
          plain={on}
          aria-current={on || undefined}
          name={
            <>
              {name}
              {on && <Badge kind='on'>使用中</Badge>}
              {dub && (
                <Badge kind={dub === 'zh' ? 'on' : undefined}>
                  {dubLabel(dub)}
                </Badge>
              )}
            </>
          }
          sub={
            <>
              <span className='ui-pa-l2'>
                {testable && <Speed line={line} bad={problem} />}
                {!bad && (
                  <>
                    {known(line.info?.quality) && (
                      <span className='ui-num'>{line.info?.quality}</span>
                    )}
                    {episodes > 0 && (totalEpisodes > 1 || episodes > 1) && (
                      <span>
                        <span className='ui-num'>{episodes}</span> 集
                      </span>
                    )}
                    {lines.length > 1 && (
                      <span>
                        <span className='ui-num'>{lines.length}</span> 條線路
                      </span>
                    )}
                    {missing && (
                      <span>
                        沒有第 <span className='ui-num'>{episode}</span> 集
                      </span>
                    )}
                  </>
                )}
              </span>
              {source.title && source.title !== videoTitle && (
                <span className='ui-pa-l3'>片名寫「{source.title}」</span>
              )}
              {file !== undefined && titles.length > 1 && (
                <span className='ui-pa-l3'>檔名寫「{titles[file]}」</span>
              )}
            </>
          }
          right={
            on || bad ? (
              ''
            ) : (
              <span className='ui-btn ui-sm'>
                {waiting ? '播這個' : '換這個'}
              </span>
            )
          }
          onClick={on ? undefined : () => onPick(source, file)}
        />
        {bad && testable && (
          <Btn
            className='ui-pa-re'
            aria-label={`再試一次${name}`}
            onClick={() => onRetest(source)}
          >
            再試
          </Btn>
        )}
        {detail && testable && (
          <div className='ui-pa-sd'>
            {lines.length > 1 && (
              <>
                <b>線路</b>
                <div
                  className='ui-row'
                  role='group'
                  aria-label={`${name}的線路`}
                >
                  {lines.map((item) => (
                    <Chip
                      key={item.key}
                      on={item.active}
                      onClick={() => item.name && onLine(source, item.name)}
                    >
                      {[item.name, wordOf(item)].filter(Boolean).join('　')}
                    </Chip>
                  ))}
                </div>
              </>
            )}
            <p className='ui-dim'>{numbersOf(line)}</p>
            {!bad && (
              <Btn
                sm
                icon={Gauge}
                busy={row.testing}
                onClick={() => onRetest(source)}
              >
                {lines.length > 1
                  ? `再測試這 ${lines.length} 條`
                  : line.info
                  ? '再測試一次'
                  : '測試速度'}
              </Btn>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {rows.length > 0 && waiting && (
        <p className='ui-pa-in'>不想等的話，直接按一個來源就開始播。</p>
      )}
      {rows.length > 0 && !waiting && (
        <div className='ui-row'>
          <b>
            找到 <span className='ui-num'>{rows.length}</span> 個來源
          </b>
          <span className='ui-sp' />
          {rows.some((row) => row.testable) && (
            <Btn icon={Gauge} busy={testingAll} onClick={onRetestAll}>
              {testingAll ? '正在測試' : '全部測試速度'}
            </Btn>
          )}
        </div>
      )}
      {playing && <List>{draw(playing)}</List>}
      {others.length > 0 && (
        <List
          title={
            waiting
              ? undefined
              : `可以換成，${
                  others.some((row) => row.dub === 'zh') ? '國語的、' : ''
                }快的在前面`
          }
        >
          {others.map(draw)}
        </List>
      )}
      {rows.some((row) => row.testable) && !waiting && (
        <div className='ui-pa-dt'>
          <List>
            <Sw
              name='顯示詳細數字'
              sub='線路、每秒速度、單獨測試一個來源'
              checked={detail}
              onChange={setDetail}
            />
          </List>
        </div>
      )}

      {listening && (
        <Wait>有的來源沒寫是哪種語言，正在聽，聽出來會標上去。</Wait>
      )}
      {(loading || searching) && (
        <Wait>
          {rows.length > 0
            ? '還在找更多來源，找到會自己加進來。'
            : '正在找來源…'}
        </Wait>
      )}
      {!loading && !searching && error && (
        <Note kind='bad' title='找來源時出了問題' acts={retry}>
          可能是網路斷了，或來源暫時沒回應。
        </Note>
      )}
      {!loading && !searching && !error && others.length === 0 && (
        <Empty
          icon={SearchX}
          title={rows.length ? '沒有別的來源可以換' : '找不到來源'}
          acts={
            <>
              {retry}
              <Btn icon={Search} href={findUrl}>
                用片名重新搜尋
              </Btn>
            </>
          }
        >
          {rows.length ? '其他來源' : '每個來源都'}
          沒有這部片，也可能剛剛沒連上。
        </Empty>
      )}
      {others.length > 0 && !waiting && (
        <List>
          <Li
            icon={Search}
            name='片子不對？'
            sub='用片名重新搜尋'
            href={findUrl}
          />
        </List>
      )}
    </>
  );
});

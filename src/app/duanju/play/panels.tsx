'use client';

import { ArrowDownUp, Download, Eye, MonitorPlay } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';

import { playHref } from '@/lib/play-link';
import { type Watched, groupEpisodes } from '@/lib/play-panel';
import type { SearchResult } from '@/lib/types';

import EpisodeCells from '@/components/EpisodeCells';
import {
  Btn,
  Kv,
  Li,
  List,
  Poster,
  Rail,
  Sec,
  Sel,
  Sheet,
  Sw,
} from '@/components/ui';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** 每 50 集一段的集數格。播放進度每秒在動，包 memo 才不會一直重畫 */
export const Episodes = memo(function Episodes({
  total,
  current,
  failed,
  watched,
  onPick,
}: {
  total: number;
  /** 第幾集，從 1 開始 */
  current: number;
  failed: boolean;
  watched: Map<number, Watched>;
  onPick: (episode: number) => void;
}) {
  const groups = useMemo(() => groupEpisodes([], total), [total]);
  const [page, setPage] = useState(0);
  const [descending, setDescending] = useState(false);
  useEffect(() => {
    setPage(groups.findIndex(({ episodes }) => episodes.includes(current)));
  }, [groups, current]);

  const cells = (groups[page]?.episodes ?? []).map((episode) => ({
    id: episode,
    no: String(episode),
    name: `第 ${episode} 集`,
    state: watched.get(episode)?.text,
    // 換過手機或瀏覽器就沒有每一集的紀錄，前面的集數一樣當成看過
    seen: episode < current || watched.has(episode),
    on: episode === current,
  }));

  return (
    <>
      <div className='ui-row'>
        {groups.length > 1 && (
          <Sel
            label='集數'
            value={String(page)}
            options={groups.map(({ label }, index) => ({
              value: String(index),
              label,
            }))}
            onChange={(value) => setPage(Number(value))}
          />
        )}
        <span className='ui-sp' />
        <Btn
          kind='q'
          icon={ArrowDownUp}
          onClick={() => setDescending(!descending)}
        >
          {descending ? '最後一集在前' : '第 1 集在前'}
        </Btn>
      </div>
      <EpisodeCells
        key={page}
        cells={descending ? cells.reverse() : cells}
        list={false}
        onText={failed ? '連不上' : undefined}
        onPick={onPick}
      />
    </>
  );
});

/** 相近的短劇，沒有就整段不出現 */
export const Recommends = memo(function Recommends({
  items,
}: {
  items: SearchResult[];
}) {
  if (!items.length) return null;
  return (
    <Sec title='更多推薦'>
      <Rail>
        {items.map((item) => (
          <Poster
            key={`${item.source}-${item.id}`}
            name={item.title}
            src={item.poster}
            meta={
              item.episodes?.length > 0 && (
                <>
                  全 <span className='ui-num'>{item.episodes.length}</span> 集
                </>
              )
            }
            href={playHref({ ...item, type: undefined, isDuanju: true })}
          />
        ))}
      </Rail>
    </Sec>
  );
});

export function AboutSheet({
  open,
  onClose,
  title,
  detail,
  recommends,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  detail: SearchResult | null;
  recommends: SearchResult[];
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p>{detail?.desc || '這部短劇沒有簡介。'}</p>
      <Kv
        rows={[
          [
            '類型',
            [detail?.type_name, detail?.year].filter(Boolean).join('　'),
          ],
          [
            '集數',
            detail && (
              <>
                共 <span className='ui-num'>{detail.episodes.length}</span> 集
              </>
            ),
          ],
        ]}
      />
      <Recommends items={recommends} />
    </Sheet>
  );
}

export function MoreSheet({
  open,
  onClose,
  speed,
  onSpeed,
  onDownload,
  adBlock,
  onAdBlock,
  onClean,
  playerHref,
  onPlayer,
}: {
  open: boolean;
  onClose: () => void;
  speed: number;
  onSpeed: (speed: number) => void;
  onDownload: () => void;
  adBlock: boolean;
  onAdBlock: (on: boolean) => void;
  onClean: () => void;
  /** 一般播放頁 */
  playerHref: string;
  onPlayer: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title='更多'>
      <h3 className='ui-lt'>倍速</h3>
      <div
        className='ui-pa-g ui-pa-spd'
        role='group'
        aria-label='倍速'
        style={{ '--c': 6, '--s': 3 } as React.CSSProperties}
      >
        {SPEEDS.map((value) => (
          <button
            key={value}
            type='button'
            className={value === speed ? 'ui-num ui-on' : 'ui-num'}
            aria-pressed={value === speed}
            onClick={() => onSpeed(value)}
          >
            {value} 倍
          </button>
        ))}
      </div>
      <div className='ui-pa-t'>
        <List>
          <Li
            icon={Download}
            name='下載'
            sub='一次可以選很多集'
            onClick={onDownload}
          />
          <Sw
            name='去廣告'
            sub='畫面亂跳或播不出來時，關掉試試'
            checked={adBlock}
            onChange={onAdBlock}
          />
          <Li
            icon={Eye}
            name='只看畫面'
            sub='先藏起按鈕，點一下畫面就回來'
            onClick={onClean}
          />
          <Li
            icon={MonitorPlay}
            name='用一般播放頁看'
            sub='要彈幕、字幕、一起看時用'
            href={playerHref}
            onClick={onPlayer}
          />
        </List>
      </div>
    </Sheet>
  );
}

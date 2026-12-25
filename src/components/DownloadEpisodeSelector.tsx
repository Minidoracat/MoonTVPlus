'use client';

import { ArrowDownUp, Download, ListChecks } from 'lucide-react';
import { useState } from 'react';

import '@/styles/ui/play.css';

import { episodeLabel, groupEpisodes } from '@/lib/play-panel';

import { Btn, Li, List, Sel, Sheet, Sw } from '@/components/ui';

interface DownloadEpisodeSelectorProps {
  /** 是否显示弹窗 */
  isOpen: boolean;
  /** 关闭弹窗回调 */
  onClose: () => void;
  /** 总集数 */
  totalEpisodes: number;
  /** 剧集标题 */
  episodesTitles?: string[];
  /** 视频标题 */
  videoTitle: string;
  /** 当前集数索引（0开始） */
  currentEpisodeIndex: number;
  /** 下载回调 - 支持批量下载 */
  onDownload: (episodeIndexes: number[], offlineMode: boolean) => void;
  /** 是否启用离线下载功能 */
  enableOfflineDownload?: boolean;
  /** 是否有离线下载权限（管理员或站长） */
  hasOfflinePermission?: boolean;
}

const PER_PAGE = 50;

/** 標題除了集號還有別的字才值得寫出來；前面的「第 1 集」已經寫過了，不重複 */
const nameOf = (title = '') => {
  const name = title.replace(/^\s*第?\s*[\d.]+\s*[集话話]\s*/, '');
  return /[^\s\d.EP]/i.test(name) ? name.trim() : '';
};

/** 打開才掛上，所以每次都從正在看的那集選起 */
function Picker({
  onClose,
  totalEpisodes,
  episodesTitles = [],
  videoTitle,
  currentEpisodeIndex,
  onDownload,
  enableOfflineDownload = false,
  hasOfflinePermission = false,
}: Omit<DownloadEpisodeSelectorProps, 'isOpen'>) {
  const groups = groupEpisodes(episodesTitles, totalEpisodes, PER_PAGE);
  // 第幾集，從 1 開始
  const current = currentEpisodeIndex + 1;
  const [selected, setSelected] = useState([current]);
  const [page, setPage] = useState(() =>
    Math.max(
      0,
      groups.findIndex((group) => group.episodes.includes(current))
    )
  );
  const [descending, setDescending] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  const movie = totalEpisodes === 1;
  const all = selected.length === totalEpisodes;
  const long = totalEpisodes > PER_PAGE;
  const shown = [...(groups[page]?.episodes ?? [])];
  if (descending) shown.reverse();

  const cell = (episode: number) => {
    const title = episodesTitles[episode - 1];
    const no = episodeLabel(title, episode);
    const label = /^\d/.test(no) ? `第 ${no} 集` : no;
    const name = nameOf(title);
    const on = episode === current;
    return (
      <label key={episode} title={name || undefined}>
        <input
          className='ui-cb'
          type='checkbox'
          aria-label={[label, name, on && '正在看'].filter(Boolean).join('，')}
          checked={selected.includes(episode)}
          onChange={(event) =>
            setSelected(
              event.target.checked
                ? [...selected, episode]
                : selected.filter((item) => item !== episode)
            )
          }
        />
        {long ? (
          <b className='ui-num'>{no}</b>
        ) : (
          <>
            <b className='ui-num'>{label}</b>
            {name && name !== label && <small>{name}</small>}
          </>
        )}
        {on && !long && <em>正在看</em>}
      </label>
    );
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title='下載'
      sub={
        movie ? (
          videoTitle
        ) : (
          <>
            {videoTitle}，正在看第 <span className='ui-num'>{current}</span> 集
          </>
        )
      }
      foot={
        <Btn
          kind='p'
          wide
          icon={Download}
          disabled={!selected.length}
          onClick={() => {
            onDownload(
              selected.map((episode) => episode - 1).sort((a, b) => a - b),
              offlineMode
            );
            onClose();
          }}
        >
          {movie ? (
            '下載這部電影'
          ) : (
            <span aria-live='polite'>
              下載選好的 <span className='ui-num'>{selected.length}</span> 集
            </span>
          )}
        </Btn>
      }
    >
      {movie ? (
        <List>
          <Li
            plain
            right={<span />}
            name='畫質跟現在播的一樣'
            sub='想要別的畫質，先換來源'
          />
        </List>
      ) : (
        <>
          <div className='ui-row'>
            <b>要下載哪幾集</b>
            <span className='ui-sp' />
            <Btn
              kind='q'
              icon={ListChecks}
              onClick={() =>
                setSelected(
                  all
                    ? []
                    : Array.from({ length: totalEpisodes }, (_, i) => i + 1)
                )
              }
            >
              {all ? '全部取消' : '全選'}
            </Btn>
          </div>
          {groups.length > 1 && (
            <div className='ui-row'>
              <Sel
                label='集數'
                value={String(page)}
                options={groups.map(({ label }, index) => ({
                  value: String(index),
                  label,
                }))}
                onChange={(value) => setPage(Number(value))}
              />
              <span className='ui-sp' />
              <Btn
                kind='q'
                icon={ArrowDownUp}
                onClick={() => setDescending(!descending)}
              >
                {descending ? '最後一集在前' : '第 1 集在前'}
              </Btn>
            </div>
          )}
          <div
            className={long ? 'ui-pa-ck ui-n' : 'ui-pa-ck'}
            role='group'
            aria-label='要下載的集數'
          >
            {shown.map(cell)}
          </div>
        </>
      )}
      <div className='ui-pa-t'>
        <List>
          {enableOfflineDownload && hasOfflinePermission && (
            <Sw
              name='存到家裡的伺服器'
              sub='關掉網頁也會繼續下載。站長和管理員才看得到'
              checked={offlineMode}
              onChange={setOfflineMode}
            />
          )}
          <Li
            icon={Download}
            name='下載進度'
            sub='看正在下載和下載好的影片'
            href={offlineMode ? '/downloads?tab=server' : '/downloads'}
          />
        </List>
      </div>
    </Sheet>
  );
}

const DownloadEpisodeSelector = ({
  isOpen,
  ...rest
}: DownloadEpisodeSelectorProps) => (isOpen ? <Picker {...rest} /> : null);

export default DownloadEpisodeSelector;

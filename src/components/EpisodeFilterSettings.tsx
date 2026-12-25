'use client';

import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { loadTraditionalToSimplifiedConverter } from '@/lib/danmaku/traditional-to-simplified';
import {
  getEpisodeFilterConfig,
  saveEpisodeFilterConfig,
} from '@/lib/db.client';
import {
  isEpisodeHiddenByFilter,
  normalizeEpisodeFilterConfig,
} from '@/lib/episode-filter';
import type { EpisodeFilterConfig } from '@/lib/types';

import { Wait } from '@/components/EpisodeCells';
import HideRules from '@/components/HideRules';
import { Btn, Li, List, Note, Sheet, Sw, Tabs, toast } from '@/components/ui';

export interface EpisodeView {
  /** 清單看得到集名，格子只有數字 */
  mode: 'list' | 'grid';
  /** 集名改寫原本的檔名（網盤） */
  rawNames: boolean;
}

interface EpisodeFilterSettingsProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigUpdate?: (config: EpisodeFilterConfig) => void;
  view: EpisodeView;
  onView: (view: EpisodeView) => void;
  /** 這部片來源給的標題，用來先算給人看會藏起哪幾集 */
  titles: string[];
  /** 這部片找得到集名 */
  hasNames: boolean;
  /** 這部片是網盤來的，有原本的檔名可以看 */
  isNetdisk: boolean;
  /** 打開「修正集名」 */
  onCorrect: () => void;
}

interface Draft extends EpisodeView {
  config: EpisodeFilterConfig;
}

const WORDS = ['预告', '預告', '花絮', '彩蛋', '片花'];

export default function EpisodeFilterSettings({
  isOpen,
  onClose,
  onConfigUpdate,
  view,
  onView,
  titles,
  hasNames,
  isNetdisk,
  onCorrect,
}: EpisodeFilterSettingsProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [changed, setChanged] = useState(false);
  const [failed, setFailed] = useState(false);
  // 從提示按「儲存」時這個面板已經關了，不能把後來打開的面板關掉
  const open = useRef(isOpen);
  open.current = isOpen;

  const load = useCallback(async () => {
    setFailed(false);
    setChanged(false);
    try {
      // 還沒有規則時也要載轉換表，加第一個字詞就要算得出會藏起幾集
      await loadTraditionalToSimplifiedConverter();
      const config = await getEpisodeFilterConfig();
      setDraft({ ...view, config: normalizeEpisodeFilterConfig(config) });
    } catch {
      setFailed(true);
    }
  }, [view]);

  useEffect(() => {
    if (isOpen) load();
    else setDraft(null);
  }, [isOpen, load]);

  const edit = (patch: Partial<Draft>) => {
    setDraft((current) => current && { ...current, ...patch });
    setChanged(true);
  };

  const config = draft?.config;
  const enabled = config?.rules.filter((rule) => rule.enabled) ?? [];
  // 「只留下符合的」沒有規則時會全部藏起來，不能存
  const invalid = !!config?.reverseMode && enabled.length === 0;
  const hidden =
    config && enabled.length > 0
      ? titles.filter((title) => title && isEpisodeHiddenByFilter(title, config))
      : [];

  const save = async () => {
    if (!draft) return;
    try {
      await saveEpisodeFilterConfig(draft.config);
    } catch {
      toast('這台裝置存不下設定，請清出一點空間再試', { bad: true });
      return;
    }
    onConfigUpdate?.(draft.config);
    onView({ mode: draft.mode, rawNames: draft.rawNames });
    toast('已經儲存');
    if (open.current) onClose();
  };

  const close = () => {
    onClose();
    if (!changed) return;
    toast('剛剛改的還沒儲存', invalid ? {} : { act: '儲存', onAct: save });
  };

  // 例子優先用這部片真的有的字，按下去就看得到少了哪幾集
  const inTitles = WORDS.filter((word) =>
    titles.some((title) => title?.includes(word))
  );

  return (
    <Sheet
      open={isOpen}
      onClose={close}
      title='選集設定'
      sub='每部片都會套用，修正集名除外'
      foot={
        draft && (
          <Btn kind='p' wide disabled={invalid} onClick={save}>
            儲存
          </Btn>
        )
      }
    >
      {!draft && !failed && <Wait>正在讀你的設定…</Wait>}
      {failed && (
        <Note
          kind='bad'
          title='讀不到你的設定'
          acts={
            <Btn icon={RefreshCw} onClick={load}>
              再讀一次
            </Btn>
          }
        />
      )}
      {draft && config && (
        <>
          <h3 className='ui-lt'>排列</h3>
          <Tabs
            seg
            label='排列'
            value={draft.mode}
            items={[
              { value: 'list', label: '清單，看得到集名' },
              { value: 'grid', label: '格子，只有數字' },
            ]}
            onChange={(mode: EpisodeView['mode']) => edit({ mode })}
          />
          {draft.mode === 'list' && !hasNames && (
            <p className='ui-dim ui-pa-t'>
              這部片還沒有集名，會先用格子。可以在最下面「修正集名」找。
            </p>
          )}

          <h3 className='ui-lt'>不想看到的集數</h3>
          <HideRules
            rules={config.rules}
            examples={inTitles.length ? inTitles : ['預告', '花絮']}
            onChange={(rules) => edit({ config: { ...config, rules } })}
          >
            {enabled.length > 0 && (
              <p className='ui-dim' role='status'>
                {hidden.length === 0 ? (
                  '這部片沒有符合的集數。'
                ) : hidden.length === titles.length ? (
                  <span className='ui-bad-t'>
                    這部片會全部藏起來，請改一下規則。
                  </span>
                ) : (
                  <>
                    這部片會藏起{' '}
                    <span className='ui-num'>{hidden.length}</span> 集：
                    {hidden.slice(0, 3).join('、')}
                    {hidden.length > 3 && '…'}
                  </>
                )}
              </p>
            )}
            <List>
              <Sw
                name='反過來，只留下符合的'
                sub='例如只看集名有「正片」的，要先加入字詞'
                checked={!!config.reverseMode}
                onChange={(reverseMode) =>
                  edit({ config: { ...config, reverseMode } })
                }
              />
            </List>
          </HideRules>

          <h3 className='ui-lt'>集名</h3>
          <List>
            <Sw
              name='顯示原本的檔名'
              sub={
                isNetdisk ? '集名對不上時，看檔名最準' : '網盤的影片才有'
              }
              checked={draft.rawNames}
              onChange={(rawNames) => edit({ rawNames })}
            />
            <Li
              name='修正集名'
              sub='集名對不上，或只有數字時用'
              onClick={onCorrect}
            />
          </List>
        </>
      )}
    </Sheet>
  );
}

'use client';

import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  getDanmakuFilterConfig,
  saveDanmakuFilterConfig,
} from '@/lib/db.client';
import type { DanmakuFilterConfig, DanmakuFilterRule } from '@/lib/types';

import { Wait } from '@/components/EpisodeCells';
import HideRules from '@/components/HideRules';
import { Btn, Note, Sheet, toast } from '@/components/ui';

interface DanmakuFilterSettingsProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigUpdate?: (config: DanmakuFilterConfig) => void;
}

const EXAMPLES = ['廣告', '打卡', '劇透'];

export default function DanmakuFilterSettings({
  isOpen,
  onClose,
  onConfigUpdate,
}: DanmakuFilterSettingsProps) {
  /** null 還在讀，'failed' 讀不到（這時不能存，會把原本的規則蓋掉） */
  const [rules, setRules] = useState<DanmakuFilterRule[] | null | 'failed'>(
    null
  );
  const [changed, setChanged] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setRules(null);
    setChanged(false);
    const config = await getDanmakuFilterConfig().catch(() => null);
    // 存在帳號裡時，沒設定過也會拿到空的規則；拿到 null 就是沒讀到
    const storage =
      (window as Window & { RUNTIME_CONFIG?: { STORAGE_TYPE?: string } })
        .RUNTIME_CONFIG?.STORAGE_TYPE || 'localstorage';
    setRules(config?.rules ?? (storage === 'localstorage' ? [] : 'failed'));
  }, []);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);

  const save = async () => {
    if (!Array.isArray(rules)) return;
    setSaving(true);
    // 寫不進帳號時 db.client 只發通知、不丟錯，所以自己聽
    let failed = false;
    const onError = () => {
      failed = true;
    };
    window.addEventListener('globalError', onError);
    try {
      await saveDanmakuFilterConfig({ rules });
      onConfigUpdate?.({ rules });
    } catch {
      failed = true;
    } finally {
      window.removeEventListener('globalError', onError);
      setSaving(false);
    }
    if (failed) {
      toast('沒有存進帳號，請再按一次「儲存」', { bad: true });
      return;
    }
    toast('已經儲存');
    onClose();
  };

  const close = () => {
    onClose();
    if (changed) toast('剛剛改的還沒儲存', { act: '儲存', onAct: save });
  };

  return (
    <Sheet
      open={isOpen}
      onClose={close}
      title='不想看到的字'
      sub='符合的彈幕不會出現在畫面上'
      foot={
        Array.isArray(rules) && (
          <Btn kind='p' wide busy={saving} onClick={save}>
            儲存
          </Btn>
        )
      }
    >
      {rules === null && <Wait>正在讀你存的規則…</Wait>}
      {rules === 'failed' && (
        <Note
          kind='bad'
          title='讀不到你存的規則'
          acts={
            <Btn icon={RefreshCw} onClick={load}>
              再讀一次
            </Btn>
          }
        >
          可能是網路斷了。先不要改，不然會蓋掉原本的規則。
        </Note>
      )}
      {Array.isArray(rules) && (
        <HideRules
          rules={rules}
          examples={EXAMPLES}
          onChange={(next) => {
            setRules(next);
            setChanged(true);
          }}
        />
      )}
    </Sheet>
  );
}

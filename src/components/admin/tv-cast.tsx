'use client';

import type { AdminConfig } from '@/lib/admin.types';

import { List, SaveBar, toast } from '@/components/ui';

import { AdminHead } from './frame';
import { bind, saveConfig, useDraft, useTask } from './kit';

/** 誰可以把影片投到電視的 MoonTV App */
export function TVCastPage({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) {
  const { draft, set, changes, reset, settle } = useDraft({
    Enabled: config?.TVCastConfig?.Enabled ?? true,
    DenyUsers: config?.TVCastConfig?.DenyUsers ?? '',
  });
  const { busy, run } = useTask();
  const f = bind(draft, set);
  const save = () =>
    run('save', '沒有儲存成功', async () => {
      await saveConfig({ TVCastConfig: draft });
      settle();
      toast('已經儲存');
      await refreshConfig();
    });
  return (
    <>
      <AdminHead sub='在播放頁按「投到電視」，Fire TV 上的 MoonTV App 就會接著播' />
      <div className='ui-aa-solo'>
        <List>
          {f.sw(
            'Enabled',
            '開放投到電視',
            '關掉後不能再投新的片；電視上正在播的那部不一定會馬上停'
          )}
        </List>
        <div className='ui-aa-gap'>
          {f.area('DenyUsers', '不能投的帳號', {
            rows: 3,
            hint: '一行一個帳號。留空就是每個人都能投',
          })}
        </div>
        <SaveBar
          changes={changes}
          busy={busy === 'save'}
          onSave={() => void save()}
          onReset={reset}
        />
      </div>
    </>
  );
}

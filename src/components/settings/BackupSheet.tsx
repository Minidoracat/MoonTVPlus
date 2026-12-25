import { Cloud } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';

import { pullSettings, pushSettings } from '@/lib/local-settings-cloud.client';

import { Btn, confirmBox, Li, List, Sheet, toast } from '@/components/ui';

const two = (value: number) => String(value).padStart(2, '0');

/** 12/01 21:30；不是今年的才寫年份 */
const timeText = (time: number) => {
  const date = new Date(time);
  const year = date.getFullYear();
  const day = `${two(date.getMonth() + 1)}/${two(date.getDate())}`;
  const clock = `${two(date.getHours())}:${two(date.getMinutes())}`;
  return `${
    year === new Date().getFullYear() ? '' : `${year}/`
  }${day} ${clock}`;
};

export default function BackupSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  // 數字是存的時間，null 是還沒有備份
  const [saved, setSaved] = useState<number | null | 'loading' | 'fail'>(
    'loading'
  );
  /** 按了之後的結果 */
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState<'put' | 'get'>();

  const load = useCallback(async () => {
    setSaved('loading');
    setResult('');
    try {
      const response = await fetch('/api/local-settings-sync', {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(String(response.status));
      const { payload, updatedAt } = await response.json();
      setSaved(payload ? updatedAt : null);
    } catch {
      setSaved('fail');
    }
  }, []);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const put = async () => {
    const yes =
      saved === null ||
      (await confirmBox({
        title: '用這台的設定蓋掉舊備份？',
        text: '帳號裡只留一份，舊的那份會不見。',
        yes: '蓋掉舊備份',
        danger: true,
      }));
    if (!yes) return;
    setBusy('put');
    const answer = await pushSettings();
    if (answer === 'done') await load();
    setBusy(undefined);
    setResult(
      {
        done: '備份好了',
        same: '這台的設定和備份一樣，不用再存一次',
        fail: '沒有備份成功，請再按一次「備份這台」',
      }[answer]
    );
  };

  const get = async () => {
    const yes = await confirmBox({
      title: '用備份蓋掉這台的設定？',
      text: '這台現在的設定會不見。收藏和紀錄不會動。',
      yes: '用備份蓋掉',
      danger: true,
    });
    if (!yes) return;
    setBusy('get');
    const answer = await pullSettings();
    setBusy(undefined);
    if (answer === 'done') {
      toast('換成備份的設定了');
      onClose();
    } else if (answer === 'empty') setSaved(null);
    else setResult('沒有拿到備份，這台的設定沒有動。請再按一次');
  };

  let text: ReactNode = '正在看什麼時候存的';
  if (saved === null) text = '還沒有備份過';
  else if (saved === 'fail') text = '讀不到，網路可能斷了';
  else if (saved !== 'loading') {
    text = (
      <>
        <span className='ui-num'>{timeText(saved)}</span> 存的
      </>
    );
  }
  const waiting = saved === 'loading' || saved === 'fail';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='備份設定'
      foot={
        <>
          <Btn
            busy={busy === 'get'}
            disabled={waiting || saved === null || Boolean(busy)}
            onClick={get}
          >
            用備份蓋掉這台
          </Btn>
          <Btn
            kind='p'
            busy={busy === 'put'}
            disabled={waiting || Boolean(busy)}
            onClick={put}
          >
            備份這台
          </Btn>
        </>
      }
    >
      <p className='ui-dim'>
        要帶到別台：在這台按「備份這台」，再到別台按「用備份蓋掉這台」。字的大小、配色、深淺色、介面語言和「各地的片名一起找」不在備份裡，換一台要再選一次。收藏和紀錄本來就跟著帳號，也不在這裡面。
      </p>
      <div className='ui-sa-gap'>
        <List>
          <Li
            plain
            icon={Cloud}
            name='帳號裡的備份'
            sub={
              <span role='status'>
                {text}
                {result && (
                  <>
                    <br />
                    {result}
                  </>
                )}
              </span>
            }
            right={
              saved === 'fail' ? (
                <Btn sm onClick={load}>
                  再試一次
                </Btn>
              ) : undefined
            }
          />
        </List>
      </div>
    </Sheet>
  );
}

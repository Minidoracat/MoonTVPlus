import { useEffect, useState } from 'react';

import { clearAllDanmakuCache, getDanmakuCacheStats } from '@/lib/danmaku/api';

import {
  Btn,
  Chip,
  confirmBox,
  Fold,
  Li,
  List,
  Range,
  Sw,
  toast,
} from '@/components/ui';

import { useSetting, useSwitch } from './settings';

const sizeText = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const MAX = 10000;

function CacheRow() {
  const [bytes, setBytes] = useState<number | 'loading' | 'fail'>('loading');
  const [busy, setBusy] = useState(false);

  const load = () => {
    setBytes('loading');
    getDanmakuCacheStats().then(
      ({ totalSize }) => setBytes(totalSize),
      () => setBytes('fail')
    );
  };
  useEffect(load, []);

  const clear = async () => {
    const size = sizeText(Number(bytes));
    const yes = await confirmBox({
      title: '清除彈幕暫存？',
      text: `會空出 ${size}。下次看片時會重新下載彈幕。`,
      yes: '清除彈幕暫存',
      danger: true,
    });
    if (!yes) return;
    setBusy(true);
    try {
      await clearAllDanmakuCache();
      setBytes(0);
      toast(`清掉了，空出 ${size}`);
    } catch {
      toast('沒有清掉，請再按一次', { bad: true });
    }
    setBusy(false);
  };

  let sub: React.ReactNode = '正在算占了多少';
  if (bytes === 'fail') sub = '算不出占了多少';
  else if (bytes === 0) sub = '現在沒有暫存';
  else if (bytes !== 'loading') {
    sub = (
      <>
        占了 <span className='ui-num'>{sizeText(bytes)}</span>
        ，清掉後會重新下載
      </>
    );
  }
  return (
    <Li
      plain
      name='彈幕暫存'
      sub={<span role='status'>{sub}</span>}
      right={
        bytes === 'fail' ? (
          <Btn sm onClick={load}>
            再算一次
          </Btn>
        ) : (
          <Btn
            sm
            kind='dt'
            busy={busy}
            disabled={!bytes || bytes === 'loading'}
            aria-label='清除彈幕暫存'
            onClick={clear}
          >
            清除
          </Btn>
        )
      }
    />
  );
}

export default function DanmakuSettings() {
  const [stored, write] = useSetting('danmakuMaxCount');
  const limit = Number(stored);
  return (
    <>
      <List>
        <Sw
          name='自動載入彈幕'
          sub='關掉後，要在播放頁自己選彈幕'
          {...useSwitch('disableAutoLoadDanmaku', true)}
        />
        <div className='ui-sa-rc'>
          <Range
            label='最多顯示幾則'
            // 0 是不限，畫在最右邊
            value={limit || MAX}
            min={100}
            max={MAX}
            step={100}
            show={limit ? `${limit} 則` : '不限'}
            hint='太多則會讓舊手機變慢。'
            onChange={(value) => write(String(value))}
          />
          <div className='ui-row'>
            {['3000', '5000', '10000', '0'].map((value) => (
              <Chip
                key={value}
                on={stored === value}
                onClick={() => write(value)}
              >
                {value === '0' ? (
                  '不限'
                ) : (
                  <span className='ui-num'>{value}</span>
                )}
              </Chip>
            ))}
          </div>
        </div>
      </List>
      <Fold title='進階' sub='下一集、進度條、暫存'>
        <List>
          <Sw
            name='先載入下一集的彈幕'
            sub='這集看到九成時開始載入'
            {...useSwitch('nextEpisodeDanmakuPreload')}
          />
          <Sw
            name='進度條上標出彈幕多的地方'
            sub='一眼看出哪段最熱鬧'
            {...useSwitch('danmaku_heatmap_disabled', true)}
          />
          <Sw
            name='繁體彈幕轉成簡體'
            sub='載入彈幕時一起轉換'
            {...useSwitch('danmakuTraditionalToSimplified')}
          />
          <CacheRow />
        </List>
      </Fold>
    </>
  );
}

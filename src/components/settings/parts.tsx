import type { ReactNode } from 'react';

import { Tabs } from '@/components/ui';

import { type SettingKey, useSetting } from './settings';

/** 幾個裡面選一個的一列：上面寫名稱，下面並排按鈕 */
export function Pick({
  name,
  sub,
  setting,
  options,
}: {
  name: string;
  sub?: ReactNode;
  setting: SettingKey;
  options: { value: string; label: string }[];
}) {
  const [value, write] = useSetting(setting);
  return (
    <div className='ui-li ui-sa-pk'>
      <span className='ui-li-t'>
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
      <Tabs seg label={name} items={options} value={value} onChange={write} />
    </div>
  );
}

/** 讀取中的幾列 */
export function LoadingRows({ count }: { count: number }) {
  return (
    <div role='status' aria-label='載入中' className='ui-list'>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className='ui-li ui-sk'>
          <span className='ui-li-t ui-tx'>
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}

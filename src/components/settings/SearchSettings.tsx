import { settingsBackupMode } from '@/lib/local-settings-cloud.client';

import { Fold, List, Sw } from '@/components/ui';

import { useSwitch } from './settings';

export default function SearchSettings() {
  return (
    <>
      <List>
        <Sw
          name='打繁體也找得到簡體片名'
          sub='搜尋時先轉成簡體。介面選繁體中文時會自動打開'
          {...useSwitch('searchTraditionalToSimplified')}
        />
        <Sw
          name='各地的片名一起找'
          sub={`同一部片在台灣、香港和中國名字不同，打其中一個就找得到${
            settingsBackupMode() === 'auto' ? '。這一項只改這台裝置' : ''
          }`}
          {...useSwitch('crossRegionTitleSearch')}
        />
        <Sw
          name='只顯示片名對得上的'
          sub='關掉後，沾到邊的結果也會出現'
          {...useSwitch('exactSearch')}
        />
      </List>
      <Fold title='進階' sub='結果怎麼排、怎麼出現'>
        <List>
          <Sw
            name='同一部片合成一張卡'
            sub='片名和年份一樣就收在一起，點進去再選來源'
            {...useSwitch('defaultAggregateSearch')}
          />
          <Sw
            name='找到就先顯示'
            sub='關掉後，要等所有來源都找完才一次出現'
            {...useSwitch('fluidSearch')}
          />
        </List>
      </Fold>
    </>
  );
}

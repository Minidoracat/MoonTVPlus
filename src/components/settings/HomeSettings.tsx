import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { Btn, confirmBox, List, Sw, toast } from '@/components/ui';

import { Pick } from './parts';
import {
  HOME_MODULES,
  moveHomeModule,
  parseHomeModules,
  resetHome,
  useSetting,
  useSwitch,
} from './settings';

export default function HomeSettings() {
  const [stored, write] = useSetting('homeModules');
  const [moved, setMoved] = useState('');
  const modules = parseHomeModules(stored).map((module) => ({
    module,
    label:
      HOME_MODULES.find(({ id }) => id === module.id)?.label ?? module.name,
  }));
  const save = (next: (typeof modules)[number]['module'][]) =>
    write(JSON.stringify(next));
  const current = modules.map(({ module }) => module);

  const move = (index: number, step: -1 | 1) => {
    const to = index + step;
    if (to < 0 || to >= modules.length) return;
    save(moveHomeModule(current, index, step));
    setMoved(`${modules[index].label}移到第 ${to + 1} 個`);
  };

  const reset = async () => {
    const yes = await confirmBox({
      title: '首頁恢復預設？',
      text: '區塊會全部打開，順序、圖片大小和預告片也會變回一開始的樣子。其他設定不會動。',
      yes: '首頁恢復預設',
      danger: true,
    });
    if (!yes) return;
    resetHome();
    toast('首頁恢復預設了');
  };

  return (
    <>
      <List title='固定在最上面'>
        <Sw
          name='接著看'
          sub='看到一半的片，按一下就接著播'
          {...useSwitch('homeContinueWatchingEnabled')}
        />
        <Sw
          name='今天推薦'
          sub='大張圖片的推薦片單'
          {...useSwitch('homeBannerEnabled')}
        />
      </List>
      <List title='下面依序是'>
        {modules.map(({ module, label }, index) => (
          <div key={module.id} className='ui-li ui-sa-md'>
            <span className='ui-li-t'>
              <b>{label}</b>
            </span>
            <span className='ui-sa-mv'>
              {/* 到頂到底不用 disabled：連按時焦點才不會掉 */}
              <Btn
                kind='q'
                sm
                icon={ChevronUp}
                className='ui-sa-up'
                aria-label={`把${label}往上移`}
                aria-disabled={index === 0}
                onClick={() => move(index, -1)}
              />
              <Btn
                kind='q'
                sm
                icon={ChevronDown}
                className='ui-sa-dn'
                aria-label={`把${label}往下移`}
                aria-disabled={index === modules.length - 1}
                onClick={() => move(index, 1)}
              />
            </span>
            <label className='ui-sw'>
              <em aria-hidden>{module.enabled ? '開' : '關'}</em>
              <input
                type='checkbox'
                role='switch'
                aria-label={`顯示${label}`}
                checked={module.enabled}
                onChange={(event) =>
                  save(
                    current.map((item) =>
                      item.id === module.id
                        ? { ...item, enabled: event.target.checked }
                        : item
                    )
                  )
                }
              />
              <i />
            </label>
          </div>
        ))}
      </List>
      <span role='status' className='ui-vh'>
        {moved}
      </span>
      <List>
        <Pick
          name='「今天推薦」的圖片大小'
          setting='homeBannerHeightScale'
          options={[
            { value: '1', label: '標準' },
            { value: '1.5', label: '大一點' },
            { value: '2', label: '最大' },
          ]}
        />
        <Sw
          name='「今天推薦」自動播預告片'
          sub='會多用網路，預設關著'
          {...useSwitch('enableTrailers')}
        />
      </List>
      <div>
        <Btn sm icon={RotateCcw} onClick={reset}>
          首頁恢復預設
        </Btn>
      </div>
    </>
  );
}

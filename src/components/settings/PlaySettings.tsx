import { Fold, List, Range, Sw } from '@/components/ui';

import { Pick } from './parts';
import { useSetting, useSwitch } from './settings';

export default function PlaySettings() {
  const autoPick = useSwitch('enableOptimization');
  const [stored, write] = useSetting('speedTestTimeout');
  const timeout = Number(stored) || 6000;
  return (
    <>
      <List>
        <Sw
          name='自動挑最順的來源'
          sub='打開影片時先測試幾個來源。影片常跳到奇怪的畫面，就把它關掉'
          {...autoPick}
        />
        {autoPick.checked && (
          <Pick
            name='挑來源時最在意'
            setting='preferMode'
            options={[
              { value: 'balanced', label: '都看一點' },
              { value: 'resolution', label: '畫質好' },
              { value: 'speed', label: '不卡頓' },
            ]}
          />
        )}
        <Pick
          name='先存多少影片'
          sub='也叫緩衝。存越多越不卡，也越花流量，大多數人用「中」就好'
          setting='bufferStrategy'
          options={[
            { value: 'low', label: '少' },
            { value: 'medium', label: '中' },
            { value: 'high', label: '多' },
            { value: 'ultra', label: '最多' },
          ]}
        />
        <Sw
          name='先準備好下一集'
          sub='這集看到九成時，先載入下一集'
          {...useSwitch('nextEpisodePreCache')}
        />
        <Sw
          name='短劇用直式畫面看'
          sub='關掉後，短劇改用一般的橫式播放頁'
          {...useSwitch('disableDuanjuVertical', true)}
        />
        <Sw
          name='選集顯示每集的標題'
          sub='關掉後，只顯示數字格子'
          {...useSwitch('disableEpisodeTitleFetch', true)}
        />
      </List>
      <Fold
        title='進階'
        sub={autoPick.checked ? '測試方式、預覽圖、直播' : '預覽圖、直播'}
      >
        <List>
          {autoPick.checked && (
            <>
              <Pick
                name='要測試哪些來源'
                sub='全部測試挑得更準，但要等比較久'
                setting='preferStrategy'
                options={[
                  { value: 'fast', label: '排前面的' },
                  { value: 'full', label: '全部' },
                ]}
              />
              <Range
                label='換來源時，每個最多測幾秒'
                value={timeout}
                min={4000}
                max={30000}
                step={1000}
                show={`${timeout / 1000} 秒`}
                hint='可以選 4 到 30 秒。只影響播放頁的「換來源」。'
                onChange={(value) => write(String(value))}
              />
            </>
          )}
          <Sw
            name='拖進度條時顯示預覽圖'
            sub='要多讀很多影片，很花流量。下次打開影片才會生效'
            {...useSwitch('disablePlaybackThumbnail', true)}
          />
          <Sw
            name='打開直播時自動測試速度'
            sub='測試目前這一組的每條線路'
            {...useSwitch('liveAutoSpeedTest')}
          />
          <Sw
            name='記住看過的直播頻道'
            sub='會和看過的影片放在一起'
            {...useSwitch('saveLivePlayRecords')}
          />
        </List>
      </Fold>
    </>
  );
}

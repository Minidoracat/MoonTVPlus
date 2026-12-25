'use client';

import { ChevronRight, Download, SlidersHorizontal, Timer } from 'lucide-react';
import { useState } from 'react';

import type { Song } from '@/lib/music/types';

import { Btn, Li, List, Note, Opts, Sel, Sheet, Sw } from '@/components/ui';

import { Volume } from './controls';
import { minutesText } from './logic';
import { type MusicControl, QUALITIES } from './useMusicEngine';
import { EQ_PRESETS } from './useSound';

/** 目前開著什麼，寫在「音效」那一列的右邊 */
const soundLabel = ({ sound }: MusicControl) => {
  if (sound.eq) {
    const preset = EQ_PRESETS.find(({ value }) => value === sound.preset);
    return preset?.label ?? '自己調的';
  }
  const others =
    sound.loud || sound.reverb || sound.surround || sound.pitch !== 1;
  return others ? '開' : '關';
};

export function MorePanel({
  music,
  song,
  effects,
}: {
  music: MusicControl;
  song: Song;
  /** 直接連音源的站台不能動聲音，音效和音譜圖都不放 */
  effects: boolean;
}) {
  const value = (text: string) => (
    <>
      <span className='ui-val'>{text}</span>
      <ChevronRight className='ui-ic ui-chev' aria-hidden />
    </>
  );
  return (
    <Sheet
      open
      onClose={music.closePanel}
      title='更多'
      sub={[song.name, song.artist].join('　')}
    >
      <List>
        <Li
          icon={Timer}
          name='定時關閉'
          sub='時間到自動停止播放'
          right={value(music.sleepLeft ? minutesText(music.sleepLeft) : '關')}
          onClick={() => music.openPanel('sleep')}
        />
        {effects && (
          <Li
            icon={SlidersHorizontal}
            name='音效'
            sub='均衡器、環境音、音調'
            right={value(soundLabel(music))}
            onClick={() => music.openPanel('sound')}
          />
        )}
        <Li
          icon={Download}
          className='ui-mu-mo'
          name='下載這首歌'
          right={false}
          onClick={() => {
            music.closePanel();
            music.download();
          }}
        />
      </List>
      {effects && (
        <List className='ui-mu-gap'>
          <Sw
            name='音譜圖'
            sub='進度條上面跟著音樂跳動的線條'
            checked={music.spectrum}
            onChange={music.setSpectrum}
          />
        </List>
      )}
      <div className='ui-mu-mo ui-mu-gap'>
        <Volume music={music} />
      </div>
    </Sheet>
  );
}

export function QualityPanel({ music }: { music: MusicControl }) {
  return (
    <Sheet
      open
      onClose={music.closePanel}
      title='音質'
      sub='換了之後從同一個地方接著播'
    >
      <Opts
        label='音質'
        value={music.settings.quality}
        options={QUALITIES}
        onChange={(quality) => {
          music.closePanel();
          music.changeQuality(quality);
        }}
      />
    </Sheet>
  );
}

const numbers = (count: number) =>
  Array.from({ length: count }, (_, value) => ({
    value: String(value),
    label: String(value),
  }));
const HOURS = numbers(13);
const MINUTES = numbers(60);

export function SleepPanel({ music }: { music: MusicControl }) {
  const [hours, setHours] = useState('1');
  const [minutes, setMinutes] = useState('0');
  const total = Number(hours) * 60 + Number(minutes);
  const start = (after: number) => {
    music.closePanel();
    music.startSleep(after);
  };
  return (
    <Sheet open onClose={music.closePanel} title='定時關閉'>
      {music.sleepLeft > 0 && (
        <Note
          title={
            <>
              還有{' '}
              <span className='ui-num'>{minutesText(music.sleepLeft)}</span>
              會停
            </>
          }
          acts={
            <Btn sm onClick={music.cancelSleep}>
              取消定時
            </Btn>
          }
        />
      )}
      <div className='ui-tiles ui-mu-gap'>
        {[15, 30, 45, 60, 90, 120].map((after) => (
          <button
            key={after}
            type='button'
            className='ui-tile'
            onClick={() => start(after)}
          >
            <span>
              <b className='ui-num'>{after}</b> 分鐘
            </span>
          </button>
        ))}
      </div>
      <h3 className='ui-lt'>自己設定時間</h3>
      <div className='ui-mu-tm'>
        <Sel label='小時' value={hours} options={HOURS} onChange={setHours} />
        <Sel
          label='分鐘'
          value={minutes}
          options={MINUTES}
          onChange={setMinutes}
        />
        <Btn kind='p' disabled={!total} onClick={() => start(total)}>
          {total ? `${minutesText(total)}後停止` : '先選時間'}
        </Btn>
      </div>
    </Sheet>
  );
}

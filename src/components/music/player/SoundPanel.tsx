'use client';

import { RotateCcw } from 'lucide-react';

import { Btn, Chip, Fold, Range, Sheet, Sw, toast } from '@/components/ui';

import type { MusicControl } from './useMusicEngine';
import { BANDS, EQ_CUSTOM, EQ_PRESETS, ROOMS } from './useSound';

const pitchText = (pitch: number) =>
  pitch === 1 ? '原本的音調' : `${Math.round(pitch * 100)}%`;

export function SoundPanel({ music }: { music: MusicControl }) {
  const { sound, change } = music;

  const pickRoom = (value: string) => {
    const room = ROOMS.find((item) => item.value === value);
    if (!room) return;
    change({
      reverb: true,
      room: value,
      main: Math.round(room.main * 100),
      mix: Math.min(100, Math.round(room.send * 30)),
    });
  };

  return (
    <Sheet
      open
      wide
      onClose={music.closePanel}
      title='音效'
      foot={
        <Btn
          icon={RotateCcw}
          onClick={() => {
            music.reset();
            toast('音效都還原了');
          }}
        >
          全部還原
        </Btn>
      }
    >
      <div className='ui-mu-fx'>
        <div>
          <div className='ui-list'>
            <Sw
              name='均衡器'
              sub='調整低音和高音'
              checked={sound.eq}
              onChange={(eq) => change({ eq })}
            />
          </div>
          <div className='ui-row' role='group' aria-label='均衡器'>
            {EQ_PRESETS.map(({ value, label, gains }) => (
              <Chip
                key={value}
                on={sound.eq ? sound.preset === value : value === 'Flat'}
                onClick={() =>
                  change({ eq: value !== 'Flat', preset: value, gains })
                }
              >
                {label}
              </Chip>
            ))}
          </div>
          <Fold
            title='自己調每一段'
            sub={
              <>
                從低音到高音，共 <span className='ui-num'>10</span> 段
              </>
            }
          >
            {BANDS.map((frequency, index) => {
              const gain = sound.gains[index];
              const name =
                frequency < 1000 ? frequency : `${frequency / 1000}K`;
              return (
                <Range
                  key={frequency}
                  label={`${name} Hz`}
                  show={`${gain > 0 ? '+' : ''}${gain}`}
                  min={-12}
                  max={12}
                  step={0.5}
                  value={gain}
                  onChange={(next) =>
                    // 拉了就是要用，不用再回頭開均衡器
                    change({
                      eq: true,
                      preset: EQ_CUSTOM,
                      gains: sound.gains.map((old, at) =>
                        at === index ? next : old
                      ),
                    })
                  }
                />
              );
            })}
          </Fold>
          <div className='ui-list'>
            <Sw
              name='加強人聲和細節'
              sub='小聲聽也聽得清楚'
              checked={sound.loud}
              onChange={(loud) => change({ loud })}
            />
          </div>
          <div className='ui-list'>
            <Range
              label='音調'
              show={pitchText(sound.pitch)}
              hint='往左變低變慢，往右變高變快'
              min={0.5}
              max={1.5}
              step={0.01}
              value={sound.pitch}
              onChange={(pitch) => change({ pitch })}
            />
          </div>
          {sound.pitch !== 1 && (
            <Btn kind='q' icon={RotateCcw} onClick={() => change({ pitch: 1 })}>
              調回原本的音調
            </Btn>
          )}
        </div>
        <div>
          <div className='ui-list'>
            <Sw
              name='環境音'
              sub='像在不同的地方聽'
              checked={sound.reverb}
              onChange={(on) => {
                if (!on) change({ reverb: false });
                else if (sound.room === 'none') pickRoom('cinema');
                else change({ reverb: true });
              }}
            />
          </div>
          <div className='ui-row' role='group' aria-label='環境音'>
            {ROOMS.map(({ value, label }) => (
              <Chip
                key={value}
                on={sound.reverb && sound.room === value}
                onClick={() => pickRoom(value)}
              >
                {label}
              </Chip>
            ))}
          </div>
          {sound.reverb && (
            <div className='ui-list'>
              <Range
                label='原始音量'
                show={`${sound.main}%`}
                min={0}
                max={150}
                value={sound.main}
                onChange={(main) => change({ main })}
              />
              <Range
                label='環境音大小'
                show={`${sound.mix}%`}
                min={0}
                max={100}
                value={sound.mix}
                onChange={(mix) => change({ mix })}
              />
            </div>
          )}
          <div className='ui-list'>
            <Sw
              name='立體環繞'
              sub='聲音繞著你轉，要戴耳機'
              checked={sound.surround}
              onChange={(surround) => change({ surround })}
            />
            {sound.surround && (
              <>
                <Range
                  label='轉的速度'
                  show={`${sound.speed} 秒轉一圈`}
                  min={5}
                  max={60}
                  value={sound.speed}
                  onChange={(speed) => change({ speed })}
                />
                <Range
                  label='距離'
                  show={String(sound.distance)}
                  min={1}
                  max={10}
                  value={sound.distance}
                  onChange={(distance) => change({ distance })}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

'use client';

import {
  type DragEndEvent,
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from '@dnd-kit/modifiers';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import clsx from 'clsx';
import {
  CloudOff,
  GripVertical,
  ListMusic,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef } from 'react';

import { sourceName } from '@/lib/music/browse';
import { songKey } from '@/lib/music/now-playing';
import type { Song } from '@/lib/music/types';

import { Btn, Empty, Sheet, Tabs } from '@/components/ui';

import { MODES } from './controls';
import type { MusicControl } from './useMusicEngine';
import { Cover } from '../Sleeve';

function Row({
  music,
  song,
  index,
}: {
  music: MusicControl;
  song: Song;
  index: number;
}) {
  const on = index === music.index;
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: String(songKey(song)) });
  return (
    <div
      ref={setNodeRef}
      className={clsx(
        'ui-mu-r ui-mu-q',
        on && 'ui-on',
        isDragging && 'ui-mu-drag'
      )}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        {...attributes}
        {...listeners}
        ref={setActivatorNodeRef}
        type='button'
        className='ui-mu-gr'
        aria-roledescription='可以拖曳'
        aria-label={`拖曳調整${song.name}的順序`}
      >
        <GripVertical className='ui-ic' aria-hidden />
      </button>
      <button
        type='button'
        className='ui-mu-a'
        aria-current={on || undefined}
        onClick={() => music.playAt(index)}
      >
        <Cover src={song.pic} />
        <span className='ui-mu-t'>
          <b>{song.name}</b>
          <small>
            {[
              song.artist,
              sourceName(song.platform),
              on && (music.playing ? '播放中' : '暫停中'),
            ]
              .filter(Boolean)
              .join('　')}
          </small>
        </span>
      </button>
      <Btn
        kind='q'
        aria-label={`移除${song.name}`}
        onClick={() => music.remove(song)}
      >
        移除
      </Btn>
    </div>
  );
}

const nameOf = (songs: Song[], id: string | number) =>
  songs.find((song) => songKey(song) === id)?.name;

/** 播放清單：最上面選怎麼循環，拖左邊的握把換順序 */
export function MusicQueue({ music }: { music: MusicControl }) {
  const { queue } = music;
  const list = useRef<HTMLDivElement>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // 清單很長時，打開就看到正在播的那首
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'center' });
  }, []);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = queue.map(songKey);
    music.move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  };

  let body = (
    <Empty
      icon={ListMusic}
      title='播放清單是空的'
      acts={
        <Btn kind='p' href='/music/rankings' onClick={music.closePanel}>
          去排行榜找歌
        </Btn>
      }
    >
      按一首歌開始聽，它就會自動排進來。
    </Empty>
  );
  if (queue.length) {
    body = (
      <>
        <Tabs
          seg
          label='循環方式'
          value={music.settings.playMode}
          items={MODES}
          onChange={(playMode) => music.changeSettings({ playMode })}
        />
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={handleDragEnd}
          accessibility={{
            screenReaderInstructions: {
              draggable:
                '按空白鍵拿起這首歌，用上下鍵移動，再按空白鍵放下；按 Esc 取消。',
            },
            announcements: {
              onDragStart: ({ active }) => `拿起${nameOf(queue, active.id)}`,
              onDragOver: ({ over }) =>
                over ? `移到${nameOf(queue, over.id)}的位置` : undefined,
              onDragEnd: ({ active }) => `放下${nameOf(queue, active.id)}`,
              onDragCancel: ({ active }) =>
                `${nameOf(queue, active.id)}放回原位`,
            },
          }}
        >
          <SortableContext
            items={queue.map((song) => String(songKey(song)))}
            strategy={verticalListSortingStrategy}
          >
            <div ref={list} className='ui-list ui-mu-gap'>
              {queue.map((song, index) => (
                <Row
                  key={songKey(song)}
                  music={music}
                  song={song}
                  index={index}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </>
    );
  } else if (music.lost) {
    body = (
      <Empty
        icon={CloudOff}
        title='播放清單暫時讀不到'
        acts={
          <Btn kind='p' icon={RefreshCw} onClick={music.retryQueue}>
            再試一次
          </Btn>
        }
      >
        歌都還在，過一會兒再試。
      </Empty>
    );
  }

  return (
    <Sheet
      open
      onClose={music.closePanel}
      title='播放清單'
      sub={
        queue.length > 0 && (
          <>
            <span className='ui-num'>{queue.length}</span>{' '}
            首，按住左邊拖曳可以換順序
          </>
        )
      }
      foot={
        queue.length > 0 && (
          <Btn kind='dt' icon={Trash2} onClick={() => void music.clear()}>
            清空播放清單
          </Btn>
        )
      }
    >
      {body}
    </Sheet>
  );
}

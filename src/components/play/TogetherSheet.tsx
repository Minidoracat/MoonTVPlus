import { Plus, Users } from 'lucide-react';
import { useState } from 'react';

import { Btn, Field, Li, List, Note, Sheet, Sw } from '@/components/ui';
import { LOBBY, roomError } from '@/components/watch-room/room';
import { RoomCode } from '@/components/watch-room/RoomParts';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

const STEPS = [
  ['按「開房間」', '你會拿到一組房號。'],
  ['把房號傳給家人', '他們到「觀影室」輸入房號，就會進來。'],
  ['照平常那樣播', '你暫停、快轉、換集，大家的畫面都會跟著動。'],
];

/** 先說明、再開房；影片留在原地繼續播 */
export default function TogetherSheet({
  open,
  onClose,
  title,
  userName,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  userName: string;
}) {
  const watchRoom = useWatchRoomContextSafe();
  const [name, setName] = useState<string | null>(null);
  const [isPublic, setPublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!watchRoom) return null;

  const {
    currentRoom,
    isConnected,
    reconnectFailed,
    signedOut,
    manualReconnect,
  } = watchRoom;
  const lost = reconnectFailed ? '連不上觀影室' : '正在連觀影室…';
  const why = reconnectFailed
    ? '可能是網路斷了，或伺服器正在重新啟動。影片可以照常看。'
    : '連上之後就可以開房間。';
  const roomName = name ?? title.slice(0, 50);
  const create = async () => {
    setBusy(true);
    setError('');
    try {
      await watchRoom.createRoom({
        name: roomName.trim(),
        description: '',
        isPublic,
        roomType: 'sync',
        userName,
      });
    } catch (reason) {
      setError(roomError(reason));
    } finally {
      setBusy(false);
    }
  };

  if (currentRoom) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        title='房間開好了'
        sub={currentRoom.name}
        foot={
          <Btn kind='p' onClick={onClose}>
            繼續看
          </Btn>
        }
      >
        <RoomCode />
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='一起看'
      foot={
        <Btn
          kind='p'
          icon={Plus}
          busy={busy}
          disabled={!isConnected || !roomName.trim()}
          onClick={create}
        >
          開房間
        </Btn>
      }
    >
      <p>開一個房間，大家的畫面會同步播放。</p>
      <ol className='ui-pa-ol'>
        {STEPS.map(([step, result]) => (
          <li key={step}>
            <span>
              <b>{step}</b>
              <small>{result}</small>
            </span>
          </li>
        ))}
      </ol>
      <Field
        label='房間名稱'
        value={roomName}
        maxLength={50}
        hint={
          roomName.trim() ? undefined : '先幫房間取個名字，家人才認得出來。'
        }
        onChange={(event) => setName(event.target.value)}
      />
      <div className='ui-pa-t'>
        <List>
          <Sw
            name='讓站上的人看得到這個房間'
            sub='關掉的話，要有房號或連結才進得來'
            checked={isPublic}
            onChange={setPublic}
          />
          <Li
            icon={Users}
            name='別人已經開好了？'
            sub='輸入房號加入'
            href={LOBBY}
          />
        </List>
      </div>
      {!isConnected && (
        <div className='ui-pa-t'>
          <Note
            kind='warn'
            title={signedOut ? '請重新登入' : lost}
            acts={
              reconnectFailed && (
                <Btn onClick={manualReconnect}>
                  {signedOut ? '重新登入' : '重新連線'}
                </Btn>
              )
            }
          >
            {signedOut ? '你的登入已經過期。登入以後會回到這裡。' : why}
          </Note>
        </div>
      )}
      {error && (
        <div className='ui-pa-t'>
          <Note kind='bad' title='房間沒有開成'>
            {error}
          </Note>
        </div>
      )}
    </Sheet>
  );
}

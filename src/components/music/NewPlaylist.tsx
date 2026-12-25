'use client';

import { type FormEvent, useState } from 'react';

import { changePlaylists } from '@/lib/music/playlists';

import { Btn, Field, Sheet, toast } from '@/components/ui';

/** 新增歌單。建好才會關，沒成功字都留著 */
export default function NewPlaylist({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      await changePlaylists('POST', 'playlists', {
        name: name.trim(),
        description: description.trim(),
      });
      toast('歌單建好了');
      onClose();
    } catch (error) {
      toast(`歌單沒有建好：${(error as Error).message}`, { bad: true });
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title='新增歌單'
      foot={
        <>
          <Btn onClick={onClose}>取消</Btn>
          <Btn
            kind='p'
            busy={busy}
            disabled={!name.trim()}
            onClick={() => void create()}
          >
            新增歌單
          </Btn>
        </>
      }
    >
      <form
        className='ui-stack'
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void create();
        }}
      >
        <Field
          label='歌單名稱'
          placeholder='例：雨天聽的歌'
          autoFocus
          enterKeyHint='done'
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Field
          label='說明（可以不填）'
          placeholder='寫給自己看的一句話'
          enterKeyHint='done'
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <button type='submit' hidden />
      </form>
    </Sheet>
  );
}

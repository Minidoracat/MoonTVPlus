'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import type { AdminConfig } from '@/lib/admin.types';

import { Btn, Field, Opts } from '@/components/ui';

import { FormSheet, Pick } from './kit';

type LiveSource = NonNullable<AdminConfig['LiveConfig']>[number];
type WebLive = NonNullable<AdminConfig['WebLiveConfig']>[number];
type Category = AdminConfig['CustomCategories'][number];

export const LIVE_MODES: {
  value: NonNullable<LiveSource['proxyMode']>;
  label: string;
  sub: string;
}[] = [
  { value: 'direct', label: '直接連', sub: '最省流量' },
  { value: 'm3u8-only', label: '清單經由伺服器', sub: '清單讀不到時用' },
  {
    value: 'full',
    label: '全部經由伺服器',
    sub: '畫面播不出來時用，最耗流量',
  },
];

/** 新增或編輯電視直播來源 */
export function LiveSheet({
  source,
  onSave,
  onDelete,
  onClose,
}: {
  /** 不給就是新增 */
  source?: LiveSource;
  onSave: (draft: LiveSource) => Promise<boolean>;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<LiveSource>(
    source ?? { key: '', name: '', url: '', from: 'custom' }
  );
  const set = (patch: Partial<LiveSource>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  return (
    <FormSheet
      title={source ? `編輯「${source.name}」` : '新增直播來源'}
      action={source ? '儲存' : '新增來源'}
      onClose={onClose}
      onSubmit={() =>
        onSave({
          ...draft,
          key: draft.key.trim(),
          name: draft.name.trim(),
          url: draft.url.trim(),
          epg: draft.epg?.trim(),
          ua: draft.ua?.trim(),
        })
      }
    >
      <div className='ui-aa-form'>
        <Field
          label='名稱'
          value={draft.name}
          required
          placeholder='例：直播五'
          onChange={(event) => set({ name: event.target.value })}
        />
        <Field
          label='代號'
          value={draft.key}
          required
          disabled={!!source}
          autoCapitalize='none'
          placeholder='例：tv5'
          hint={
            source
              ? '建立後不能改'
              : '英文或數字，不能和別的來源重複，建立後不能改'
          }
          onChange={(event) => set({ key: event.target.value })}
        />
        <div className='ui-aa-full'>
          <Field
            label='頻道清單網址'
            value={draft.url}
            required
            inputMode='url'
            autoCapitalize='none'
            placeholder='https://example.com/list.m3u'
            hint='M3U 格式。儲存時會順便讀一次頻道'
            onChange={(event) => set({ url: event.target.value })}
          />
        </div>
        <div className='ui-aa-full'>
          <Field
            label='節目單網址（選填）'
            value={draft.epg ?? ''}
            inputMode='url'
            autoCapitalize='none'
            placeholder='https://example.com/epg.xml'
            hint='有填才看得到現在和接下來播什麼'
            onChange={(event) => set({ epg: event.target.value })}
          />
        </div>
        <div className='ui-aa-full'>
          <Field
            label='自訂 User-Agent（選填）'
            value={draft.ua ?? ''}
            autoCapitalize='none'
            placeholder='有些清單限定播放器才能讀'
            onChange={(event) => set({ ua: event.target.value })}
          />
        </div>
        <div className='ui-aa-full'>
          <h3 className='ui-lt'>播放方式</h3>
          <Opts
            label='播放方式'
            value={draft.proxyMode || 'full'}
            options={LIVE_MODES}
            onChange={(proxyMode) => set({ proxyMode })}
          />
        </div>
      </div>
      {onDelete && (
        <div className='ui-aa-gap'>
          <Btn kind='dt' icon={Trash2} onClick={onDelete}>
            刪除…
          </Btn>
        </div>
      )}
    </FormSheet>
  );
}

export const WEB_LIVE_PLATFORMS = [
  { value: 'huya', label: '虎牙' },
  { value: 'bilibili', label: '嗶哩嗶哩' },
  { value: 'douyin', label: '抖音' },
];

/** 新增或編輯網路直播間 */
export function WebLiveSheet({
  room,
  onSave,
  onClose,
}: {
  /** 不給就是新增 */
  room?: WebLive;
  onSave: (
    draft: Pick<WebLive, 'name' | 'platform' | 'roomId'>
  ) => Promise<boolean>;
  onClose: () => void;
}) {
  const [name, setName] = useState(room?.name ?? '');
  const [platform, setPlatform] = useState(room?.platform ?? 'huya');
  const [roomId, setRoomId] = useState(room?.roomId ?? '');
  return (
    <FormSheet
      title={room ? '編輯直播間' : '新增直播間'}
      action={room ? '儲存' : '新增直播間'}
      onClose={onClose}
      onSubmit={() =>
        onSave({ name: name.trim(), platform, roomId: roomId.trim() })
      }
    >
      <div className='ui-ab-f'>
        <Field
          label='名稱'
          value={name}
          required
          hint='在網站上顯示的名字'
          onChange={(event) => setName(event.target.value)}
        />
        <Pick
          label='哪個平台'
          value={platform}
          options={WEB_LIVE_PLATFORMS}
          onChange={setPlatform}
        />
        <Field
          label='房間號碼'
          value={roomId}
          required
          autoCapitalize='none'
          hint='直播間網址最後面那串數字'
          onChange={(event) => setRoomId(event.target.value)}
        />
      </div>
    </FormSheet>
  );
}

export const CATEGORY_TYPES: { value: Category['type']; label: string }[] = [
  { value: 'movie', label: '電影' },
  { value: 'tv', label: '劇集' },
];

export function CategorySheet({
  onSave,
  onClose,
}: {
  onSave: (
    draft: Pick<Category, 'name' | 'type' | 'query'>
  ) => Promise<boolean>;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<Category['type']>('movie');
  const [query, setQuery] = useState('');
  return (
    <FormSheet
      title='新增分類'
      action='新增分類'
      onClose={onClose}
      onSubmit={() => onSave({ name: name.trim(), type, query: query.trim() })}
    >
      <div className='ui-ab-f'>
        <Field
          label='名稱'
          value={name}
          required
          placeholder='例如：週末闔家觀賞'
          hint='在網站上顯示的名字'
          onChange={(event) => setName(event.target.value)}
        />
        <Pick
          label='類型'
          value={type}
          options={CATEGORY_TYPES}
          onChange={setType}
        />
        <Field
          label='搜尋的關鍵字'
          value={query}
          required
          placeholder='例如：動畫'
          hint='點進分類時，用這個字去豆瓣找片'
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
    </FormSheet>
  );
}

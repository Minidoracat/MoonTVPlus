'use client';

import { Activity, Search, Trash2, WandSparkles } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  memo,
  useCallback,
  useState,
} from 'react';

import type { AdminConfig } from '@/lib/admin.types';
import { isTVBoxBridgeSource } from '@/lib/tvbox-bridge.shared';

import {
  Btn,
  confirmBox,
  Field,
  List,
  Note,
  Sheet,
  Sw,
  toast,
} from '@/components/ui';

import { FormSheet, leave } from './kit';
import { Grip, SortArea, SortRow } from './rows';

type VideoSource = AdminConfig['SourceConfig'][number];

export function CheckSheet({
  total,
  checkable,
  onStart,
  onClose,
}: {
  total: number;
  /** TVBox 橋接的站點不檢查 */
  checkable: number;
  onStart: (title: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  return (
    <FormSheet
      title='檢查來源'
      action='開始檢查'
      icon={Activity}
      quick
      onClose={onClose}
      onSubmit={async () => {
        if (!title.trim()) return false;
        onStart(title.trim());
        return true;
      }}
    >
      <Field
        label='用哪個片名試'
        icon={Search}
        value={title}
        required
        placeholder='例：凡人修仙傳'
        hint='挑一部大多數來源都有的片，結果比較準'
        onChange={(event) => setTitle(event.target.value)}
      />
      <p className='ui-dim ui-aa-tip'>
        {checkable < total
          ? `${total} 個裡有 ${checkable} 個要檢查，TVBox 橋接不用。`
          : `會檢查全部 ${total} 個。`}
        會分成「可以用」「搜不到」「連不上」，每個最多等 10 秒。
      </p>
    </FormSheet>
  );
}

/** 新增或編輯影片來源 */
export function SourceSheet({
  source,
  badAt,
  onSave,
  onDelete,
  onClose,
}: {
  /** 不給就是新增 */
  source?: VideoSource;
  /** 上次檢查連不上的話，是什麼時候檢查的 */
  badAt?: string;
  onSave: (draft: VideoSource) => Promise<boolean>;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<VideoSource>(
    source ?? { key: '', name: '', api: '', detail: '', from: 'custom' }
  );
  const set = (patch: Partial<VideoSource>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  return (
    <FormSheet
      title={source ? `編輯「${source.name}」` : '新增影片來源'}
      action={source ? '儲存' : '新增來源'}
      onClose={onClose}
      onSubmit={() =>
        onSave({
          ...draft,
          key: draft.key.trim(),
          name: draft.name.trim(),
          api: draft.api.trim(),
          detail: draft.detail?.trim(),
        })
      }
    >
      {badAt && (
        <div className='ui-aa-pre'>
          <Note kind='bad' title={`${badAt} 檢查時連不上`}>
            網址可能換了。改好後再檢查一次。
          </Note>
        </div>
      )}
      <div className='ui-aa-form'>
        <Field
          label='名稱'
          value={draft.name}
          required
          placeholder='例：來源九'
          onChange={(event) => set({ name: event.target.value })}
        />
        <Field
          label='代號'
          value={draft.key}
          required
          disabled={!!source}
          autoCapitalize='none'
          placeholder='例：s9'
          hint={
            source
              ? '建立後不能改'
              : '英文或數字，不能和別的來源重複，建立後不能改'
          }
          onChange={(event) => set({ key: event.target.value })}
        />
        <div className='ui-aa-full'>
          <Field
            label='搜尋網址'
            value={draft.api}
            required
            inputMode='url'
            autoCapitalize='none'
            placeholder='https://example.com/api'
            hint='也叫 API 網址，找片和拿播放網址都用它'
            onChange={(event) => set({ api: event.target.value })}
          />
        </div>
        <div className='ui-aa-full'>
          <Field
            label='詳情頁網址（選填）'
            value={draft.detail ?? ''}
            inputMode='url'
            autoCapitalize='none'
            placeholder='https://example.com/'
            hint='只有 TVBox 訂閱會一起帶出去，在這裡看片用不到'
            onChange={(event) => set({ detail: event.target.value })}
          />
        </div>
        <div className='ui-aa-full'>
          <List>
            <Sw
              name='經由伺服器'
              sub='瀏覽器直接播不了時打開，比較耗流量'
              checked={!!draft.proxyMode}
              onChange={(proxyMode) => set({ proxyMode })}
            />
            <Sw
              name='啟用'
              sub='關掉後，搜尋不會找這個來源'
              checked={!draft.disabled}
              onChange={(on) => set({ disabled: !on })}
            />
          </List>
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

/** 照順序給分：第一個 40 分，最後一個 0 分 */
const suggest = (index: number, total: number) =>
  total <= 1 ? 40 : Math.round(((total - index - 1) * 40) / (total - 1));

const WeightRow = memo(function WeightRow({
  id,
  name,
  off,
  weight,
  index,
  total,
  onWeight,
}: {
  id: string;
  name: string;
  off: boolean;
  weight: number;
  index: number;
  total: number;
  onWeight: (id: string, weight: number) => void;
}) {
  return (
    <SortRow id={id} className='ui-aa-w'>
      <Grip name={name} className='ui-aa-grip'>
        拖曳
      </Grip>
      <span className='ui-li-t'>
        <b>
          <span className='ui-num'>{index + 1}</span>
          {'　'}
          {name}
        </b>
        <small>
          {off && '已停用　'}建議{' '}
          <span className='ui-num'>{suggest(index, total)}</span>
        </small>
      </span>
      <span className='ui-rg'>
        <input
          type='range'
          min={0}
          max={100}
          value={weight}
          aria-label={`${name}的分數`}
          style={{ '--p': `${weight}%` } as CSSProperties}
          onChange={(event) => onWeight(id, Number(event.target.value))}
        />
      </span>
      <input
        type='number'
        inputMode='numeric'
        className='ui-aa-n ui-num'
        min={0}
        max={100}
        value={weight}
        aria-label={`${name}的分數數字`}
        onFocus={(event) => event.target.select()}
        onChange={(event) =>
          onWeight(
            id,
            Math.min(100, Math.max(0, Math.round(Number(event.target.value))))
          )
        }
      />
    </SortRow>
  );
});

/** 調整先後順序與分數 */
export function WeightSheet({
  sources,
  onSave,
  onClose,
}: {
  sources: VideoSource[];
  onSave: (list: { key: string; weight: number }[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const saved = () =>
    sources.map(({ key, name, disabled, weight }) => ({
      key,
      name,
      off: !!disabled,
      weight: weight ?? 0,
    }));
  const [list, setList] = useState(saved);
  const [busy, setBusy] = useState(false);
  const edited = JSON.stringify(list) !== JSON.stringify(saved());
  const scored = (rows: typeof list) =>
    rows.map((row, index) => ({ ...row, weight: suggest(index, rows.length) }));
  const onWeight = useCallback(
    (key: string, weight: number) =>
      setList((prev) =>
        prev.map((row) => (row.key === key ? { ...row, weight } : row))
      ),
    []
  );

  return (
    <Sheet
      open
      wide
      onClose={() => void leave(edited, onClose)}
      title='調整先後順序'
      sub='分數越高越先用，0 到 100 分'
      foot={
        <Btn
          kind='p'
          busy={busy}
          onClick={async () => {
            setBusy(true);
            const done = await onSave(
              list.map(({ key, weight }) => ({ key, weight }))
            );
            setBusy(false);
            if (done) onClose();
          }}
        >
          儲存
        </Btn>
      }
    >
      <div className='ui-row ui-aa-pre'>
        <Btn
          sm
          icon={WandSparkles}
          onClick={() => setList((prev) => scored(prev))}
        >
          照目前順序自動給分
        </Btn>
        <Btn
          sm
          onClick={() => {
            setList(saved());
            toast('已經還原');
          }}
        >
          還原
        </Btn>
      </div>
      <p className='ui-dim ui-aa-tip'>
        拖曳後會照新的順序重新給分，40 分排到 0 分。想自己定，就直接改分數。
      </p>
      <SortArea
        ids={list.map((row) => row.key)}
        onMove={(from, to) =>
          setList((prev) => {
            const next = [...prev];
            next.splice(to, 0, ...next.splice(from, 1));
            return scored(next);
          })
        }
      >
        <div>
          {list.map((row, index) => (
            <WeightRow
              key={row.key}
              id={row.key}
              name={row.name}
              off={row.off}
              weight={row.weight}
              index={index}
              total={list.length}
              onWeight={onWeight}
            />
          ))}
        </div>
      </SortArea>
    </Sheet>
  );
}

const hostOf = (source: VideoSource): ReactNode => {
  if (isTVBoxBridgeSource(source.key)) return 'TVBox 橋接';
  try {
    return new URL(source.api).host;
  } catch {
    return source.api;
  }
};

/** 不出現在一般搜尋的來源，當成整站都是成人片 */
export function SpecialSheet({
  sources,
  value,
  onSave,
  onClose,
}: {
  sources: VideoSource[];
  value: string[];
  onSave: (keys: string[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const saved = sources.map(({ key }) => key).filter((k) => value.includes(k));
  const [picked, setPicked] = useState(() => new Set(saved));
  const edited =
    picked.size !== saved.length || saved.some((key) => !picked.has(key));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const on = sources.filter((source) => !source.disabled);
    if (
      on.length &&
      on.every((source) => picked.has(source.key)) &&
      !(await confirmBox({
        title: '把啟用的來源都設成特殊？',
        text: '一般搜尋會找不到任何影片，直到你留下至少一個一般來源。',
        yes: '全部設成特殊',
      }))
    ) {
      return;
    }
    setBusy(true);
    // 橋接關掉時看不到它的站點，存的時候要留著
    const hidden = value.filter((k) => !sources.some(({ key }) => key === k));
    const done = await onSave([...hidden, ...Array.from(picked)]);
    setBusy(false);
    if (done) onClose();
  };

  return (
    <Sheet
      open
      wide
      onClose={() => void leave(edited, onClose)}
      title='特殊來源'
      foot={
        <Btn kind='p' busy={busy} onClick={save}>
          儲存
        </Btn>
      }
    >
      <p className='ui-dim'>
        整站都是成人片的來源放這裡。選起來的不會出現在一般搜尋，也不會給
        TVBox、OrionTV 和電視。只有可以看成人內容的帳號找得到：在網址後面加
        /sp，打開那台裝置的開關。
      </p>
      <div className='ui-aa-gap'>
        <div className='ui-row ui-aa-pre'>
          <Btn
            sm
            onClick={() => setPicked(new Set(sources.map(({ key }) => key)))}
          >
            全選
          </Btn>
          <Btn sm onClick={() => setPicked(new Set())}>
            取消選取
          </Btn>
          <span className='ui-dim' role='status'>
            選了 <span className='ui-num'>{picked.size}</span> 個
          </span>
        </div>
        <div className='ui-list ui-aa-ck'>
          {sources.map((source) => (
            <label key={source.key} className='ui-li'>
              <input
                type='checkbox'
                className='ui-cb'
                checked={picked.has(source.key)}
                onChange={(event) => {
                  const next = new Set(picked);
                  if (event.target.checked) next.add(source.key);
                  else next.delete(source.key);
                  setPicked(next);
                }}
              />
              <span className='ui-li-t'>
                <b>{source.name}</b>
                <small>
                  {source.disabled && '已停用　'}
                  {hostOf(source)}
                </small>
              </span>
            </label>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

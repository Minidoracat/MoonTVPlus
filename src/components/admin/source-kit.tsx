'use client';

import {
  type Announcements,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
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
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type LucideIcon, Eye, EyeOff, GripVertical } from 'lucide-react';
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useLayer } from '@/lib/layers';

import { Btn, Field, Sheet, toast } from '@/components/ui';

/** 今天 06:00、昨天 22:10、7 月 12 日 08:30 */
export const whenText = (ms: number) => {
  const date = new Date(ms);
  const now = new Date();
  const time = date.toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const days = Math.round(
    (new Date(now).setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) /
      86400000
  );
  if (days === 0) return `今天 ${time}`;
  if (days === 1) return `昨天 ${time}`;
  const year =
    date.getFullYear() === now.getFullYear() ? '' : `${date.getFullYear()} 年 `;
  return `${year}${date.getMonth() + 1} 月 ${date.getDate()} 日 ${time}`;
};

/** 送出一筆後台的動作。沒成功會跳提示並回傳 null */
export const postAdmin = async (
  url: string,
  body: unknown,
  failed = '沒有儲存成功'
) => {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `伺服器回應 ${response.status}`);
    }
    return data;
  } catch (error) {
    // 連線斷掉時瀏覽器丟的是英文的 TypeError
    const why =
      error instanceof Error && !(error instanceof TypeError)
        ? error.message
        : '連不到伺服器，等一下再試';
    toast(`${failed}：${why}`, { bad: true });
    return null;
  }
};

/** 填幾格再送出的面板，按 Enter 也行。onSubmit 回 true 就關掉 */
export function FormSheet({
  title,
  action,
  icon,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  /** 下面那顆按鈕的字 */
  action: string;
  icon?: LucideIcon;
  onClose: () => void;
  onSubmit: () => Promise<boolean>;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      foot={
        <Btn
          kind='p'
          icon={icon}
          busy={busy}
          onClick={() => form.current?.requestSubmit()}
        >
          {action}
        </Btn>
      }
    >
      <form
        ref={form}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          const done = await onSubmit();
          setBusy(false);
          if (done) onClose();
        }}
      >
        {children}
        {/* 好幾格的表單要有送出鈕，按 Enter 才有反應 */}
        <button type='submit' hidden />
      </form>
    </Sheet>
  );
}

/** 名單上撥了就生效的開關：先換畫面再送，沒成功就換回來 */
export function useAdminRows<T>(
  saved: T[],
  idOf: (row: T) => string,
  url: string,
  refresh: () => Promise<void>
) {
  const [rows, setRows] = useState(saved);
  const latest = useRef(saved);
  latest.current = saved;
  const writing = useRef(0);
  useEffect(() => setRows(saved), [saved]);

  const call = async (body: Record<string, unknown>, failed?: string) => {
    writing.current += 1;
    const data = await postAdmin(url, body, failed);
    writing.current -= 1;
    if (!data) setRows(latest.current);
    // 連續撥好幾個時，等最後一個存完才重讀，畫面才不會跳回去又跳過來
    if (!writing.current) await refresh();
    return data;
  };

  const flip = (
    id: string,
    patch: Partial<T>,
    body: Record<string, unknown>
  ) => {
    setRows((prev) =>
      prev.map((row) => (idOf(row) === id ? { ...row, ...patch } : row))
    );
    return call(body);
  };

  return { rows, call, flip };
}

/** 拖過的順序，存之前只在畫面上；名單更新時照樣留著 */
export function useOrder<T>(rows: T[], idOf: (row: T) => string) {
  const [order, setOrder] = useState<string[] | null>(null);
  const sorted = useMemo(() => {
    if (!order) return rows;
    const at = new Map(order.map((id, index) => [id, index]));
    const place = (row: T) => at.get(idOf(row)) ?? order.length;
    return [...rows].sort((a, b) => place(a) - place(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, order]);

  return {
    sorted,
    moved: sorted.some((row, index) => row !== rows[index]),
    move: (from: number, to: number) =>
      setOrder(arrayMove(sorted.map(idOf), from, to)),
    reset: () => setOrder(null),
  };
}

const spot = (item: { data: { current?: Record<string, unknown> } }) => {
  const sortable = item.data.current?.sortable as { index: number } | undefined;
  return sortable ? `第 ${sortable.index + 1} 個` : '';
};
const announcements: Announcements = {
  onDragStart: ({ active }) => `拿起${spot(active)}`,
  onDragOver: ({ over }) => (over ? `移到${spot(over)}` : undefined),
  onDragEnd: ({ over }) => (over ? `放在${spot(over)}` : '放回原位'),
  onDragCancel: () => '放回原位',
};

/** 可以拖曳換順序的範圍 */
export function SortArea({
  ids,
  onMove,
  children,
}: {
  ids: string[];
  onMove: (from: number, to: number) => void;
  children: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  // 順序沒變就用同一份，拉滑桿時幾百列才不會全部重畫
  const same = ids.join('\n');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => ids, [same]);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            '按空白鍵拿起來，用上下鍵移動，再按一次空白鍵放下，按 Esc 取消。',
        },
      }}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) {
          onMove(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
        }
      }}
    >
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

interface Handle {
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  setActivatorNodeRef: (element: HTMLElement | null) => void;
}
const HandleContext = createContext<Handle | null>(null);

/** SortArea 裡的一列；把手放 Grip */
export function SortRow({
  id,
  as: As = 'div',
  className = '',
  children,
}: {
  id: string;
  as?: 'div' | 'tr';
  className?: string;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, attributes: { roleDescription: '可以拖曳換順序' } });
  return (
    <As
      ref={setNodeRef as never}
      className={`${className}${isDragging ? ' ui-aa-drag' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <HandleContext.Provider
        value={{ attributes, listeners, setActivatorNodeRef }}
      >
        {children}
      </HandleContext.Provider>
    </As>
  );
}

export function Grip({
  name,
  className,
  children,
}: {
  name: string;
  className?: string;
  children?: ReactNode;
}) {
  const handle = useContext(HandleContext);
  return (
    <button
      type='button'
      ref={handle?.setActivatorNodeRef}
      {...handle?.attributes}
      {...handle?.listeners}
      className={className}
      aria-label={`拖曳「${name}」換順序`}
    >
      <GripVertical className='ui-ic' />
      {children}
    </button>
  );
}

/** 可以拖曳換順序的表格，長相和 Tbl 一樣 */
export function SortTbl({
  head,
  rows,
  onMove,
}: {
  head: ReactNode[];
  rows: { id: string; cells: ReactNode[] }[];
  onMove: (from: number, to: number) => void;
}) {
  return (
    <SortArea ids={rows.map((row) => row.id)} onMove={onMove}>
      <div className='ui-tbl-w ui-ab-tb'>
        <table className='ui-tbl'>
          <thead>
            <tr>
              {head.map((title, index) => (
                <th key={index}>{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <SortRow key={row.id} id={row.id} as='tr'>
                {row.cells.map((cell, index) => (
                  <td
                    key={index}
                    className={index ? undefined : 'ui-k'}
                    data-l={typeof head[index] === 'string' ? head[index] : ''}
                  >
                    {cell}
                  </td>
                ))}
              </SortRow>
            ))}
          </tbody>
        </table>
      </div>
    </SortArea>
  );
}

/** 密碼、Cookie 這類欄位，平常遮著，按「顯示」才看得到 */
export function Secret({
  onChange,
  ...rest
}: {
  label: string;
  hint?: ReactNode;
  value: string;
  placeholder?: string;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  const [seen, setSeen] = useState(false);
  return (
    <Field
      {...rest}
      type={seen ? 'text' : 'password'}
      // 不要讓瀏覽器把登入這個網站的密碼填進來
      autoComplete='new-password'
      autoCapitalize='none'
      onChange={(event) => onChange(event.target.value)}
      right={
        <Btn
          kind='q'
          sm
          className='ui-ab-eye'
          icon={seen ? EyeOff : Eye}
          aria-label={`${seen ? '隱藏' : '顯示'}${rest.label}`}
          onClick={() => setSeen(!seen)}
        >
          {seen ? '隱藏' : '顯示'}
        </Btn>
      }
    />
  );
}

/** 兩三個裡選一個，並排放 */
export function PickOne<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className='ui-ab-pk'>
      <legend className='ui-fd-l'>{label}</legend>
      <div className='ui-ab-sg'>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type='radio'
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** 名單裡的開關 */
export function RowSw({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className='ui-sw ui-aa-sw'>
      <em aria-hidden>{checked ? '開' : '關'}</em>
      <input
        type='checkbox'
        role='switch'
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <i />
    </label>
  );
}

/** 一列裡的「更多」小選單，內容放按鈕 */
export function RowMenu({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDetailsElement>(null);
  useLayer(open, () => setOpen(false), true);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  return (
    <details
      ref={box}
      open={open}
      className='ui-ab-mo'
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        setOpen(false);
        box.current?.querySelector('summary')?.focus();
      }}
    >
      <summary
        className='ui-btn ui-sm'
        aria-label={`「${name}」的更多動作`}
        onClick={(event) => {
          event.preventDefault();
          setOpen(!open);
        }}
      >
        更多
      </summary>
      <div
        className='ui-ab-pop'
        onClick={() => {
          setOpen(false);
          box.current?.querySelector('summary')?.focus();
        }}
      >
        {children}
      </div>
    </details>
  );
}

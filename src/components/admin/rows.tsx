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
import { type LucideIcon, GripVertical } from 'lucide-react';
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useLayer } from '@/lib/layers';

import { Act } from '@/components/ui';

import { postAdmin } from './kit';

// 後台的名單共用：列上的開關、「更多」、撥了就生效、拖曳換順序

/** 名單裡的開關，撥了馬上生效 */
export const RowSw = ({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) => (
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

interface MoreItem {
  icon: LucideIcon;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  href?: string;
  onClick?: () => void;
}

/** 少用的動作收在「更多」裡。按外面、焦點移走、返回、Esc 都會關 */
export function More({ name, items }: { name: string; items: MoreItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDetailsElement>(null);
  const button = useRef<HTMLElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  // quiet：小選單開著時，後面的頁面照樣能捲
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
      className='ui-ab-mo'
      open={open}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        close();
      }}
    >
      <summary
        ref={button}
        className='ui-btn ui-sm'
        aria-label={`「${name}」的更多動作`}
        onClick={(event) => {
          event.preventDefault();
          setOpen(!open);
        }}
      >
        <span>更多</span>
      </summary>
      <div className='ui-ab-pop'>
        {items.map(({ icon: Icon, label, danger, ...item }) => (
          <Act
            key={label}
            href={item.href}
            disabled={item.disabled}
            className={danger ? 'ui-bad-t' : undefined}
            onClick={() => {
              close();
              item.onClick?.();
            }}
          >
            <Icon className='ui-ic' aria-hidden />
            {label}
          </Act>
        ))}
      </div>
    </details>
  );
}

/** 清單的一列，右邊放自己的按鈕 */
export const Row = ({
  icon: Icon,
  name,
  sub,
  children,
}: {
  icon?: LucideIcon;
  name: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) => (
  <div className='ui-li ui-ab-row'>
    {Icon && (
      <span className='ui-li-i'>
        <Icon className='ui-ic' aria-hidden />
      </span>
    )}
    <span className='ui-li-t'>
      <b>{name}</b>
      {sub && <small>{sub}</small>}
    </span>
    {children && <span className='ui-ab-r'>{children}</span>}
  </div>
);

/** 名單上撥了就生效的開關：先換畫面再送，沒成功就把那一個換回來 */
export function useAdminRows<T>(
  saved: T[],
  idOf: (row: T) => string,
  url: string,
  refresh: () => Promise<void>
) {
  const [rows, setRows] = useState(saved);
  /** 還在送的那幾個開關，送完之前再撥不算。不用 disabled 擋，鍵盤的焦點才不會跑掉 */
  const sending = useRef(new Set<string>());
  const writing = useRef(0);
  // 連續撥好幾個時，等最後一個存完才重讀、才換，畫面才不會跳回去又跳過來
  useEffect(() => {
    if (!writing.current) setRows(saved);
  }, [saved]);

  const call = async (
    body: Record<string, unknown>,
    failed?: string,
    onSent?: (done: boolean) => void
  ) => {
    writing.current += 1;
    const data = await postAdmin(url, body, failed);
    writing.current -= 1;
    onSent?.(!!data);
    if (!writing.current) await refresh();
    return data;
  };

  const flip = (row: T, patch: Partial<T>, body: Record<string, unknown>) => {
    const id = idOf(row);
    const fields = Object.keys(patch) as (keyof T)[];
    const key = `${id} ${fields}`;
    if (sending.current.has(key)) return;
    sending.current.add(key);
    const put = (change: Partial<T>) =>
      setRows((prev) =>
        prev.map((other) =>
          idOf(other) === id ? { ...other, ...change } : other
        )
      );
    put(patch);
    void call(body, undefined, (done) => {
      sending.current.delete(key);
      if (!done) {
        put(
          Object.fromEntries(
            fields.map((field) => [field, row[field]])
          ) as Partial<T>
        );
      }
    });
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
  const moved = sorted.some((row, index) => row !== rows[index]);
  // 存好又重讀到了才忘掉；沒讀到就留著，拖好的才不會跳回去
  useEffect(() => {
    if (!moved) setOrder(null);
  }, [moved]);

  return {
    sorted,
    moved,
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

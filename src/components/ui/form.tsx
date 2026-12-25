'use client';

import clsx from 'clsx';
import { type LucideIcon, Check, ChevronDown, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { useLayer } from '@/lib/layers';

import { Btn } from './base';
import { askBox } from './overlay';

/** 開關的一列，右邊一定寫「開／關」 */
export function Sw({
  name,
  sub,
  checked,
  onChange,
  disabled,
}: {
  name: string;
  sub?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className='ui-li ui-swr'>
      <span className='ui-li-t'>
        <b>{name}</b>
        {sub && <small id={id}>{sub}</small>}
      </span>
      <span className='ui-sw'>
        <em aria-hidden>{checked ? '開' : '關'}</em>
        <input
          type='checkbox'
          role='switch'
          aria-label={name}
          aria-describedby={sub ? id : undefined}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <i />
      </span>
    </label>
  );
}

interface FieldFrame {
  /** 上面的名稱；不給就要給 aria-label */
  label?: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  /** 框裡右邊的按鈕，例：顯示密碼 */
  right?: ReactNode;
}

const frame = (
  { label, hint, icon: Icon, right }: FieldFrame,
  id: string,
  control: ReactNode
) => (
  <div className='ui-fd'>
    {label && (
      <label className='ui-fd-l' htmlFor={id}>
        {label}
      </label>
    )}
    <span className='ui-fd-b'>
      {Icon && <Icon className='ui-ic' aria-hidden />}
      {control}
      {right}
    </span>
    {hint && <small id={`${id}-hint`}>{hint}</small>}
  </div>
);

export const Field = forwardRef<
  HTMLInputElement,
  FieldFrame & InputHTMLAttributes<HTMLInputElement>
>(({ label, hint, icon, right, ...rest }, ref) => {
  const auto = useId();
  const id = rest.id ?? auto;
  return frame(
    { label, hint, icon, right },
    id,
    <input
      {...rest}
      ref={ref}
      id={id}
      type={rest.type ?? 'text'}
      aria-describedby={hint ? `${id}-hint` : undefined}
    />
  );
});

export const Area = forwardRef<
  HTMLTextAreaElement,
  FieldFrame & TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ label, hint, icon, right, ...rest }, ref) => {
  const auto = useId();
  const id = rest.id ?? auto;
  return frame(
    { label, hint, icon, right },
    id,
    <textarea
      {...rest}
      ref={ref}
      id={id}
      aria-describedby={hint ? `${id}-hint` : undefined}
    />
  );
});

export interface Option<T extends string> {
  value: T;
  label: string;
}

/** 下拉選單：看到「名稱 目前的值」，按了是手機自己的選單 */
export function Sel<T extends string>({
  label,
  value,
  options,
  onChange,
  icon: Icon,
  disabled,
  className,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  icon?: LucideIcon;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <span className={clsx('ui-sel', className)}>
      {Icon && <Icon className='ui-ic' aria-hidden />}
      <span>{label}</span>
      <b>{options.find((option) => option.value === value)?.label}</b>
      <ChevronDown className='ui-ic' aria-hidden />
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </span>
  );
}

/** 一組裡選一個，整列可以按 */
export function Opts<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: {
    value: T;
    label: ReactNode;
    sub?: ReactNode;
    icon?: LucideIcon;
    right?: ReactNode;
    disabled?: boolean;
  }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <div className='ui-list' role='radiogroup' aria-label={label}>
      {options.map(({ icon: Icon, ...option }) => {
        const on = option.value === value;
        return (
          <label
            key={option.value}
            className={clsx('ui-li ui-opt', on && 'ui-on')}
          >
            <input
              type='radio'
              className='ui-vh'
              name={name}
              checked={on}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
            />
            {Icon && (
              <span className='ui-li-i'>
                <Icon className='ui-ic' aria-hidden />
              </span>
            )}
            <span className='ui-li-t'>
              <b>{option.label}</b>
              {option.sub && <small>{option.sub}</small>}
            </span>
            {option.right}
            <span className='ui-rd-o'>
              {on && <Check className='ui-ic' aria-hidden />}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** 滑桿：左邊名稱、右邊目前的值 */
export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  show,
  hint,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** 右邊怎麼寫這個值，例：6 秒 */
  show: ReactNode;
  hint?: ReactNode;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <label className='ui-rg'>
      <span className='ui-rg-h'>
        <b>{label}</b>
        <span className='ui-num'>{show}</span>
      </span>
      <input
        type='range'
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={typeof show === 'string' ? show : undefined}
        style={
          {
            '--p': `${((value - min) / (max - min)) * 100}%`,
          } as React.CSSProperties
        }
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** 大搜尋框，按 Enter 和右邊的按鈕一樣 */
export function SearchBox({
  value,
  onChange,
  onSubmit,
  placeholder,
  action = '搜尋',
  autoFocus,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  placeholder: string;
  /** 右邊按鈕的字；給 null 就不放按鈕 */
  action?: string | null;
  autoFocus?: boolean;
  /** 搜尋框下面的建議 */
  children?: ReactNode;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = value.trim();
    if (text) onSubmit(text);
  };
  return (
    <form role='search' onSubmit={submit}>
      <div className='ui-sb'>
        <span className='ui-fd-b'>
          <Search className='ui-ic' aria-hidden />
          <input
            type='search'
            enterKeyHint='search'
            autoComplete='off'
            value={value}
            placeholder={placeholder}
            aria-label={placeholder}
            autoFocus={autoFocus}
            onChange={(event) => onChange(event.target.value)}
          />
          {value && (
            <button
              type='button'
              className='ui-x'
              aria-label='清除'
              onClick={(event) => {
                onChange('');
                event.currentTarget.parentElement
                  ?.querySelector('input')
                  ?.focus();
              }}
            >
              <X className='ui-ic' aria-hidden />
            </button>
          )}
        </span>
        {action && (
          <Btn kind='p' type='submit'>
            {action}
          </Btn>
        )}
      </div>
      {children}
    </form>
  );
}

/** 改了還沒儲存就按連結、返回或關分頁：先問要不要存 */
const useLeaveGuard = (dirty: boolean, onSave: () => unknown) => {
  const router = useRouter();
  const latest = useRef({ dirty, onSave });
  latest.current = { dirty, onSave };
  const [asking, setAsking] = useState(false);
  /** 已經說要離開了，不要再攔 */
  const leaving = useRef(false);

  const ask = async (leave: () => void) => {
    setAsking(true);
    const answer = await askBox({
      title: '還沒儲存，要離開嗎？',
      text: '這一頁改過的地方還沒儲存，直接離開就不見了。',
      no: '留下來',
      other: '不儲存，離開',
      yes: '儲存並離開',
    });
    if (answer === true) await latest.current.onSave();
    // 等詢問框退掉它多放的那筆瀏覽紀錄，不然離開會被它吃掉；
    // 也等畫面更新完，才知道有沒有存成功，沒成功就留在這一頁
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    if (answer === 'other' || (answer && !latest.current.dirty)) leave();
    else setAsking(false);
  };
  const askRef = useRef(ask);
  askRef.current = ask;

  useEffect(() => {
    setAsking(false);
    leaving.current = false;
  }, [dirty]);
  useLayer(dirty && !asking, () => void ask(() => router.back()), true);
  useEffect(() => {
    if (!dirty) return undefined;
    const onClick = (event: MouseEvent) => {
      if (leaving.current) return;
      const link = (event.target as Element).closest('a');
      if (!link?.href || link.target || link.download || event.button) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      const url = new URL(link.href);
      if (url.pathname + url.search === location.pathname + location.search) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      // 再按一次原本那個連結：「返回」退一頁，和別的連結不一樣
      void askRef.current(() => {
        leaving.current = true;
        link.click();
      });
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault();
    };
    // 掛在 window：要比進度條和 Link 自己的處理更早收到
    window.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty]);
};

/** 黏在底部的儲存列。沒改過時按不下去；改了沒存就離開會先問 */
export function SaveBar({
  changes,
  save = '儲存',
  busy,
  onSave,
  onReset,
}: {
  /** 改了幾項；算不出幾項就給 true */
  changes: number | boolean;
  save?: string;
  busy?: boolean;
  /** 存完才結束的 async 函式，離開前才等得到 */
  onSave: () => void | Promise<unknown>;
  onReset: () => void;
}) {
  useLeaveGuard(Boolean(changes), onSave);
  let text = `改完要按「${save}」才生效`;
  if (changes) {
    text = changes === true ? '改了還沒儲存' : `改了 ${changes} 項，還沒儲存`;
  }
  return (
    <div className={clsx('ui-savebar', !changes && 'ui-idle')}>
      <b role='status'>{text}</b>
      <span className='ui-sp' />
      <Btn sm disabled={!changes || busy} onClick={onReset}>
        還原
      </Btn>
      <Btn
        sm
        kind='p'
        icon={Check}
        busy={busy}
        disabled={!changes}
        onClick={onSave}
      >
        {save}
      </Btn>
    </div>
  );
}

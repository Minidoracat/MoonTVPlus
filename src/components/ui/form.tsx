'use client';

import clsx from 'clsx';
import { type LucideIcon, Check, ChevronDown, Search, X } from 'lucide-react';
import {
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
  forwardRef,
  useId,
} from 'react';

import { Btn } from './base';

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
                event.currentTarget.parentElement?.querySelector('input')?.focus();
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

/** 黏在底部的儲存列。沒改過時按不下去 */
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
  onSave: () => void;
  onReset: () => void;
}) {
  let text = `改完要按「${save}」才生效`;
  if (changes) {
    text =
      changes === true ? '改了還沒儲存' : `改了 ${changes} 項，還沒儲存`;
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

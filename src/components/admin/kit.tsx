'use client';

import clsx from 'clsx';
import {
  type LucideIcon,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';

import type { AdminConfig } from '@/lib/admin.types';

import { type Option, Area, Btn, Field, Opts, Sel, Sw } from '@/components/ui';

/** 送出後台設定；失敗就丟出看得懂的原因 */
export const sendJson = async <T = unknown,>(
  url: string,
  body: unknown,
  method = 'POST'
): Promise<T> => {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error('連不上網站，檢查網路後再試一次');
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `伺服器回應 ${response.status}`);
  }
  return data as T;
};

/** 失敗的原因，接在「沒有存到：」後面 */
export const reason = (error: unknown) =>
  error instanceof Error ? error.message : '原因不明';

/** 複製文字；瀏覽器不給複製就回 false */
export const copyText = (text: string) =>
  navigator.clipboard?.writeText(text).then(
    () => true,
    () => false
  ) ?? Promise.resolve(false);

/**
 * 編輯中的一份設定：改了幾項、改一項、還原。
 * saved 換了（存好重讀）或換到另一段（part）就回到存好的樣子。
 */
export const useDraft = <T extends object>(saved: T, part?: string) => {
  const [draft, setDraft] = useState(saved);
  const reset = () => setDraft(saved);
  useEffect(reset, [saved, part]);
  const set = (patch: Partial<T>) => setDraft((now) => ({ ...now, ...patch }));
  const changes = useMemo(
    () =>
      (Object.keys(draft) as (keyof T)[]).filter(
        (key) => JSON.stringify(draft[key]) !== JSON.stringify(saved[key])
      ).length,
    [draft, saved]
  );
  return { draft, set, changes, reset };
};

type FieldProps = ComponentProps<typeof Field>;

/** 密碼、金鑰：平常遮住，按「顯示」才看得到 */
export function Secret(props: FieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <Field
      autoComplete='new-password'
      {...props}
      type={shown ? 'text' : 'password'}
      right={
        <Btn
          kind='q'
          sm
          icon={shown ? EyeOff : Eye}
          className='ui-aa-eye'
          onClick={() => setShown(!shown)}
        >
          {shown ? '隱藏' : '顯示'}
        </Btn>
      }
    />
  );
}

/** 表單裡的下拉：名稱在上面，和輸入框對齊 */
export function SelField<T extends string>({
  hint,
  ...rest
}: ComponentProps<typeof Sel<T>> & { hint?: ReactNode }) {
  return (
    <div className='ui-fd ui-aa-pk'>
      <span className='ui-fd-l' aria-hidden>
        {rest.label}
      </span>
      <Sel {...rest} />
      {hint && <small>{hint}</small>}
    </div>
  );
}

export type Group = NonNullable<AdminConfig['UserConfig']['Tags']>[number];

/** 選群組的下拉選項；現在這個群組已經刪掉時也要看得到，不然像是沒選 */
export const groupOptions = (
  groups: Group[],
  current: string,
  none = '沒有群組'
): Option<string>[] => {
  const options = [
    { value: '', label: none },
    ...groups.map((item) => ({
      value: item.name,
      label: `${item.name}（${
        item.enabledApis?.length
          ? `${item.enabledApis.length} 個來源`
          : '全部來源'
      }）`,
    })),
  ];
  return options.some((option) => option.value === current)
    ? options
    : [...options, { value: current, label: `${current}（群組已經刪除）` }];
};

/** 小標加一組單選 */
export function Choice<T extends string>({
  title,
  label,
  ...rest
}: Omit<ComponentProps<typeof Opts<T>>, 'label'> & {
  title: ReactNode;
  label?: string;
}) {
  return (
    <div>
      <h3 className='ui-lt'>{title}</h3>
      <Opts label={label ?? String(title)} {...rest} />
    </div>
  );
}

/** 表格裡的小開關 */
export function Tog({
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

/** 可以選好幾個的清單，上面有「全選」「取消選取」 */
export function Checks({
  label,
  options,
  value,
  all,
  onChange,
}: {
  label: string;
  options: { value: string; label: ReactNode; sub?: ReactNode }[];
  value: string[];
  /** 「全選」要選哪些；不給就是全部 */
  all?: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <div role='group' aria-label={label}>
      <div className='ui-row ui-aa-pre'>
        <Btn
          sm
          onClick={() => onChange(all ?? options.map((item) => item.value))}
        >
          全選
        </Btn>
        <Btn sm disabled={!value.length} onClick={() => onChange([])}>
          取消選取
        </Btn>
        <span className='ui-dim' role='status'>
          選了 <span className='ui-num'>{value.length}</span> 個
        </span>
      </div>
      <div className='ui-list ui-aa-ck'>
        {options.map((item) => (
          <label key={item.value} className='ui-li'>
            <input
              type='checkbox'
              className='ui-cb'
              checked={value.includes(item.value)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, item.value]
                    : value.filter((key) => key !== item.value)
                )
              }
            />
            <span className='ui-li-t'>
              <b>{item.label}</b>
              {item.sub && <small>{item.sub}</small>}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** 一格一格選，看得到樣子（配色、圖示） */
export function Tiles<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; pic: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <div className='ui-aa-tiles' role='radiogroup' aria-label={label}>
      {options.map((item) => {
        const on = item.value === value;
        return (
          <label key={item.value} className={clsx('ui-opt', on && 'ui-on')}>
            <input
              type='radio'
              className='ui-vh'
              name={name}
              checked={on}
              onChange={() => onChange(item.value)}
            />
            <span className='ui-aa-pic'>{item.pic}</span>
            <b>{item.label}</b>
            <span className='ui-rd-o'>
              {on && <Check className='ui-ic' aria-hidden />}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** 連到別的網站的一行小字 */
export function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      className='ui-see ui-aa-see'
      href={href}
      target='_blank'
      rel='noreferrer'
    >
      {children}
      <ExternalLink className='ui-ic' aria-hidden />
    </a>
  );
}

/** 佔滿整排的一格 */
export const Full = ({ children }: { children: ReactNode }) => (
  <div className='ui-aa-full'>{children}</div>
);

/** 綁在同一份設定上的欄位：名稱給欄位代號就好，不用每格寫 value 和 onChange */
export const bind = <T extends object>(
  draft: T,
  set: (patch: Partial<T>) => void
) => {
  type Key = keyof T & string;
  const patch = (key: Key, value: unknown) =>
    set({ [key]: value } as Partial<T>);
  const input = (key: Key, label: string, rest?: FieldProps): FieldProps => ({
    label,
    value: String(draft[key] ?? ''),
    onChange: (event) => patch(key, event.target.value),
    ...rest,
  });
  return {
    text: (key: Key, label: string, rest?: FieldProps) => (
      <Field {...input(key, label, rest)} />
    ),
    secret: (key: Key, label: string, rest?: FieldProps) => (
      <Secret {...input(key, label, rest)} />
    ),
    num: (key: Key, label: string, rest?: FieldProps) => (
      <Field
        type='number'
        inputMode='numeric'
        {...input(key, label, rest)}
        onChange={(event) => patch(key, Number(event.target.value))}
      />
    ),
    area: (key: Key, label: string, rest?: ComponentProps<typeof Area>) => (
      <Area
        label={label}
        value={String(draft[key] ?? '')}
        onChange={(event) => patch(key, event.target.value)}
        {...rest}
      />
    ),
    sw: (key: Key, name: string, sub?: ReactNode, disabled?: boolean) => (
      <Sw
        name={name}
        sub={sub}
        checked={Boolean(draft[key])}
        disabled={disabled}
        onChange={(checked) => patch(key, checked)}
      />
    ),
    pick: (
      key: Key,
      label: string,
      options: Option<string>[],
      hint?: ReactNode
    ) => (
      <SelField
        label={label}
        hint={hint}
        value={String(draft[key] ?? '')}
        options={options}
        onChange={(value) => patch(key, value)}
      />
    ),
    choice: (
      key: Key,
      title: string,
      options: {
        value: string;
        label: ReactNode;
        sub?: ReactNode;
        icon?: LucideIcon;
      }[]
    ) => (
      <Choice
        title={title}
        value={String(draft[key] ?? '')}
        options={options}
        onChange={(value) => patch(key, value)}
      />
    ),
  };
};

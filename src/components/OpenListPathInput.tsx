'use client';

import type { ReactNode } from 'react';

import { MAIN_SOURCE_NAME } from '@/lib/openlist-sources';

import { Field, Sel } from '@/components/ui';

export const openListLabel = (name: string) =>
  name === MAIN_SOURCE_NAME ? '主要伺服器' : name;

/**
 * 選伺服器＋填資料夾路徑，存成一串：主要伺服器只存路徑，其他的存「名稱@路徑」。
 * @ 前面剛好是知道的伺服器名稱才拆開，其他的整串都當路徑。
 */
export default function OpenListPathInput({
  value,
  onChange,
  sourceNames,
  label,
  every,
  placeholder = '/',
  autoFocus,
  last,
}: {
  value: string;
  onChange: (value: string) => void;
  /** 可以選的伺服器，主要伺服器在最前面。沒有就只填路徑 */
  sourceNames: string[];
  /** 唸給螢幕報讀器聽的欄位名稱 */
  label: string;
  /** 多一個「每一台」：只存路徑，選主要伺服器時也要寫出名稱 */
  every?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  /** 排在最後的按鈕 */
  last?: ReactNode;
}) {
  const at = value.indexOf('@');
  const name = at > 0 ? value.slice(0, at).trim() : '';
  const known = sourceNames.includes(name);
  const plain = every ? '' : MAIN_SOURCE_NAME;
  const source = known ? name : plain;
  const path = known ? value.slice(at + 1) : value;
  const emit = (nextSource: string, nextPath: string) =>
    onChange(nextSource === plain ? nextPath : `${nextSource}@${nextPath}`);

  const field = (
    <Field
      aria-label={label}
      value={path}
      placeholder={placeholder}
      autoFocus={autoFocus}
      spellCheck={false}
      onChange={(event) => emit(source, event.target.value)}
    />
  );
  if (!sourceNames.length) return field;
  return (
    <div className={last ? 'ui-ab-pf' : 'ui-ab-pf ui-one'}>
      <Sel
        label='在'
        value={source}
        options={[
          ...(every ? [{ value: '', label: '每一台' }] : []),
          ...sourceNames.map((item) => ({
            value: item,
            label: openListLabel(item),
          })),
        ]}
        onChange={(next) => emit(next, path)}
      />
      {last}
      {field}
    </div>
  );
}

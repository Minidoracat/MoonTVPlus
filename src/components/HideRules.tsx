'use client';

import { type FormEvent, type ReactNode, useState } from 'react';

import { Btn, Chip, Field, Fold, List, Sw } from '@/components/ui';

export interface HideRule {
  keyword: string;
  type: 'normal' | 'regex';
  enabled: boolean;
  id?: string;
}

export const ruleName = (rule: HideRule) => {
  if (rule.type === 'normal') return `含有「${rule.keyword}」`;
  return rule.keyword === '^\\d+$' ? '只有數字' : `符合 ${rule.keyword}`;
};

/** 一個輸入框加「加入」；onAdd 回傳哪裡不對，沒有就是加好了 */
function AddField({
  label,
  placeholder,
  hint,
  onAdd,
}: {
  label: string;
  placeholder: string;
  hint?: ReactNode;
  onAdd: (text: string) => string | void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim()
      ? onAdd(text.trim()) || ''
      : '先打字，再按「加入」。';
    setError(message);
    if (!message) setText('');
  };

  return (
    <form onSubmit={submit}>
      <Field
        label={label}
        placeholder={placeholder}
        value={text}
        autoComplete='off'
        autoCapitalize='off'
        spellCheck={false}
        aria-invalid={!!error}
        onChange={(event) => {
          setText(event.target.value);
          setError('');
        }}
        hint={
          error ? (
            <span className='ui-bad-t' role='alert'>
              {error}
            </span>
          ) : (
            hint
          )
        }
        right={
          <Btn kind='q' type='submit' className='ui-pa-fb'>
            加入
          </Btn>
        }
      />
    </form>
  );
}

/** 「有這個詞的就藏起來」的規則：彈幕與集數共用同一套 */
export default function HideRules({
  rules,
  onChange,
  examples,
  children,
}: {
  rules: HideRule[];
  onChange: (rules: HideRule[]) => void;
  /** 按了就加進去的例子 */
  examples: string[];
  /** 接在「再加一個字詞」下面 */
  children?: ReactNode;
}) {
  const add = (type: HideRule['type']) => (keyword: string) => {
    if (rules.some((rule) => rule.type === type && rule.keyword === keyword)) {
      return '已經有這一種了。';
    }
    if (type === 'regex') {
      try {
        new RegExp(keyword);
      } catch {
        return '這條規則的寫法不對，請檢查括號和符號。';
      }
    }
    onChange([
      ...rules,
      { keyword, type, enabled: true, id: Date.now().toString() },
    ]);
  };
  const unused = examples.filter(
    (word) => !rules.some((rule) => rule.keyword === word)
  );

  return (
    <>
      {rules.length > 0 ? (
        <List>
          {rules.map((rule, index) => (
            <div key={`${rule.type}${rule.keyword}`} className='ui-pa-rule'>
              <Sw
                name={ruleName(rule)}
                sub={
                  rule.type === 'regex'
                    ? rule.keyword === '^\\d+$'
                      ? '例：「666」'
                      : '正規表示式'
                    : undefined
                }
                checked={rule.enabled}
                onChange={(enabled) =>
                  onChange(
                    rules.map((item, i) =>
                      i === index ? { ...item, enabled } : item
                    )
                  )
                }
              />
              <Btn
                kind='q'
                className='ui-dt'
                aria-label={`刪除規則 ${ruleName(rule)}`}
                onClick={() => onChange(rules.filter((_, i) => i !== index))}
              >
                刪除
              </Btn>
            </div>
          ))}
        </List>
      ) : (
        <p className='ui-dim'>還沒有規則，全部都會出現。</p>
      )}
      <div className='ui-pa-add'>
        <AddField
          label='再加一個字詞'
          placeholder='有這個詞的就藏起來'
          onAdd={add('normal')}
        />
        {unused.length > 0 && (
          <div className='ui-row' role='group' aria-label='常見的例子'>
            <span className='ui-dim'>例如</span>
            {unused.map((word) => (
              <Chip key={word} onClick={() => add('normal')(word)}>
                {word}
              </Chip>
            ))}
          </div>
        )}
        {children}
        <Fold title='進階' sub='會寫正規表示式的人才需要'>
          <AddField
            label='自己寫規則'
            placeholder='^\d+$'
            hint='例：^\d+$ 就是「只有數字」'
            onAdd={add('regex')}
          />
        </Fold>
      </div>
    </>
  );
}

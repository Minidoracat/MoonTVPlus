'use client';

import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useTheme } from 'next-themes';
import { type CSSProperties, useEffect, useId, useState } from 'react';

import {
  setPalette,
  setTextSize,
  TEXT_SIZES,
  useAppearance,
} from '@/lib/appearance';

import {
  isTraditionalChineseEnabled,
  setTraditionalChineseEnabled,
} from '@/components/TraditionalChineseProvider';
import { Tabs } from '@/components/ui';

import { type PaletteTokens, getPalette, PALETTES } from '@/styles/palettes';

/** 「字和顏色」的四列，設定頁和帳號頁共用，直接放進 <List> */
export function TextSizeRow() {
  const { size } = useAppearance();
  return (
    <div className='ui-li ui-sa-in' data-act='size'>
      <span className='ui-li-t'>
        <b>字的大小</b>
        <small>只改這台裝置</small>
      </span>
      <Tabs
        seg
        label='字的大小'
        items={TEXT_SIZES}
        value={size}
        onChange={setTextSize}
      />
    </div>
  );
}

export function ThemeRow() {
  const { theme, setTheme } = useTheme();
  // 伺服器不知道這台選了什麼，畫面接手後才標出來
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <div className='ui-li ui-sa-in'>
      <span className='ui-li-t'>
        <b>外觀</b>
        <small>覺得太亮就選深色</small>
      </span>
      <Tabs
        seg
        label='外觀'
        items={[
          { value: 'system', label: '跟著裝置' },
          { value: 'light', label: '淺色' },
          { value: 'dark', label: '深色' },
        ]}
        value={ready ? theme ?? 'system' : ''}
        onChange={setTheme}
      />
    </div>
  );
}

export function LanguageRow() {
  const [language, setLanguage] = useState('');
  useEffect(
    () => setLanguage(isTraditionalChineseEnabled() ? 'zh-TW' : 'zh-CN'),
    []
  );
  return (
    <div className='ui-li ui-sa-in'>
      <span className='ui-li-t'>
        <b>介面語言</b>
        <small>只改這台裝置</small>
      </span>
      {/* 兩個語言的名字各用自己的字，不跟著繁簡轉換 */}
      <span className='ui-sa-lg' translate='no'>
        <Tabs
          seg
          label='介面語言'
          items={[
            { value: 'zh-TW', label: '繁體中文' },
            { value: 'zh-CN', label: '简体中文' },
          ]}
          value={language}
          onChange={(value) => {
            if (value !== language) {
              setTraditionalChineseEnabled(value === 'zh-TW');
            }
          }}
        />
      </span>
    </div>
  );
}

const swatch = (tokens: PaletteTokens) =>
  Object.fromEntries(
    Object.entries(tokens).map(([name, color]) => [`--${name}`, color])
  ) as CSSProperties;

export function PaletteRow() {
  const { palette } = useAppearance();
  const name = useId();
  return (
    <div className='ui-li ui-sa-pal'>
      <span className='ui-li-t'>
        <b>配色</b>
        <small>{getPalette(palette).note}</small>
      </span>
      <div className='ui-sa-pls' role='radiogroup' aria-label='配色'>
        {PALETTES.map(({ id, name: label, light, dark }) => (
          <label key={id} className={clsx(id === palette && 'ui-on')}>
            <input
              type='radio'
              className='ui-vh'
              name={name}
              checked={id === palette}
              onChange={() => setPalette(id)}
            />
            {[light, dark].map((tokens) => (
              <span
                key={tokens === light ? 'l' : 'd'}
                className={`ui-sa-sw ui-when-${tokens === light ? 'l' : 'd'}`}
                style={swatch(tokens)}
                aria-hidden
              >
                <i />
                <i />
                <i />
              </span>
            ))}
            <b>
              {label}
              {id === palette && <Check className='ui-ic' aria-hidden />}
            </b>
          </label>
        ))}
      </div>
    </div>
  );
}

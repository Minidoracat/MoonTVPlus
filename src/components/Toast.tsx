'use client';

import { useEffect } from 'react';

import { toast } from './ui/overlay';

export interface ToastProps {
  message: string;
  type?: 'success' | 'error' | 'info';
  duration?: number;
  onClose?: () => void;
}

/** 舊畫面的寫法；新的直接呼叫 toast()。提示都畫在根版面的 UiHost */
export default function Toast({ message, type, onClose }: ToastProps) {
  useEffect(() => {
    toast(message, { bad: type === 'error' });
    onClose?.();
    // onClose 每次重畫都是新的函式，同一句不要再跳一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, type]);
  return null;
}

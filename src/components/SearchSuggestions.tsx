'use client';

import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Act } from '@/components/ui';

/** 建議裡和打的字一樣的那一段用粗體 */
function Marked({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return <>{text}</>;
  const end = at + query.length;
  return (
    <>
      {text.slice(0, at)}
      <b>{text.slice(at, end)}</b>
      {text.slice(end)}
    </>
  );
}

/** 打字時的建議，放在 SearchBox 裡面 */
export default function SearchSuggestions({
  query,
  isVisible,
  onSelect,
  onClose,
}: {
  query: string;
  isVisible: boolean;
  onSelect: (suggestion: string) => void;
  onClose: () => void;
}) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const text = query.trim();

  useEffect(() => {
    if (!isVisible || !text) {
      setSuggestions([]);
      return undefined;
    }
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search/suggestions?q=${encodeURIComponent(text)}`,
          { signal: request.signal }
        );
        if (!response.ok) return;
        const data: { suggestions: { text: string }[] } = await response.json();
        setSuggestions(data.suggestions.map((item) => item.text));
      } catch {
        // 建議拿不到就不出現，照樣可以自己找
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [text, isVisible]);

  useEffect(() => {
    if (!isVisible) return undefined;
    const onPress = (event: PointerEvent) => {
      const box = list.current?.closest('form');
      if (box && !box.contains(event.target as Node)) close.current();
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [isVisible]);

  if (!isVisible || !suggestions.length) return null;
  return (
    <div ref={list} className='ui-fa-sug' role='listbox' aria-label='建議'>
      {suggestions.map((suggestion) => (
        <Act
          key={suggestion}
          role='option'
          aria-selected={false}
          onClick={() => onSelect(suggestion)}
        >
          <Search className='ui-ic' aria-hidden />
          <span>
            <Marked text={suggestion} query={text} />
          </span>
        </Act>
      ))}
    </div>
  );
}

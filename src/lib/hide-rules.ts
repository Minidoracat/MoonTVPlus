import {
  convertDanmakuText as toSimplified,
  loadTraditionalToSimplifiedConverter,
} from './danmaku/traditional-to-simplified';

interface HideRule {
  keyword: string;
  type: 'normal' | 'regex';
  enabled: boolean;
}

/**
 * 「有這個詞就藏起來」的比對，彈幕和集名共用。
 * 規則常用繁體打，彈幕和標題大多是簡體，所以原文對一次，兩邊都轉成簡體再對一次。
 * 要先載好轉換表（loadTraditionalToSimplifiedConverter），沒載好就只對原文。
 */
export const hideMatcher = (rules: HideRule[]) => {
  const tests = rules
    .filter((rule) => rule.enabled)
    .flatMap(({ keyword, type }) => {
      const simple = toSimplified(keyword);
      if (type === 'normal') {
        return (text: string, simpleText: string) =>
          text.includes(keyword) || simpleText.includes(simple);
      }
      try {
        const same = new RegExp(keyword);
        const converted = new RegExp(simple);
        return (text: string, simpleText: string) =>
          same.test(text) || converted.test(simpleText);
      } catch (error) {
        console.error('不想看到的字寫錯了:', error);
        return [];
      }
    });
  return (text: string) => {
    if (tests.length === 0) return false;
    const simpleText = toSimplified(text);
    return tests.some((test) => test(text, simpleText));
  };
};

/** 拿掉不想看到的彈幕 */
export async function dropHidden<T extends { text: string }>(
  items: T[],
  rules: HideRule[] = []
): Promise<T[]> {
  if (!rules.some((rule) => rule.enabled)) return items;
  await loadTraditionalToSimplifiedConverter();
  const hides = hideMatcher(rules);
  return items.filter(({ text }) => !hides(text));
}

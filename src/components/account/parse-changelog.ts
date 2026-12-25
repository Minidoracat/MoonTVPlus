import type { ChangelogEntry } from '@/lib/changelog';

const LISTS = { Added: 'added', Changed: 'changed', Fixed: 'fixed' } as const;

/** 讀專案網頁上的 CHANGELOG，格式和 scripts/convert-changelog.js 讀的一樣 */
export const parseChangelog = (text: string): ChangelogEntry[] => {
  const entries: ChangelogEntry[] = [];
  let entry: ChangelogEntry | undefined;
  let list: string[] = [];
  text.split('\n').forEach((raw) => {
    const line = raw.trim();
    const head = line.match(/^## \[([\d.]+)\] - (\d{4}-\d{2}-\d{2})$/);
    const section = line.match(/^### (Added|Changed|Fixed)$/);
    if (head) {
      const [, version, date] = head;
      entry = { version, date, added: [], changed: [], fixed: [] };
      entries.push(entry);
      // 沒寫分類的內容算「改進」
      list = entry.changed;
    } else if (section && entry) {
      list = entry[LISTS[section[1] as keyof typeof LISTS]];
    } else if (line.startsWith('- ')) {
      list.push(line.slice(2));
    }
  });
  return entries;
};

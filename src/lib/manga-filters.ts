import {
  type MangaFilterGroupOption,
  type MangaFilterSelection,
  type MangaSourceFilterOption,
  isSameFilterControl,
  upsertFilterSelection,
} from '@/lib/manga.types';

/** 「全部」「不限」這種選了等於沒選的項目 */
export const NEUTRAL_OPTION = /^(全部|不限|所有|无|無|all|none|不查看.*)$/i;

/** 這一組能選的項目；是非開關只有自己一個 */
export function mangaFilterOptions(
  filter: MangaSourceFilterOption
): MangaFilterGroupOption[] {
  switch (filter.kind) {
    case 'group':
      return filter.options;
    case 'checkbox':
      return [{ name: filter.name, position: 0 }];
    default:
      return filter.values.map((name, position) => ({ name, position }));
  }
}

/** 第一項就是「全部」的單選：沒選時亮著它，選它等於取消 */
const hasNeutral = (filter: MangaSourceFilterOption) =>
  'values' in filter && NEUTRAL_OPTION.test(filter.values[0]?.trim() ?? '');

/** 真的選了哪幾個（「全部」不算） */
function pickedOf(
  filter: MangaSourceFilterOption,
  selections: MangaFilterSelection[]
): number[] {
  const current = selections.find((item) => isSameFilterControl(item, filter));
  if (!current) return [];
  if (current.kind === 'group') return current.positions;
  if (current.kind === 'checkbox') return current.checked ? [0] : [];
  return [current.index];
}

/** 畫面上要亮著哪幾個 */
export function litMangaOptions(
  filter: MangaSourceFilterOption,
  selections: MangaFilterSelection[]
): number[] {
  const picked = pickedOf(filter, selections);
  return picked.length === 0 && hasNeutral(filter) ? [0] : picked;
}

/** 按一下某個項目：多選是加入或拿掉，單選是換過去、再按一次取消 */
export function toggleMangaFilter(
  prev: MangaFilterSelection[],
  filter: MangaSourceFilterOption,
  position: number
): MangaFilterSelection[] {
  const picked = pickedOf(filter, prev);
  const active = picked.includes(position);
  if (filter.kind === 'group') {
    const positions = active
      ? picked.filter((item) => item !== position)
      : [...picked, position];
    // 全部拿掉就不送這一組，空清單在來源那邊是別的意思
    return upsertFilterSelection(
      prev,
      filter,
      positions.length > 0
        ? { position: filter.position, kind: 'group', positions }
        : null
    );
  }
  if (active || (position === 0 && hasNeutral(filter))) {
    return upsertFilterSelection(prev, filter, null);
  }
  const base = { position: filter.position };
  switch (filter.kind) {
    case 'sort':
      return upsertFilterSelection(prev, filter, {
        ...base,
        kind: 'sort',
        index: position,
        ascending: false,
      });
    case 'select':
      return upsertFilterSelection(prev, filter, {
        ...base,
        kind: 'select',
        index: position,
      });
    case 'group_select':
      return upsertFilterSelection(prev, filter, {
        ...base,
        kind: 'group_select',
        innerPosition: filter.innerPosition,
        index: position,
      });
    case 'checkbox':
      return upsertFilterSelection(prev, filter, {
        ...base,
        kind: 'checkbox',
        checked: true,
      });
  }
}

/** 已選的條件，一個一個列出來 */
export function listMangaConditions(
  filters: MangaSourceFilterOption[],
  selections: MangaFilterSelection[]
): { filter: MangaSourceFilterOption; position: number; name: string }[] {
  return filters.flatMap((filter) => {
    const picked = pickedOf(filter, selections);
    return mangaFilterOptions(filter)
      .filter((option) => picked.includes(option.position))
      .map(({ name, position }) => ({ filter, position, name }));
  });
}

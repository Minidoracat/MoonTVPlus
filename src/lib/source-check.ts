export type SourceState = 'ok' | 'empty' | 'bad';

export interface SourceCheck {
  checkedAt: number | null;
  /** 連不上、而且還開著的來源 */
  bad: { key: string; name: string }[];
  results: Record<string, SourceState>;
}

interface CheckedSource {
  key: string;
  name: string;
  api: string;
  disabled?: boolean;
}

/** 存在伺服器的樣子：連當時的網址一起記，網址換過的舊結果就不算數 */
interface SavedCheck {
  checkedAt: number;
  sources: Record<string, { api: string; state: SourceState }>;
}

const STATES: unknown[] = ['ok', 'empty', 'bad'];

export const packSourceCheck = (
  results: Record<string, unknown>,
  sources: CheckedSource[],
  checkedAt: number
): string => {
  const saved: SavedCheck = { checkedAt, sources: {} };
  sources.forEach(({ key, api }) => {
    const state = Object.hasOwn(results, key) ? results[key] : undefined;
    if (STATES.includes(state)) {
      saved.sources[key] = { api, state: state as SourceState };
    }
  });
  return JSON.stringify(saved);
};

export const readSourceCheck = (
  raw: string | null,
  sources: CheckedSource[]
): SourceCheck => {
  if (!raw) return { checkedAt: null, bad: [], results: {} };
  const saved = JSON.parse(raw) as SavedCheck;
  const valid = sources.filter(
    ({ key, api }) =>
      Object.hasOwn(saved.sources, key) && saved.sources[key].api === api
  );
  return {
    checkedAt: saved.checkedAt,
    bad: valid
      .filter(
        ({ key, disabled }) => !disabled && saved.sources[key].state === 'bad'
      )
      .map(({ key, name }) => ({ key, name })),
    results: Object.fromEntries(
      valid.map(({ key }) => [key, saved.sources[key].state])
    ),
  };
};

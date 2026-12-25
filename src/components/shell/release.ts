export interface Release {
  version: string;
  /** 新增、變更、修正都放在一起 */
  items: string[];
}

/** 從上游的 CHANGELOG 讀出最上面（最新）那一版 */
export const latestRelease = (changelog: string): Release | null => {
  const [, version, body] =
    changelog.match(
      /^## \[([^\]]+)\][^\n]*\n([\s\S]*?)(?=^## \[|(?![\s\S]))/m
    ) ?? [];
  if (!version) return null;
  return {
    version,
    items: Array.from(body.matchAll(/^\s*- (.+)$/gm), ([, item]) =>
      item.replace(/<[^>]+>/g, '').trim()
    ),
  };
};

import { MAIN_SOURCE_NAME } from '@/lib/openlist-sources';

interface Named {
  /** was 是路徑裡現在用的名稱，新加的一台是空字串 */
  servers: { was: string; name: string }[];
  folders: string[];
  offline: string;
  rules: { path: string }[];
}

/**
 * 備用伺服器改名後，路徑前面的「名稱@」一起換成新的。
 * 名稱還不能用的（沒填、有 @、和別台一樣）先不換；全部一次換，兩台互換名稱才對得上。
 */
export function syncServerNames<T extends Named>(draft: T): T {
  const { servers, folders, offline, rules } = draft;
  const next = servers.map(({ was, name: typed }) => {
    const name = typed.trim();
    return !name || name.includes('@') || name === MAIN_SOURCE_NAME
      ? was
      : name;
  });
  // 撞名的先留著原本的名稱；留著以後可能又和別台撞到，所以要一直看到沒有為止
  for (;;) {
    const clash = next.findIndex(
      (name, at) =>
        name !== servers[at].was &&
        next.indexOf(name) !== next.lastIndexOf(name)
    );
    if (clash < 0) break;
    next[clash] = servers[clash].was;
  }
  if (next.every((name, at) => name === servers[at].was)) return draft;

  const renamed = new Map(servers.map(({ was }, at) => [was, next[at]]));
  const move = (path: string) => {
    const at = path.indexOf('@');
    const name = at > 0 && renamed.get(path.slice(0, at).trim());
    return name ? name + path.slice(at) : path;
  };
  return {
    ...draft,
    servers: servers.map((server, at) => ({ ...server, was: next[at] })),
    folders: folders.map(move),
    offline: move(offline),
    rules: rules.map((rule) => ({ ...rule, path: move(rule.path) })),
  };
}

import 'server-only';

import { getConfig } from '@/lib/config';

/** 站長在後台「投到電視」設的：整站開關、不給用的帳號（一行一個） */
export async function canCastToTV(username: string): Promise<boolean> {
  const { Enabled = true, DenyUsers = '' } =
    (await getConfig()).TVCastConfig ?? {};
  return (
    Enabled && !DenyUsers.split('\n').some((name) => name.trim() === username)
  );
}

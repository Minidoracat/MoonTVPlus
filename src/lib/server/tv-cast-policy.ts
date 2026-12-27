import 'server-only';

import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { splitKey } from '@/lib/film';
import { canSeeAdultVideo } from '@/lib/permissions';
import {
  type CastNow,
  type CastShare,
  type CastTV,
  castShareKey,
} from '@/lib/tv-cast';

/** 站長在後台「投到電視」設的：整站開關、不給用的帳號（一行一個） */
export async function canCastToTV(username: string): Promise<boolean> {
  const { Enabled = true, DenyUsers = '' } =
    (await getConfig()).TVCastConfig ?? {};
  return (
    Enabled && !DenyUsers.split('\n').some((name) => name.trim() === username)
  );
}

/** 還沒到期的授權 */
export async function getCastShares(owner: string): Promise<CastShare[]> {
  const saved = await db.getGlobalValue(castShareKey(owner));
  const shares: CastShare[] = saved ? JSON.parse(saved) : [];
  return shares.filter(({ until }) => !until || until > Date.now());
}

/** 帳號什麼時候建立的；沒有這個帳號、停用的是 null。站長可能不在資料庫裡，一律當 0 */
export async function accountSince(username: string): Promise<number | null> {
  if (username === process.env.USERNAME) return 0;
  const info = await db.getUserInfoV2(username);
  return info && !info.banned ? info.created_at : null;
}

/** 這位主人的電視，me 現在能不能用 */
export async function canUseTVOf(owner: string, me: string): Promise<boolean> {
  if (owner === me) return true;
  const share = (await getCastShares(owner)).find(({ user }) => user === me);
  return Boolean(share) && share?.since === (await accountSince(me));
}

/** 特殊來源的片一律當成人片 */
export const isSpecialSource = async (source: string) =>
  Boolean((await getConfig()).SpecialSourceApis?.includes(source));

/** hub 裡的一台電視 */
export type HubTV = Omit<CastTV, 'owner' | 'device'> & {
  owner: string;
  device: string;
};

/** 給 me 看的樣子：是誰的、誰投的只有不是自己時才寫；成人片不讓別人看到是哪一部，自己開著安全模式也不寫 */
export async function castTVFor(
  me: string,
  { owner, device, now, ended, ...tv }: HubTV
): Promise<CastTV> {
  const show = async <T extends CastNow | null | undefined>(cast: T) => {
    if (!cast) return cast;
    const by = cast.by || owner;
    const mine = by === me;
    // 舊版 App 不會說是不是成人片，不確定就不給別人看
    const adult =
      (await isSpecialSource(splitKey(cast.key).source)) ||
      (mine ? cast.adult : cast.adult !== false);
    const hidden = adult && !(mine && (await canSeeAdultVideo(me)));
    return {
      ...cast,
      by: mine ? undefined : by,
      adult: undefined,
      ...(hidden && { hidden, key: '', title: '', episode: '' }),
    };
  };
  return {
    ...tv,
    ...(owner === me ? { device } : { owner }),
    now: await show(now),
    ended: (await show(ended)) ?? undefined,
  };
}

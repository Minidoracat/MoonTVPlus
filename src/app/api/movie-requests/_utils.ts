import { getStorage } from '@/lib/db';
import type { MovieRequest } from '@/lib/types';

/** 現在是不是站長或沒停用的管理員。cookie 裡的身分是登入那時的，不能拿來判斷 */
export const isManager = async (username: string) => {
  if (username === process.env.USERNAME) return true;
  const user = await getStorage().getUserInfoV2?.(username);
  return (
    !!user && !user.banned && (user.role === 'admin' || user.role === 'owner')
  );
};

/** 求片人的帳號只給站長和管理員看，其他人只拿得到人數 */
export const hideNames = (
  request: MovieRequest,
  manager: boolean
): MovieRequest => (manager ? request : { ...request, requestedBy: [] });

import type { AuthInfo } from '@/lib/auth';
import type { MovieRequest } from '@/lib/types';

/** 求片人的帳號只給站長和管理員看，其他人只拿得到人數 */
export const hideNames = (
  request: MovieRequest,
  role: AuthInfo['role']
): MovieRequest =>
  role === 'owner' || role === 'admin'
    ? request
    : { ...request, requestedBy: [] };

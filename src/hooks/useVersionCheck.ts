import { useEffect, useState } from 'react';

import { checkForUpdates, UpdateStatus } from '@/lib/version_check';

let checking: Promise<UpdateStatus> | undefined;

/** 上游有沒有新版；整個分頁只問一次 */
export const useVersionCheck = () => {
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    checking ??= checkForUpdates();
    void checking.then(setUpdateStatus);
  }, []);
  return { updateStatus, isChecking: updateStatus === null };
};

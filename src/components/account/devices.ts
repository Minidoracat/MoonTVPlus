import { type LucideIcon, Monitor, Smartphone, Tablet, Tv } from 'lucide-react';

import { useMe } from './AccountFrame';
import { useLoad } from './useLoad';

interface Device {
  tokenId: string;
  deviceInfo: string;
  createdAt: number;
  lastUsed: number;
  isCurrent: boolean;
}

/** 伺服器記的是「Chrome on Windows」、「Safari」或「Chrome on TV」，改成系統在前、瀏覽器在後；認不出的部分拿掉 */
export const nameOf = (info: string) =>
  info
    .split(' on ')
    .filter((part) => part && !part.startsWith('Unknown'))
    .map((part) => (part === 'TV' ? '電視' : part))
    .reverse()
    .join('　') || '認不出的裝置';

export const iconOf = (info: string): LucideIcon => {
  if (/oriontv| on TV$/i.test(info)) return Tv;
  if (/tablet|ipad/i.test(info)) return Tablet;
  return /mobile|iphone|ios|android/i.test(info) ? Smartphone : Monitor;
};

/** 登入中的裝置：這台排第一，其他照最後使用的時間 */
export const useDevices = () => {
  const { accounts } = useMe();
  const { data, setData, failed, load } = useLoad<{ devices: Device[] }>(
    accounts ? '/api/auth/devices' : null
  );
  return {
    devices: data?.devices
      .slice()
      .sort(
        (a, b) =>
          Number(b.isCurrent) - Number(a.isCurrent) || b.lastUsed - a.lastUsed
      )
      .map((device) => ({
        ...device,
        icon: iconOf(device.deviceInfo),
        name: nameOf(device.deviceInfo),
      })),
    remove: (tokenId: string) =>
      setData(
        (old) =>
          old && {
            devices: old.devices.filter((device) => device.tokenId !== tokenId),
          }
      ),
    // 正在用的這台一定在裡面，一台都沒有就是伺服器沒讀到
    failed: failed || data?.devices.length === 0,
    load,
  };
};

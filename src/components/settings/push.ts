/** 這台裝置的瀏覽器通知：打開和關閉。失敗會丟 Error，message 就是給人看的字 */
export interface PushStatus {
  configured: boolean;
  publicKey: string | null;
  /** 這次登入有沒有記下這台裝置；沒有就不能開 */
  hasDeviceToken: boolean;
  pushNotifications: boolean;
}

export const PUSH_API = '/api/notifications/push';

export const pushSupported = () =>
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

const send = async (method: 'POST' | 'DELETE', body: unknown) => {
  const response = await fetch(PUSH_API, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('網站沒有存起來，請再試一次');
};

// 舊的 /sw.js 沒有收通知的程式，要等 /push-sw.js 接手才能訂閱
const activeWorker = async () => {
  const registration = await navigator.serviceWorker.register('/push-sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  if (!registration.installing && !registration.waiting) {
    await registration.update();
  }
  const pending = registration.installing || registration.waiting;
  if (pending && pending.state !== 'activated') {
    await new Promise<void>((resolve, reject) => {
      pending.addEventListener('statechange', () => {
        if (pending.state === 'activated') resolve();
        else if (pending.state === 'redundant') {
          reject(new Error('瀏覽器沒有準備好，重新整理網頁再試'));
        }
      });
    });
  }
  return registration;
};

const toBase64Url = (key: ArrayBuffer) =>
  btoa(String.fromCharCode(...Array.from(new Uint8Array(key))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const toBytes = (base64Url: string) =>
  Uint8Array.from(
    atob(base64Url.replace(/-/g, '+').replace(/_/g, '/')),
    (char) => char.charCodeAt(0)
  );

export const enablePush = async (publicKey: string) => {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('要在瀏覽器問的時候選「允許」才能打開');
  }
  const { pushManager } = await activeWorker();
  let subscription = await pushManager.getSubscription();
  const oldKey = subscription?.options?.applicationServerKey;
  if (subscription && (!oldKey || toBase64Url(oldKey) !== publicKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: toBytes(publicKey),
  });
  await send('POST', { enabled: true, subscription: subscription.toJSON() });
};

export const disablePush = async () => {
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  await subscription?.unsubscribe();
  await send('DELETE', { endpoint: subscription?.endpoint });
};

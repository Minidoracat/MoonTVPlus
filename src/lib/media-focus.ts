/** 同一時間只有一個東西在出聲：誰開始播就通知別人停 */
const EVENT = 'uiMediaFocus';

export type MediaOwner = 'music' | 'video' | 'read';

/** 開始出聲時呼叫 */
export const claimMediaFocus = (owner: MediaOwner) =>
  window.dispatchEvent(new CustomEvent(EVENT, { detail: owner }));

/** 別人開始出聲時停下自己；回傳取消用的函式 */
export const onMediaFocusLost = (owner: MediaOwner, stop: () => void) => {
  const handle = (event: Event) => {
    if ((event as CustomEvent<MediaOwner>).detail !== owner) stop();
  };
  window.addEventListener(EVENT, handle);
  return () => window.removeEventListener(EVENT, handle);
};

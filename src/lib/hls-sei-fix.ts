import type Hls from 'hls.js';
import type { FragmentLoaderConstructor } from 'hls.js';

/**
 * 騰訊轉檔的影片每 30 秒塞一個自家標記（SEI 5 號，內容 tx-video），標準規定至少 16 個位元組，它只有 8 個。
 * 新版 Chrome、Edge 讀到就說解碼失敗，整部播不出來。改成沒有人用的編號，解碼器會跳過，長度不變。
 * shortcut: 加密的片段在這裡還看不到內容，改不到；遇到加密又有這種標記的來源，要改在 hls.js 解密之後做
 */
export const fixShortSei = (data: ArrayBuffer) => {
  const bytes = new Uint8Array(data);
  for (let i = bytes.indexOf(6, 3); i > 0; i = bytes.indexOf(6, i + 1)) {
    if (
      bytes[i - 1] === 1 &&
      bytes[i - 2] === 0 &&
      bytes[i - 3] === 0 &&
      bytes[i + 1] === 5 &&
      bytes[i + 2] < 16
    ) {
      bytes[i + 1] = 0xfe;
    }
  }
};

/** 給 hls.js 的 fLoader：片段抓到以後先過 fixShortSei */
export const seiFixLoader = (HlsLib: typeof Hls) =>
  class extends HlsLib.DefaultConfig.loader {
    load(
      ...[context, config, callbacks]: Parameters<
        InstanceType<typeof HlsLib.DefaultConfig.loader>['load']
      >
    ) {
      super.load(context, config, {
        ...callbacks,
        onSuccess: (response, ...rest) => {
          if (response.data instanceof ArrayBuffer) fixShortSei(response.data);
          callbacks.onSuccess(response, ...rest);
        },
      });
    }
  } as unknown as FragmentLoaderConstructor;

/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';
import 'server-only';

import { verifyPlaybackToken } from './playback-token';

/** 一台電視同時幾條、一分鐘幾次。正常播放同時 2–4 條、一分鐘幾十次 */
const MAX_OPEN = 6;
const MAX_PER_MINUTE = 600;

const usage = new Map<string, { open: number; count: number; since: number }>();

/** 投到電視的代理流量上限，免得通行碼外流後被拿去大量轉送。不綁裝置的（Safari）不限 */
export async function limitDevice(
  request: NextRequest,
  run: () => Promise<Response>
): Promise<Response> {
  const device = verifyPlaybackToken(request.nextUrl.searchParams.get('pt'))
    ?.sub?.tokenId;
  if (!device) return run();

  const now = Date.now();
  const used = usage.get(device) ?? { open: 0, count: 0, since: now };
  usage.set(device, used);
  if (now - used.since >= 60_000) {
    used.count = 0;
    used.since = now;
  }
  if (used.open >= MAX_OPEN || used.count >= MAX_PER_MINUTE) {
    console.warn(
      `[TVCast] 電視 ${device.slice(0, 8)} 超過上限：同時 ${used.open} 條、這分鐘 ${used.count} 次`
    );
    return NextResponse.json({ error: '请求太频繁' }, { status: 429 });
  }

  used.open++;
  used.count++;
  let open = true;
  const release = () => {
    if (open) used.open--;
    open = false;
  };
  // 還沒回應就斷線時，Next 不會碰回應的內容，下面的 cancel 等不到
  request.signal.addEventListener('abort', release, { once: true });
  if (request.signal.aborted) release();

  let response: Response;
  try {
    response = await run();
  } catch (error) {
    release();
    throw error;
  }
  if (!response.body) {
    release();
    return response;
  }
  // 傳完、來源中斷、電視不要了，都要把這條還回去
  const counted = new TransformStream<Uint8Array, Uint8Array>({
    flush: release,
    cancel: release,
  } as Transformer<Uint8Array, Uint8Array>);
  return new Response(response.body.pipeThrough(counted), response);
}

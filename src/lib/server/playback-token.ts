import { createHmac, timingSafeEqual } from 'crypto';
import 'server-only';

import { isAccessTokenInvalidated } from '@/lib/access-token-invalidation';

// AirPlay 接收端（Fire TV / ExoPlayer）不带 Cookie，改用短期签名令牌访问免 Cookie 的代理路由。
const PLAYBACK_TOKEN_PURPOSE = 'airplay-proxy';
export const PLAYBACK_TOKEN_TTL_SECONDS = 2 * 60 * 60;

/** 投到電視用的那種：綁一台裝置，登出那台或停用帳號就失效 */
interface TokenDevice {
  username: string;
  tokenId: string;
}

interface PlaybackTokenPayload {
  exp: number;
  purpose: string;
  sub?: TokenDevice & { timestamp: number };
}

function getSecret(): string | null {
  const secret = process.env.PLAYBACK_PROXY_SECRET;
  return secret && secret.trim() ? secret : null;
}

function sign(encodedPayload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(encodedPayload).digest();
}

function seal(payload: object, secret: string): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = sign(encodedPayload, secret).toString('base64url');
  return `${encodedPayload}.${signature}`;
}

/** 签名不对、过期、不是这个用途的都是 null */
function unseal<T extends { exp: number; purpose: string }>(
  token: unknown,
  purpose: string
): T | null {
  const secret = getSecret();
  if (!secret || typeof token !== 'string') return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSignature] = parts;

  const expected = sign(encodedPayload, secret);
  const actual = Buffer.from(encodedSignature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as T;
    return payload.purpose === purpose &&
      typeof payload.exp === 'number' &&
      payload.exp > Math.floor(Date.now() / 1000)
      ? payload
      : null;
  } catch {
    return null;
  }
}

/** 家人投到主人的電視：電視登入的是主人，憑這張票才能把看到哪寫給投的人 */
interface CastTicket {
  exp: number;
  purpose: string;
  by: string;
  /** by 那個帳號什麼時候建立的。刪掉後有人用同名註冊的不能寫 */
  since: number | null;
  owner: string;
  key: string;
}

const CAST_TICKET_PURPOSE = 'cast-progress';
/** 暫停好幾天再看完也寫得回去 */
const CAST_TICKET_TTL_SECONDS = 7 * 24 * 60 * 60;

export function issueCastTicket(
  cast: Omit<CastTicket, 'exp' | 'purpose'>
): string | null {
  const secret = getSecret();
  if (!secret) return null;
  const exp = Math.floor(Date.now() / 1000) + CAST_TICKET_TTL_SECONDS;
  return seal({ ...cast, exp, purpose: CAST_TICKET_PURPOSE }, secret);
}

/** 是誰投的。不是這個主人、這部片的票就是 null */
export function readCastTicket(
  ticket: unknown,
  owner: string,
  key: string
): CastTicket | null {
  const cast = unseal<CastTicket>(ticket, CAST_TICKET_PURPOSE);
  return cast && cast.owner === owner && cast.key === key ? cast : null;
}

/** 签发令牌；未配置 PLAYBACK_PROXY_SECRET 时返回 null。 */
export function issuePlaybackToken(
  ttlSeconds = PLAYBACK_TOKEN_TTL_SECONDS,
  device?: TokenDevice
): { token: string; expiresAt: number } | null {
  const secret = getSecret();
  if (!secret) return null;

  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload: PlaybackTokenPayload = {
    exp,
    purpose: PLAYBACK_TOKEN_PURPOSE,
    sub: device && { ...device, timestamp: Date.now() },
  };
  return { token: seal(payload, secret), expiresAt: exp };
}

/** 校验签名、用途与有效期，通过就回内容；未配置密钥时一律失败（null）。 */
export function verifyPlaybackToken(
  token: string | null | undefined
): PlaybackTokenPayload | null {
  const payload = unseal<PlaybackTokenPayload>(token, PLAYBACK_TOKEN_PURPOSE);
  return payload?.sub && isAccessTokenInvalidated(payload.sub) ? null : payload;
}

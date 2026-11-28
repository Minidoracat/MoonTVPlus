import { createHmac, timingSafeEqual } from 'crypto';
import 'server-only';

// AirPlay 接收端（Fire TV / ExoPlayer）不带 Cookie，改用短期签名令牌访问免 Cookie 的代理路由。
const PLAYBACK_TOKEN_PURPOSE = 'airplay-proxy';
export const PLAYBACK_TOKEN_TTL_SECONDS = 2 * 60 * 60;

interface PlaybackTokenPayload {
  exp: number;
  purpose: string;
}

function getSecret(): string | null {
  const secret = process.env.PLAYBACK_PROXY_SECRET;
  return secret && secret.trim() ? secret : null;
}

function sign(encodedPayload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(encodedPayload).digest();
}

/** 签发令牌；未配置 PLAYBACK_PROXY_SECRET 时返回 null。 */
export function issuePlaybackToken(): { token: string; expiresAt: number } | null {
  const secret = getSecret();
  if (!secret) return null;

  const exp = Math.floor(Date.now() / 1000) + PLAYBACK_TOKEN_TTL_SECONDS;
  const payload: PlaybackTokenPayload = { exp, purpose: PLAYBACK_TOKEN_PURPOSE };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = sign(encodedPayload, secret).toString('base64url');
  return { token: `${encodedPayload}.${signature}`, expiresAt: exp };
}

/** 校验签名、用途与有效期；未配置密钥时一律失败。 */
export function verifyPlaybackToken(token: string | null | undefined): boolean {
  const secret = getSecret();
  if (!secret || !token) return false;

  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, encodedSignature] = parts;

  const expected = sign(encodedPayload, secret);
  const actual = Buffer.from(encodedSignature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return false;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<PlaybackTokenPayload>;
    return (
      payload.purpose === PLAYBACK_TOKEN_PURPOSE &&
      typeof payload.exp === 'number' &&
      payload.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

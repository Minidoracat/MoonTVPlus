import crypto from 'crypto';

import type { AuthInfo } from '@/lib/auth';

export type QrLoginStatus = 'pending' | 'scanned' | 'confirmed' | 'expired' | 'cancelled' | 'used';

export interface QrLoginSession {
  token: string;
  /** 掃不到 QR 碼時在手機上輸入的六位數字 */
  code: string;
  /** 哪個帳號輸入過號碼；別的帳號就不能再用這組 */
  claimedBy?: string;
  status: QrLoginStatus;
  createdAt: number;
  expiresAt: number;
  authToken?: string;
  userAgent?: string;
}

export type QrLoginStoreMode = 'auto' | 'memory' | 'hybrid' | 'shared';
type ResolvedQrLoginStoreMode = Exclude<QrLoginStoreMode, 'auto'>;
type QrLoginStorageAdapter = {
  hSet?: (key: string, field: string, value: string) => Promise<unknown>;
  hGet?: (key: string, field: string) => Promise<string | null>;
  hGetAll?: (key: string) => Promise<Record<string, string>>;
  hDel?: (key: string, field: string) => Promise<unknown>;
};
type QrLoginStorage = { adapter?: QrLoginStorageAdapter };

type GlobalWithQr = typeof globalThis & { __moonTvQrLoginStore?: Map<string, QrLoginSession> };

const g = globalThis as GlobalWithQr;
export const qrLoginStore = g.__moonTvQrLoginStore || new Map<string, QrLoginSession>();
g.__moonTvQrLoginStore = qrLoginStore;

const QR_LOGIN_HASH_KEY = 'qr_login_sessions';
const VALID_STORE_MODES = new Set<QrLoginStoreMode>(['auto', 'memory', 'hybrid', 'shared']);

let getStorage: (() => unknown) | null = null;

function resolveQrLoginStoreMode(): ResolvedQrLoginStoreMode {
  const configuredMode = (process.env.QR_LOGIN_STORE_MODE || 'auto').toLowerCase() as QrLoginStoreMode;
  const mode = VALID_STORE_MODES.has(configuredMode) ? configuredMode : 'auto';

  if (mode !== 'auto') return mode;

  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  const isCloudflare =
    process.env.CF_PAGES === '1' || process.env.BUILD_TARGET === 'cloudflare';

  if (storageType === 'upstash' || isCloudflare) return 'hybrid';
  return 'memory';
}

async function loadStorage(required = false) {
  try {
    if (!getStorage) {
      const db = await import('@/lib/db');
      getStorage = db.getStorage;
    }
    const storage = getStorage() as QrLoginStorage | null;
    if (storage && typeof storage.adapter?.hGet === 'function') return storage;
  } catch (error) {
    if (required) throw error;
  }

  if (required) {
    throw new Error('QR login shared storage is unavailable');
  }

  return null;
}

async function readSharedQrLoginSession(token: string, required = false) {
  const storage = await loadStorage(required);
  if (!storage || typeof storage.adapter?.hGet !== 'function') return null;

  try {
    const raw = await storage.adapter.hGet(QR_LOGIN_HASH_KEY, token);
    if (!raw) return null;
    return JSON.parse(raw) as QrLoginSession;
  } catch (error) {
    if (required) throw error;
    try {
      await storage.adapter.hDel?.(QR_LOGIN_HASH_KEY, token);
    } catch {
      // ignore best-effort cleanup failures in hybrid mode
    }
    return null;
  }
}

async function persistQrLoginSession(session: QrLoginSession) {
  const mode = resolveQrLoginStoreMode();

  if (mode !== 'shared') {
    qrLoginStore.set(session.token, session);
  }

  if (mode === 'memory') return;

  const storage = await loadStorage(mode === 'shared');
  if (!storage || typeof storage.adapter?.hSet !== 'function') {
    if (mode === 'shared') throw new Error('QR login shared storage does not support hSet');
    return;
  }

  try {
    await storage.adapter.hSet(QR_LOGIN_HASH_KEY, session.token, JSON.stringify(session));
  } catch (error) {
    if (mode === 'shared') throw error;
  }
}

async function deletePersistedQrLoginSession(token: string) {
  const mode = resolveQrLoginStoreMode();

  if (mode !== 'shared') {
    qrLoginStore.delete(token);
  }

  if (mode === 'memory') return;

  const storage = await loadStorage(mode === 'shared');
  if (!storage || typeof storage.adapter?.hDel !== 'function') {
    if (mode === 'shared') throw new Error('QR login shared storage does not support hDel');
    return;
  }

  try {
    await storage.adapter.hDel(QR_LOGIN_HASH_KEY, token);
  } catch (error) {
    if (mode === 'shared') throw error;
  }
}

const isLive = ({ status, expiresAt }: QrLoginSession) =>
  expiresAt > Date.now() && (status === 'pending' || status === 'scanned');

/** 最多留幾張票。號碼越多越容易矇到；沒登入也能一直要，不設上限會塞滿記憶體 */
const MAX_SESSIONS = 200;

/** 滿了從小的開始丟：沒用的、沒人掃的、手機正在看的、電視正要來拿的 */
const worth = ({ status, expiresAt }: QrLoginSession) =>
  expiresAt > Date.now()
    ? ['pending', 'scanned', 'confirmed'].indexOf(status) + 1
    : 0;

const newCode = (kept: QrLoginSession[]) => {
  const taken = new Set(kept.map((session) => session.code));
  let code: string;
  do {
    code = String(crypto.randomInt(1_000_000)).padStart(6, '0');
  } while (taken.has(code));
  return code;
};

export async function createQrLoginSession(ttlMs = 120_000) {
  const kept = (await cleanupQrLoginSessions()).sort(
    (a, b) => worth(a) - worth(b) || a.createdAt - b.createdAt
  );
  const extra = Math.max(0, kept.length + 1 - MAX_SESSIONS);
  for (const old of kept.splice(0, extra)) {
    await deletePersistedQrLoginSession(old.token);
  }
  const token = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  const session: QrLoginSession = {
    token,
    code: newCode(kept),
    status: 'pending',
    createdAt: now,
    expiresAt: now + ttlMs,
  };
  await persistQrLoginSession(session);
  return session;
}

export async function getQrLoginSession(token?: string | null) {
  if (!token) return null;
  const mode = resolveQrLoginStoreMode();
  let session: QrLoginSession | null = null;

  if (mode === 'memory') {
    session = qrLoginStore.get(token) || null;
  } else {
    session = await readSharedQrLoginSession(token, mode === 'shared');
    if (session && mode === 'hybrid') {
      qrLoginStore.set(token, session);
    } else if (!session && mode === 'hybrid') {
      session = qrLoginStore.get(token) || null;
    }
  }

  if (session && session.expiresAt <= Date.now() && session.status !== 'used') {
    session.status = 'expired';
    session.authToken = undefined;
    await persistQrLoginSession(session);
  }
  return session;
}

export async function saveQrLoginSession(session: QrLoginSession) {
  await persistQrLoginSession(session);
}

/** 手機來了：電視會寫「手機掃到了」。至少再留一分鐘，才來得及看清楚再按 */
const arrive = (session: QrLoginSession) => {
  if (session.status !== 'pending') return;
  session.status = 'scanned';
  session.expiresAt = Math.max(session.expiresAt, Date.now() + 60_000);
};

export async function markQrLoginScanned(token: string) {
  const session = await getQrLoginSession(token);
  if (session?.status !== 'pending') return;
  arrive(session);
  await persistQrLoginSession(session);
}

/** 誰在用手機。只用密碼的站台不檢查帳號名稱，填什麼都會過，所以全站算同一個人 */
export const qrLoginUser = ({ username }: AuthInfo) =>
  (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage'
    ? 'default'
    : username || 'default';

/** 送來的東西不是 { token: 文字 } 就是空字串 */
export const readQrLoginToken = async (request: Request): Promise<string> => {
  const body = await request.json().catch(() => null);
  return typeof body?.token === 'string' ? body.token : '';
};

/** 同一個帳號十分鐘內錯五次就擋，擋到十分鐘滿 */
const MAX_MISSES = 5;
const MISS_WINDOW_MS = 10 * 60_000;
// shortcut: 每台伺服器各自算次數，兩台同時收到同一組號碼也可能都放行；要多台一起跑時改存到共用的資料庫
const misses = new Map<string, { count: number; until: number }>();

/**
 * 用六位數字找到電視那張票。呼叫前要先確認登入過，username 是輸入的人（qrLoginUser）。
 * 猜中也不會把錯的次數歸零：不然可以用自己的電視拿新號碼來一直重算。
 */
export async function claimQrLoginCode(
  code: string,
  username: string
): Promise<{ token: string } | { left: number } | { waitSeconds: number }> {
  const now = Date.now();
  let mine = misses.get(username);
  if (!mine || mine.until <= now) {
    mine = { count: 0, until: now + MISS_WINDOW_MS };
    misses.set(username, mine);
  }
  if (mine.count >= MAX_MISSES) {
    return { waitSeconds: Math.ceil((mine.until - now) / 1000) };
  }
  // 先記一次再去查，同時送很多個也擋得住；對了才扣回來
  mine.count += 1;
  const session = (await cleanupQrLoginSessions()).find(
    (item) =>
      item.code === code &&
      isLive(item) &&
      (!item.claimedBy || item.claimedBy === username)
  );
  if (!session) {
    return mine.count < MAX_MISSES
      ? { left: MAX_MISSES - mine.count }
      : { waitSeconds: Math.ceil((mine.until - now) / 1000) };
  }
  mine.count -= 1;
  session.claimedBy = username;
  arrive(session);
  await persistQrLoginSession(session);
  return { token: session.token };
}

const isDead = ({ status, expiresAt }: QrLoginSession) =>
  expiresAt + 300_000 < Date.now() || status === 'used';

/** 清掉早就過期和用過的票，把剩下的交回去 */
export async function cleanupQrLoginSessions(): Promise<QrLoginSession[]> {
  const mode = resolveQrLoginStoreMode();
  const left = new Map<string, QrLoginSession>();

  if (mode !== 'shared') {
    for (const [token, session] of Array.from(qrLoginStore.entries())) {
      if (isDead(session)) await deletePersistedQrLoginSession(token);
      else left.set(token, session);
    }
  }

  if (mode === 'memory') return Array.from(left.values());

  const storage = await loadStorage(mode === 'shared');
  if (!storage || typeof storage.adapter?.hGetAll !== 'function') {
    if (mode === 'shared') throw new Error('QR login shared storage does not support hGetAll');
    return Array.from(left.values());
  }

  let sessions: Record<string, string>;
  try {
    sessions = await storage.adapter.hGetAll(QR_LOGIN_HASH_KEY);
  } catch (error) {
    if (mode === 'shared') throw error;
    return Array.from(left.values());
  }

  for (const [token, raw] of Object.entries(sessions)) {
    try {
      const session = JSON.parse(raw as string) as QrLoginSession;
      if (isDead(session)) {
        await deletePersistedQrLoginSession(token);
        left.delete(token);
      } else {
        left.set(token, session);
      }
    } catch {
      await deletePersistedQrLoginSession(token);
    }
  }
  return Array.from(left.values());
}

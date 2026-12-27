// 投到電視的在線名單。server.js 收電視的連線，/api/tv-cast 送影片和遙控，兩邊共用同一份
// （做法同 tv-remote-hub.js）。兩份 Dockerfile 都要把這個檔案複製進去。
// eslint-disable-next-line @typescript-eslint/no-var-requires -- server.js 直接 require 這個檔案
const { createHash } = require('crypto');

const HUB_KEY = '__moonTvCastHub';
/** 電視不在線時，要播的影片留多久 */
const WAIT_MS = 60_000;
/** 等電視回「收到了」的時間 */
const REPLY_MS = 5_000;

function getTVs() {
  if (!globalThis[HUB_KEY]) globalThis[HUB_KEY] = new Map();
  return globalThis[HUB_KEY];
}

/** 手機用的代號。家人也拿得到，所以不是登入的代號；網站重啟後要一樣 */
const idOf = (username, device) =>
  createHash('sha256')
    .update(`${username}\n${device}`)
    .digest('hex')
    .slice(0, 32);

/** now：null 是沒在播，undefined 是舊版 App 不會回報。owner、device 不能直接給手機，見 route.ts */
const view = (tv) => ({
  id: tv.id,
  owner: tv.owner,
  device: tv.device,
  name: tv.name,
  online: Boolean(tv.socket),
  seenAt: tv.seenAt,
  last: tv.last,
  now: tv.now,
  ago: Date.now() - tv.nowAt,
  ended: tv.ended,
});

/** 只有主人投的新片可以等電視打開：換集過一陣子才換上去會嚇到人，家人的授權那時可能已經收回 */
const canWait = (tv, media) => !media.replaces && media.by === tv.owner;

/** 電視在播別的，要先問過（over 是問過的那一次投放）。接著它換集、同一個人投同一部不用問 */
const mustAsk = ({ now, owner }, { id, key, by, replaces }, over) =>
  Boolean(now) &&
  !replaces &&
  now.id !== id &&
  now.id !== over &&
  !(key && now.key === key && (now.by || owner) === by);

/** 送出留著的那一部。沒等到回覆就繼續留著，電視在時限內重新連上會再送一次 */
async function deliver(tv) {
  const { socket, waiting } = tv;
  let reply;
  try {
    reply = await socket
      .timeout(REPLY_MS)
      // expect：這裡以為電視在播哪一次。上一部的回報還沒到的話會不一樣，電視就不收
      .emitWithAck('tv-cast:play', {
        ...waiting.media,
        expect: tv.now?.id ?? '',
      });
  } catch {
    if (canWait(tv, waiting.media)) return { status: 'waiting' };
    if (tv.waiting === waiting) tv.waiting = null;
    return { status: 'offline' };
  }
  const result = reply?.success
    ? { status: 'playing' }
    : { status: 'failed', error: String(reply?.error || '') };
  // 等的時候又投了別部，這個回答就不算了
  if (tv.waiting === waiting) {
    tv.waiting = null;
    tv.last = { ...result, id: waiting.media.id };
  }
  return { ...result, tv: view(tv) };
}

/** 電視的身分只看登入資料，不收它自己報的代號 */
function registerCastTV(socket, auth, data) {
  if (!auth?.username || !auth.tokenId) return;
  const id = idOf(auth.username, auth.tokenId);
  const tv = getTVs().get(id) || {
    id,
    owner: auth.username,
    device: auth.tokenId,
    waiting: null,
  };
  // 播到哪只從這裡和 tv-cast:state 來，不看指令的回覆：同一條連線照順序到，舊的不會蓋掉新的
  const keep = (now, ago = 0) => {
    if (now === null && tv.now) tv.ended = tv.now;
    tv.now = now;
    tv.nowAt = Date.now() - ago;
  };
  tv.name = String(data?.name || 'Fire TV').slice(0, 80);
  // 舊版 App 會把家人看到哪寫進主人的紀錄
  tv.shares = data?.shares === true;
  tv.socket = socket;
  tv.seenAt = Date.now();
  keep(data?.now, Number(data?.ago) || 0);
  getTVs().set(id, tv);
  socket.on('tv-cast:state', (now) => {
    if (tv.socket === socket) keep(now ?? null);
  });
  socket.once('disconnect', () => {
    // 同一台已經用新的連線回來了，舊的才斷
    if (tv.socket !== socket) return;
    tv.socket = null;
    tv.seenAt = Date.now();
  });
  const { waiting } = tv;
  if (!waiting || Date.now() > waiting.until || !canWait(tv, waiting.media)) {
    return;
  }
  if (mustAsk(tv, waiting.media, waiting.over)) {
    // 等的時候電視播起別的了
    tv.waiting = null;
    const error = '電視正在播別的，請再投一次。';
    tv.last = { status: 'failed', error, id: waiting.media.id };
  } else void deliver(tv);
}

/** aliveIds：還登入著的裝置。登出的電視順便從名單拿掉 */
function listCastTVs(owner, aliveIds) {
  const tvs = getTVs();
  const list = [];
  for (const [id, tv] of tvs) {
    if (tv.owner !== owner) continue;
    if (!aliveIds.has(tv.device)) tvs.delete(id);
    else list.push(view(tv));
  }
  return list.sort((a, b) => b.online - a.online || b.seenAt - a.seenAt);
}

/** 有電視連上來過的帳號 */
const castOwners = () => [
  ...new Set([...getTVs().values()].map((tv) => tv.owner)),
];

const getCastTV = (id) => {
  const tv = getTVs().get(id);
  return tv && view(tv);
};

/**
 * media.by 是誰投的。over：已經問過使用者、可以換掉的那一次投放。
 * playing：電視收到了；waiting：先留著；failed：不能播；offline：電視不在；missing：沒有這台；busy：在播別的，要先問
 */
async function castToTV(id, media, over) {
  const tv = getTVs().get(id);
  if (!tv) return { status: 'missing' };
  if (tv.socket) {
    const { waiting } = tv;
    if (media.by !== tv.owner && !tv.shares) {
      return { status: 'failed', error: '這台電視上的 MoonTV 要先更新。' };
    }
    // 別人剛送出去，電視還沒回答：這時不知道會蓋掉什麼
    if (
      waiting &&
      waiting.media.by !== media.by &&
      Date.now() < waiting.until
    ) {
      return { status: 'failed', error: '剛好有人也在投，等幾秒再試一次。' };
    }
    if (mustAsk(tv, media, over)) return { status: 'busy', tv: view(tv) };
  } else if (!canWait(tv, media)) return { status: 'offline' };
  tv.waiting = { media, over, until: Date.now() + WAIT_MS };
  return tv.socket ? deliver(tv) : { status: 'waiting' };
}

/** 遙控正在播的那一次投放。ok：電視照做了；failed：電視說不行；offline：電視沒有回應 */
async function controlTV(id, cast, set) {
  const tv = getTVs().get(id);
  if (!tv?.socket) return { status: 'offline' };
  let reply;
  try {
    reply = await tv.socket
      .timeout(REPLY_MS)
      .emitWithAck('tv-cast:control', { cast, set });
  } catch {
    return { status: 'offline' };
  }
  return reply?.success
    ? { status: 'ok', tv: view(tv) }
    : { status: 'failed', error: String(reply?.error || ''), tv: view(tv) };
}

module.exports = {
  castOwners,
  castToTV,
  controlTV,
  getCastTV,
  listCastTVs,
  registerCastTV,
};

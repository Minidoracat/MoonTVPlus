// 投到電視的在線名單。server.js 收電視的連線，/api/tv-cast 送影片和遙控，兩邊共用同一份
// （做法同 tv-remote-hub.js）。兩份 Dockerfile 都要把這個檔案複製進去。
const HUB_KEY = '__moonTvCastHub';
/** 電視不在線時，要播的影片留多久 */
const WAIT_MS = 60_000;
/** 等電視回「收到了」的時間 */
const REPLY_MS = 5_000;

function getTVs() {
  if (!globalThis[HUB_KEY]) globalThis[HUB_KEY] = new Map();
  return globalThis[HUB_KEY];
}

const keyOf = (username, id) => `${username}\n${id}`;

/** 給手機看的樣子。now：null 是沒在播，undefined 是舊版 App 不會回報 */
const view = (tv) => ({
  id: tv.id,
  name: tv.name,
  online: Boolean(tv.socket),
  seenAt: tv.seenAt,
  last: tv.last,
  now: tv.now,
  ago: Date.now() - tv.nowAt,
  ended: tv.ended,
});

/** 送出留著的那一部。沒等到回覆就繼續留著，電視在時限內重新連上會再送一次 */
async function deliver(tv) {
  const { socket, waiting } = tv;
  let reply;
  try {
    reply = await socket
      .timeout(REPLY_MS)
      .emitWithAck('tv-cast:play', waiting.media);
  } catch {
    if (!waiting.media.replaces) return { status: 'waiting' };
    // 換集只換正在播的那一部，過一陣子才換上去會嚇到人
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
  const key = keyOf(auth.username, auth.tokenId);
  const tv = getTVs().get(key) || {
    id: auth.tokenId,
    username: auth.username,
    waiting: null,
  };
  // 播到哪只從這裡和 tv-cast:state 來，不看指令的回覆：同一條連線照順序到，舊的不會蓋掉新的
  const keep = (now, ago = 0) => {
    if (now === null && tv.now) tv.ended = tv.now;
    tv.now = now;
    tv.nowAt = Date.now() - ago;
  };
  tv.name = String(data?.name || 'Fire TV').slice(0, 80);
  tv.socket = socket;
  tv.seenAt = Date.now();
  keep(data?.now, Number(data?.ago) || 0);
  getTVs().set(key, tv);
  socket.on('tv-cast:state', (now) => {
    if (tv.socket === socket) keep(now ?? null);
  });
  socket.once('disconnect', () => {
    // 同一台已經用新的連線回來了，舊的才斷
    if (tv.socket !== socket) return;
    tv.socket = null;
    tv.seenAt = Date.now();
  });
  if (tv.waiting && Date.now() < tv.waiting.until) void deliver(tv);
}

/** aliveIds：還登入著的裝置。登出的電視順便從名單拿掉 */
function listCastTVs(username, aliveIds) {
  const tvs = getTVs();
  const list = [];
  for (const [key, tv] of tvs) {
    if (tv.username !== username) continue;
    if (!aliveIds.has(tv.id)) tvs.delete(key);
    else list.push(view(tv));
  }
  return list.sort((a, b) => b.online - a.online || b.seenAt - a.seenAt);
}

/** playing：電視收到了；waiting：先留著；failed：電視說不能播；offline：換集時電視不在；missing：沒有這台 */
async function castToTV(username, id, media) {
  const tv = getTVs().get(keyOf(username, id));
  if (!tv) return { status: 'missing' };
  if (media.replaces && !tv.socket) return { status: 'offline' };
  tv.waiting = { media, until: Date.now() + WAIT_MS };
  return tv.socket ? deliver(tv) : { status: 'waiting' };
}

/** 遙控正在播的那一次投放。ok：電視照做了；failed：電視說不行；offline：電視沒有回應 */
async function controlTV(username, id, cast, set) {
  const tv = getTVs().get(keyOf(username, id));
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

module.exports = { castToTV, controlTV, listCastTVs, registerCastTV };

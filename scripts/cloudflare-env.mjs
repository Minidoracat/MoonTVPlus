#!/usr/bin/env node
// cloudflare-deploy.yml 用：把設定寫進打包環境（$GITHUB_ENV）和 wrangler.toml 的 [vars]（必須在檔案最後）。
// 公開 repo 的執行紀錄誰都能看，而 GitHub 只遮密鑰的原樣，所以這裡不印值，也要先登記之後會被印出來的樣子。
import { randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const keys = [
  'NEXT_PUBLIC_STORAGE_TYPE',
  'NEXT_PUBLIC_SITE_NAME',
  'NEXT_PUBLIC_SEARCH_MAX_PAGE',
  'NEXT_PUBLIC_DOUBAN_PROXY_TYPE',
  'NEXT_PUBLIC_DOUBAN_PROXY',
  'NEXT_PUBLIC_DOUBAN_IMAGE_PROXY_TYPE',
  'NEXT_PUBLIC_DOUBAN_IMAGE_PROXY',
  'NEXT_PUBLIC_DISABLE_YELLOW_FILTER',
  'NEXT_PUBLIC_FLUID_SEARCH',
  'NEXT_PUBLIC_PROXY_M3U8_TOKEN',
  'NEXT_PUBLIC_DANMAKU_CACHE_EXPIRE_MINUTES',
  'NEXT_PUBLIC_VOICE_CHAT_STRATEGY',
  'NEXT_PUBLIC_ENABLE_OFFLINE_DOWNLOAD',
  'NEXT_PUBLIC_ENABLE_SOURCE_SEARCH',
  'USERNAME',
  'PASSWORD',
  'UPSTASH_URL',
  'UPSTASH_TOKEN',
  'TMDB_API_KEY',
  'TMDB_PROXY',
  'TMDB_REVERSE_PROXY',
  'DANMAKU_API_BASE',
  'DANMAKU_API_TOKEN',
  'ANNOUNCEMENT',
  'CRON_PASSWORD',
  'SITE_BASE',
  'REDIS_URL',
  'KVROCKS_URL',
  'INIT_CONFIG',
  'CONFIG_SUBSCRIPTION_URL',
  'ENABLE_TVBOX_SUBSCRIBE',
  'TVBOX_SUBSCRIBE_TOKEN',
  'WATCH_ROOM_ENABLED',
  'WATCH_ROOM_EXTERNAL_SERVER_AUTH',
  'WATCH_ROOM_EXTERNAL_SERVER_URL',
  'WATCH_ROOM_SERVER_TYPE',
];

const secrets = JSON.parse(process.env.SECRETS);
const vars = {};
for (const key of keys) if (secrets[key]) vars[key] = secrets[key];
console.log(`Secrets：${Object.keys(vars).join(', ') || '（沒有設定）'}`);

// VARS 每行一個 KEY=VALUE，和上面同名時以這裡為準。名稱也不印：可能是誤貼的密碼片段
let count = 0;
(process.env.VARS || '').split('\n').forEach((raw, index) => {
  const line = raw.trim();
  if (!line || line.startsWith('#')) return;
  const [, key, value] = line.match(/^([^=]*[^=\s])\s*=\s*(.*)$/) || [];
  if (!key) {
    console.log(`⚠️ VARS 第 ${index + 1} 行不是 KEY=VALUE，已跳過`);
    return;
  }
  vars[key] = value.replace(/^"(.*)"$/, '$1');
  count += 1;
});
console.log(`VARS：${count} 個`);

// wrangler 部署時會印出每個值，超過 40 字的只留前 37 字（4.60.0，升級時要重新確認）
const escape = (text) =>
  text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
for (const value of Object.values(vars)) {
  for (const shown of [value, value.slice(0, 37)]) {
    if (shown.trim()) console.log(`::add-mask::${escape(shown)}`);
  }
}

for (const key of keys) {
  if (!vars[key]) continue;
  const end = randomUUID();
  appendFileSync(
    process.env.GITHUB_ENV,
    `${key}<<${end}\n${vars[key]}\n${end}\n`
  );
}

// TOML 不能有重複的名稱，先拿掉 [vars] 裡原有的同名項目；JSON 字串的跳脫寫法在 TOML 裡也合法
const [top, existing] = readFileSync('wrangler.toml', 'utf8').split(
  /^\[vars\]$/m
);
const kept = existing
  .trimEnd()
  .split('\n')
  .filter((line) => !Object.hasOwn(vars, line.split('=')[0].trim()));
const added = Object.entries(vars).map(
  ([key, value]) => `${JSON.stringify(key)} = ${JSON.stringify(value)}`
);
writeFileSync(
  'wrangler.toml',
  `${top}[vars]${[...kept, ...added].join('\n')}\n`
);

/** @jest-environment node */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

it('部署 Cloudflare 時，密碼原樣寫入，而且不出現在公開的紀錄裡', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'cf-env-'));
  const PASSWORD = '-p$HOME"q`id`\\z';
  writeFileSync(
    join(cwd, 'wrangler.toml'),
    'name = "x"\n\n[vars]\nA = "0"\nKEEP = "1"\n'
  );
  const log = execFileSync(
    process.execPath,
    [resolve('scripts/cloudflare-env.mjs')],
    {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_ENV: join(cwd, 'env'),
        SECRETS: JSON.stringify({
          PASSWORD,
          INIT_CONFIG: '{\n"a": 1}',
          SITE_BASE: 'https://old.test',
          UPSTASH_TOKEN: 'x'.repeat(60),
          CLOUDFLARE_API_TOKEN: 'deploy-token',
        }),
        VARS: 'SITE_BASE = "https://new.test/?a=b"\r\n# 註解\n\nhidden-value\nA=1"\nc2VjcmV0==',
      },
    }
  );
  const toml = readFileSync(join(cwd, 'wrangler.toml'), 'utf8');
  const env = readFileSync(join(cwd, 'env'), 'utf8');
  rmSync(cwd, { recursive: true });

  expect(toml.split('[vars]\n')[1].trim().split('\n')).toEqual([
    'KEEP = "1"',
    `"PASSWORD" = ${JSON.stringify(PASSWORD)}`,
    `"UPSTASH_TOKEN" = "${'x'.repeat(60)}"`,
    '"SITE_BASE" = "https://new.test/?a=b"',
    '"INIT_CONFIG" = "{\\n\\"a\\": 1}"',
    '"A" = "1\\""',
    '"c2VjcmV0" = "="',
  ]);
  expect(env).toContain(`\n${PASSWORD}\n`);
  expect(env).toContain('\nhttps://new.test/?a=b\n');
  expect(toml + env).not.toContain('deploy-token');
  // wrangler 會把長的值截成前 37 字印出來，要連那個樣子一起遮
  const lines = log.split('\n');
  expect(lines).toContain(`::add-mask::${'x'.repeat(37)}`);
  expect(lines).toContain('::add-mask::{%0A"a": 1}');
  const visible = lines.filter((line) => !line.startsWith('::add-mask::'));
  expect(visible.join()).not.toMatch(/HOME|hidden-value|new\.test|c2VjcmV0/);
});

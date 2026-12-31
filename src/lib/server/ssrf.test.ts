/**
 * @jest-environment node
 */
import dns from 'dns';

import { isPrivateIP, validateProxyUrlServerSide } from './ssrf';

it.each([
  ['100.63.255.255', false],
  ['100.64.0.1', true],
  ['100.127.255.255', true],
  ['100.128.0.1', false],
])('Tailscale 用的 100.64.0.0/10 算內網：%s → %s', (ip, expected) => {
  expect(isPrivateIP(ip)).toBe(expected);
});

it.each([
  ['::ffff:127.0.0.1', true],
  ['::ffff:7f00:1', true],
  ['::ffff:c0a8:101', true],
  ['::ffff:808:808', false],
  ['::1', true],
  ['fd00::1', true],
  ['2606:4700::1111', false],
])('IPv6 寫法也要認得：%s → %s', (ip, expected) => {
  expect(isPrivateIP(ip)).toBe(expected);
});

it.each([';', "'", '"', '`', '{', '}'])(
  '主機名夾帶 %s 就擋：連線時會被截成前面那台',
  async (char) => {
    jest
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValue([{ address: '8.8.8.8', family: 4 }] as never);
    const safe = (host: string) => validateProxyUrlServerSide(`http://${host}/`);
    expect(await safe(`127.0.0.1${char}.a.test`)).toBe(false);
    expect(await safe('my_cdn-1.a.test')).toBe(true);
    expect(await safe('影片.test')).toBe(true);
    expect(await safe('[2606:4700::1111]')).toBe(true);
  }
);

it('網域登記的位址只要有一筆在內網就擋', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const resolveTo = (...ips: string[]) =>
    jest
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValueOnce(
        ips.map((address) => ({ address, family: 4 })) as never
      );
  const safe = () => validateProxyUrlServerSide('https://a.test/live.m3u8');

  resolveTo('8.8.8.8', '1.1.1.1');
  expect(await safe()).toBe(true);
  expect(dns.promises.lookup).toHaveBeenCalledWith('a.test', { all: true });
  resolveTo('8.8.8.8', '192.168.1.1');
  expect(await safe()).toBe(false);
  resolveTo('8.8.8.8', '::ffff:7f00:1');
  expect(await safe()).toBe(false);
});

import { parseM3U } from './live-playlist';

it('有一行網址寫壞時，其他頻道照樣讀得到', () => {
  const text = [
    '#EXTM3U',
    '#EXTINF:-1,第一台',
    'http://[壞掉',
    '#EXTINF:-1,第二台',
    'two.m3u8',
  ].join('\n');
  const { channels } = parseM3U('a', text, 'https://live.example/list/');
  expect(channels.map(({ name, url }) => [name, url])).toEqual([
    ['第二台', 'https://live.example/list/two.m3u8'],
  ]);
});

import { dubLabel, isDubSet, isOtherDub, playsOf, splitDub } from './dub';
import type { SearchResult } from './types';

const film = (more: Partial<SearchResult>) =>
  ({
    source: 'a',
    id: '1',
    title: '爱宠大机密',
    type_name: '动画片',
    episodes: (more.episodes_titles ?? ['']).map(
      (_, at) => `https://v.example/${at}/index.m3u8`
    ),
    ...more,
  } as SearchResult);

describe('片名後面寫的配音', () => {
  it.each([
    ['爱宠大机密国语', '爱宠大机密', 'zh'],
    ['爱宠大机密(普通话版)', '爱宠大机密', 'zh'],
    ['爱宠大机密2【国语配音】', '爱宠大机密2', 'zh'],
    ['爱宠大机密英语', '爱宠大机密', 'en'],
    ['疯狂动物城（原声版）', '疯狂动物城', 'orig'],
    ['功夫 粤语', '功夫', 'yue'],
  ])('%s', (text, title, dub) => {
    expect(splitDub(text)).toEqual({ title, dub });
  });

  it.each([
    '疯狂英语',
    '国语',
    '我爱国语课',
    '爱宠大机密 完整版',
    '寻梦 中英字幕',
  ])('%s 不拆', (title) => expect(splitDub(title)).toEqual({ title }));

  it('和要找的配音不一樣就算另一種，不自動播', () => {
    expect(isOtherDub({ title: '爱宠大机密国语' }, '爱宠大机密')).toBe(true);
    expect(isOtherDub({ title: '爱宠大机密国语' }, '爱宠大机密(国语版)')).toBe(
      false
    );
  });
});

describe('一筆來源在清單上是幾列', () => {
  it('同一部電影的每種配音各一列，沒寫的那一列才要聽', () => {
    const item = film({ episodes_titles: ['HD中字', 'HD国语'] });
    expect(playsOf(item, 0)).toEqual([
      { file: 0, dub: undefined, listen: item.episodes[0] },
      { file: 1, dub: 'zh', listen: undefined },
    ]);
    expect(
      playsOf(film({ episodes_titles: ['原声', '粤语', '国语'] }), 0).map(
        ({ dub }) => dub
      )
    ).toEqual(['orig', 'yue', 'zh']);
  });

  it.each([
    [['第1集', '第2集国语']],
    [['国语上集', '国语下集']],
    [['HD中字', 'TC中字']],
    [['1', '2国语', '3']],
    [['EP01国语', 'EP02中字']],
    [['HD国语', '预告片']],
  ])('%j 是一集一集的，不拆', (titles) => {
    expect(isDubSet(titles)).toBe(false);
  });

  it('畫質開頭的不是集數', () => {
    expect(isDubSet(['1080P国语', '1080P中字'])).toBe(true);
    expect(isDubSet(['4K国语', '4K原声'])).toBe(true);
  });

  it('從兩個檔的來源換到只有一個檔的，不能說它少了第二集', () => {
    const [play] = playsOf(film({ episodes_titles: ['HD'] }), 1, [
      'HD中字',
      'HD国语',
    ]);
    expect(play.file).toBe(0);
    expect(playsOf(film({ episodes_titles: ['第1集'] }), 1)[0].file).toBe(
      undefined
    );
  });

  it('影集固定聽第一集；國產片、不是 m3u8 的不聽', () => {
    const titles = Array.from({ length: 12 }, (_, at) => `第${at + 1}集`);
    const show = film({ episodes_titles: titles, type_name: '日本动漫' });
    expect(playsOf(show, 7)[0].listen).toBe(show.episodes[0]);
    const short = film({ episodes_titles: ['EP01', 'EP02', 'EP03', 'EP04'] });
    expect(playsOf(short, 2)[0].listen).toBe(short.episodes[0]);
    expect(playsOf({ ...show, type_name: '国产剧' }, 7)[0].listen).toBe(
      undefined
    );
    expect(playsOf(film({ episodes: ['/api/emby/1'] }), 0)[0].listen).toBe(
      undefined
    );
  });
});

it('語言名稱', () => {
  expect(['zh', 'yue', 'orig', 'fr'].map(dubLabel)).toEqual([
    '國語',
    '粵語',
    '原音',
    '法語',
  ]);
});

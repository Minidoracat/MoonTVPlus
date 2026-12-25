import { loadTraditionalToSimplifiedConverter } from './danmaku/traditional-to-simplified';
import { isEpisodeHiddenByFilter } from './episode-filter';
import { dropHidden } from './hide-rules';

const rule = (keyword: string, type: 'normal' | 'regex' = 'normal') => ({
  keyword,
  type,
  enabled: true,
});
const left = async (texts: string[], rules: ReturnType<typeof rule>[]) =>
  (
    await dropHidden(
      texts.map((text) => ({ text })),
      rules
    )
  ).map(({ text }) => text);

describe('不想看到的字', () => {
  it('繁體打的擋得到簡體彈幕，反過來也可以', async () => {
    expect(await left(['看广告', '看廣告', '好看'], [rule('廣告')])).toEqual([
      '好看',
    ]);
    expect(await left(['看廣告', '好看'], [rule('广告')])).toEqual(['好看']);
    expect(
      await left(['剧透：他赢了', '沒劇透'], [rule('^劇透', 'regex')])
    ).toEqual(['沒劇透']);
  });

  it('單字和詞轉出來不一樣時，原文對得到的照樣擋', async () => {
    // 「乾」轉成「干」，「乾隆」轉完還是「乾隆」
    expect(await left(['乾隆來了'], [rule('乾')])).toEqual([]);
  });

  it('寫錯的規則和關掉的規則不影響其他規則', async () => {
    const rules = [rule('[', 'regex'), { ...rule('好看'), enabled: false }];
    const log = jest.spyOn(console, 'error').mockImplementation();
    expect(await left(['好看', '广告'], [...rules, rule('廣告')])).toEqual([
      '好看',
    ]);
    log.mockRestore();
  });

  it('集名也一樣，只留下符合的時候也是', async () => {
    await loadTraditionalToSimplifiedConverter();
    const rules = [rule('預告')];
    expect(isEpisodeHiddenByFilter('预告', { rules })).toBe(true);
    expect(isEpisodeHiddenByFilter('第1集', { rules })).toBe(false);
    const reverse = { rules, reverseMode: true };
    expect(isEpisodeHiddenByFilter('预告', reverse)).toBe(false);
    expect(isEpisodeHiddenByFilter('第1集', reverse)).toBe(true);
  });
});

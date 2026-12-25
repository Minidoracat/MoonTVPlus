import { formatReaderSettings, parseReaderSettings } from './settings';

describe('閱讀底色的預設與舊資料', () => {
  it('沒存過就跟網站', () => {
    expect(parseReaderSettings(null).theme).toBe('site');
    expect(parseReaderSettings('壞掉的資料').theme).toBe('site');
  });

  it('舊版自動存的淺色不算選過，護眼和深色照舊', () => {
    expect(parseReaderSettings('{"theme":"light","fontSize":120}')).toEqual({
      theme: 'site',
      fontSize: 120,
      lineHeight: 1.7,
      mode: 'paginated',
    });
    expect(parseReaderSettings('{"theme":"sepia"}').theme).toBe('sepia');
    expect(parseReaderSettings('{"theme":"dark"}').theme).toBe('dark');
  });

  it.each(['site', 'light', 'sepia', 'dark'] as const)(
    '選了 %s，下次打開還是一樣',
    (theme) => {
      const settings = { ...parseReaderSettings(null), theme };
      expect(parseReaderSettings(formatReaderSettings(settings))).toEqual(
        settings
      );
    }
  );

  it('存起來的值舊版都認得', () => {
    const { theme } = JSON.parse(
      formatReaderSettings(parseReaderSettings(null))
    );
    expect(theme).toBe('light');
  });
});

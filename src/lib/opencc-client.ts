/* eslint-disable no-console */

/**
 * 介面文字的繁簡轉換（只在瀏覽器執行）。
 *
 * 新畫面的文字直接寫台灣繁體；片名、簡介和上游舊畫面仍是簡體。
 * - 繁體介面：簡體轉成台灣用語，本來就是繁體的句子不碰。
 * - 簡體介面：反過來把繁體轉成簡體，本來就是簡體的片名、簡介不碰。
 */

export type OpenCCConverter = (text: string) => string;
export type InterfaceLanguage = 'traditional' | 'simplified';

// OpenCC 台灣用語詞典的結果再修一次。前三條是它把結果再包住原詞，每轉一次多一層
const TRADITIONAL_FIXES: [RegExp, string][] = [
  [/演演算法/g, '演算法'],
  [/虛擬機器器/g, '虛擬機器'],
  [/真真實模式/g, '真實模式'],
  [/臺/g, '台'],
  [/隻影響/g, '只影響'],
  [/電影片道/g, '電視頻道'],
  [/指令碼/g, '腳本'],
  [/型別/g, '類型'],
  [/許可權/g, '權限'],
  [/高階/g, '進階'],
  [/賬/g, '帳'],
  [/過載配置/g, '重新載入設定'],
  [/全綵/g, '全彩'],
  [/免責宣告/g, '免責聲明'],
  [/裡番/g, '里番'],
];

// 反方向也有大陸介面不會這樣寫的詞；「序列」那條是把「排序列表」斷錯了
const SIMPLIFIED_FIXES: [RegExp, string][] = [
  [/缺省/g, '默认'],
  [/高端/g, '高级'],
  [/激活/g, '启用'],
  [/拷贝/g, '复制'],
  [/注销/g, '登出'],
  [/接口/g, '界面'],
  [/脱机/g, '离线'],
  [/添加/g, '新增'],
  [/文本/g, '文字'],
  [/进程/g, '程序'],
  [/串行/g, '序列'],
];

const withFixes =
  (raw: OpenCCConverter, fixes: [RegExp, string][]): OpenCCConverter =>
  (text) =>
    fixes.reduce(
      (result, [wrong, right]) => result.replace(wrong, right),
      raw(text)
    );

const anyOf = (chars: string[]) => new RegExp(`[${chars.join('')}]`, 'u');

const loadTraditional = async (): Promise<OpenCCConverter> => {
  const OpenCC = await import('opencc-js');
  const convert = withFixes(
    OpenCC.Converter({ from: 'cn', to: 'twp' }),
    TRADITIONAL_FIXES
  );

  // 從單字表推出「只有繁體才寫的字」和「只有簡體才寫的字」。台、群這種兩邊都用的不算
  const table = OpenCC.Locale.from.cn[0].split('|').map((row) => row.split(' '));
  const simplified = table.map(([char]) => char);
  const converted = convert(simplified.join('|')).split('|');
  const onlySimplified = simplified.filter((char, i) => converted[i] !== char);
  const known = new Set(simplified);
  const onlyTraditional = table.flatMap(([, ...chars]) =>
    chars.filter((char) => !known.has(char))
  );
  const hasSimplified = anyOf(onlySimplified);
  const hasTraditional = anyOf(onlyTraditional);

  return (text) =>
    hasTraditional.test(text) && !hasSimplified.test(text)
      ? text
      : convert(text);
};

const loadSimplified = async (): Promise<OpenCCConverter> => {
  const OpenCC = await import('opencc-js/t2cn');
  const convert = withFixes(
    OpenCC.Converter({ from: 'twp', to: 'cn' }),
    SIMPLIFIED_FIXES
  );
  const table = OpenCC.Locale.to.cn[0].split('|').map((row) => row.split(' '));
  const hasTraditional = anyOf(table.map(([char]) => char));
  const hasSimplified = anyOf(table.map(([, char]) => char));
  return (text) =>
    hasSimplified.test(text) && !hasTraditional.test(text)
      ? text
      : convert(text);
};

const loading: Partial<
  Record<InterfaceLanguage, Promise<OpenCCConverter | null>>
> = {};

/** 詞典幾百 KB，用到哪個方向才下載；只下載一次，全站共用同一份 */
export const getInterfaceConverter = (language: InterfaceLanguage) =>
  (loading[language] ??= (
    language === 'traditional' ? loadTraditional() : loadSimplified()
  ).catch((error) => {
    console.error('繁簡詞典載入失敗:', error);
    delete loading[language]; // 下次再試
    return null;
  }));

import fs from 'fs';
import path from 'path';

import { getInterfaceConverter } from './opencc-client';

it('簡體轉成台灣用語，本來就是繁體的句子不動', async () => {
  const convert = (await getInterfaceConverter('traditional'))!;
  expect(convert('电视频道')).toBe('電視頻道');
  expect(convert('权限和账号')).toBe('權限和帳號');
  expect(convert('只影响这台设备')).toBe('只影響這台裝置');
  expect(convert('算法')).toBe('演算法');
  expect(convert('台湾')).toBe('台灣');
  for (const text of ['打開選單', '只影響這台裝置', '台灣', '演算法', '後台']) {
    expect(convert(text)).toBe(text);
  }
});

it('簡體介面會把繁體畫面轉成簡體', async () => {
  const convert = (await getInterfaceConverter('simplified'))!;
  expect(convert('收藏與紀錄')).toBe('收藏与纪录');
  expect(convert('介面語言')).toBe('界面语言');
  expect(convert('恢復預設')).toBe('恢复默认');
  expect(convert('進階推薦')).toBe('高级推荐');
  expect(convert('伺服器的來源排序列表')).toBe('服务器的来源排序列表');
  // 片名和簡介本來就是簡體，不能再換一次詞
  for (const text of ['机密文件', '程序员那么可爱', '添加时间线']) {
    expect(convert(text)).toBe(text);
  }
});

/** 新畫面的字直接寫繁體，繁體介面下必須原樣顯示 */
it('共用元件裡的中文不會被轉成別的字', async () => {
  const convert = (await getInterfaceConverter('traditional'))!;
  const dir = path.join(__dirname, '../components/ui');
  const changed = fs
    .readdirSync(dir)
    .flatMap((file) =>
      fs
        .readFileSync(path.join(dir, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
        .match(/[^'"`<>{}\n]*[一-鿿][^'"`<>{}\n]*/g)
    )
    .filter((text): text is string => !!text && convert(text) !== text);
  expect(changed).toEqual([]);
});

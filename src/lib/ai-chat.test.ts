import {
  chatProblem,
  eventReader,
  filmIn,
  mentioned,
  splitAnswer,
  toMarkdown,
  toolText,
} from '@/lib/ai-chat';

describe('AI 回答', () => {
  it('串流斷在一行中間也不會漏字，最後沒有換行的那行也讀得到', () => {
    const read = eventReader();
    const events = [
      ...read('data: {"text":"你'),
      ...read('好"}\n\ndata: {"type":"tool","name":"web_search"'),
      ...read(',"status":"start"}\n\ndata: [DONE]\n'),
      ...read('data: {"error":"AI请求失败"}'),
      ...read(),
    ];
    expect(events).toEqual([
      { text: '你好' },
      { type: 'tool', name: 'web_search', status: 'start' },
      { error: 'AI请求失败' },
    ]);
  });

  it('一行一部片的條列換成卡片，說明去掉符號', () => {
    const answer = [
      '這兩部都不錯：',
      '',
      '1. **《阿嬤的機車》**（2021） - 98 分鐘，很好笑',
      '',
      '2.《海邊的鋼琴》：慢慢熟起來',
      '',
      '也可以看《末班渡輪》。',
    ].join('\n');
    const parts = splitAnswer(answer, true);
    expect(parts).toEqual([
      { type: 'markdown', content: '這兩部都不錯：\n' },
      {
        type: 'films',
        films: [
          { title: '阿嬤的機車', note: '（2021）\u300098 分鐘，很好笑' },
          { title: '海邊的鋼琴', note: '慢慢熟起來' },
        ],
      },
      { type: 'markdown', content: '\n也可以看《末班渡輪》。' },
    ]);
    expect(mentioned(answer, parts)).toEqual(['末班渡輪']);
    expect(mentioned(answer, parts, '末班渡輪')).toEqual([]);
  });

  it('下面還有細項的片、播放頁、程式碼區塊都照原樣', () => {
    const nested = '- 《甲》\n  - 導演：乙';
    expect(splitAnswer(nested, true)).toEqual([
      { type: 'markdown', content: nested },
    ]);
    expect(splitAnswer('- 《甲》好看', false)).toHaveLength(1);
    expect(splitAnswer('```\n- 《甲》\n```', true)[0].type).toBe('markdown');
  });

  it('表格切出來，少的格子補空白', () => {
    const [text, table, after] = splitAnswer(
      '比較：\n| 片名 | 評分 |\n|:---|---:|\n| 《甲\\|乙》 | 8.1 |\n| 丙 |\n\n以上',
      true
    );
    expect(text).toMatchObject({ content: '比較：' });
    expect(table).toEqual({
      type: 'table',
      header: ['片名', '評分'],
      align: ['left', 'right'],
      rows: [
        ['《甲|乙》', '8.1'],
        ['丙', ''],
      ],
    });
    expect(after).toMatchObject({ type: 'markdown' });
  });

  it('片名和裸網址變連結，已經是連結的不重複包', () => {
    expect(toMarkdown('看《甲(上)》', true)).toBe(
      '看[《甲(上)》](#film=%E7%94%B2%28%E4%B8%8A%29)'
    );
    expect(toMarkdown('見《甲》https://a.tw/x。', false)).toBe(
      '見《甲》[https://a.tw/x](https://a.tw/x)。'
    );
    expect(toMarkdown('[影評](https://a.tw)', true)).toBe(
      '[影評](https://a.tw)'
    );
  });

  it('片名連結讀得回片名，壞掉的編碼和別的連結都不算', () => {
    const [, href] = toMarkdown('《100% 甲(上)》', true).split('](');
    expect(filmIn(href.slice(0, -1))).toBe('100% 甲(上)');
    expect(filmIn('#film=%FF')).toBe('');
    expect(filmIn('/admin?s=ai')).toBe('');
  });

  it('查資料的進度和失敗原因說得出來', () => {
    const tool = { name: 'web_search', key: '今晚 片單' };
    expect(toolText(tool, true)).toBe('正在查網路上的資料「今晚 片單」');
    expect(toolText({ ...tool, ok: false }, false)).toContain('沒有查到');
    expect(chatProblem('无权限使用 AI 问片功能').retry).toBe(false);
    expect(chatProblem('timeout').title).toBe('等太久沒有回應');
  });

  it('服務回一整包 JSON 時，只說看得懂的部分；模型下架就說該找誰', () => {
    const from = (error: string) =>
      chatProblem(`AI agent 请求失败: OpenAI API error: ${error}`);
    for (const gone of [
      '400 Bad Request {"error":{"message":"unknown provider for model gpt-5.4-mini","type":"invalid_request_error","code":"model_not_',
      '404 Not Found {"error":{"message":"The model `gpt-9` does not exist or you do not have access to it."',
      '404 Not Found {"type":"error","error":{"type":"not_found_error","message":"model: claude-9"}}',
    ]) {
      expect(from(gone).title).toBe('AI 的模型不能用了');
      expect(from(gone).text).toContain('請站長');
    }
    const busy = from(
      '429 {"error":{"message":"Rate limit reached","type":"x"}}'
    );
    expect(busy.text).toMatch(/服務回的訊息：Rate limit reached$/);
    for (const down of [
      '502 Bad Gateway <!DOCTYPE html>\n<!--[if lt IE 7]> <html class="no-js ie6 oldie" lang="en-US"> <![endif]-->',
      '502 Bad Gateway error code: 502',
    ]) {
      expect(from(down).title).toBe('AI 的服務現在連不上');
      expect(from(down).text).not.toMatch(/<|502/);
    }
    // 有說原因的就照樣給看
    expect(from('503 {"error":{"message":"No capacity"}}').text).toMatch(
      /服務回的訊息：No capacity$/
    );
    // 伺服器只留前 200 字，JSON 可能斷在句子中間
    expect(from('500 {"error":{"message":"Something bro').text).toMatch(
      /服務回的訊息：Something bro$/
    );
  });
});

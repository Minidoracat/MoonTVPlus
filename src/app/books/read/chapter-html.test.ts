import { render } from '@testing-library/react';

import { chapterHtml } from './chapter-html';

const show = (html: string) => {
  const { container } = render(chapterHtml(html) as JSX.Element);
  return container.innerHTML;
};
const img = (src: string, alt = '') =>
  `<img src="${src}" alt="${alt}" referrerpolicy="no-referrer">`;

describe('連載章節的 HTML', () => {
  it('圖文章節照樣顯示', () => {
    expect(
      show(
        '<h3>題</h3><p>一<b>粗</b><em>斜</em><br>二</p><blockquote>引</blockquote>' +
          '<ul><li>甲</li></ul><p><img src="https://a.test/1.jpg" alt="插圖"></p>'
      )
    ).toBe(
      '<h3>題</h3><p>一<b>粗</b><em>斜</em><br>二</p><blockquote>引</blockquote>' +
        `<ul><li>甲</li></ul><p>${img('https://a.test/1.jpg', '插圖')}</p>`
    );
  });

  it('夾帶的程式進不來，旁邊的字和圖還在', () => {
    expect(
      show(
        '<script>x()</script><p onclick="x()" style="position:fixed" class="a">字</p>' +
          '<img src="//a.test/a.jpg" onerror="x()"><svg onload="x()"><script>x()</script></svg>' +
          '<a href="javascript:x()">連結</a><iframe srcdoc="<script>x()</script>"></iframe>' +
          '<!-- 註解 -->'
      )
    ).toBe(`<p>字</p>${img('//a.test/a.jpg')}連結`);
  });

  it('圖片網址只收網頁和 data:image', () => {
    const kept = [
      'http://a.test/1.jpg',
      '//a.test/1.jpg',
      '/api/books/image?url=1',
      // 書庫跟網站架在同一台、不同埠
      `http://${window.location.hostname}:4600/1.jpg`,
      'data:image/png;base64,AAAA',
    ];
    const dropped = [
      'javascript:x()',
      ' JaVa\nScript:x()',
      'data:text/html,<script>x()</script>',
      'blob:http://a.test/1',
      'http://',
      '',
    ];
    for (const src of kept) expect(show(`<img src='${src}'>`)).toBe(img(src));
    for (const src of dropped) expect(show(`<img src='${src}'>`)).toBe('');
  });

  it('指到本站別的地方的圖不顯示，不然一打開就用讀者的身分送出去', () => {
    const { host } = window.location;
    for (const src of [
      '/api/admin/reset',
      'api/admin/reset',
      '?a=1',
      '/api/books/image/../../admin/reset',
      '/api/books/image/%2e%2e/%2E%2E/admin/reset',
      '/api/books/image\\..\\..\\admin\\reset',
      '/api/books/image/',
      '/api/books/imagex',
      `//${host}/api/admin/reset`,
      `http://${host.toUpperCase()}/api/admin/reset`,
      `https://${host}/api/admin/reset`,
      `javascript://${host}/api/books/image`,
    ]) {
      expect(show(`<img src='${src}'>`)).toBe('');
    }
  });

  it('不認得的標籤只剩字，自成一段的不會黏在一起，藏起來的字不會跑出來', () => {
    expect(
      show(
        '<font color="red">紅<span>字</span></font><section>甲</section><section>乙</section>' +
          '<span style="display:none">防盜</span><p hidden>藏</p>'
      )
    ).toBe('紅字<div>甲</div><div>乙</div>');
  });
});

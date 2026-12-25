import { createElement, Fragment, ReactNode } from 'react';

const KEEP = /^(p|div|br|hr|b|strong|i|em|h[1-6]|ul|ol|li|blockquote)$/;
/** 自成一段的標籤換成 div，整個拿掉的話前後的字會黏在一起 */
const BLOCK = /^(section|article|center|figure|figcaption|tr)$/;
/** 裡面不是給人看的字，連內容一起丟 */
const DROP = /^(script|style|noscript|iframe|object|video|audio|title)$/;

function isImageUrl(src: string) {
  try {
    // 照瀏覽器的規則解析過再比，「java\nscript:」這種寫法才騙不過
    const { href } = new URL(src, document.baseURI);
    return /^(https?:|data:image\/)/i.test(href);
  } catch {
    return false;
  }
}

function toReact(node: Node): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  // 註解、svg、math 都不是 HTMLElement，在這裡就丟掉
  if (!(node instanceof HTMLElement)) return null;
  const tag = node.localName;
  if (DROP.test(tag) || node.hidden || node.style.display === 'none') {
    return null;
  }
  if (tag === 'img') {
    const src = node.getAttribute('src');
    if (!src || !isImageUrl(src)) return null;
    return createElement('img', {
      src,
      alt: node.getAttribute('alt') || '',
      referrerPolicy: 'no-referrer',
    });
  }
  return createElement(
    KEEP.test(tag) ? tag : BLOCK.test(tag) ? 'div' : Fragment,
    null,
    ...Array.from(node.childNodes, toReact)
  );
}

/** 書源給的 HTML 可能夾帶程式，不能直接放進頁面；照白名單重組，屬性只留圖片的網址和說明 */
export const chapterHtml = (html: string) =>
  toReact(new DOMParser().parseFromString(html, 'text/html').body);

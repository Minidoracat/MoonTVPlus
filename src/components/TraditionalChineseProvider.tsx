'use client';

import { useEffect } from 'react';

import { getInterfaceConverter, OpenCCConverter } from '@/lib/opencc-client';

export const TRADITIONAL_CHINESE_STORAGE_KEY = 'interfaceTraditionalChinese';
export const TRADITIONAL_CHINESE_CHANGE_EVENT =
  'interfaceTraditionalChineseChanged';

// 整棵子树跳过：不含用户可见文本或不应被修改
const SKIP_SUBTREE_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT']);

// 需要转换的元素属性（用户可见的提示文本）；data-l 是手機表格小卡的欄名，CSS 直接印出來
const TEXT_ATTRIBUTES = ['title', 'placeholder', 'alt', 'aria-label', 'data-l'];

const CHINESE_CHAR_REGEX = /[一-鿿]/;

// 畫面文字本來就是台灣繁體；站長沒指定時，只有瀏覽器明確設成簡體的人才預設轉成簡體
function detectTraditionalLocale(): boolean {
  if (typeof navigator === 'undefined') return true;
  const language = window.RUNTIME_CONFIG?.DEFAULT_LANGUAGE;
  if (language === 'traditional' || language === 'simplified') {
    return language === 'traditional';
  }
  const langs = navigator.languages?.length
    ? navigator.languages
    : [navigator.language];
  const chinese = langs.find((lang) => /^zh/i.test(lang || ''));
  return !chinese || !/^zh-(cn|sg|my|hans)|^zh$/i.test(chinese);
}

/**
 * 是否启用繁体中文界面：
 * 用户手动设置过则以设置为准，否則看站長設的預設，再看瀏覽器語系
 */
export function isTraditionalChineseEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const saved = localStorage.getItem(TRADITIONAL_CHINESE_STORAGE_KEY);
  if (saved !== null) return saved === 'true';
  return detectTraditionalLocale();
}

/**
 * 切换繁体中文界面设置（頂欄按鈕與帳號頁共用）
 * 开启时联动开启「搜索繁体转简体」，繁体关键词才能搜到简体片源
 */
export function setTraditionalChineseEnabled(enabled: boolean) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TRADITIONAL_CHINESE_STORAGE_KEY, String(enabled));
  if (
    enabled &&
    localStorage.getItem('searchTraditionalToSimplified') !== 'true'
  ) {
    localStorage.setItem('searchTraditionalToSimplified', 'true');
  }
  window.dispatchEvent(new CustomEvent(TRADITIONAL_CHINESE_CHANGE_EVENT));
}

/**
 * 全站繁簡轉換：繁體介面把簡體資料轉成繁體，簡體介面把繁體畫面轉成簡體
 *
 * 对整个 DOM 做一次初始转换，并通过 MutationObserver
 * 持续转换后续动态插入/更新的内容（搜索结果、豆瓣数据、弹窗等）。
 * 不修改用户输入内容（input/textarea 值、contenteditable）和 translate="no" 的文字。
 */
export function TraditionalChineseProvider() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let observer: MutationObserver | null = null;
    let disposed = false;
    let convert: OpenCCConverter | null = null;
    // 记录我们刚写入的值，避免 observer 对自身写入再次触发造成循环
    const lastWritten = new WeakMap<Node, string>();
    const lastWrittenAttrs = new WeakMap<Element, Map<string, string>>();

    const convertTextNode = (node: Text) => {
      const original = node.nodeValue;
      if (!original || !CHINESE_CHAR_REGEX.test(original)) return;
      if (lastWritten.get(node) === original) return;
      const parent = node.parentElement;
      if (
        parent &&
        (SKIP_SUBTREE_TAGS.has(parent.tagName) ||
          parent.tagName === 'TEXTAREA' ||
          parent.isContentEditable)
      ) {
        return;
      }
      const converted = (convert as OpenCCConverter)(original);
      if (converted !== original && !parent?.closest('[translate="no"]')) {
        lastWritten.set(node, converted);
        node.nodeValue = converted;
      }
    };

    const convertElementAttributes = (el: Element) => {
      for (const attr of TEXT_ATTRIBUTES) {
        const value = el.getAttribute(attr);
        if (!value || !CHINESE_CHAR_REGEX.test(value)) continue;
        /*
         * 自己剛寫入的值不能再轉：OpenCC twp 不是冪等的（「算法」→「演算法」，
         * 再轉一次又多一個「演」）。寫屬性會再觸發 observer，少了這道檢查就在
         * microtask 裡無限迴圈 —— 標題含「演算法」的卡片一出現，整頁凍住變黑、點不動。
         */
        const written = lastWrittenAttrs.get(el);
        if (written?.get(attr) === value) continue;
        const converted = (convert as OpenCCConverter)(value);
        if (converted !== value && !el.closest('[translate="no"]')) {
          if (written) written.set(attr, converted);
          else lastWrittenAttrs.set(el, new Map([[attr, converted]]));
          el.setAttribute(attr, converted);
        }
      }
    };

    const convertTree = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) {
        convertTextNode(root as Text);
        return;
      }
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const rootEl = root as Element;
      if (SKIP_SUBTREE_TAGS.has(rootEl.tagName)) return;
      convertElementAttributes(rootEl);

      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
        {
          acceptNode(node) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              return SKIP_SUBTREE_TAGS.has((node as Element).tagName)
                ? NodeFilter.FILTER_REJECT
                : NodeFilter.FILTER_ACCEPT;
            }
            return NodeFilter.FILTER_ACCEPT;
          },
        }
      );
      let current = walker.nextNode();
      while (current) {
        if (current.nodeType === Node.TEXT_NODE) {
          convertTextNode(current as Text);
        } else {
          convertElementAttributes(current as Element);
        }
        current = walker.nextNode();
      }
    };

    const handleMutations = (mutations: MutationRecord[]) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          if (mutation.target.nodeType === Node.TEXT_NODE) {
            convertTextNode(mutation.target as Text);
          }
        } else if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => convertTree(node));
        } else if (mutation.type === 'attributes') {
          if (mutation.target.nodeType === Node.ELEMENT_NODE) {
            convertElementAttributes(mutation.target as Element);
          }
        }
      }
    };

    const start = async () => {
      const traditional = isTraditionalChineseEnabled();
      document.documentElement.lang = traditional ? 'zh-TW' : 'zh-CN';
      const converter = await getInterfaceConverter(
        traditional ? 'traditional' : 'simplified'
      );
      if (!converter || disposed) return;
      convert = converter;

      // 繁體介面联动搜索繁转简（用户明确设置过则不动）
      if (
        traditional &&
        localStorage.getItem('searchTraditionalToSimplified') === null
      ) {
        localStorage.setItem('searchTraditionalToSimplified', 'true');
      }

      // 初始全页转换（含 <title>）
      convertTree(document.documentElement);

      observer = new MutationObserver(handleMutations);
      observer.observe(document.documentElement, {
        childList: true,
        characterData: true,
        subtree: true,
        attributes: true,
        attributeFilter: TEXT_ATTRIBUTES,
      });
    };

    // 轉過的字沒辦法原地轉回來，換語言一律重新整理
    const handleSettingChange = () => window.location.reload();

    start();
    window.addEventListener(
      TRADITIONAL_CHINESE_CHANGE_EVENT,
      handleSettingChange
    );

    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener(
        TRADITIONAL_CHINESE_CHANGE_EVENT,
        handleSettingChange
      );
    };
  }, []);

  return null;
}

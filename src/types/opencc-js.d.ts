declare module 'opencc-js' {
  interface ConverterOptions {
    from: string;
    to: string;
  }

  export function Converter(options: ConverterOptions): (text: string) => string;
  /** from.cn 的第一份是單字表：「簡 繁 繁|簡 繁|…」 */
  export const Locale: { from: Record<string, string[]> };
}

declare module 'opencc-js/t2cn' {
  export { Converter } from 'opencc-js';
}

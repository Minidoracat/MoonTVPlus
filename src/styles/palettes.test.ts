import { DEFAULT_PALETTE_ID, paletteCss, PALETTES } from './palettes';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

it.each(PALETTES.map((palette) => [palette.name, palette] as const))(
  '%s：深淺兩色的字和框都看得清楚',
  (_name, palette) => {
    const weak: string[] = [];
    for (const mode of ['light', 'dark'] as const) {
      const c = palette[mode];
      const pairs: [keyof typeof c, keyof typeof c, number][] = [
        ...(['bg', 'bgTop', 'surface', 'surface2'] as const).flatMap(
          (ground): [keyof typeof c, keyof typeof c, number][] => [
            ['ink', ground, 4.5],
            ['ink2', ground, 4.5],
            // surface2 只拿來放圖示和大字
            ['accentText', ground, ground === 'surface2' ? 3 : 4.5],
          ]
        ),
        ...(['bg', 'surface'] as const).flatMap(
          (ground): [keyof typeof c, keyof typeof c, number][] => [
            ['edge', ground, 3],
            ['progress', ground, 3],
            ['accent', ground, 3],
            ['dangerText', ground, 4.5],
            ['okText', ground, 4.5],
            ['warnText', ground, 4.5],
          ]
        ),
        ['onAccent', 'accent', 4.5],
        ['onSoft', 'accentSoft', 4.5],
        ['onDanger', 'danger', 4.5],
      ];
      for (const [text, ground, least] of pairs) {
        const ratio = contrast(c[text], c[ground]);
        if (ratio < least)
          weak.push(
            `${mode} ${text}／${ground} 只有 ${ratio.toFixed(2)}，要 ${least}`
          );
      }
    }
    expect(weak).toEqual([]);
  }
);

it('代號不重複、有預設那套，產生的 CSS 每套都有深淺兩份', () => {
  const ids = PALETTES.map((palette) => palette.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toContain(DEFAULT_PALETTE_ID);
  const css = paletteCss();
  for (const id of ids) {
    expect(css).toContain(`:root[data-t=${id}]{`);
    expect(css).toContain(`:root[data-t=${id}].dark{`);
  }
});

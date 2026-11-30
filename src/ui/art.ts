// 絵はすべてコード製の SVG（画像ファイルは持たない）。
// 盤の ヒント（黒マス）は 合計の さかな。ねこは 数を わける ひと。

const INK = '#3b2a3c';
export const CLUE_BG = '#8a7280'; // ヒントの マス
export const CLUE_FG = '#fff7ee';
const PAPER = '#fffdf8';
const FRAME = '#d4c6a4';

export function catBody(fill = '#f4a860', stroke = '#9a5a2c'): string {
  return (
    `<path d="M16 42 L20 8 L46 24 Z M84 42 L80 8 L54 24 Z" fill="${fill}" stroke="${stroke}" stroke-width="4.5" stroke-linejoin="round" />` +
    `<path d="M24 32 L25 17 L38 25 Z M76 32 L75 17 L62 25 Z" fill="#ffc6cf" />` +
    `<circle cx="50" cy="56" r="40" fill="${fill}" stroke="${stroke}" stroke-width="5" />` +
    `<path d="M33 54 q4 -6 8 0 M59 54 q4 -6 8 0" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round" />` +
    `<path d="M45 64 h10 l-5 6 z" fill="#f08aa0" />` +
    `<path d="M50 70 q-4 6 -9 4 M50 70 q4 6 9 4" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" />`
  );
}
export function fishBody(): string {
  return (
    `<path d="M10 50 Q32 20 62 32 Q76 38 82 50 Q76 62 62 68 Q32 80 10 50 Z" fill="#7fc4e8" stroke="#3b7fa6" stroke-width="4.5" stroke-linejoin="round" />` +
    `<path d="M80 50 L96 33 L96 67 Z" fill="#7fc4e8" stroke="#3b7fa6" stroke-width="4.5" stroke-linejoin="round" />` +
    `<circle cx="30" cy="45" r="4.2" fill="${INK}" /><path d="M46 36 Q53 50 46 64" fill="none" stroke="#3b7fa6" stroke-width="3.2" stroke-linecap="round" />`
  );
}
const svg = (vb: string, body: string, cls = ''): string => `<svg viewBox="${vb}" aria-hidden="true" class="${cls}">${body}</svg>`;
export const fishSvg = (cls = 'lg-svg'): string => svg('0 0 100 100', fishBody(), cls);
export const catSvg = (cls = 'lg-svg'): string => svg('0 0 100 100', catBody(), cls);

/** ヒントの マス 1 つ（斜め線・右上 = よこ・左下 = たて）。 s = 一辺 */
function clueCell(x: number, y: number, s: number, across: number, down: number): string {
  let o = `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${CLUE_BG}" />`;
  if (across && down) o += `<path d="M${x} ${y} L${x + s} ${y + s}" stroke="${CLUE_FG}" stroke-opacity=".55" stroke-width="${s * 0.03}" />`;
  const f = s * 0.34;
  if (across) o += `<text x="${x + s * 0.93}" y="${y + s * 0.4}" font-size="${f}" font-weight="800" fill="${CLUE_FG}" text-anchor="end">${across}</text>`;
  if (down) o += `<text x="${x + s * 0.07}" y="${y + s * 0.93}" font-size="${f}" font-weight="800" fill="${CLUE_FG}">${down}</text>`;
  return o;
}
function digitCell(x: number, y: number, s: number, d: number): string {
  return `<rect x="${x + 1}" y="${y + 1}" width="${s - 2}" height="${s - 2}" fill="${PAPER}" /><text x="${x + s / 2}" y="${y + s * 0.72}" font-size="${s * 0.58}" font-weight="800" fill="#5a4358" text-anchor="middle">${d}</text>`;
}

/** あそびかた用の 3×3 の 例（よこ 5 = 1+4、2+3 / たて 3 = 1+2、7 = 4+3） */
export function demoSvg(): string {
  const s = 36;
  const o0 = 6;
  const at = (r: number, c: number): [number, number] => [o0 + c * s, o0 + r * s];
  let o = `<rect x="2" y="2" width="${s * 3 + 8}" height="${s * 3 + 8}" rx="9" fill="#e8dcc0" stroke="${FRAME}" stroke-width="2" />`;
  const put = (r: number, c: number, body: string): void => {
    o += body;
    void r;
    void c;
  };
  const cell = (r: number, c: number): [number, number] => at(r, c);
  put(0, 0, clueCell(...cell(0, 0), s, 0, 0));
  put(0, 1, clueCell(...cell(0, 1), s, 0, 3));
  put(0, 2, clueCell(...cell(0, 2), s, 0, 7));
  put(1, 0, clueCell(...cell(1, 0), s, 5, 0));
  put(1, 1, digitCell(...cell(1, 1), s, 1));
  put(1, 2, digitCell(...cell(1, 2), s, 4));
  put(2, 0, clueCell(...cell(2, 0), s, 5, 0));
  put(2, 1, digitCell(...cell(2, 1), s, 2));
  put(2, 2, digitCell(...cell(2, 2), s, 3));
  const W = s * 3 + 12;
  return `<svg viewBox="0 0 ${W} ${W}" class="demo" role="img" aria-label="例: よこ 5 = 1+4・2+3、たて 3 = 1+2、たて 7 = 4+3">${o}</svg>`;
}

/** アプリアイコン */
export function iconSvg(): string {
  let o = `<rect width="100" height="100" fill="#f6f5ef" />`;
  o += `<rect x="8" y="8" width="84" height="84" rx="18" fill="#e8dcc0" stroke="${FRAME}" stroke-width="4" />`;
  const s = 26;
  const x0 = 11;
  o += clueCell(x0, x0, s, 0, 0) + clueCell(x0 + s, x0, s, 0, 5) + clueCell(x0 + 2 * s, x0, s, 0, 9);
  o += clueCell(x0, x0 + s, s, 7, 0) + digitCell(x0 + s, x0 + s, s, 2) + digitCell(x0 + 2 * s, x0 + s, s, 5);
  o += clueCell(x0, x0 + 2 * s, s, 7, 0) + digitCell(x0 + s, x0 + 2 * s, s, 3) + digitCell(x0 + 2 * s, x0 + 2 * s, s, 4);
  o += `<g transform="translate(58 52) scale(.34)">${catBody()}</g>`;
  return o;
}

/** ホームの 絵: 盤と ねこと さかな。ゆらゆら（CSS） */
export function heroHtml(): string {
  const s = 76;
  const x0 = 36;
  const y0 = 42;
  let o = `<rect x="12" y="30" width="276" height="252" rx="26" fill="#e8dcc0" stroke="${FRAME}" stroke-width="6" />`;
  o += clueCell(x0, y0, s, 0, 0) + clueCell(x0 + s, y0, s, 0, 3) + clueCell(x0 + 2 * s, y0, s, 0, 7);
  o += clueCell(x0, y0 + s, s, 5, 0) + digitCell(x0 + s, y0 + s, s, 1) + digitCell(x0 + 2 * s, y0 + s, s, 4);
  o += clueCell(x0, y0 + 2 * s, s, 5, 0) + digitCell(x0 + s, y0 + 2 * s, s, 2) + digitCell(x0 + 2 * s, y0 + 2 * s, s, 3);
  o += `<g class="hero-tw" style="animation-delay:0s"><g transform="translate(196 -6) scale(.6)">${catBody()}</g></g>`;
  o += `<g class="hero-tw" style="animation-delay:.5s"><g transform="translate(34 2) scale(.5)">${catBody('#f6f0e6', '#8a7a6a')}</g></g>`;
  o += `<g class="hero-tw" style="animation-delay:1s"><g transform="translate(206 244) scale(.46)">${fishBody()}</g></g>`;
  return `<div class="hero" role="img" aria-label="ヒントの 合計と、数を 入れた 盤。ねこと さかな"><svg class="hero-svg" viewBox="0 0 300 300">${o}</svg></div>`;
}

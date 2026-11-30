// タッチ判定の 数値（常設）。ブラウザなしで 速く 測る（src/ui/touch.ts と 同じ 関数）。 Playwright の touch-audit.mjs で 実機エミュレーションを 確かめる。
//   node --experimental-strip-types scripts/touch-sim.ts [naive|new] [N]
// ぶれモデル（仮定）: 狙いの ずれ ~ N(0, σ²)、そのあと 6 歩で AR(1)（ρ=0.8、定常 σ）。盤は 幅 316px・高さ 340px に おさまる 大きさ。
//   盤: 白マスの 中心を 狙って タップ → えらばれた マス（誤爆 = 別の 白マス、不発 = 何も えらばれない）
//   パッド: 1〜9 の ボタンの 中心を 狙って タップ（幅 316px を 9 等分）
import { readFileSync } from 'node:fs';
import { Touch1, cellAt, padAt, TUNES, type Tune } from '../src/ui/touch.ts';

const mulberry = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** 目標点（x,y）を 狙った 1 回の タッチの 結果の 重心（touch.ts と 同じ） */
function gesture(tx: number, ty: number, tune: Tune, sigma: number, r: () => number): [number, number] {
  const rho = 0.8, k = Math.sqrt(1 - rho * rho);
  let zx = gauss(r) * sigma, zy = gauss(r) * sigma;
  const tc = new Touch1(tx + zx, ty + zy, tune);
  let lx = tx + zx, ly = ty + zy;
  for (let i = 0; i < 6; i++) { zx = rho * zx + k * sigma * gauss(r); zy = rho * zy + k * sigma * gauss(r); lx = tx + zx; ly = ty + zy; tc.move(lx, ly); }
  return tc.point(lx, ly);
}

export function measureBoard(rows: number, cols: number, cells: string, tune: Tune, sigma: number, N: number): [number, number, number] {
  const t = Math.floor(Math.min(316 / cols, 340 / rows));
  const env = { t, rows, cols, white: (i: number) => cells[i] === '.' };
  const whites = [...cells].map((c, i) => (c === '.' ? i : -1)).filter((i) => i >= 0);
  const r = mulberry(1234 + sigma);
  let ok = 0, wrong = 0, none = 0;
  for (let a = 0; a < N; a++) {
    const tg = whites[Math.floor(r() * whites.length)]!;
    const [px, py] = gesture(((tg % cols) + 0.5) * t, (Math.floor(tg / cols) + 0.5) * t, tune, sigma, r);
    const got = cellAt(env, px, py, tune);
    if (got === tg) ok++; else if (got < 0) none++; else wrong++;
  }
  return [+(100 * ok / N).toFixed(1), +(100 * wrong / N).toFixed(1), +(100 * none / N).toFixed(1)];
}
export function measurePad(tune: Tune, sigma: number, N: number): [number, number, number] {
  const W = 316, w = W / 9;
  const r = mulberry(99 + sigma);
  let ok = 0, wrong = 0, none = 0;
  for (let a = 0; a < N; a++) {
    const tg = Math.floor(r() * 9);
    const [px] = gesture((tg + 0.5) * w, 23, tune, sigma, r);
    const got = padAt(px, W, 9, tune);
    if (got === tg) ok++; else if (got < 0) none++; else wrong++;
  }
  return [+(100 * ok / N).toFixed(1), +(100 * wrong / N).toFixed(1), +(100 * none / N).toFixed(1)];
}

if (process.argv[1]?.endsWith('touch-sim.ts')) {
  const [mode = 'new', N = '20000'] = process.argv.slice(2);
  const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { levels: { id: string; rows: number; cols: number; cells: string }[] }[];
  const pick = ['1-1', '4-3', '8-5'].map((id) => worlds.flatMap((w) => w.levels).find((l) => l.id === id)!);
  console.log(`方式 ${mode}（タップ: 正解 / 誤爆 / 不発 %）`);
  for (const l of pick) {
    const t = Math.floor(Math.min(316 / l.cols, 340 / l.rows));
    for (const sigma of [5, 7, 9]) console.log(`盤 ${l.id} ${l.rows}×${l.cols} t=${t}px σ=${sigma}  ${measureBoard(l.rows, l.cols, l.cells, TUNES[mode]!, sigma, +N).join(' / ')}`);
  }
  for (const sigma of [5, 7, 9]) console.log(`パッド 9 キー σ=${sigma}  ${measurePad(TUNES[mode]!, sigma, +N).join(' / ')}`);
}

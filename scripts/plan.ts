import { R } from '../src/logic.ts';

// 面の 設計図（build-levels と audit が 共有）。 1 ワールド = 5 面。
export interface Plan {
  sizes: [number, number][]; // 盤の 大きさ（行・列。1 行目・1 列目は ヒントの 黒マス）
  need: Record<number, number>; // 面（0 始まり）→ その 面で なければ 解けない 手筋
  runs: number[]; // ならびの 長さの 上限（候補）
  biases: number[]; // 両はしの 数（1・2・8・9）を 好む 強さ（候補）
  whites: number[]; // 白マスの 数の めやす（面ごと）。でたらめ成功率は 白マスの 数に ほぼ 比例するので、一直線に 下げる ための 重み
  want?: boolean; // 2〜5 面目で 新しい 手筋を 使う 盤を 山のぼりで ねらう
}
export const PLAN: Plan[] = [
  { sizes: [[5, 5], [5, 5], [5, 6], [6, 6], [6, 6]], need: { 0: R.UNIQ }, runs: [3, 4], biases: [4, 8], whites: [8, 9, 11, 12, 13], want: true },
  { sizes: [[5, 6], [6, 6], [6, 6], [6, 6], [6, 7]], need: { 0: R.CROSS }, runs: [3, 4], biases: [3, 6], whites: [12, 13, 14, 15, 16], want: true },
  { sizes: [[6, 6], [6, 6], [6, 7], [6, 7], [7, 7]], need: { 0: R.REM }, runs: [3, 4, 5], biases: [3, 6], whites: [14, 15, 16, 17, 18], want: true },
  { sizes: [[6, 7], [7, 7], [7, 7], [7, 7], [7, 7]], need: { 0: R.MUST }, runs: [4, 5], biases: [2, 4], whites: [17, 18, 19, 20, 21], want: true },
  { sizes: [[7, 7], [7, 7], [7, 7], [7, 7], [7, 8]], need: { 0: R.PAIR }, runs: [4, 5, 6], biases: [1, 3], whites: [20, 20, 21, 22, 23], want: true },
  { sizes: [[7, 7], [7, 8], [7, 8], [7, 8], [8, 8]], need: { 0: R.TRY }, runs: [4, 5, 6], biases: [1, 3], whites: [21, 22, 22, 23, 24] },
  { sizes: [[7, 8], [7, 8], [7, 8], [8, 8], [8, 8]], need: { 0: R.TRIPLE }, runs: [5, 6], biases: [1, 3], whites: [26, 26, 27, 28, 28], want: true },
  { sizes: [[8, 8], [8, 8], [8, 9], [8, 9], [9, 9]], need: { 0: R.BUN }, runs: [5, 6], biases: [1, 3], whites: [29, 30, 31, 31, 32] },
];

// タッチの 判定（画面に 依存しない 純粋な 部分）。game.ts と 測定（scripts/touch-sim.ts）が 同じ ものを 使う。
//   盤: 触って いる あいだの 位置を ためて、離したときに「重心」に いちばん 近い 白マスを えらぶ。
//       黒マス（ヒント）や 境目に 落ちても、近くの 白マスが あれば そこに 吸いつく。
//   数字パッド: ボタンの すきまを なくし、重心の よこ位置で 1〜9 を えらぶ（すきまで 不発に ならない）。
// ?naive を つけると 最初の 素朴な 方式（離した 位置の マスを そのまま）に する。
const q = typeof location === 'undefined' ? '' : location.search;
export const MODE: 'naive' | 'new' = /[?&]naive\b/.test(q) ? 'naive' : 'new';

export interface Tune {
  AVG: number; // 重心に 使う 直近の 点の 数（1 = 離した 位置だけ）
  SNAP: number; // 白マスの 中心から この 距離（マス単位）以内なら 吸いつく
  GAP: number; // パッドの ボタンの すきま（px）。この すきまに 落ちたら 不発
  TAP_PX: number; // これ以上 動いたら タップではない
}
export const TUNES: Record<string, Tune> = {
  naive: { AVG: 1, SNAP: 0, GAP: 4, TAP_PX: 18 },
  new: { AVG: 9, SNAP: 0.8, GAP: 0, TAP_PX: 18 },
};
export const tuneOf = (): Tune => TUNES[MODE]!;

/** 直近 k 点の 重心 */
export function centroid(pts: [number, number][], k: number): [number, number] {
  const s = pts.slice(-Math.max(1, k));
  let x = 0;
  let y = 0;
  for (const p of s) {
    x += p[0];
    y += p[1];
  }
  return [x / s.length, y / s.length];
}

export interface BoardEnv {
  t: number; // 1 マスの px
  rows: number;
  cols: number;
  white(i: number): boolean;
}

/** 位置（盤の 左上が 原点）から 白マスを えらぶ。なければ -1。 */
export function cellAt(env: BoardEnv, x: number, y: number, tune: Tune): number {
  const { t, rows, cols } = env;
  const c = Math.floor(x / t);
  const r = Math.floor(y / t);
  if (c >= 0 && r >= 0 && c < cols && r < rows && env.white(r * cols + c) && tune.SNAP === 0) return r * cols + c;
  if (tune.SNAP === 0) return -1;
  // 吸いつき: いちばん 近い 白マス（中心までの 距離）。近い マスが ふたつ ほぼ 同じなら、触った マスを 優先
  let best = -1;
  let bd = tune.SNAP * t;
  for (let rr = Math.max(0, r - 1); rr <= Math.min(rows - 1, r + 1); rr++) {
    for (let cc = Math.max(0, c - 1); cc <= Math.min(cols - 1, c + 1); cc++) {
      const i = rr * cols + cc;
      if (!env.white(i)) continue;
      const d = Math.hypot(x - (cc + 0.5) * t, y - (rr + 0.5) * t);
      if (d < bd) (bd = d, (best = i));
    }
  }
  return best;
}

/** 数字パッド: 幅 W に n 個。重心の よこ位置から 番号（0 始まり）。すきま（GAP）に 落ちたら -1。 */
export function padAt(x: number, W: number, n: number, tune: Tune): number {
  if (tune.GAP === 0) x = Math.min(W - 1e-6, Math.max(0, x)); // 端の ボタンは はみ出した 指も ひろう
  else if (x < 0 || x >= W) return -1;
  const w = W / n;
  const k = Math.min(n - 1, Math.floor(x / w));
  if (tune.GAP > 0) {
    const off = x - k * w;
    if (off < tune.GAP / 2 || off > w - tune.GAP / 2) return -1;
  }
  return k;
}

/** ツール行（もどす・メモ・消す・ヒント・やりなおし）: ボタン幅 b・すきま g の n 個。重心の よこ位置で えらぶ。
 *  すきまは となりの ボタンの 半分ずつに 割りあてる（不発に ならない。左右の はみ出しは 端の ボタン）。 */
export function slotAt(x: number, n: number, b: number, g: number): number {
  return Math.max(0, Math.min(n - 1, Math.floor((x + g / 2) / (b + g))));
}

/** 1 回の タッチ。down で はじめ、move で 点を ため、up で 結果（盤: マスの 番号 / -1 = なし。ドラッグは -2）。 */
export class Touch1 {
  private pts: [number, number][];
  private moved = 0;
  private tune: Tune;
  constructor(x: number, y: number, tune: Tune) {
    this.tune = tune;
    this.pts = [[x, y]];
  }
  move(x: number, y: number): void {
    const f = this.pts[0]!;
    this.moved = Math.max(this.moved, Math.hypot(x - f[0], y - f[1]));
    this.pts.push([x, y]);
  }
  /** 離した 位置を ふくめた 重心 */
  point(x: number, y: number): [number, number] {
    this.pts.push([x, y]);
    return centroid(this.pts, this.tune.AVG);
  }
  get dragged(): boolean {
    return this.moved > this.tune.TAP_PX;
  }
}

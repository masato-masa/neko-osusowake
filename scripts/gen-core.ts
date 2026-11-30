// 盤の 生成（決定的: 乱数 rnd だけで きまる）。 build-levels.ts から 使う。
//   1. 白黒の 模様を つくる（1 行目・1 列目は 黒。白の ならびは 2〜maxRun マス。白は ぜんぶ つながる）
//   2. 白マスに 1〜9 を 同じ 列で かさならない ように ふる（両はしの 数を 好む = bias）
//   3. 合計を 計算して、解が 1 つだけ なら 採用
import { BIT, POP, humanSolve, puzOf, solveAll } from '../src/logic.ts';

export interface GenParams {
  rows: number;
  cols: number;
  p: number; // 白マスの 割合（内側）
  maxRun: number;
  bias: number; // 0 = 一様、大きいほど 1・2・8・9 を 好む
  minWhite: number;
  maxWhite: number;
}
export interface Gen {
  cells: string;
  clue: number[][];
  sol: string;
}

export function pattern(rnd: () => number, g: GenParams): Uint8Array | null {
  const { rows, cols } = g;
  const w = new Uint8Array(rows * cols);
  for (let r = 1; r < rows; r++) for (let c = 1; c < cols; c++) w[r * cols + c] = rnd() < g.p ? 1 : 0;
  // 1 本ずつ ならびを 見て、短すぎ（1）は 黒に、長すぎは まんなかあたりで 切る。
  const lines: number[][] = [];
  for (let r = 1; r < rows; r++) lines.push(Array.from({ length: cols - 1 }, (_, k) => r * cols + 1 + k));
  for (let c = 1; c < cols; c++) lines.push(Array.from({ length: rows - 1 }, (_, k) => (1 + k) * cols + c));
  const comp = (): boolean => {
    let first = -1;
    for (let i = 0; i < w.length; i++) if (w[i]) { first = i; break; }
    if (first < 0) return false;
    const seen = new Uint8Array(w.length);
    const best: number[] = [];
    for (let s0 = first; s0 < w.length; s0++) {
      if (!w[s0] || seen[s0]) continue;
      const cur: number[] = [];
      const st = [s0];
      seen[s0] = 1;
      while (st.length) {
        const x = st.pop()!;
        cur.push(x);
        for (const y of [x - 1, x + 1, x - cols, x + cols]) {
          if (y < 0 || y >= w.length || !w[y] || seen[y]) continue;
          if ((y === x - 1 && x % cols === 0) || (y === x + 1 && y % cols === 0)) continue;
          seen[y] = 1;
          st.push(y);
        }
      }
      if (cur.length > best.length) best.splice(0, best.length, ...cur);
    }
    if (best.length === 0) return false;
    let changed = false;
    const keep = new Set(best);
    for (let i = 0; i < w.length; i++) if (w[i] && !keep.has(i)) (w[i] = 0, (changed = true));
    return changed;
  };
  for (let guard = 0; guard < 80; guard++) {
    let changed = false;
    for (const line of lines) {
      let k = 0;
      while (k < line.length) {
        if (!w[line[k]!]) {
          k++;
          continue;
        }
        let e = k;
        while (e + 1 < line.length && w[line[e + 1]!]) e++;
        const L = e - k + 1;
        if (L === 1) {
          w[line[k]!] = 0;
          changed = true;
        } else if (L > g.maxRun) {
          const lo = 2;
          const hi = L - 3;
          const cut = hi >= lo ? lo + Math.floor(rnd() * (hi - lo + 1)) : Math.floor(L / 2);
          w[line[k + cut]!] = 0;
          changed = true;
        }
        k = e + 1;
      }
    }
    if (comp()) changed = true;
    if (!changed) break;
  }
  let first = -1;
  let cnt = 0;
  for (let i = 0; i < w.length; i++) if (w[i]) (cnt++, first < 0 && (first = i));
  if (cnt < g.minWhite || cnt > g.maxWhite) return null;
  const seen = new Uint8Array(w.length);
  const st = [first];
  seen[first] = 1;
  let n = 0;
  while (st.length) {
    const x = st.pop()!;
    n++;
    for (const y of [x - 1, x + 1, x - cols, x + cols]) {
      if (y < 0 || y >= w.length || !w[y] || seen[y]) continue;
      if ((y === x - 1 && x % cols === 0) || (y === x + 1 && y % cols === 0)) continue;
      seen[y] = 1;
      st.push(y);
    }
  }
  if (n !== cnt) return null;
  // 最終確認: どの 白も たて・よこの ならびが 2〜maxRun
  for (const line of lines) {
    let run = 0;
    for (let k = 0; k <= line.length; k++) {
      if (k < line.length && w[line[k]!]) run++;
      else {
        if (run === 1 || run > g.maxRun) return null;
        run = 0;
      }
    }
  }
  return w;
}

function fill(rnd: () => number, w: Uint8Array, g: GenParams): Uint8Array | null {
  const { rows, cols } = g;
  const N = rows * cols;
  const dig = new Uint8Array(N);
  const order: number[] = [];
  for (let i = 0; i < N; i++) if (w[i]) order.push(i);
  const wt = (d: number): number => 1 + g.bias * Math.pow(Math.abs(d - 5) / 4, 2);
  let budget = 4000;
  const rec = (k: number): boolean => {
    if (k === order.length) return true;
    if (--budget < 0) return false;
    const i = order[k]!;
    let used = 0;
    for (let x = i - 1; x >= 0 && w[x] && x % cols !== cols - 1; x--) used |= BIT(dig[x]!);
    for (let x = i - cols; x >= 0 && w[x]; x -= cols) used |= BIT(dig[x]!);
    const pool: number[] = [];
    for (let d = 1; d <= 9; d++) if (!(used & BIT(d))) pool.push(d);
    while (pool.length) {
      let tot = 0;
      for (const d of pool) tot += wt(d);
      let r = rnd() * tot;
      let idx = 0;
      for (; idx < pool.length - 1; idx++) {
        r -= wt(pool[idx]!);
        if (r <= 0) break;
      }
      const d = pool.splice(idx, 1)[0]!;
      dig[i] = d;
      if (rec(k + 1)) return true;
      if (budget < 0) return false;
    }
    dig[i] = 0;
    return false;
  };
  return rec(0) ? dig : null;
}

function cluesOf(w: Uint8Array, dig: Uint8Array, rows: number, cols: number): number[][] {
  const N = rows * cols;
  const ca = new Int16Array(N);
  const cd = new Int16Array(N);
  for (let i = 0; i < N; i++) {
    if (!w[i]) continue;
    if (i % cols === 0 || !w[i - 1]) {
      let s = 0;
      for (let x = i; x < N && w[x] && (x === i || x % cols !== 0); x++) s += dig[x]!;
      ca[i - 1] = s;
    }
    if (i < cols || !w[i - cols]) {
      let s = 0;
      for (let x = i; x < N && w[x]; x += cols) s += dig[x]!;
      cd[i - cols] = s;
    }
  }
  const clue: number[][] = [];
  for (let i = 0; i < N; i++) if (!w[i] && (ca[i] || cd[i])) clue.push([i, ca[i]!, cd[i]!]);
  return clue;
}

export const STAT = { pat: 0, fill: 0, uniq: 0, tot: 0 };
/** 1 回 つくる。解が 2 つ以上なら、数字を 1 つずつ かえて 解の 数を へらす（山のぼり）。ちょうど 1 つなら 返す。 */
export function genOne(rnd: () => number, g: GenParams, iters = 120): Gen | null {
  STAT.tot++;
  const w = pattern(rnd, g);
  if (!w) return null;
  STAT.pat++;
  const dig = fill(rnd, w, g);
  if (!dig) return null;
  STAT.fill++;
  const { rows, cols } = g;
  const N = rows * cols;
  const whites: number[] = [];
  for (let i = 0; i < N; i++) if (w[i]) whites.push(i);
  const count = (d: Uint8Array): { n: number; clue: number[][]; cells: string } => {
    const clue = cluesOf(w, d, rows, cols);
    const cells = Array.from(w, (v) => (v ? '.' : '#')).join('');
    const P = puzOf({ rows, cols, cells, clue });
    return { n: solveAll(P, 24).count, clue, cells };
  };
  let cur = count(dig);
  for (let it = 0; it < iters && cur.n > 1; it++) {
    const i = whites[Math.floor(rnd() * whites.length)]!;
    let used = 0;
    for (let x = i - 1; x >= 0 && w[x] && x % cols !== cols - 1; x--) used |= BIT(dig[x]!);
    for (let x = i + 1; x < N && w[x] && x % cols !== 0; x++) used |= BIT(dig[x]!);
    for (let x = i - cols; x >= 0 && w[x]; x -= cols) used |= BIT(dig[x]!);
    for (let x = i + cols; x < N && w[x]; x += cols) used |= BIT(dig[x]!);
    const opts: number[] = [];
    for (let d = 1; d <= 9; d++) if (!(used & BIT(d))) opts.push(d);
    if (!opts.length) continue;
    const old = dig[i]!;
    dig[i] = opts[Math.floor(rnd() * opts.length)]!;
    if (dig[i] === old) continue;
    const nx = count(dig);
    if (nx.n <= cur.n) cur = nx;
    else dig[i] = old;
  }
  if (cur.n !== 1) return null;
  STAT.uniq++;
  const sol = Array.from(dig, (v, i) => (w[i] ? String(v) : '0')).join('');
  return { cells: cur.cells, clue: cur.clue, sol };
}

/** 手筋（allow）で 解ける 盤を さがす。数字を 1 つずつ かえて、解けずに のこる 候補の 数が へる ほうへ 山のぼり。
 *  手筋は 正しい（解が 複数なら 解けない）ので、解けたら 解は 1 つ。 */
export function genSolvable(rnd: () => number, g: GenParams, allow: number, iters = 300, need = -1, want = -1, nearly = 0): Gen | null {
  STAT.tot++;
  const w = pattern(rnd, g);
  if (!w) return null;
  STAT.pat++;
  const dig = fill(rnd, w, g);
  if (!dig) return null;
  STAT.fill++;
  const { rows, cols } = g;
  const N = rows * cols;
  const whites: number[] = [];
  for (let i = 0; i < N; i++) if (w[i]) whites.push(i);
  const cells = Array.from(w, (v) => (v ? '.' : '#')).join('');
  const score = (d: Uint8Array): { f: number; clue: number[][] } => {
    const clue = cluesOf(w, d, rows, cols);
    const P = puzOf({ rows, cols, cells, clue });
    const h = humanSolve(P, allow, undefined, 200);
    let f = 0;
    for (const c of whites) f += POP[h.M[c]!]! - 1;
    if (h.contradiction) f += 100;
    // 必須の 手筋を 外すと 解けない ように（外しても 解けて しまう 間は 点を たす）
    if (need >= 0 && f === 0 && humanSolve(P, allow & ~(1 << need), undefined, 200).solved) f += 6;
    // 使ってほしい 手筋が 一度も 出ない 間も 点を たす
    if (want >= 0 && f === 0 && !h.used[want]) f += 5;
    return { f, clue };
  };
  let cur = score(dig);
  // nearly > 0: 「手筋だけでは あと すこしで 解けない（残りの 候補 1〜nearly）」まで 近づける（ためすが 要る 盤を つくる）
  const finished = (f: number): boolean => (nearly > 0 ? f > 0 && f <= nearly : f === 0);
  for (let it = 0; it < iters && !finished(cur.f); it++) {
    const i = whites[Math.floor(rnd() * whites.length)]!;
    let used = 0;
    for (let x = i - 1; x >= 0 && w[x] && x % cols !== cols - 1; x--) used |= BIT(dig[x]!);
    for (let x = i + 1; x < N && w[x] && x % cols !== 0; x++) used |= BIT(dig[x]!);
    for (let x = i - cols; x >= 0 && w[x]; x -= cols) used |= BIT(dig[x]!);
    for (let x = i + cols; x < N && w[x]; x += cols) used |= BIT(dig[x]!);
    const opts: number[] = [];
    for (let d = 1; d <= 9; d++) if (!(used & BIT(d))) opts.push(d);
    if (!opts.length) continue;
    const old = dig[i]!;
    dig[i] = opts[Math.floor(rnd() * opts.length)]!;
    if (dig[i] === old) continue;
    const nx = score(dig);
    if (nx.f <= cur.f && !(nearly > 0 && nx.f === 0)) cur = nx;
    else dig[i] = old;
  }
  if (!finished(cur.f)) return null;
  if (nearly > 0) {
    const P = puzOf({ rows, cols, cells, clue: cur.clue });
    if (solveAll(P, 2).count !== 1) return null;
  }
  STAT.uniq++;
  const sol = Array.from(dig, (v, i) => (w[i] ? String(v) : '0')).join('');
  return { cells, clue: cur.clue, sol };
}

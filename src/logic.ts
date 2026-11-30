// ねこのおすそわけ（カックロ系）の論理。実装 A。独立の検算は scripts/audit.ts（実装 B）。
//   盤: 黒マス（# 合計の ヒント）と 白マス（. 1〜9 を 入れる）。白マスの 横ならび・縦ならび = 「列」（2 マス以上）。
//   列ごとに 合計が きまり、同じ 列に 同じ 数は 入らない。
//   手筋（人が 解く 順）: のこりの 1 マス → 唯一の 組 → こうさ → のこりの 組 → かならず 入る 数 → ふたご → みつご → ためす → ばあいわけ

export interface LevelDef {
  id: string;
  rows: number;
  cols: number;
  cells: string; // rows*cols 文字。'#' = 黒、'.' = 白
  clue: number[][]; // [黒マスの 番号, 右へ（よこ）の 合計, 下へ（たて）の 合計]（0 = なし）
  sol: string; // rows*cols 文字。黒は '0'
  use: number[]; // 人が 解くときに 使う 手筋（番号）
  hard: number;
  rate: number; // でたらめ成功率の log10
}

// ---------------------------------------------------------------- 数字の 集合（ビット）
export const ALL = 0x1ff;
export const BIT = (d: number): number => 1 << (d - 1);
export const POP = new Uint8Array(512);
export const DIG = new Uint8Array(512); // 1 ビットの とき その 数字
const SUMM = new Uint8Array(512);
for (let m = 0; m < 512; m++) {
  let p = 0;
  let s = 0;
  for (let d = 1; d <= 9; d++) if (m & BIT(d)) (p++, (s += d));
  POP[m] = p;
  SUMM[m] = s;
  if (p === 1) DIG[m] = s;
}
/** COMBO[k][S] = 合計 S を k 個の ちがう 数で つくる 組（ビット集合）の 一覧 */
export const COMBO: number[][][] = Array.from({ length: 10 }, () => Array.from({ length: 46 }, () => [] as number[]));
for (let m = 1; m < 512; m++) COMBO[POP[m]!]![SUMM[m]!]!.push(m);
export const digitsOf = (m: number): number[] => {
  const o: number[] = [];
  for (let d = 1; d <= 9; d++) if (m & BIT(d)) o.push(d);
  return o;
};
const unionOf = (ms: number[]): number => ms.reduce((a, b) => a | b, 0);

// ---------------------------------------------------------------- 盤
export interface Run {
  cells: number[];
  sum: number;
  k: number;
  h: boolean;
  clue: number; // 黒マスの 番号
}
export interface Puz {
  rows: number;
  cols: number;
  N: number;
  white: Uint8Array;
  runs: Run[];
  runH: Int16Array;
  runV: Int16Array;
  whites: number[];
}
export function puzOf(l: { rows: number; cols: number; cells: string; clue: number[][] }): Puz {
  const { rows, cols } = l;
  const N = rows * cols;
  const white = new Uint8Array(N);
  for (let i = 0; i < N; i++) white[i] = l.cells[i] === '.' ? 1 : 0;
  const ca = new Int16Array(N);
  const cd = new Int16Array(N);
  for (const [i, a, d] of l.clue) {
    ca[i!] = a!;
    cd[i!] = d!;
  }
  const runs: Run[] = [];
  const runH = new Int16Array(N).fill(-1);
  const runV = new Int16Array(N).fill(-1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (!white[i]) continue;
      if (c === 0 || !white[i - 1]) {
        const cells: number[] = [];
        for (let x = i; x < (r + 1) * cols && white[x]; x++) cells.push(x);
        const id = runs.length;
        runs.push({ cells, sum: ca[i - 1] ?? 0, k: cells.length, h: true, clue: i - 1 });
        for (const x of cells) runH[x] = id;
      }
      if (r === 0 || !white[i - cols]) {
        const cells: number[] = [];
        for (let x = i; x < N && white[x]; x += cols) cells.push(x);
        const id = runs.length;
        runs.push({ cells, sum: cd[i - cols] ?? 0, k: cells.length, h: false, clue: i - cols });
        for (const x of cells) runV[x] = id;
      }
    }
  }
  const whites: number[] = [];
  for (let i = 0; i < N; i++) if (white[i]) whites.push(i);
  return { rows, cols, N, white, runs, runH, runV, whites };
}

export const startMasks = (P: Puz): Uint16Array => {
  const M = new Uint16Array(P.N);
  for (const i of P.whites) M[i] = ALL;
  return M;
};

// ---------------------------------------------------------------- 実装 A: 伝播つき 深さ優先（解の 数）
/** 置いた 数を 同じ 列から 消す。矛盾（空・ダブり）なら false。 */
export function settle(P: Puz, M: Uint16Array): boolean {
  for (let guard = 0; guard < 64; guard++) {
    let changed = false;
    for (const X of P.runs) {
      let seen = 0;
      for (const c of X.cells) {
        const m = M[c]!;
        if (m === 0) return false;
        if (POP[m] === 1) {
          if (seen & m) return false;
          seen |= m;
        }
      }
      if (!seen) continue;
      for (const c of X.cells) {
        const m = M[c]!;
        if (POP[m] === 1) continue;
        const nm = m & ~seen;
        if (nm !== m) {
          if (nm === 0) return false;
          M[c] = nm;
          changed = true;
        }
      }
    }
    if (!changed) return true;
  }
  return true;
}

interface RI {
  pm: number;
  ps: number;
  un: number[];
  kk: number;
  ss: number;
}
function ri(X: Run, M: Uint16Array): RI {
  let pm = 0;
  let ps = 0;
  const un: number[] = [];
  for (const c of X.cells) {
    const m = M[c]!;
    if (POP[m] === 1) {
      pm |= m;
      ps += DIG[m]!;
    } else un.push(c);
  }
  return { pm, ps, un, kk: un.length, ss: X.sum - ps };
}
/** いまの 列で つくれる 組（置いた 数は 使わない）。 */
function combosNow(r: RI): number[] {
  if (r.kk === 0 || r.ss < 1 || r.ss > 45) return [];
  return COMBO[r.kk]![r.ss]!.filter((m) => !(m & r.pm));
}

/** 強い 伝播（数え上げ用）。各列で 「いまの マスの 候補に 収まる 組」の 和集合に 絞る。 */
function propStrong(P: Puz, M: Uint16Array): boolean {
  for (let guard = 0; guard < 200; guard++) {
    if (!settle(P, M)) return false;
    let changed = false;
    for (const X of P.runs) {
      const r = ri(X, M);
      if (r.kk === 0) {
        if (r.ss !== 0) return false;
        continue;
      }
      let U = 0;
      for (const c of r.un) U |= M[c]!;
      let valid = 0;
      for (const m of combosNow(r)) if (!(m & ~U)) valid |= m;
      if (!valid) return false;
      for (const c of r.un) {
        const nm = M[c]! & valid;
        if (nm === 0) return false;
        if (nm !== M[c]) {
          M[c] = nm;
          changed = true;
        }
      }
    }
    if (!changed) return true;
  }
  return true;
}

export function solveAll(P: Puz, limit = 2, start?: Uint16Array): { count: number; sols: string[] } {
  const sols: string[] = [];
  let count = 0;
  const rec = (M0: Uint16Array): void => {
    if (count >= limit) return;
    if (!propStrong(P, M0)) return;
    let best = -1;
    let bp = 99;
    for (const i of P.whites) {
      const p = POP[M0[i]!]!;
      if (p > 1 && p < bp) (bp = p, (best = i));
    }
    if (best < 0) {
      for (const X of P.runs) {
        let s = 0;
        for (const c of X.cells) s += DIG[M0[c]!]!;
        if (s !== X.sum) return;
      }
      count++;
      let o = '';
      for (let i = 0; i < P.N; i++) o += P.white[i] ? String(DIG[M0[i]!]) : '0';
      sols.push(o);
      return;
    }
    for (const d of digitsOf(M0[best]!)) {
      const M = M0.slice();
      M[best] = BIT(d);
      rec(M);
      if (count >= limit) return;
    }
  };
  rec(start ? start.slice() : startMasks(P));
  return { count, sols };
}

// ---------------------------------------------------------------- 手筋
export const R = { LAST: 0, UNIQ: 1, CROSS: 2, REM: 3, MUST: 4, PAIR: 5, TRIPLE: 6, TRY: 7, BUN: 8 } as const;
export interface RuleMeta {
  id: number;
  name: string;
  world: number; // 新しく 登場する ワールド（1 始まり）
  w: number; // むずかしさの 重み
}
export const RULES: RuleMeta[] = [
  { id: R.LAST, name: 'のこりの 1 マス', world: 1, w: 1 },
  { id: R.UNIQ, name: '唯一の くみあわせ', world: 1, w: 2 },
  { id: R.CROSS, name: 'こうさ', world: 2, w: 3 },
  { id: R.REM, name: 'のこりの くみあわせ', world: 3, w: 4 },
  { id: R.MUST, name: 'かならず 入る 数', world: 4, w: 5 },
  { id: R.PAIR, name: 'ふたご', world: 5, w: 6 },
  { id: R.TRY, name: 'ためす', world: 6, w: 9 },
  { id: R.TRIPLE, name: 'みつご', world: 7, w: 7 },
  { id: R.BUN, name: 'ばあいわけ', world: 8, w: 11 },
];
export const RULE_BY_ID: Record<number, RuleMeta> = Object.fromEntries(RULES.map((r) => [r.id, r]));
// ばあいわけ は ためす より 先（W8 で 両方 使える とき、ばあいわけで 進める ところは そちらを 使う）
export const ORDER: number[] = [R.LAST, R.UNIQ, R.CROSS, R.REM, R.PAIR, R.TRIPLE, R.MUST, R.BUN, R.TRY];
export const ALL_RULES = ORDER.reduce((m, r) => m | (1 << r), 0);
const NO_TRY = ~((1 << R.TRY) | (1 << R.BUN));

/** ワールドごとに 使える 手筋。TRY は W6 から、みつご W7、ばあいわけ W8。 */
export function allowOf(wi: number): number {
  const intro = [R.UNIQ, R.CROSS, R.REM, R.MUST, R.PAIR, R.TRY, R.TRIPLE, R.BUN];
  let a = 1 << R.LAST;
  for (let i = 0; i <= wi; i++) a |= 1 << intro[i]!;
  return a;
}
/** 面ごとの 使える 手筋。W7-1 と W8-1 は ためす なし（その ワールドの 新手筋を 教える 面）。W8 の 2 面目から は W6 の ためす も 使える。 */
export const levelAllow = (wi: number, li: number): number => {
  const a = allowOf(wi);
  if ((wi === 6 || wi === 7) && li === 0) return a & ~(1 << R.TRY);
  return a;
};

export interface Step {
  rule: number;
  cells: number[];
  text: string;
  placed: number[];
}
export interface Human {
  solved: boolean;
  contradiction: boolean;
  steps: Step[];
  used: Record<number, number>;
  M: Uint16Array;
}

const uniqCells = (a: number[]): number[] => Array.from(new Set(a));
const ds = (m: number): string => digitsOf(m).join('・');

/** 矛盾が ないか（合計・組・マスの 候補）。 */
function consistent(P: Puz, M: Uint16Array): boolean {
  for (const X of P.runs) {
    const r = ri(X, M);
    if (r.kk === 0) {
      if (r.ss !== 0) return false;
      continue;
    }
    let U = 0;
    for (const c of r.un) U |= M[c]!;
    let ok = false;
    for (const m of combosNow(r)) if (!(m & ~U)) (ok = true);
    if (!ok) return false;
  }
  return true;
}

type RuleFn = (P: Puz, M: Uint16Array, allow: number) => Step | null;

const RULE_FN: Record<number, RuleFn> = {
  [R.LAST]: (P, M) => {
    for (const X of P.runs) {
      const r = ri(X, M);
      if (r.kk !== 1) continue;
      const c = r.un[0]!;
      const v = r.ss;
      const nm = v >= 1 && v <= 9 ? BIT(v) : 0;
      if ((M[c]! & nm) === M[c]) continue;
      M[c] = M[c]! & nm;
      return { rule: R.LAST, cells: X.cells.slice(), text: `のこりは 1 マス。合計 ${X.sum} から、ほかの 数 ${r.ps} を ひくと ${v}`, placed: [] };
    }
    return null;
  },
  [R.UNIQ]: (P, M) => {
    for (const X of P.runs) {
      const cs = COMBO[X.k]![X.sum] ?? [];
      if (cs.length !== 1) continue;
      const r = ri(X, M);
      if (r.kk < 2) continue;
      const set = cs[0]!;
      let did = false;
      for (const c of r.un) {
        const nm = M[c]! & set;
        if (nm !== M[c]) {
          M[c] = nm;
          did = true;
        }
      }
      if (did) return { rule: R.UNIQ, cells: X.cells.slice(), text: `合計 ${X.sum} を ${X.k} マスで つくる 組は ${ds(set)} だけ。この 列には この 数しか 入らない`, placed: [] };
    }
    return null;
  },
  [R.CROSS]: (P, M) => {
    // 組が 2 つ以上ある 列の「ありうる 数」と、たて・よこの 両方で ありうる 数だけ 残す
    const A = (X: Run): number => {
      const cs = COMBO[X.k]![X.sum] ?? [];
      return cs.length >= 2 ? unionOf(cs) : ALL;
    };
    for (const c of P.whites) {
      const m = M[c]!;
      if (POP[m] === 1) continue;
      const H = P.runs[P.runH[c]!]!;
      const V = P.runs[P.runV[c]!]!;
      const nm = m & A(H) & A(V);
      if (nm !== m) {
        M[c] = nm;
        return { rule: R.CROSS, cells: uniqCells([c, ...H.cells, ...V.cells]), text: `よこ（合計 ${H.sum}）と たて（合計 ${V.sum}）の どちらの 組にも ある 数だけが 入る`, placed: [] };
      }
    }
    return null;
  },
  [R.REM]: (P, M) => {
    for (const X of P.runs) {
      const r = ri(X, M);
      if (r.kk < 2 || !r.pm) continue;
      const cs = combosNow(r);
      if (!cs.length) continue;
      const set = unionOf(cs);
      let did = false;
      for (const c of r.un) {
        const nm = M[c]! & set;
        if (nm !== M[c]) {
          M[c] = nm;
          did = true;
        }
      }
      if (did) return { rule: R.REM, cells: X.cells.slice(), text: `入った 数 ${ds(r.pm)} を 除くと、のこり ${r.kk} マス（合計 ${r.ss}）の 組は ${cs.map((m) => digitsOf(m).join('+')).join(' / ')}`, placed: [] };
    }
    return null;
  },
  [R.MUST]: (P, M) => {
    for (const X of P.runs) {
      const r = ri(X, M);
      if (r.kk < 2) continue;
      const cs = combosNow(r);
      if (!cs.length) continue;
      const req = cs.reduce((a, b) => a & b, ALL);
      for (const d of digitsOf(req)) {
        const where = r.un.filter((c) => M[c]! & BIT(d));
        if (where.length === 1 && M[where[0]!] !== BIT(d)) {
          M[where[0]!] = BIT(d);
          return { rule: R.MUST, cells: X.cells.slice(), text: `${d} は どの 組にも 入る。この 列で ${d} を 入れられる マスは ここだけ`, placed: [] };
        }
      }
    }
    return null;
  },
  [R.PAIR]: (P, M) => {
    for (const X of P.runs) {
      const r = ri(X, M);
      if (r.kk < 3) continue;
      for (let i = 0; i < r.un.length; i++) {
        for (let j = i + 1; j < r.un.length; j++) {
          const a = r.un[i]!;
          const b = r.un[j]!;
          if (M[a] !== M[b] || POP[M[a]!] !== 2) continue;
          const pr = M[a]!;
          const hit: number[] = [];
          for (const c of r.un) if (c !== a && c !== b && M[c]! & pr) hit.push(c);
          if (!hit.length) continue;
          for (const c of hit) M[c] = M[c]! & ~pr;
          return { rule: R.PAIR, cells: uniqCells([a, b, ...hit]), text: `この 2 マスは ${ds(pr)} の どちらか。同じ 列の ほかの マスには ${ds(pr)} は 入らない`, placed: [] };
        }
      }
    }
    return null;
  },
  [R.TRIPLE]: (P, M) => {
    for (const X of P.runs) {
      const r = ri(X, M);
      if (r.kk < 4) continue;
      const u = r.un;
      for (let i = 0; i < u.length; i++) {
        for (let j = i + 1; j < u.length; j++) {
          for (let k = j + 1; k < u.length; k++) {
            const a = u[i]!;
            const b = u[j]!;
            const c3 = u[k]!;
            const un3 = M[a]! | M[b]! | M[c3]!;
            if (POP[un3] !== 3) continue;
            const hit: number[] = [];
            for (const c of u) if (c !== a && c !== b && c !== c3 && M[c]! & un3) hit.push(c);
            if (!hit.length) continue;
            for (const c of hit) M[c] = M[c]! & ~un3;
            return { rule: R.TRIPLE, cells: uniqCells([a, b, c3, ...hit]), text: `この 3 マスは ${ds(un3)} だけで うまる。同じ 列の ほかの マスには ${ds(un3)} は 入らない`, placed: [] };
          }
        }
      }
    }
    return null;
  },
  [R.TRY]: (P, M, allow) => {
    const cand = P.whites.filter((c) => POP[M[c]!]! >= 2).sort((a, b) => POP[M[a]!]! - POP[M[b]!]! || a - b);
    for (const c of cand) {
      for (const d of digitsOf(M[c]!)) {
        const M2 = M.slice();
        M2[c] = BIT(d);
        if (propagate(P, M2, allow & NO_TRY)) continue;
        M[c] = M[c]! & ~BIT(d);
        return { rule: R.TRY, cells: [c], text: `ここに ${d} を 入れてみると、ほかの マスが つじつま あわなくなる。だから ここは ${d} ではない`, placed: [] };
      }
    }
    return null;
  },
  [R.BUN]: (P, M, allow) => {
    const cand = P.whites.filter((c) => POP[M[c]!] === 2);
    for (const c of cand) {
      const [a, b] = digitsOf(M[c]!) as [number, number];
      const Ma = M.slice();
      Ma[c] = BIT(a);
      const Mb = M.slice();
      Mb[c] = BIT(b);
      const oka = propagate(P, Ma, allow & NO_TRY);
      const okb = propagate(P, Mb, allow & NO_TRY);
      if (!oka && !okb) continue;
      if (!oka || !okb) {
        const bad = oka ? b : a;
        M[c] = M[c]! & ~BIT(bad);
        return { rule: R.BUN, cells: [c], text: `ここは ${a} か ${b}。${bad} だと つじつまが あわない`, placed: [] };
      }
      const hit: number[] = [];
      let did = false;
      for (const x of P.whites) {
        if (x === c) continue;
        const gone = M[x]! & ~(Ma[x]! | Mb[x]!);
        if (gone) {
          M[x] = M[x]! & ~gone;
          hit.push(x);
          did = true;
        }
      }
      if (did) return { rule: R.BUN, cells: uniqCells([c, ...hit]), text: `ここは ${a} か ${b}。どちらを 入れても、まるの マスには 入らない 数が ある`, placed: [] };
    }
    return null;
  },
};

/** 矛盾が 出るまで（または 動かなく なるまで）手筋を 回す。false = 矛盾。 */
function propagate(P: Puz, M: Uint16Array, allow: number): boolean {
  if (!settle(P, M) || !consistent(P, M)) return false;
  for (let it = 0; it < 300; it++) {
    let moved = false;
    for (const rule of ORDER) {
      if (!(allow & (1 << rule))) continue;
      if (RULE_FN[rule]!(P, M, allow)) {
        moved = true;
        break;
      }
    }
    if (!moved) break;
    if (!settle(P, M) || !consistent(P, M)) return false;
  }
  return true;
}

/** 1 手だけ すすめる。M を 書きかえる。 */
export function stepOnce(P: Puz, M: Uint16Array, allow: number): Step | null {
  for (const rule of ORDER) {
    if (!(allow & (1 << rule))) continue;
    const before = M.slice();
    const st = RULE_FN[rule]!(P, M, allow);
    if (!st) continue;
    const ok = settle(P, M) && consistent(P, M);
    for (const c of P.whites) if (POP[M[c]!] === 1 && POP[before[c]!] !== 1) st.placed.push(c);
    if (!ok) st.text = `（矛盾）${st.text}`;
    return st;
  }
  return null;
}

const allSingle = (P: Puz, M: Uint16Array): boolean => P.whites.every((c) => POP[M[c]!] === 1);

export function humanSolve(P: Puz, allow: number, start?: Uint16Array, maxSteps = 600): Human {
  const M = start ? start.slice() : startMasks(P);
  const steps: Step[] = [];
  const used: Record<number, number> = {};
  let contradiction = !settle(P, M) || !consistent(P, M);
  while (!contradiction && steps.length < maxSteps && !allSingle(P, M)) {
    const st = stepOnce(P, M, allow);
    if (!st) break;
    steps.push(st);
    used[st.rule] = (used[st.rule] ?? 0) + 1;
    if (!consistent(P, M)) contradiction = true;
  }
  const solved = !contradiction && allSingle(P, M) && consistent(P, M);
  return { solved, contradiction, steps, used, M };
}

// ---------------------------------------------------------------- まちがい（赤）
/** st = 各マスの 数字（0 = 空き、黒は 0）。 */
export function errorsOf(P: Puz, st: Uint8Array): Set<number> {
  const bad = new Set<number>();
  for (const X of P.runs) {
    let pm = 0;
    let ps = 0;
    let kk = 0;
    for (const c of X.cells) {
      const d = st[c]!;
      if (!d) {
        kk++;
        continue;
      }
      if (pm & BIT(d)) {
        for (const c2 of X.cells) if (st[c2] === d) bad.add(c2);
      }
      pm |= BIT(d);
      ps += d;
    }
    const ss = X.sum - ps;
    let ok: boolean;
    if (kk === 0) ok = ss === 0;
    else ok = ss >= 1 && ss <= 45 && COMBO[kk]![ss]!.some((m) => !(m & pm));
    if (!ok) for (const c of X.cells) if (st[c]) bad.add(c);
  }
  return bad;
}
export function isSolved(P: Puz, st: Uint8Array): boolean {
  for (const c of P.whites) if (!st[c]) return false;
  return errorsOf(P, st).size === 0;
}

// ---------------------------------------------------------------- ヒント（2 段）
export type Hint =
  | { kind: 'done' }
  | { kind: 'mistake'; cells: number[]; text: string }
  | { kind: 'move'; rule: number; name: string; where: string; text: string; cells: number[]; target: number; digit: number };

/** ヒント 1 段目の「どこを 見るか」。答えの 数は 出さない。 */
function whereOf(P: Puz, st: Step, tgt: number): string {
  if (st.rule === R.CROSS) return `だいだいの わくの マスを、よこ（合計 ${P.runs[P.runH[tgt]!]!.sum}）と たて（合計 ${P.runs[P.runV[tgt]!]!.sum}）で くらべよう`;
  if (st.rule === R.TRY || st.rule === R.BUN) return 'だいだいの わくの マスに 入る 数を、1 つずつ 入れて 考えよう';
  const X = [P.runs[P.runH[st.cells[0]!]!]!, P.runs[P.runV[st.cells[0]!]!]!].find((r) => st.cells.every((c) => r.cells.includes(c)));
  return X ? `${X.h ? 'よこ' : 'たて'}の 合計 ${X.sum}（${X.k} マス）の ならびを 見よう` : 'だいだいの わくの ところを 見よう';
}

export function hintFor(P: Puz, st: Uint8Array, sol: string, allow: number): Hint {
  const wrong = P.whites.filter((c) => st[c] && st[c] !== Number(sol[c]));
  if (wrong.length) return { kind: 'mistake', cells: wrong, text: 'まちがえている ところが あるよ（だいだいの わく）' };
  if (P.whites.every((c) => st[c])) return { kind: 'done' };
  const M = startMasks(P);
  for (const c of P.whites) if (st[c]) M[c] = BIT(st[c]!);
  const chain: Step[] = [];
  if (settle(P, M)) {
    for (let i = 0; i < 400; i++) {
      const s = stepOnce(P, M, allow);
      if (!s) break;
      chain.push(s);
      const tgt = s.placed.find((c) => !st[c]);
      if (tgt !== undefined) {
        let key = chain[0]!;
        for (const x of chain) if (RULE_BY_ID[x.rule]!.w >= RULE_BY_ID[key.rule]!.w) key = x;
        const d = DIG[M[tgt]!]!;
        if (d !== Number(sol[tgt])) break; // 念のため（手筋が 解と くいちがう ことは ない）
        return { kind: 'move', rule: key.rule, name: RULE_BY_ID[key.rule]!.name, where: whereOf(P, key, tgt), text: key.text, cells: uniqCells([...key.cells, tgt]).slice(0, 14), target: tgt, digit: d };
      }
    }
  }
  // 手筋で 進めない ときは、いちばん 絞られた マスを 教える
  const empty = P.whites.filter((c) => !st[c]).sort((a, b) => POP[M[a]!]! - POP[M[b]!]! || a - b);
  const c = empty[0]!;
  return { kind: 'move', rule: -1, name: 'ここ', where: '', text: `ここは ${sol[c]} だよ`, cells: [c], target: c, digit: Number(sol[c]) };
}

/** のこりの 合計・のこり マス数（選んだ マスの 列の 説明用）。 */
export function runBrief(P: Puz, X: Run, st: Uint8Array): { sum: number; left: number; k: number; used: number } {
  let ps = 0;
  let kk = 0;
  for (const c of X.cells) {
    if (st[c]) ps += st[c]!;
    else kk++;
  }
  return { sum: X.sum, left: X.sum - ps, k: kk, used: 0 };
}

/** その マスに 入れられる 数（同じ 列に 入った 数は 除く）。 */
export function usedIn(P: Puz, st: Uint8Array, c: number): number {
  let m = 0;
  for (const id of [P.runH[c]!, P.runV[c]!]) for (const x of P.runs[id]!.cells) if (x !== c && st[x]) m |= BIT(st[x]!);
  return m;
}

// ---------------------------------------------------------------- でたらめ成功率
/** 各マスを、その マスの たて・よこの 組みあわせ表（合計と 個数だけで きまる）に ある 数から でたらめに えらんで、
 *  ぜんぶ 当たる 確率の log10。 */
export function randomRate(P: Puz): number {
  let s = 0;
  for (const c of P.whites) {
    const H = P.runs[P.runH[c]!]!;
    const V = P.runs[P.runV[c]!]!;
    const a = unionOf(COMBO[H.k]![H.sum] ?? []) & unionOf(COMBO[V.k]![V.sum] ?? []);
    s += Math.log10(Math.max(1, POP[a]!));
  }
  return -s;
}

// ---------------------------------------------------------------- ワールドの 文言
export interface WorldText {
  name: string;
  teach: string;
}
export const WORLD_TEXT: WorldText[] = [
  { name: 'ひとつの わけかた', teach: '合計を つくる 数の 組が 1 つしか ない 列から はじめよう（3 = 1 + 2 など）。同じ 列に 同じ 数は 入らないよ' },
  { name: 'たてと よこ', teach: 'たてと よこ、どちらの 組にも ある 数だけが 入れるよ' },
  { name: 'のこりの ぶん', teach: '入った 数を 除くと、のこりの 組が しぼれるよ' },
  { name: 'かならず ここ', teach: 'どの 組にも 入る 数が 入れる マスが 1 つだけ のとき、そこに 入る' },
  { name: 'ふたごの すうじ', teach: '2 マスが 同じ 2 つの 数なら、同じ 列の ほかの マスには その 2 つは 入らない' },
  { name: 'ためして みる', teach: '入れてみて つじつまが あわなければ、その 数は ちがう' },
  { name: 'みつごの すうじ', teach: '3 マスが 同じ 3 つの 数で うまる とき、ほかの マスから その 3 つを 消す' },
  { name: 'ばあいわけ', teach: '2 つの 数の どちらでも 同じ 結果に なるなら、それは きまり' },
];
export const WORLD_NAMES = WORLD_TEXT.map((w) => w.name);

/** 面の 説明（1 面目は ワールドの 説明、2〜5 面目は その 面で 使う いちばん あたらしい 手筋）。 */
export function tipFor(wi: number, li: number, use: number[]): string {
  if (li === 0) return WORLD_TEXT[wi]!.teach;
  const cand = use.filter((r) => r !== R.LAST);
  if (!cand.length) return '';
  cand.sort((a, b) => RULE_BY_ID[b]!.w - RULE_BY_ID[a]!.w);
  return `手筋「${RULE_BY_ID[cand[0]!]!.name}」`;
}

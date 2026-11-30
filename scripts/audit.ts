// 検算（npm test）。実装 A（src/logic.ts: 組みあわせ表 + 伝播 + 深さ優先 / 手筋）と、まったく 別の 実装 B（このファイル:
// マスを 読む 順に 1 つずつ 決める 全探索）で 全 40 面を 確かめる。
//   ・解の数が 1、解が 一致、でたらめ成功率が 一致
//   ・ワールドの 設計（新しい 手筋が 1 面目に 必須・2〜5 面目に 手筋）・盤の 大きさ・数字が 読める 大きさ（セル 30px 以上）
//   ・でたらめ成功率が ワールド内でも ワールドを 追っても 下がる
//   ・ヒントで 空から 完走、途中・まちがい 混入からも 完走、偽の 赤が 出ない、違反は 赤に できる
import { readFileSync } from 'node:fs';
import { ALL_RULES, RULE_BY_ID, R, WORLD_TEXT, errorsOf, hintFor, humanSolve, isSolved, levelAllow, puzOf, randomRate, solveAll, type LevelDef } from '../src/logic.ts';
import { cellAt, padAt, TUNES } from '../src/ui/touch.ts';
import { mulberry32 } from '../src/rng.ts';
import { PLAN } from './plan.ts';

const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { name: string; levels: LevelDef[] }[];
let fails = 0;
const ng = (m: string): void => {
  fails++;
  console.log(`  × ${m}`);
};
const t00 = Date.now();

// ---------------------------------------------------------------- 実装 B
interface BRun {
  cells: number[];
  sum: number;
}
function runsB(l: LevelDef): { runs: BRun[]; err: string | null } {
  const { rows, cols } = l;
  const clueA = new Map<number, number>();
  const clueD = new Map<number, number>();
  for (const [i, a, d] of l.clue) {
    if (a) clueA.set(i!, a);
    if (d) clueD.set(i!, d);
  }
  const white = (r: number, c: number): boolean => r >= 0 && c >= 0 && r < rows && c < cols && l.cells[r * cols + c] === '.';
  const runs: BRun[] = [];
  const usedA = new Set<number>();
  const usedD = new Set<number>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!white(r, c)) continue;
      if (!white(r, c - 1)) {
        const cells: number[] = [];
        for (let x = c; white(r, x); x++) cells.push(r * cols + x);
        const k = r * cols + c - 1;
        if (c === 0 || !clueA.has(k)) return { runs, err: `よこの ならびに ヒントが ない ${r},${c}` };
        usedA.add(k);
        runs.push({ cells, sum: clueA.get(k)! });
        if (cells.length < 2) return { runs, err: `1 マスの ならび ${r},${c}` };
      }
      if (!white(r - 1, c)) {
        const cells: number[] = [];
        for (let y = r; white(y, c); y++) cells.push(y * cols + c);
        const k = (r - 1) * cols + c;
        if (r === 0 || !clueD.has(k)) return { runs, err: `たての ならびに ヒントが ない ${r},${c}` };
        usedD.add(k);
        runs.push({ cells, sum: clueD.get(k)! });
        if (cells.length < 2) return { runs, err: `1 マスの ならび ${r},${c}` };
      }
    }
  }
  for (const k of clueA.keys()) if (!usedA.has(k)) return { runs, err: `使われない よこヒント ${k}` };
  for (const k of clueD.keys()) if (!usedD.has(k)) return { runs, err: `使われない たてヒント ${k}` };
  return { runs, err: null };
}

function solveB(l: LevelDef, limit: number): { count: number; first: string | null } {
  const { rows, cols } = l;
  const N = rows * cols;
  const { runs } = runsB(l);
  const hRun = new Int16Array(N).fill(-1);
  const vRun = new Int16Array(N).fill(-1);
  runs.forEach((r, id) => {
    const horiz = r.cells.length > 1 && r.cells[1] === r.cells[0]! + 1;
    for (const c of r.cells) (horiz ? hRun : vRun)[c] = id;
  });
  const order: number[] = [];
  for (let i = 0; i < N; i++) if (l.cells[i] === '.') order.push(i);
  const used = new Array<number>(runs.length).fill(0);
  const sum = new Array<number>(runs.length).fill(0);
  const left = runs.map((r) => r.cells.length);
  const val = new Array<number>(N).fill(0);
  let count = 0;
  let first: string | null = null;
  // いま 置いたあとの 列が まだ 可能か: のこり left マスを 使って 合計に 届くか（使っていない 数字の 小さい / 大きい 順）
  const feasible = (id: number): boolean => {
    const need = runs[id]!.sum - sum[id]!;
    const k = left[id]!;
    if (k === 0) return need === 0;
    const free: number[] = [];
    for (let d = 1; d <= 9; d++) if (!(used[id]! & (1 << d))) free.push(d);
    if (free.length < k) return false;
    let lo = 0;
    let hi = 0;
    for (let j = 0; j < k; j++) {
      lo += free[j]!;
      hi += free[free.length - 1 - j]!;
    }
    return need >= lo && need <= hi;
  };
  const rec = (n: number): void => {
    if (count >= limit) return;
    if (n === order.length) {
      count++;
      if (!first) first = Array.from({ length: N }, (_, i) => (l.cells[i] === '.' ? String(val[i]) : '0')).join('');
      return;
    }
    const i = order[n]!;
    const h = hRun[i]!;
    const v = vRun[i]!;
    for (let d = 1; d <= 9; d++) {
      if (used[h]! & (1 << d) || used[v]! & (1 << d)) continue;
      used[h]! |= 1 << d;
      used[v]! |= 1 << d;
      sum[h]! += d;
      sum[v]! += d;
      left[h]!--;
      left[v]!--;
      val[i] = d;
      if (feasible(h) && feasible(v)) rec(n + 1);
      left[h]!++;
      left[v]!++;
      sum[h]! -= d;
      sum[v]! -= d;
      used[h]! &= ~(1 << d);
      used[v]! &= ~(1 << d);
      val[i] = 0;
      if (count >= limit) return;
    }
  };
  rec(0);
  return { count, first };
}

/** B: 合計 S を k 個の ちがう 数（1〜9）で つくる 組の 和集合（数字の 小さい 順に 選ぶ 再帰） */
function unionB(k: number, S: number): number[] {
  const out = new Set<number>();
  const rec = (from: number, left: number, rest: number, pick: number[]): void => {
    if (left === 0) {
      if (rest === 0) for (const d of pick) out.add(d);
      return;
    }
    for (let d = from; d <= 9; d++) {
      if (d > rest) break;
      pick.push(d);
      rec(d + 1, left - 1, rest - d, pick);
      pick.pop();
    }
  };
  rec(1, k, S, []);
  return [...out];
}
function rateB(l: LevelDef): number {
  const { runs } = runsB(l);
  const hOf = new Map<number, BRun>();
  const vOf = new Map<number, BRun>();
  for (const r of runs) {
    const horiz = r.cells[1] === r.cells[0]! + 1;
    for (const c of r.cells) (horiz ? hOf : vOf).set(c, r);
  }
  let s = 0;
  for (let i = 0; i < l.rows * l.cols; i++) {
    if (l.cells[i] !== '.') continue;
    const a = new Set(unionB(hOf.get(i)!.cells.length, hOf.get(i)!.sum));
    const b = unionB(vOf.get(i)!.cells.length, vOf.get(i)!.sum).filter((d) => a.has(d));
    s += Math.log10(Math.max(1, b.length));
  }
  return -s;
}

// ---------------------------------------------------------------- 検査
const all: LevelDef[] = worlds.flatMap((w) => w.levels);
console.log(`ワールド ${worlds.length} / 面 ${all.length}`);
if (worlds.length !== 8) ng('ワールドが 8 つ ではない');
for (const [wi, w] of worlds.entries()) {
  if (w.levels.length !== 5) ng(`W${wi + 1}: 面が 5 つ ではない`);
  if (w.name !== WORLD_TEXT[wi]!.name) ng(`W${wi + 1}: 名前が WORLD_TEXT と ちがう`);
}

console.log('\n[1] 解の数・解の 一致・でたらめ成功率（A と B）');
for (const [wi, w] of worlds.entries()) {
  for (const [li, l] of w.levels.entries()) {
    const tag = `${wi + 1}-${li + 1}`;
    if (l.id !== tag) ng(`${tag}: id が ${l.id}`);
    const rb = runsB(l);
    if (rb.err) {
      ng(`${tag}: ${rb.err}`);
      continue;
    }
    if (l.cells.length !== l.rows * l.cols) ng(`${tag}: cells の 長さ`);
    for (let i = 0; i < l.cols; i++) if (l.cells[i] !== '#') ng(`${tag}: 1 行目が 黒でない`);
    for (let r = 0; r < l.rows; r++) if (l.cells[r * l.cols] !== '#') ng(`${tag}: 1 列目が 黒でない`);
    const P = puzOf(l);
    const A = solveAll(P, 2);
    const B = solveB(l, 2);
    if (A.count !== 1) ng(`${tag}: 実装 A の 解の 数 ${A.count}`);
    if (B.count !== 1) ng(`${tag}: 実装 B の 解の 数 ${B.count}`);
    if (A.sols[0] !== B.first) ng(`${tag}: A と B の 解が ちがう`);
    if (A.sols[0] !== l.sol) ng(`${tag}: 保存した 解と ちがう`);
    // 合計の 確認と 列の かさなり
    for (const r of rb.runs) {
      let s = 0;
      const seen = new Set<number>();
      for (const c of r.cells) {
        const d = Number(l.sol[c]);
        s += d;
        if (d < 1 || d > 9 || seen.has(d)) ng(`${tag}: 解が 列の ルールを 破る`);
        seen.add(d);
      }
      if (s !== r.sum) ng(`${tag}: 解の 合計 ${s} ≠ ヒント ${r.sum}`);
    }
    const ra = randomRate(P);
    const rbv = rateB(l);
    if (Math.abs(ra - rbv) > 1e-6) ng(`${tag}: でたらめ成功率が A=${ra.toFixed(3)} B=${rbv.toFixed(3)}`);
    if (Math.abs(l.rate - ra) > 0.001) ng(`${tag}: 保存した 成功率 ${l.rate} ≠ ${ra.toFixed(3)}`);
    // 数字が 読める 大きさ（320 幅: 盤 316px、高さは 340px まで）
    const t = Math.floor(Math.min(316 / l.cols, 340 / l.rows));
    if (t < 30) ng(`${tag}: セルが ${t}px（30px 未満）`);
  }
}

console.log('\n[2] ワールドの 設計（新しい 手筋・必須性・使う 手筋）');
const newCount: number[] = [];
for (const [wi, w] of worlds.entries()) {
  let nUse = 0;
  for (const [li, l] of w.levels.entries()) {
    const tag = `${wi + 1}-${li + 1}`;
    const P = puzOf(l);
    const allow = levelAllow(wi, li);
    const h = humanSolve(P, allow);
    if (!h.solved) {
      ng(`${tag}: 手筋で 解けない`);
      continue;
    }
    const used = Object.keys(h.used).map(Number);
    for (const r of used) if (!(allow & (1 << r))) ng(`${tag}: 使えない 手筋 ${RULE_BY_ID[r]!.name}`);
    if (JSON.stringify(used.slice().sort()) !== JSON.stringify(l.use.slice().sort())) ng(`${tag}: use が 保存と ちがう`);
    const need = PLAN[wi]!.need[li];
    if (need !== undefined) {
      if (humanSolve(P, allow & ~(1 << need)).solved) ng(`${tag}: 手筋「${RULE_BY_ID[need]!.name}」なしでも 解ける（必須でない）`);
    }
    if (li >= 1 && !used.some((r) => r !== R.LAST)) ng(`${tag}: 手筋が 出ない（2〜5 面目）`);
    const newR = [R.UNIQ, R.CROSS, R.REM, R.MUST, R.PAIR, R.TRY, R.TRIPLE, R.BUN][wi]!;
    if (used.includes(newR)) nUse++;
  }
  newCount.push(nUse);
  if (PLAN[wi]!.need[0] === undefined) ng(`W${wi + 1}: 1 面目の 必須手筋が 設計に ない`);
}
console.log(`  各ワールドで 新しい 手筋を 使う 面: ${newCount.map((n, i) => `W${i + 1}=${n}/5`).join(' ')}`);
for (const [wi, n] of newCount.entries()) if (n < 3) ng(`W${wi + 1}: 新しい 手筋を 使う 面が ${n} しか ない`);
const usedRules = new Set(all.flatMap((l) => l.use));
for (const r of Object.values(R)) if (!usedRules.has(r)) ng(`手筋「${RULE_BY_ID[r]!.name}」が どの 面にも 出ない`);

console.log('\n[3] 単調性（でたらめ成功率・盤の 大きさ）');
const rates = all.map((l) => l.rate);
const meanOf = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
const wm = worlds.map((w) => meanOf(w.levels.map((l) => l.rate)));
console.log(`  ワールド平均（log10）: ${wm.map((m) => m.toFixed(2)).join(' → ')}`);
for (let i = 1; i < wm.length; i++) if (!(wm[i]! < wm[i - 1]!)) ng(`ワールド平均が 下がらない W${i} → W${i + 1}`);
for (const [wi, w] of worlds.entries()) {
  for (let li = 1; li < 5; li++) {
    if (!(w.levels[li]!.rate < w.levels[li - 1]!.rate)) ng(`W${wi + 1}: ${li} → ${li + 1} で 成功率が 下がらない（${w.levels[li - 1]!.rate} → ${w.levels[li]!.rate}）`);
  }
}
for (let i = 1; i < all.length; i++) if (!(rates[i]! < rates[i - 1]!)) ng(`全体で 逆転: ${all[i - 1]!.id}(${rates[i - 1]}) → ${all[i]!.id}(${rates[i]})`);

console.log('\n[3b] 体感難度の 山（W5〜W8）と ためす の 段づけ');
{
  const hardOf2 = (wi: number, li: number): number => {
    const l = worlds[wi]!.levels[li]!;
    const h = humanSolve(puzOf(l), levelAllow(wi, li));
    return h.steps.reduce((a, x) => a + (x.rule === R.LAST ? 0 : RULE_BY_ID[x.rule]!.w), 0);
  };
  const mean = [4, 5, 6, 7].map((wi) => meanOf([0, 1, 2, 3, 4].map((li) => hardOf2(wi, li))));
  console.log(`  手筋の 重みの 合計（W5〜W8 平均）: ${mean.map((m) => m.toFixed(0)).join(' → ')}`);
  for (let i = 1; i < mean.length; i++) if (!(mean[i]! > mean[i - 1]! + 5)) ng(`難度の 山が のぼらない W${i + 4} → W${i + 5}`);
  if (levelAllow(7, 0) & (1 << R.TRY)) ng('W8-1 で ためすが 使える（ばあいわけを 教える 面）');
  for (let li = 1; li < 5; li++) if (!(levelAllow(7, li) & (1 << R.TRY))) ng(`W8-${li + 1} で ためすが 使えない`);
  const w8try = worlds[7]!.levels.filter((l, li) => humanSolve(puzOf(l), levelAllow(7, li)).used[R.TRY]).length;
  console.log(`  W8 で ためすを 使う 面: ${w8try}/5`);
  if (w8try < 1) ng('W8 で ためすを 使う 面が ない（W6 の 技が 生きない）');
}

console.log('\n[4] ヒント・赤・タッチ');
let hintTotal = 0;
let fallback = 0;
const fillFrom = (l: LevelDef, P: ReturnType<typeof puzOf>, st: Uint8Array, allow: number, tag: string, noFallback: boolean): void => {
  for (let k = 0; k < P.whites.length + 5; k++) {
    if (isSolved(P, st)) return;
    // 2 段: 1 回目は 場所、2 回目で 答え。ここでは 答えの 数を そのまま 入れる
    const h = hintFor(P, st, l.sol, allow);
    hintTotal++;
    if (h.kind === 'done') return;
    if (h.kind === 'mistake') {
      for (const c of h.cells) st[c] = 0;
      continue;
    }
    if (h.digit !== Number(l.sol[h.target])) {
      ng(`${tag}: ヒントの 答えが 解と ちがう`);
      return;
    }
    if (h.rule >= 0 && !h.where) ng(`${tag}: ヒント 1 段目の 範囲（where）が ない`);
    if (h.rule >= 0 && h.where.includes(String(h.digit) + ' ') && /答え/.test(h.where)) ng(`${tag}: 1 段目に 答えが 出ている`);
    if (h.rule < 0) {
      fallback++;
      if (noFallback) ng(`${tag}: 手筋で 進めず 答えを 直接 出した（${h.target}）`);
    }
    if (st[h.target]) ng(`${tag}: 入っている マスを 指した`);
    st[h.target] = h.digit;
  }
  ng(`${tag}: ヒントで 完走しない`);
};
const rnd = mulberry32(2026);
for (const [wi, w] of worlds.entries()) {
  for (const [li, l] of w.levels.entries()) {
    const tag = `${wi + 1}-${li + 1}`;
    const P = puzOf(l);
    const allow = levelAllow(wi, li);
    // 空から
    const st = new Uint8Array(P.N);
    fillFrom(l, P, st, allow, `${tag}(空から)`, true);
    if (!isSolved(P, st)) ng(`${tag}: 空から 完走しない`);
    // 途中から（解の 一部を 先に 入れる）
    for (const frac of [0.3, 0.6]) {
      const s2 = new Uint8Array(P.N);
      for (const c of P.whites) if (rnd() < frac) s2[c] = Number(l.sol[c]);
      if (errorsOf(P, s2).size) ng(`${tag}: 正しい 数だけの 状態に 赤が 出た（偽の 赤）`);
      fillFrom(l, P, s2, allow, `${tag}(途中 ${frac})`, false);
      if (!isSolved(P, s2)) ng(`${tag}: 途中から 完走しない`);
    }
    // まちがい 混入
    const s3 = new Uint8Array(P.N);
    for (const c of P.whites) if (rnd() < 0.4) s3[c] = Number(l.sol[c]);
    const wc = P.whites.find((c) => !s3[c])!;
    s3[wc] = (Number(l.sol[wc]) % 9) + 1;
    const hm = hintFor(P, s3, l.sol, allow);
    if (hm.kind !== 'mistake' || !hm.cells.includes(wc)) ng(`${tag}: まちがいを ヒントが 指さない`);
    fillFrom(l, P, s3, allow, `${tag}(まちがい)`, false);
    if (!isSolved(P, s3)) ng(`${tag}: まちがい 混入から 完走しない`);
    // 偽の 赤: 解の ランダムな 部分集合を 100 回
    for (let k = 0; k < 100; k++) {
      const s4 = new Uint8Array(P.N);
      for (const c of P.whites) if (rnd() < 0.7) s4[c] = Number(l.sol[c]);
      if (errorsOf(P, s4).size) {
        ng(`${tag}: 偽の 赤`);
        break;
      }
    }
    // 違反は 赤に なる: ダブり・合計オーバー・合計ちがい
    const X = P.runs[0]!;
    const s5 = new Uint8Array(P.N);
    s5[X.cells[0]!] = 5;
    s5[X.cells[1]!] = 5;
    if (!errorsOf(P, s5).has(X.cells[0]!)) ng(`${tag}: ダブりが 赤に ならない`);
    const s6 = new Uint8Array(P.N);
    for (const c of X.cells) s6[c] = 9;
    s6[X.cells[0]!] = 9;
    s6[X.cells[1]!] = X.sum > 9 ? 8 : 9;
    const s7 = new Uint8Array(P.N);
    for (const [i, c] of X.cells.entries()) s7[c] = ((Number(l.sol[c]) + (i === 0 ? 1 : 0) - 1) % 9) + 1;
    const e7 = errorsOf(P, s7);
    if (X.cells.every((c) => s7[c]) && X.cells.reduce((a, c) => a + s7[c]!, 0) !== X.sum && e7.size === 0) ng(`${tag}: 合計ちがいが 赤に ならない`);
    if (isSolved(P, s7)) ng(`${tag}: ちがう 状態を クリアと 判定`);
  }
}
console.log(`  ヒント ${hintTotal} 回で 全面 完走（手筋で 進めず 答えを 直接 出した: ${fallback} 回）`);

// タッチの 判定（盤・パッド）: 中心で 当たる / すきまを うめる
{
  const env = { t: 35, rows: 3, cols: 3, white: (i: number) => i !== 0 };
  if (cellAt(env, 35 * 1.5, 35 * 1.5, TUNES.new!) !== 4) ng('touch: 中心で マスが えらべない');
  if (cellAt(env, 30, 17, TUNES.new!) !== 1) ng('touch: 黒マスの ふちから となりの 白マスへ 吸いつかない');
  if (cellAt(env, 30, 17, TUNES.naive!) !== -1) ng('touch: 素朴な 方式は 黒マスで 不発のはず');
  const gx = (316 / 9) * 3 + 1;
  if (padAt(gx, 316, 9, TUNES.naive!) !== -1) ng('touch: すきまで 不発のはず（素朴）');
  if (padAt(gx, 316, 9, TUNES.new!) !== 3) ng('touch: すきまなしの パッド');
}

console.log(`\n${fails ? `× ${fails} 件 失敗` : '○ ぜんぶ 通りました'}  (${((Date.now() - t00) / 1000).toFixed(1)}s)`);
void ALL_RULES;
process.exit(fails ? 1 : 0);

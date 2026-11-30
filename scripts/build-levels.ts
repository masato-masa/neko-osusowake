// 面を 作って src/levels.json に 書く。  npm run levels   （引数 1〜8: そのワールドだけ → scripts/lv-w<n>.tmp.json / combine: 合わせて levels.json）
// 面の番号（ワールド・面）→ 種 → 同じ 面。 模様 → 数字 → 合計、解が 1 つに なるまで 数字を かえ、手筋で 解ける ものだけ 残す。
import { readFileSync, writeFileSync } from 'node:fs';
import { RULE_BY_ID, R, humanSolve, levelAllow, puzOf, randomRate, solveAll, WORLD_TEXT, type LevelDef } from '../src/logic.ts';
import { hash2, mulberry32 } from '../src/rng.ts';
import { genSolvable } from './gen-core.ts';
import { PLAN } from './plan.ts';

// 生成の パラメータは 定数（環境変数で 結果が かわらない。OSU-4）。かえたら README の「面の 再生成」も 直す。
const K = 16;
const MAX_TRY = 7000;
const MAX_TRY_W7 = 30000; // W7（みつご）は 新手筋を 使う 盤が まれ。W6（ためす）は 候補が 少ない。この 2 つだけ 試行と K を 増やす（定数）
const MAX_TRY_W6 = 20000;
const K_W6 = 32;
const NEWRULE = [R.UNIQ, R.CROSS, R.REM, R.MUST, R.PAIR, R.TRY, R.TRIPLE, R.BUN];

export function hardOf(use: Record<number, number>): number {
  let s = 0;
  for (const [r, c] of Object.entries(use)) s += RULE_BY_ID[Number(r)]!.w * c;
  return s;
}

type Def = Omit<LevelDef, 'id'>;
interface Pool {
  strict: Def[]; // 新しい 手筋を 使う もの
  loose: Def[];
}
function makePool(w: number, l: number): Pool {
  const plan = PLAN[w]!;
  const [rows, cols] = plan.sizes[l]!;
  const allow = levelAllow(w, l);
  const need = plan.need[l];
  const strict: Def[] = [];
  const loose: Def[] = [];
  const maxTry = w === 6 ? MAX_TRY_W7 : w === 5 ? MAX_TRY_W6 : MAX_TRY;
  const kMax = w === 5 ? K_W6 : K;
  for (let attempt = 0; attempt < maxTry && strict.length < kMax; attempt++) {
    if (w !== 6 && w !== 5 && attempt > 2500 && loose.length >= K) break;
    if (w !== 6 && w !== 5 && attempt > 3500 && strict.length >= 3) break;
    if (w === 6 && attempt > 12000 && strict.length >= 8) break;
    const rnd = mulberry32(hash2(w * 10 + l + 1, attempt));
    const frac = plan.whites[l]! / ((rows - 1) * (cols - 1));
    const gp = {
      rows,
      cols,
      p: Math.min(0.97, frac + 0.02 + rnd() * 0.25),
      maxRun: plan.runs[Math.floor(rnd() * plan.runs.length)]!,
      bias: plan.biases[Math.floor(rnd() * plan.biases.length)]! * (0.7 + rnd() * 0.6),
      minWhite: plan.whites[l]! - (w === 5 ? 3 : 1),
      maxWhite: plan.whites[l]! + (w === 5 ? 5 : 2),
    };
    // W8 の 2 面目から は ためすも 使える。3 回に 1 回は ためす ありで 山のぼり（使うかは 重みで えらぶ。条件では 縛らない）
    const tryOk = w === 7 && l >= 1 && attempt % 3 === 2;
    // W6（ためすが 要る）だけ「解が 1 つ」から さがす。ほかは 手筋で 解ける ことを 目的に 山のぼり
    const g = w === 5 ? genSolvable(rnd, gp, allow & ~(1 << R.TRY), 300, -1, -1, 36) : genSolvable(rnd, gp, tryOk ? allow : allow & ~(1 << R.TRY), rows * cols > 49 ? 260 : 300, need ?? -1, tryOk ? R.TRY : plan.want && l >= 1 && (w === 6 || attempt % 2 === 0) ? NEWRULE[w]! : -1);
    if (!g) continue;
    const P = puzOf({ rows, cols, cells: g.cells, clue: g.clue });
    const h = humanSolve(P, allow);
    if (!h.solved) continue;
    if (need !== undefined && humanSolve(P, allow & ~(1 << need)).solved) continue;
    const s = solveAll(P, 2);
    if (s.count !== 1) continue;
    const use = Object.keys(h.used).map(Number);
    const def: Def = { rows, cols, cells: g.cells, clue: g.clue, sol: g.sol, use, hard: +hardOf(h.used).toFixed(2), rate: +randomRate(P).toFixed(3) };
    loose.push(def);
    if (use.includes(NEWRULE[w]!)) strict.push(def);
  }
  return { strict, loose };
}

/** でたらめ成功率（log10）の めやす。全 40 面で 一直線に 下げる（重み。条件では 縛らない）。 */
export const rateTarget = (w: number, l: number): number => -2.6 - 0.4 * (w * 5 + l);

/** 体感難度（手筋の 重みの 合計 = hard）の めやす。W6〜W8 だけ 山を ととのえる（重み。条件では 縛らない）。 */
export const HARD_TARGET: Record<number, number[]> = {
  5: [72, 78, 84, 90, 96],
  6: [92, 98, 104, 110, 118],
  7: [112, 125, 140, 152, 165],
};

/** ワールドの 候補（面ごとの プール）を つくる。選ぶのは combine（40 面ぜんぶで 一直線に 下がるように）。 */
export function makeWorld(w: number): { name: string; pools: (Def & { strict: boolean })[][] } {
  const pools: (Def & { strict: boolean })[][] = [];
  for (let l = 0; l < 5; l++) {
    const p = makePool(w, l);
    if (!p.loose.length) throw new Error(`面を 作れなかった: ${w + 1}-${l + 1}`);
    pools.push(p.loose.map((d) => ({ ...d, strict: p.strict.includes(d) })));
    console.error(`${w + 1}-${l + 1} ${p.loose.length} 候補（新手筋 ${p.strict.length}）rate ${Math.min(...p.loose.map((d) => d.rate))}〜${Math.max(...p.loose.map((d) => d.rate))}`);
  }
  return { name: WORLD_TEXT[w]!.name, pools };
}

/** 40 面を 通して えらぶ（動的計画法）。めやすに ちかく、1 つ前より 低く、新しい 手筋を 使う ものを 好む。 */
function combine(): void {
  const ws = [1, 2, 3, 4, 5, 6, 7, 8].map((w) => JSON.parse(readFileSync(new URL(`./lv-w${w}.tmp.json`, import.meta.url), 'utf8')) as ReturnType<typeof makeWorld>);
  type C = Def & { strict: boolean };
  const flat: { w: number; l: number; cands: C[] }[] = [];
  ws.forEach((x, w) => x.pools.forEach((c, l) => flat.push({ w, l, cands: c })));
  const best: { cost: number; from: number }[][] = [];
  flat.forEach((lv, i) => {
    const tgt = rateTarget(lv.w, lv.l);
    best.push(
      lv.cands.map((c, j) => {
        let own = Math.abs(c.rate - tgt) + (c.strict || lv.l === 0 ? 0 : 1.2);
        const ht = HARD_TARGET[lv.w]?.[lv.l];
        if (ht !== undefined) own += 0.1 * Math.abs(c.hard - ht);
        // W8 の 4・5 面目は W6 の ためすも 使う 面を 好む（W6 の 技が W8 で 生きる）
        if (lv.w === 7 && lv.l >= 3 && !c.use.includes(R.TRY)) own += 2;
        if (i === 0) return { cost: own, from: -1 };
        let bc = Infinity;
        let bf = -1;
        best[i - 1]!.forEach((pv, k) => {
          const pr = flat[i - 1]!.cands[k]!.rate;
          const pen = c.rate <= pr - 0.05 ? 0 : 40 + 40 * (c.rate - pr);
          if (pv.cost + pen < bc) (bc = pv.cost + pen, (bf = k));
        });
        void j;
        return { cost: own + bc, from: bf };
      }),
    );
  });
  let k = best[best.length - 1]!.reduce((bi, x, i, a) => (x.cost < a[bi]!.cost ? i : bi), 0);
  const pick: number[] = [];
  for (let i = flat.length - 1; i >= 0; i--) {
    pick[i] = k;
    k = best[i]![k]!.from;
  }
  const out = ws.map((x, w) => ({
    name: x.name,
    levels: x.pools.map((_, l) => {
      const c = flat[w * 5 + l]!.cands[pick[w * 5 + l]!]!;
      const { strict, ...def } = c;
      void strict;
      console.error(`${w + 1}-${l + 1} ${def.rows}x${def.cols} whites=${[...def.cells].filter((ch) => ch === '.').length} hard=${def.hard} rate=${def.rate} use=${def.use.map((r) => RULE_BY_ID[r]!.name).join('/')}`);
      return { id: `${w + 1}-${l + 1}`, ...def } as LevelDef;
    }),
  }));
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(out));
  console.log('levels.json 書きました');
}

const arg = process.argv[2];
if (arg === 'combine') combine();
else if (arg) {
  const w = Number(arg) - 1;
  writeFileSync(new URL(`./lv-w${arg}.tmp.json`, import.meta.url), JSON.stringify(makeWorld(w)));
}
else {
  for (let w = 0; w < 8; w++) writeFileSync(new URL(`./lv-w${w + 1}.tmp.json`, import.meta.url), JSON.stringify(makeWorld(w)));
  combine();
}

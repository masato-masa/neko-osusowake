// 体感難度の 指標（常設）。  node --experimental-strip-types scripts/difficulty.ts [--all]
//   手筋回数 = 人が 解く 手筋の 回数（のこりの 1 マスは のぞく）、hard = 手筋ごとの 重みの 合計、
//   try = ためす の 回数、bun = ばあいわけ の 回数、白 = 白マス数。
//   山の 形（ワールド ごとの 平均 hard）が 単調に のぼる ことを 見る。
import { readFileSync } from 'node:fs';
import { RULE_BY_ID, R, humanSolve, levelAllow, puzOf, type LevelDef } from '../src/logic.ts';

const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { levels: LevelDef[] }[];
export interface Metric { id: string; whites: number; moves: number; hard: number; tryN: number; bunN: number; hardest: number }
export function metricOf(l: LevelDef, w: number, li: number): Metric {
  const P = puzOf(l);
  const h = humanSolve(P, levelAllow(w, li));
  let hard = 0;
  let moves = 0;
  let hardest = 0;
  for (const s of h.steps) {
    if (s.rule === R.LAST) continue;
    moves++;
    hard += RULE_BY_ID[s.rule]!.w;
    hardest = Math.max(hardest, RULE_BY_ID[s.rule]!.w);
  }
  return { id: l.id, whites: P.whites.length, moves, hard, tryN: h.used[R.TRY] ?? 0, bunN: h.used[R.BUN] ?? 0, hardest };
}
export const metricsAll = (): Metric[][] => worlds.map((w, wi) => w.levels.map((l, li) => metricOf(l, wi, li)));
if (process.argv[1]?.endsWith('difficulty.ts')) {
  const all = metricsAll();
  const show = process.argv.includes('--all') ? [0, 1, 2, 3, 4, 5, 6, 7] : [4, 5, 6, 7];
  console.log('面     白  手筋回数  hard  ためす  ばあいわけ');
  for (const wi of show) for (const m of all[wi]!) console.log(`${m.id.padEnd(5)} ${String(m.whites).padStart(3)} ${String(m.moves).padStart(8)} ${String(m.hard).padStart(6)} ${String(m.tryN).padStart(6)} ${String(m.bunN).padStart(10)}`);
  console.log('ワールド平均 hard: ' + all.map((w) => (w.reduce((a, m) => a + m.hard, 0) / w.length).toFixed(0)).join(' → '));
  console.log('ワールド平均 手筋回数: ' + all.map((w) => (w.reduce((a, m) => a + m.moves, 0) / w.length).toFixed(0)).join(' → '));
}

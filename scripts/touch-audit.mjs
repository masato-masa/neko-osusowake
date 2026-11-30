// 320px タッチの 誤爆・不発を 測る（常設の 監査）。実機エミュレーション（CDP の タッチ イベント）。
//   node scripts/touch-audit.mjs <url> [面] [回数]   例: node scripts/touch-audit.mjs http://localhost:5422 8-3 300
//   NAIVE=1 を つけると ?naive（最初の 素朴な 方式）を 測る。
// ぶれモデル（仮定）: 狙いの ずれ z0 ~ N(0, σ²)、そのあと 6 歩で AR(1)（ρ=0.8、定常 σ）に ゆれて 離す。
//   盤: 白マスの 中心を 狙って タップ → えらばれた マスが 狙いか（誤爆 = 別の マス、不発 = えらばれない）
//   パッド: 数字キーの 中心を 狙って タップ → えらんだ マスに その 数が 入ったか
import { launch } from './pw.mjs';
const [url = 'http://localhost:5422', id = '8-3', count = '300'] = process.argv.slice(2);
const SIGMAS = (process.env.SIGMAS ?? '5,7,9').split(',').map(Number);
const q = process.env.NAIVE ? 'naive&mute' : 'mute';
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

const b = await launch();
const ctx = await b.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const pg = await ctx.newPage();
await pg.goto(`${url}/?${q}#/`);
await pg.evaluate(() => { const d = {}; for (let w = 1; w <= 8; w++) for (let l = 1; l <= 5; l++) d[`${w}-${l}`] = { stars: 1 }; localStorage.setItem('osusowake:v1', JSON.stringify(d)); localStorage.removeItem('osusowake:save:v1'); });
await pg.goto(`${url}/?${q}#/play/${id}`);
await pg.reload();
await pg.waitForSelector('.board');
await pg.waitForTimeout(400);
const cdp = await ctx.newCDPSession(pg);
const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
const geo = await pg.evaluate(() => {
  const bd = document.querySelector('.board'), r = bd.getBoundingClientRect();
  const pd = document.querySelector('.pad').getBoundingClientRect();
  return { x: r.left, y: r.top, t: +bd.dataset.t, rows: +bd.dataset.rows, cols: +bd.dataset.cols, px: pd.left, py: pd.top, pw: pd.width, ph: pd.height, whites: [...document.querySelectorAll('[data-role=cell]')].map((e) => +e.dataset.i) };
});
const { t, cols } = geo;
const gesture = async (tx, ty, sigma, r) => {
  const rho = 0.8, k = Math.sqrt(1 - rho * rho);
  let zx = gauss(r) * sigma, zy = gauss(r) * sigma;
  await touch('touchStart', tx + zx, ty + zy);
  for (let i = 0; i < 6; i++) { zx = rho * zx + k * sigma * gauss(r); zy = rho * zy + k * sigma * gauss(r); await touch('touchMove', tx + zx, ty + zy); }
  await touch('touchEnd', 0, 0);
};
const selected = () => pg.evaluate(() => { const e = document.querySelector('.cell-sel'); return e ? +e.dataset.i : -1; });
const out = { id, t, rows: geo.rows, cols, naive: !!process.env.NAIVE, board: {}, pad: {} };
const N = +count;
for (const sigma of SIGMAS) {
  const r = mulberry(1234 + sigma);
  let ok = 0, wrong = 0, none = 0;
  for (let a = 0; a < N; a++) {
    // 直前の 選びと ちがう マスを ねらう（同じ マスを 続けて ねらうと「変わらない」だけで 正解に 見える）
    const prev = await selected();
    let tg = geo.whites[Math.floor(r() * geo.whites.length)];
    if (tg === prev) tg = geo.whites[(geo.whites.indexOf(tg) + 1) % geo.whites.length];
    await gesture(geo.x + ((tg % cols) + 0.5) * t, geo.y + (Math.floor(tg / cols) + 0.5) * t, sigma, r);
    await pg.waitForTimeout(4);
    const s = await selected();
    if (s === tg) ok++; else if (s === prev) none++; else wrong++;
  }
  out.board[sigma] = { N, ok, wrong, none, okPct: +(100 * ok / N).toFixed(1), wrongPct: +(100 * wrong / N).toFixed(1), nonePct: +(100 * none / N).toFixed(1) };
}
// パッド: えらんだ マスに 数字キーを ねらう
for (const sigma of SIGMAS) {
  const r = mulberry(99 + sigma);
  let ok = 0, wrong = 0, none = 0;
  for (let a = 0; a < N; a++) {
    const sel = await selected();
    await pg.evaluate(() => { document.querySelector('.erase-btn').click(); });
    const tg = 1 + Math.floor(r() * 9);
    await gesture(geo.px + ((tg - 0.5) * geo.pw) / 9, geo.py + geo.ph / 2, sigma, r);
    await pg.waitForTimeout(4);
    const d = await pg.evaluate((i) => { const e = document.querySelector(`[data-role=digit][data-i="${i}"]`); return e ? +e.textContent : 0; }, sel);
    if (d === tg) ok++; else if (d === 0) none++; else wrong++;
  }
  out.pad[sigma] = { N, ok, wrong, none, okPct: +(100 * ok / N).toFixed(1), wrongPct: +(100 * wrong / N).toFixed(1), nonePct: +(100 * none / N).toFixed(1) };
}
console.log(JSON.stringify(out));
await b.close();

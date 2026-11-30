// 公開版（または dev）で 各ワールドの 1 面目と 最終面を、320×568 の タッチ（touchscreen.tap）だけで クリアする。
//   node scripts/touch-clear.mjs <url> [面,面,…]   既定: 1-1,1-5,2-1,2-5,…,8-1,8-5
// 解の 数字を 1 マスずつ、マスを タップ → 数字キーを タップで 入れる。
import { readFileSync } from 'node:fs';
import { launch } from './pw.mjs';
const [url = 'http://localhost:5422', list] = process.argv.slice(2);
const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8'));
const levels = Object.fromEntries(worlds.flatMap((w) => w.levels.map((l) => [l.id, l])));
const ids = list ? list.split(',') : [1, 2, 3, 4, 5, 6, 7, 8].flatMap((w) => [`${w}-1`, `${w}-5`]);
const b = await launch();
const ctx = await b.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push(String(e)));
await pg.goto(`${url}/?mute#/`);
await pg.evaluate(() => { const d = {}; for (let w = 1; w <= 8; w++) for (let l = 1; l <= 5; l++) d[`${w}-${l}`] = { stars: 1 }; localStorage.setItem('osusowake:v1', JSON.stringify(d)); localStorage.removeItem('osusowake:save:v2'); });
let pass = 0;
for (const id of ids) {
  const l = levels[id];
  await pg.goto(`${url}/?mute#/play/${id}`);
  await pg.reload();
  await pg.waitForSelector('.board');
  await pg.waitForTimeout(300);
  const g = await pg.evaluate(() => {
    const bd = document.querySelector('.board'), r = bd.getBoundingClientRect();
    const keys = [...document.querySelectorAll('.pad-key')].map((k) => { const q = k.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
    return { x: r.left, y: r.top, t: +bd.dataset.t, keys, over: document.documentElement.scrollHeight > innerHeight + 1, bottom: Math.max(...[...document.querySelectorAll('.tool')].map((e) => e.getBoundingClientRect().bottom)) };
  });
  const t0 = Date.now();
  for (let i = 0; i < l.cells.length; i++) {
    if (l.cells[i] !== '.') continue;
    const c = i % l.cols, r = Math.floor(i / l.cols);
    await pg.touchscreen.tap(g.x + (c + 0.5) * g.t, g.y + (r + 0.5) * g.t);
    const [kx, ky] = g.keys[Number(l.sol[i]) - 1];
    await pg.touchscreen.tap(kx, ky);
  }
  await pg.waitForSelector('.game-message:not([hidden])', { timeout: 6000 }).catch(() => {});
  const done = await pg.evaluate(() => !document.querySelector('.game-message').hidden);
  const stars = await pg.evaluate(() => document.querySelector('.message-stars')?.textContent ?? '');
  if (done) pass++;
  console.log(`${id} ${l.rows}x${l.cols} t=${g.t}px ${done ? 'クリア' : '×未クリア'} ${stars} ${Date.now() - t0}ms 下端 ${Math.round(g.bottom)}px${g.over ? ' ×縦にはみ出す' : ''}`);
}
console.log(`${pass}/${ids.length}`, errors.length ? `pageerror: ${errors.join(' / ')}` : 'pageerror なし');
await b.close();
process.exit(pass === ids.length && !errors.length ? 0 : 1);

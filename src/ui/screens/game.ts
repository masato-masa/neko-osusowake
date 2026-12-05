import { getLevel, nextLevelId, worldIndexOf, ALL_LEVELS } from '../../levels.ts';
import { BIT, WORLD_TEXT, errorsOf, hintFor, isSolved, levelAllow, puzOf, tipFor, usedIn, type Hint } from '../../logic.ts';
import { CLUE_BG, CLUE_FG } from '../art.ts';
import { iconBack, iconErase, iconGear, iconHelp, iconHint, iconMemo, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { Touch1, cellAt, padAt, slotAt, tuneOf, type BoardEnv } from '../touch.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 84; // 1 マスの最大（px）
const MIN_T = 24;
const SVGNS = 'http://www.w3.org/2000/svg';
const enc = (m: Uint16Array): string => Array.from(m, (v) => (v ? v.toString(36) : '')).join(',');
const dec = (s: string, n: number): Uint16Array => {
  const o = new Uint16Array(n);
  const a = s.split(',');
  if (a.length !== n) return o;
  for (let i = 0; i < n; i++) o[i] = a[i] ? parseInt(a[i]!, 36) & 0x1ff : 0;
  return o;
};

interface Snap {
  st: Uint8Array;
  nt: Uint16Array;
}
export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const { rows, cols } = level;
  const wi = worldIndexOf(level.id);
  const li = Number(level.id.split('-')[1]) - 1;
  const next = nextLevelId(level.id);
  const noMotion = reduced();
  const P = puzOf(level);
  const allow = levelAllow(wi, li);
  const tune = tuneOf();

  // ---- 状態 ----
  let st: Uint8Array = new Uint8Array(P.N); // 入れた 数（0 = 空き）
  let nt: Uint16Array = new Uint16Array(P.N); // メモ
  let undoStack: Snap[] = [];
  let stash: { cur: Snap; undo: Snap[] } | null = null;
  let sel = -1;
  let memoMode = false;
  let cleared = false;
  let disposed = false;
  let hintsUsed = 0;
  let curHint: Hint | null = null;
  let hintStage = 1; // 1 = どの あたりか だけ、2 = 答えまで
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  let t = 40;
  let errs = new Set<number>();
  const saved = deps.store.progress(level.id);
  if (saved && saved.s.length === P.N) {
    for (let i = 0; i < P.N; i++) st[i] = P.white[i] ? Number(saved.s[i]) : 0;
    nt = dec(saved.n, P.N);
    hintsUsed = saved.h;
  }
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">${rows - 1}×${cols - 1}</span><span class="stat-num world-n">${WORLD_TEXT[wi]!.name}</span></span>
          <span class="stat run-stat" hidden><span class="stat-label">あと</span><span class="stat-num run-n"></span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。マスをタップして、下の数字で入れる"></svg></div><p class="msg" aria-live="polite"></p></div>
      <div class="pad" role="group" aria-label="数字">${Array.from({ length: 9 }, (_, i) => `<button class="pad-key" type="button" data-d="${i + 1}" aria-label="${i + 1}"><span>${i + 1}</span></button>`).join('')}</div>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool memo-btn" type="button" aria-label="メモ" aria-pressed="false">${iconMemo()}</button>
        <button class="tool erase-btn" type="button" aria-label="消す">${iconErase()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">全部分けられた！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-btn quiet again-btn" type="button">もう一度</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(sel2: string): T => root.querySelector<T>(sel2)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  const memoBtn = q<HTMLButtonElement>('.memo-btn');
  const padEl = q('.pad');
  const runStat = q('.run-stat');
  const runN = q('.run-n');
  const keys = Array.from(root.querySelectorAll<HTMLButtonElement>('.pad-key'));
  if (!next) q('.next-btn').setAttribute('hidden', '');

  const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent?.appendChild(e);
    return e;
  };
  const mkText = (txt: string, attrs: Record<string, string | number>, parent: Element): SVGElement => {
    const e = mk('text', attrs, parent);
    e.textContent = txt;
    return e;
  };
  const gBg = mk('g', { class: 'l-bg' }, board);
  const gDig = mk('g', { class: 'l-dig', 'pointer-events': 'none' }, board);
  const gHint = mk('g', { class: 'l-hint', 'pointer-events': 'none' }, board);
  const cxy = (i: number): [number, number] => [(i % cols) * t, Math.floor(i / cols) * t];
  const clueOf = new Map<number, [number, number]>();
  for (const [i, a, d] of level.clue) clueOf.set(i!, [a!, d!]);

  // ---- 選んだ マスの 列 ----
  const selRuns = (): number[] => (sel >= 0 ? [P.runH[sel]!, P.runV[sel]!] : []);
  const runDone = (id: number): boolean => {
    const X = P.runs[id]!;
    let s = 0;
    for (const c of X.cells) {
      if (!st[c]) return false;
      s += st[c]!;
    }
    return s === X.sum;
  };

  // ---- 描く ----
  const drawBoard = (): void => {
    gBg.replaceChildren();
    const rs = selRuns();
    const inRun = new Set<number>();
    for (const id of rs) for (const c of P.runs[id]!.cells) inRun.add(c);
    const selD = sel >= 0 ? st[sel]! : 0;
    mk('rect', { x: 0, y: 0, width: cols * t, height: rows * t, fill: '#e8dcc0' }, gBg);
    for (let i = 0; i < P.N; i++) {
      const [x, y] = cxy(i);
      if (!P.white[i]) {
        const cl = clueOf.get(i);
        mk('rect', { x, y, width: t, height: t, fill: CLUE_BG, 'data-role': 'clue', 'data-i': i }, gBg);
        if (!cl) continue;
        const [a, d] = cl;
        if (a && d) mk('path', { d: `M${x} ${y} L${x + t} ${y + t}`, stroke: CLUE_FG, 'stroke-opacity': 0.5, 'stroke-width': 1.2 }, gBg);
        const fs = Math.max(11, t * 0.34);
        const aId = a && i + 1 < P.N && P.white[i + 1] ? P.runH[i + 1]! : -1;
        const dId = d && i + cols < P.N && P.white[i + cols] ? P.runV[i + cols]! : -1;
        const col = (id: number): string => (id < 0 ? CLUE_FG : runErr(id) ? '#ff9a9a' : runDone(id) ? '#c9f0bf' : rs.includes(id) ? '#ffe08a' : CLUE_FG);
        if (a) mkText(String(a), { x: x + t * 0.93, y: y + t * 0.42, 'font-size': fs, 'font-weight': 800, fill: col(aId), 'text-anchor': 'end', 'data-role': 'clue-a' }, gBg);
        if (d) mkText(String(d), { x: x + t * 0.07, y: y + t * 0.93, 'font-size': fs, 'font-weight': 800, fill: col(dId), 'data-role': 'clue-d' }, gBg);
        continue;
      }
      const same = selD && st[i] === selD && i !== sel;
      const fill = i === sel ? '#ffe39a' : errs.has(i) ? '#fde3e3' : same ? '#e6dcff' : inRun.has(i) ? '#fff3d2' : '#fffdf8';
      mk('rect', { x: x + 1, y: y + 1, width: t - 2, height: t - 2, rx: Math.max(3, t * 0.09), fill, 'data-role': 'cell', 'data-i': i, class: i === sel ? 'cell-sel' : '' }, gBg);
    }
    if (sel >= 0) {
      const [x, y] = cxy(sel);
      mk('rect', { x: x + 1.5, y: y + 1.5, width: t - 3, height: t - 3, rx: Math.max(3, t * 0.09), fill: 'none', stroke: '#e0952a', 'stroke-width': 2.6 }, gBg);
    }
  };
  const runErr = (id: number): boolean => P.runs[id]!.cells.some((c) => errs.has(c));
  const drawDigits = (): void => {
    gDig.replaceChildren();
    for (const i of P.whites) {
      const [x, y] = cxy(i);
      const d = st[i]!;
      if (d) {
        const e = mkText(String(d), { x: x + t / 2, y: y + t * 0.72, 'font-size': t * 0.6, 'font-weight': 800, fill: errs.has(i) ? '#d12f3a' : '#5a4358', 'text-anchor': 'middle', 'data-role': 'digit', 'data-i': i, class: cleared ? 'dg win' : 'dg' }, gDig);
        if (cleared) e.style.setProperty('--wd', `${(i % 9) * 50 + 200}ms`);
        continue;
      }
      const m = nt[i]!;
      if (!m) continue;
      const fs = Math.max(8.5, t * 0.255);
      for (let k = 1; k <= 9; k++) {
        if (!(m & BIT(k))) continue;
        const cx = x + t * (0.2 + 0.3 * ((k - 1) % 3));
        const cy = y + t * (0.3 + 0.29 * Math.floor((k - 1) / 3));
        mkText(String(k), { x: cx, y: cy + fs * 0.36, 'font-size': fs, 'font-weight': 700, fill: '#7a6a82', 'text-anchor': 'middle', 'data-role': 'note', 'data-i': i }, gDig);
      }
    }
  };
  const clearHint = (): void => {
    window.clearTimeout(hintTimer);
    curHint = null;
    gHint.replaceChildren();
  };
  const drawHint = (): void => {
    gHint.replaceChildren();
    const h = curHint;
    if (!h || h.kind === 'done') return;
    const col = '#ff8a1e';
    const ring = (c: number, solid: boolean, role: string): void => {
      const [x, y] = cxy(c);
      mk('rect', { x: x + 2, y: y + 2, width: t - 4, height: t - 4, rx: Math.max(3, t * 0.09), fill: col, 'fill-opacity': solid ? 0.2 : 0.08, stroke: col, 'stroke-width': 2.6, 'stroke-dasharray': solid ? '0' : '6 4', class: 'hint-ring', 'data-role': role, 'data-i': c }, gHint);
    };
    if (h.kind === 'mistake') {
      for (const c of h.cells) ring(c, true, 'hint-mistake');
      return;
    }
    for (const c of h.cells) if (c !== h.target) ring(c, false, 'hint-why');
    ring(h.target, hintStage >= 2, 'hint-target');
    if (hintStage >= 2) {
      const [x, y] = cxy(h.target);
      mkText(String(h.digit), { x: x + t / 2, y: y + t * 0.72, 'font-size': t * 0.6, 'font-weight': 800, fill: col, 'text-anchor': 'middle', 'data-role': 'hint-digit', 'data-d': h.digit }, gHint);
    }
  };
  const layout = (): void => {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight - msgEl.offsetHeight - 6;
    t = Math.max(MIN_T, Math.min(MAX_T, Math.floor(Math.min(w / cols, h / rows))));
    stage.style.width = `${cols * t}px`;
    stage.style.height = `${rows * t}px`;
    board.setAttribute('width', String(cols * t));
    board.setAttribute('height', String(rows * t));
    board.setAttribute('viewBox', `0 0 ${cols * t} ${rows * t}`);
    board.dataset.t = String(t);
    board.dataset.rows = String(rows);
    board.dataset.cols = String(cols);
    redraw();
  };
  const redraw = (): void => {
    drawBoard();
    drawDigits();
    drawHint();
  };

  // ---- 表示 ----
  const baseMsg = (): string => tipFor(wi, li, level.use);
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  const refreshPad = (): void => {
    const used = sel >= 0 ? usedIn(P, st, sel) : 0;
    for (const k of keys) {
      const d = Number(k.dataset.d);
      k.classList.toggle('used', !!(used & BIT(d)));
      k.classList.toggle('cur', sel >= 0 && st[sel] === d);
      k.classList.toggle('memo-on', memoMode && sel >= 0 && !st[sel] && !!(nt[sel]! & BIT(d)));
    }
  };
  const refreshRunStat = (): void => {
    if (sel < 0) {
      runStat.hidden = true;
      return;
    }
    const f = (id: number): number => {
      const X = P.runs[id]!;
      let s = X.sum;
      for (const c of X.cells) s -= st[c]!;
      return s;
    };
    runStat.hidden = false;
    runN.textContent = `横 ${f(P.runH[sel]!)} ・ 縦 ${f(P.runV[sel]!)}`;
  };
  const refresh = (): void => {
    errs = errorsOf(P, st);
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    memoBtn.classList.toggle('on', memoMode);
    memoBtn.setAttribute('aria-pressed', String(memoMode));
    refreshPad();
    refreshRunStat();
    redraw();
  };
  const persist = (): void => {
    if (cleared) return;
    if (st.every((v) => v === 0) && nt.every((v) => v === 0) && hintsUsed === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { s: Array.from(st).join(''), n: enc(nt), h: hintsUsed });
  };

  // ---- クリア ----
  const win = (): void => {
    cleared = true;
    clearHint();
    window.clearTimeout(noteTimer);
    setMsg('');
    const stn = deps.store.record(level.id, hintsUsed);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    later(() => sfx.clear(), noMotion ? 0 : 300);
    if (!noMotion) {
      for (let i = 0; i < 14; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.top = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.4 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        stage.appendChild(sp);
      }
    }
    srEl.textContent = '全部分けられたよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(stn);
      q('.message-sub').textContent = hintsUsed ? `ヒント ${hintsUsed} 回` : 'ヒントなし';
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1300);
  };

  // ---- 書きこみ ----
  const snap = (): void => {
    undoStack.push({ st: st.slice(), nt: nt.slice() });
    if (undoStack.length > 300) undoStack.shift();
    stash = null;
  };
  const afterEdit = (kind: 'put' | 'erase' | 'memo', d = 0): void => {
    const eb = errs.size;
    const doneBefore = P.runs.map((_, id) => runDone(id));
    errs = errorsOf(P, st);
    persist();
    if (isSolved(P, st)) {
      refresh();
      win();
      return;
    }
    refresh();
    if (kind === 'put') {
      const justDone = P.runs.some((_, id) => !doneBefore[id] && runDone(id));
      if (justDone && errs.size === 0) sfx.run();
      else sfx.put(d);
    } else if (kind === 'memo') sfx.memo();
    else sfx.erase();
    if (errs.size) {
      if (errs.size > eb || !msgEl.classList.contains('note')) {
        setMsg('ルールに合わないところがあるよ（赤いところ）', true);
        if (errs.size > eb) sfx.wrong();
      }
    } else if (msgEl.classList.contains('note')) setMsg(baseMsg());
  };
  const select = (c: number): void => {
    if (c < 0 || c === sel) return;
    sel = c;
    if (curHint && curHint.kind === 'move' && hintStage === 1) {
      /* 選ぶだけでは ヒントを 消さない */
    }
    sfx.select();
    refresh();
  };
  const put = (d: number): void => {
    if (cleared) return;
    if (sel < 0) {
      setMsg('先にマスをえらんでね', true, 2200);
      return;
    }
    if (curHint) clearHint();
    if (memoMode) {
      if (st[sel]) {
        setMsg('数が入っているマスにはメモできないよ', true, 2200);
        return;
      }
      snap();
      nt[sel] = nt[sel]! ^ BIT(d);
      afterEdit('memo');
      return;
    }
    snap();
    if (st[sel] === d) {
      st[sel] = 0;
      afterEdit('erase');
      return;
    }
    st[sel] = d;
    nt[sel] = 0;
    // 同じ 列の メモから その 数を 消す
    for (const id of selRuns()) for (const c of P.runs[id]!.cells) if (c !== sel && nt[c]! & BIT(d)) nt[c] = nt[c]! & ~BIT(d);
    afterEdit('put', d);
  };
  const erase = (): void => {
    if (cleared) return;
    if (sel < 0 || (!st[sel] && !nt[sel])) return;
    if (curHint) clearHint();
    snap();
    st[sel] = 0;
    nt[sel] = 0;
    afterEdit('erase');
  };

  // ---- ポインタ ----（判定は ui/touch.ts。測定は scripts/touch-sim.ts）
  const env: BoardEnv = { t: 40, rows, cols, white: (i) => P.white[i] === 1 };
  let touch: Touch1 | null = null;
  let downId = -1;
  const local = (ev: PointerEvent): [number, number] => {
    const r = board.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || touch || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    ev.preventDefault();
    const [x, y] = local(ev);
    touch = new Touch1(x, y, tune);
    downId = ev.pointerId;
    try {
      board.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
  };
  const onMove = (ev: PointerEvent): void => {
    const d = touch;
    if (!d || ev.pointerId !== downId || cleared) return;
    const evs = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [];
    for (const e2 of evs.length ? evs : [ev]) {
      const [x, y] = local(e2);
      d.move(x, y);
    }
  };
  const onUp = (ev: PointerEvent): void => {
    const d = touch;
    if (!d || ev.pointerId !== downId) return;
    touch = null;
    if (cleared) return;
    const [x, y] = local(ev);
    const [px, py] = d.point(x, y);
    env.t = t;
    select(cellAt(env, px, py, tune));
  };
  const onCancel = (ev: PointerEvent): void => {
    if (touch && ev.pointerId === downId) touch = null;
  };

  // 数字パッド: すきまなく 並べ、重心の よこ位置で えらぶ
  let padTouch: Touch1 | null = null;
  let padId = -1;
  const padX = (ev: PointerEvent): number => ev.clientX - padEl.getBoundingClientRect().left;
  const padKey = (x: number): number => padAt(x, padEl.clientWidth, 9, tune);
  const lightKey = (k: number): void => keys.forEach((el, i) => el.classList.toggle('down', i === k));
  const onPadDown = (ev: PointerEvent): void => {
    if (padTouch || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    padTouch = new Touch1(padX(ev), 0, tune);
    padId = ev.pointerId;
    lightKey(padKey(padX(ev)));
    try {
      padEl.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
  };
  const onPadMove = (ev: PointerEvent): void => {
    if (!padTouch || ev.pointerId !== padId) return;
    padTouch.move(padX(ev), 0);
    lightKey(padKey(padX(ev)));
  };
  const onPadUp = (ev: PointerEvent): void => {
    const d = padTouch;
    if (!d || ev.pointerId !== padId) return;
    padTouch = null;
    lightKey(-1);
    const [px] = d.point(padX(ev), 0);
    const k = padKey(px);
    if (k >= 0) put(k + 1);
  };
  const onPadCancel = (ev: PointerEvent): void => {
    if (padTouch && ev.pointerId === padId) {
      padTouch = null;
      lightKey(-1);
    }
  };

  const restore = (s2: Snap): void => {
    st = s2.st.slice();
    nt = s2.nt.slice();
    refresh();
    persist();
    if (errs.size) setMsg('ルールに合わないところがあるよ（赤いところ）', true);
    else setMsg(baseMsg());
  };
  const undo = (): void => {
    if (cleared) return;
    clearHint();
    if (undoStack.length) restore(undoStack.pop()!);
    else if (stash) {
      const sh = stash;
      undoStack = sh.undo;
      stash = null;
      restore(sh.cur);
    } else return;
    sfx.back();
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    if (st.every((v) => v === 0) && nt.every((v) => v === 0)) return;
    stash = { cur: { st: st.slice(), nt: nt.slice() }, undo: undoStack };
    undoStack = [];
    sfx.back();
    restore({ st: new Uint8Array(P.N), nt: new Uint16Array(P.N) });
  };
  const armHint = (): void => {
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      clearHint();
      setMsg(baseMsg());
    }, 14000);
  };
  // ヒントは 2 段。1 回目 = どの あたりを 見るか と 手筋の 名前、もう 1 回 おすと 答えの 数。2 段目は ヒントの 数に 数えない。
  const doHint = (): void => {
    if (cleared) return;
    if (curHint && curHint.kind === 'move' && hintStage === 1) {
      hintStage = 2;
      sfx.hint();
      sel = curHint.target;
      setMsg(`${curHint.text}。ここは ${curHint.digit}`, true);
      refresh();
      armHint();
      return;
    }
    clearHint();
    const h = hintFor(P, st, level.sol, allow);
    if (h.kind === 'done') return;
    sfx.hint();
    hintsUsed++;
    curHint = h;
    hintStage = h.kind === 'move' && h.rule >= 0 ? 1 : 2;
    if (h.kind === 'move') {
      if (hintStage === 1) setMsg(`手筋「${h.name}」― ${h.where}。もう一度押すと答え`, true);
      else {
        sel = h.target;
        setMsg(h.text, true);
      }
    } else setMsg(h.text, true);
    refresh();
    persist();
    armHint();
  };

  // もどすを おしつづけると 連続で もどる
  let holdTimer = 0;
  let holdRepeat = false;
  const stopHold = (): void => {
    window.clearTimeout(holdTimer);
    window.clearInterval(holdTimer);
  };
  // ツール行: すきまなく えらぶ（重心の よこ位置。測定は touch-sim.ts の measureTools）
  const toolsEl = q('.tools');
  const toolBtns = Array.from(toolsEl.querySelectorAll<HTMLButtonElement>('.tool'));
  let toolTouch: Touch1 | null = null;
  let toolId = -1;
  const toolX = (ev: PointerEvent): number => ev.clientX - toolBtns[0]!.getBoundingClientRect().left;
  const toolSlot = (x: number): number => {
    const a = toolBtns[0]!.getBoundingClientRect();
    const b = toolBtns[1]!.getBoundingClientRect();
    return slotAt(x, toolBtns.length, a.width, b.left - a.right);
  };
  const onHoldDown = (ev: PointerEvent): void => {
    if (toolTouch || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    toolTouch = new Touch1(toolX(ev), 0, tune);
    toolId = ev.pointerId;
    holdRepeat = false;
    stopHold();
    try {
      toolsEl.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
    if (toolSlot(toolX(ev)) !== 0 || undoBtn.disabled) return;
    holdTimer = window.setTimeout(() => {
      holdRepeat = true;
      undo();
      holdTimer = window.setInterval(() => {
        if (undoBtn.disabled) stopHold();
        else undo();
      }, 110);
    }, 420);
  };
  const onToolMove = (ev: PointerEvent): void => {
    if (toolTouch && ev.pointerId === toolId) toolTouch.move(toolX(ev), 0);
  };
  const onToolUp = (ev: PointerEvent): void => {
    const d = toolTouch;
    if (!d || ev.pointerId !== toolId) return;
    toolTouch = null;
    stopHold();
    if (holdRepeat) {
      holdRepeat = false;
      return;
    }
    toolBtns[toolSlot(d.point(toolX(ev), 0)[0])]!.click();
  };
  const onToolCancel = (ev: PointerEvent): void => {
    if (toolTouch && ev.pointerId === toolId) toolTouch = null;
    stopHold();
  };

  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    // ツール行の 指の 入力は pointer で 処理ずみ。ここは キーボード（detail 0）と toolBtns.click() だけ
    if (el.closest('.tool') && (ev as MouseEvent).detail !== 0) return;
    const key = el.closest<HTMLElement>('.pad-key');
    if (key) {
      // 指の 入力は pointer で 処理ずみ。ここは キーボード（detail 0）だけ
      if ((ev as MouseEvent).detail === 0) put(Number(key.dataset.d));
      return;
    }
    if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet();
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.memo-btn')) {
      memoMode = !memoMode;
      sfx.memo();
      refresh();
    } else if (el.closest('.erase-btn')) erase();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) doHint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.again-btn')) deps.go({ screen: 'play', levelId: level.id });
    else if (el.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (document.querySelector('.overlay:not([hidden]):not(.game-message)') || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === 'z') undo();
    else if (/^[1-9]$/.test(ev.key)) put(Number(ev.key));
    else if (ev.key === 'Backspace' || ev.key === 'Delete' || ev.key === '0') erase();
    else if (ev.key === 'm') {
      memoMode = !memoMode;
      refresh();
    } else if (sel >= 0 && ev.key.startsWith('Arrow')) {
      const dx = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0;
      const dy = ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowDown' ? 1 : 0;
      let c = sel;
      for (let k = 0; k < Math.max(rows, cols); k++) {
        const r2 = Math.floor(c / cols) + dy;
        const c2 = (c % cols) + dx;
        if (r2 < 0 || c2 < 0 || r2 >= rows || c2 >= cols) break;
        c = r2 * cols + c2;
        if (P.white[c]) {
          select(c);
          break;
        }
      }
      ev.preventDefault();
    }
  };

  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onCancel);
  padEl.addEventListener('pointerdown', onPadDown);
  padEl.addEventListener('pointermove', onPadMove);
  padEl.addEventListener('pointerup', onPadUp);
  padEl.addEventListener('pointercancel', onPadCancel);
  root.addEventListener('click', onClick);
  toolsEl.addEventListener('pointerdown', onHoldDown);
  toolsEl.addEventListener('pointermove', onToolMove);
  toolsEl.addEventListener('pointerup', onToolUp);
  toolsEl.addEventListener('pointercancel', onToolCancel);
  document.addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  // はじめの 選び: 空いている 最初の 白マス
  sel = P.whites.find((c) => !st[c]) ?? -1;
  errs = errorsOf(P, st);
  layout();
  refresh();
  setMsg(baseMsg());
  if (isSolved(P, st)) deps.store.dropSave(level.id);

  return () => {
    disposed = true;
    stopHold();
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    ro.disconnect();
    document.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onClick);
  };
}

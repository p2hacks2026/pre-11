'use strict';
// ============================================================
//  画面との橋渡し: 仮の木を HTML にする、赤い帯、トースト、外への知らせ
// ============================================================

(function () {
  const root = document.getElementById('kroot');
  const band = document.getElementById('kerror');
  const toastEl = document.getElementById('ktoast');
  let toastTimer = null;
  // 押した・入力した時に、前のエラーの帯を消す
  let beforeHandler = () => { band.hidden = true; };

  // ---------- 仮の木 → HTML ----------
  function createEl(v) {
    if (v.tag === '#text') return document.createTextNode(v.text);
    let el;
    if (v.tag.startsWith('input:')) { el = document.createElement('input'); el.type = v.tag.slice(6); }
    else el = document.createElement(v.tag);
    el._tag = v.tag;
    el._style = {};
    el._attrs = {};
    for (const ev of ['click', 'input', 'change']) el.addEventListener(ev, e => {
      const h = el._h && el._h[ev];
      if (!h) return;
      if (ev === 'click') e.stopPropagation();
      beforeHandler();
      h(e);
    });
    updateEl(el, v);
    return el;
  }
  function updateEl(el, v) {
    const old = el._style, nw = v.style || {};
    for (const k in old) if (!(k in nw)) el.style[k] = '';
    for (const k in nw) if (old[k] !== nw[k]) el.style[k] = nw[k];
    el._style = nw;
    const cls = (v.cls || '').trim();
    if (el.className !== cls) el.className = cls;
    // 属性（value と checked は、毎回本物と比べる）
    const a = v.attrs || {};
    for (const k in el._attrs) if (!(k in a) || a[k] === undefined) el.removeAttribute(k);
    for (const k in a) {
      const val = a[k];
      if (k === 'value') { if (el.value !== String(val)) el.value = String(val); continue; }
      if (k === 'checked') { el.checked = !!val; continue; }
      if (k === 'disabled') { el.disabled = !!val; continue; }
      if (val === undefined || val === null) continue;
      if (el._attrs[k] !== val) el.setAttribute(k, String(val));
    }
    el._attrs = a;
    el._h = v.on || {};
    const kids = [];
    if (v.text !== undefined && v.text !== null) kids.push({ tag: '#text', text: v.text });
    for (const c of v.children || []) kids.push(c);
    patchChildren(el, kids);
  }
  function patchChildren(parent, vs) {
    const cur = parent.childNodes;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i], ex = cur[i];
      if (!ex) { parent.appendChild(createEl(v)); continue; }
      if (v.tag === '#text') {
        if (ex.nodeType === 3) { if (ex.data !== v.text) ex.data = v.text; }
        else parent.replaceChild(createEl(v), ex);
        continue;
      }
      if (ex.nodeType !== 1 || ex._tag !== v.tag) { parent.replaceChild(createEl(v), ex); continue; }
      updateEl(ex, v);
    }
    while (cur.length > vs.length) parent.removeChild(parent.lastChild);
  }

  // ---------- 中で上下に送る所を、のばす ----------
  // LazyColumn などの中ではなく、HTML そのものを上下に送る形にする。
  // こうすると、電球が中身と一緒に動き、下の方の部品にも置ける。高さが決まった箱は、中で送るまま
  function unroll() {
    const y = scrollY;
    const fixed = new Set();
    root.style.height = '';
    for (let k = 0; k < 12; k++) {
      const over = [];
      for (const el of root.querySelectorAll('*')) {
        if (fixed.has(el) || el.scrollHeight - el.clientHeight <= 1) continue;
        const overflow = getComputedStyle(el).overflowY;
        if (overflow === 'auto' || overflow === 'scroll') over.push({ el, height: el.clientHeight, extra: el.scrollHeight - el.clientHeight });
      }
      if (!over.length) break;
      const before = root.offsetHeight;
      root.style.height = before + Math.max(...over.map(o => o.extra)) + 'px';
      const stuck = over.filter(o => o.el.clientHeight === o.height);
      if (stuck.length) {
        for (const o of stuck) fixed.add(o.el);
        root.style.height = before + 'px';
      }
    }
    if (scrollY !== y) scrollTo(0, y);
  }

  const ui = {
    log(text) { console.log(text); },
    toast(text) {
      toastEl.textContent = text;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
    },
    patch(children) {
      const y = scrollY;
      patchChildren(root, children);
      unroll();
      if (scrollY !== y) scrollTo(0, y);
    },
    showError(text) {
      band.textContent = text;
      band.hidden = false;
    },
  };

  const result = startKotlin(JSON.parse(document.getElementById('kdata').textContent), ui);
  // 画像の大きさは、後から決まることがある。
  // 閉じた枠は、動き始めた時には、まだ大きさが無い（0×0）ことがあるので、高さと部品を測る直前の合図（html-frame.ts）でも、のばし直す
  root.addEventListener('load', unroll, true);
  addEventListener('load', unroll);
  addEventListener('resize', unroll);
  addEventListener('pre-11:before-measure', unroll);
  // 場を作る前の確かめ（check-start.ts）が読む知らせ
  parent.postMessage({ kind: 'pre-11:kotlin', ok: result.ok, reason: result.reason, detail: result.detail }, '*');
})();

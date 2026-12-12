'use strict';
// ============================================================
//  Jetpack Compose の真似（よく使う部品だけ）
//  Kotlin の画面関数を呼ぶと、仮の木（vnode）ができ、app.js が HTML にする
// ============================================================

class KColor {
  constructor(r, g, b, a = 1) { this.r = r; this.g = g; this.b = b; this.a = a; }
  get css() { return `rgba(${this.r},${this.g},${this.b},${+this.a.toFixed(3)})`; }
  kstr() { return `Color(${this.r}, ${this.g}, ${this.b}, ${+this.a.toFixed(3)})`; }
  prop(n) { if (n === 'red') return D(this.r / 255); if (n === 'green') return D(this.g / 255); if (n === 'blue') return D(this.b / 255); if (n === 'alpha') return D(this.a); }
  callMember(name, a) {
    if (name === 'copy') {
      const g = G(a);
      const f = v => v === undefined ? undefined : N(v);
      return new KColor(f(g.get('red')) !== undefined ? Math.round(f(g.get('red')) * 255) : this.r,
        f(g.get('green')) !== undefined ? Math.round(f(g.get('green')) * 255) : this.g,
        f(g.get('blue')) !== undefined ? Math.round(f(g.get('blue')) * 255) : this.b,
        f(g.get('alpha', 0)) !== undefined ? f(g.get('alpha', 0)) : this.a);
    }
    return NOTFOUND;
  }
}
function hexColor(n) {
  n = N(n);
  const a = Math.floor(n / 0x1000000) & 255;
  return new KColor((n >> 16) & 255, (n >> 8) & 255, n & 255, a / 255);
}
class KModifier {
  constructor(ops) { this.ops = ops; }
  kstr() { return 'Modifier'; }
  callMember(name, a) {
    if (name === 'then') return new KModifier([...this.ops, ...((a.pos[0] && a.pos[0].ops) || [])]);
    return new KModifier([...this.ops, { name, a }]);
  }
}
class KShape { constructor(radius) { this.radius = radius; } }
class KAlign { constructor(name) { this.name = name; } kstr() { return 'Alignment.' + this.name; } }
class KArr { constructor(kind, gap, name) { this.kind = kind; this.gap = gap; this.name = name; } }
class KTextStyle {
  constructor(o) { Object.assign(this, o); }
  callMember(name, a) {
    if (name === 'copy' || name === 'merge') { const o = Object.assign({}, this); const src = name === 'merge' && a.pos[0] ? a.pos[0] : textStyleArgs(a); for (const k of Object.keys(src)) if (src[k] !== undefined && src[k] !== null) o[k] = src[k]; return new KTextStyle(o); }
    return NOTFOUND;
  }
  prop(n) { return this[n] === undefined ? undefined : this[n]; }
}
class KIcon { constructor(name) { this.name = name; } kstr() { return 'Icons.' + this.name; } }
class KImg { constructor(name) { this.name = name; } }
class KRes { constructor(kind, name) { this.kind = kind; this.name = name; } kstr() { return `R.${this.kind}.${this.name}`; } }
class KPad { constructor(l, t, r, b) { this.l = l; this.t = t; this.r = r; this.b = b; } prop(n) { return { start: 0, end: 0 }[n] !== undefined ? new KUnit(0, 'dp') : undefined; } callMember(n) { if (/^calculate/.test(n)) return new KUnit(0, 'dp'); return NOTFOUND; } }
class KFontWeight { constructor(w) { this.w = w; } }
class KBrush { constructor(css) { this.css = css; } }
class KAnim { constructor() { this.anyPlus = true; } }

function G(a) {
  return {
    get(name, idx, def) {
      if (name && Object.prototype.hasOwnProperty.call(a.named, name)) return a.named[name];
      if (idx !== null && idx !== undefined && idx < a.pos.length) return a.pos[idx];
      return def;
    },
    content(name = 'content') { return a.trailing || a.named[name] || null; },
  };
}
function px(x) {
  if (x === null || x === undefined) return 0;
  if (x instanceof KUnit) return x.v;
  if (isNum(x)) return N(x);
  return 0;
}
function css(c) { if (!c) return null; if (c instanceof KColor) return c.css; if (c instanceof KBrush) return c.css; return null; }

const ALIGN = {
  TopStart: ['start', 'start'], TopCenter: ['start', 'center'], TopEnd: ['start', 'end'],
  CenterStart: ['center', 'start'], Center: ['center', 'center'], CenterEnd: ['center', 'end'],
  BottomStart: ['end', 'start'], BottomCenter: ['end', 'center'], BottomEnd: ['end', 'end'],
  Start: [null, 'start'], CenterHorizontally: [null, 'center'], End: [null, 'end'],
  Top: ['start', null], CenterVertically: ['center', null], Bottom: ['end', null],
};
const FLEX = { start: 'flex-start', center: 'center', end: 'flex-end' };
function hAlign(al) { const x = al && ALIGN[al.name]; return x ? FLEX[x[1] || x[0]] : 'flex-start'; }
function vAlign(al) { const x = al && ALIGN[al.name]; return x ? FLEX[x[0] || x[1]] : 'flex-start'; }
function applyArr(st, arr) {
  if (!(arr instanceof KArr)) return;
  st.justifyContent = arr.kind;
  if (arr.gap) st.gap = arr.gap + 'px';
}

// ---------- 色と文字の決まり（Material 3 の基本の色） ----------
const LIGHT = {
  primary: 0xFF6750A4, onPrimary: 0xFFFFFFFF, primaryContainer: 0xFFEADDFF, onPrimaryContainer: 0xFF21005D,
  secondary: 0xFF625B71, onSecondary: 0xFFFFFFFF, secondaryContainer: 0xFFE8DEF8, onSecondaryContainer: 0xFF1D192B,
  tertiary: 0xFF7D5260, onTertiary: 0xFFFFFFFF, tertiaryContainer: 0xFFFFD8E4, onTertiaryContainer: 0xFF31111D,
  background: 0xFFFFFBFE, onBackground: 0xFF1C1B1F, surface: 0xFFFFFBFE, onSurface: 0xFF1C1B1F,
  surfaceVariant: 0xFFE7E0EC, onSurfaceVariant: 0xFF49454F, surfaceContainer: 0xFFF3EDF7, surfaceContainerHigh: 0xFFECE6F0,
  surfaceContainerHighest: 0xFFE6E0E9, surfaceContainerLow: 0xFFF7F2FA, surfaceContainerLowest: 0xFFFFFFFF, surfaceTint: 0xFF6750A4,
  inverseSurface: 0xFF313033, inverseOnSurface: 0xFFF4EFF4, inversePrimary: 0xFFD0BCFF,
  error: 0xFFB3261E, onError: 0xFFFFFFFF, errorContainer: 0xFFF9DEDC, onErrorContainer: 0xFF410E0B,
  outline: 0xFF79747E, outlineVariant: 0xFFCAC4D0, scrim: 0xFF000000,
  primaryVariant: 0xFF3700B3, secondaryVariant: 0xFF018786,
};
const DARK = Object.assign({}, LIGHT, {
  primary: 0xFFD0BCFF, onPrimary: 0xFF381E72, primaryContainer: 0xFF4F378B, onPrimaryContainer: 0xFFEADDFF,
  secondary: 0xFFCCC2DC, onSecondary: 0xFF332D41, secondaryContainer: 0xFF4A4458, onSecondaryContainer: 0xFFE8DEF8,
  background: 0xFF1C1B1F, onBackground: 0xFFE6E1E5, surface: 0xFF1C1B1F, onSurface: 0xFFE6E1E5,
  surfaceVariant: 0xFF49454F, onSurfaceVariant: 0xFFCAC4D0, surfaceContainer: 0xFF211F26, outline: 0xFF938F99,
});
function schemeOf(base, over) {
  const o = {};
  for (const k of Object.keys(base)) o[k] = hexColor(base[k]);
  if (over) for (const k of Object.keys(over)) if (over[k] instanceof KColor) o[k] = over[k];
  return o;
}
function defaultTypo() {
  const t = (fs, fw = 400, lh) => new KTextStyle({ fontSize: new KUnit(fs, 'sp'), fontWeight: new KFontWeight(fw), lineHeight: lh ? new KUnit(lh, 'sp') : undefined });
  return {
    displayLarge: t(57, 400, 64), displayMedium: t(45, 400, 52), displaySmall: t(36, 400, 44),
    headlineLarge: t(32, 400, 40), headlineMedium: t(28, 400, 36), headlineSmall: t(24, 400, 32),
    titleLarge: t(22, 400, 28), titleMedium: t(16, 500, 24), titleSmall: t(14, 500, 20),
    bodyLarge: t(16, 400, 24), bodyMedium: t(14, 400, 20), bodySmall: t(12, 400, 16),
    labelLarge: t(14, 500, 20), labelMedium: t(12, 500, 16), labelSmall: t(11, 500, 16),
    h1: t(96, 300), h2: t(60, 300), h3: t(48), h4: t(34), h5: t(24), h6: t(20, 500),
    subtitle1: t(16), subtitle2: t(14, 500), body1: t(16), body2: t(14), button: t(14, 500), caption: t(12), overline: t(10),
  };
}
function textStyleArgs(a) {
  const g = G(a);
  return {
    fontSize: g.get('fontSize'), fontWeight: g.get('fontWeight'), color: g.get('color'), lineHeight: g.get('lineHeight'),
    letterSpacing: g.get('letterSpacing'), fontStyle: g.get('fontStyle'), textAlign: g.get('textAlign'),
    textDecoration: g.get('textDecoration'), fontFamily: g.get('fontFamily'), background: g.get('background'),
  };
}
function applyTextStyle(st, ts) {
  if (!ts) return;
  if (ts.fontSize) st.fontSize = px(ts.fontSize) + 'px';
  if (ts.fontWeight instanceof KFontWeight) st.fontWeight = String(ts.fontWeight.w);
  if (ts.color instanceof KColor) st.color = ts.color.css;
  if (ts.lineHeight) st.lineHeight = ts.lineHeight instanceof KUnit && ts.lineHeight.u === 'em' ? ts.lineHeight.v + 'em' : px(ts.lineHeight) + 'px';
  if (ts.letterSpacing) st.letterSpacing = px(ts.letterSpacing) + 'px';
  if (ts.fontStyle === 'italic') st.fontStyle = 'italic';
  if (typeof ts.textAlign === 'string') st.textAlign = ts.textAlign;
  if (typeof ts.textDecoration === 'string') st.textDecoration = ts.textDecoration;
  if (typeof ts.fontFamily === 'string') st.fontFamily = ts.fontFamily;
  if (ts.background instanceof KColor) st.background = ts.background.css;
}

// ---------- Modifier を CSS に ----------
const PAINT_OPS = new Set(['background', 'border', 'clickable', 'combinedClickable', 'selectable', 'toggleable', 'shadow', 'clip']);
function padVals(a) {
  const p0 = a.pos[0];
  if (p0 instanceof KPad) return { t: p0.t, r: p0.r, b: p0.b, l: p0.l };
  if (a.pos.length === 1) { const v = px(p0); return { t: v, r: v, b: v, l: v }; }
  if (a.pos.length === 2) { const h = px(a.pos[0]), v = px(a.pos[1]); return { t: v, b: v, l: h, r: h }; }
  if (a.pos.length === 4) return { l: px(a.pos[0]), t: px(a.pos[1]), r: px(a.pos[2]), b: px(a.pos[3]) };
  const r = { t: 0, r: 0, b: 0, l: 0 };
  const g = G(a);
  if (g.get('all') !== undefined) { const v = px(g.get('all')); r.t = r.r = r.b = r.l = v; }
  if (g.get('horizontal') !== undefined) r.l = r.r = px(g.get('horizontal'));
  if (g.get('vertical') !== undefined) r.t = r.b = px(g.get('vertical'));
  for (const [k, s] of [['start', 'l'], ['left', 'l'], ['top', 't'], ['end', 'r'], ['right', 'r'], ['bottom', 'b']]) if (g.get(k) !== undefined) r[s] = px(g.get(k));
  return r;
}
function applyMod(I, node, mod, paintedDefault) {
  if (!(mod instanceof KModifier) || !mod.ops.length) return;
  const st = node.style;
  const firstPaint = mod.ops.findIndex(o => PAINT_OPS.has(o.name));
  const anyPaint = paintedDefault || firstPaint >= 0;
  const outer = { t: 0, r: 0, b: 0, l: 0 }, inner = { t: 0, r: 0, b: 0, l: 0 };
  let wPct = null, hPct = null;
  const transforms = [];
  mod.ops.forEach((op, idx) => {
    const a = op.a, g = G(a);
    switch (op.name) {
      case 'padding': {
        const pv = padVals(a);
        const tgt = (paintedDefault || (firstPaint >= 0 && idx < firstPaint)) ? outer : (anyPaint ? inner : outer);
        tgt.t += pv.t; tgt.r += pv.r; tgt.b += pv.b; tgt.l += pv.l;
        break;
      }
      case 'fillMaxWidth': wPct = N(g.get('fraction', 0, 1)) * 100; break;
      case 'fillMaxHeight': hPct = N(g.get('fraction', 0, 1)) * 100; break;
      case 'fillMaxSize': wPct = hPct = N(g.get('fraction', 0, 1)) * 100; break;
      case 'width': case 'requiredWidth': st.width = px(g.get('width', 0)) + 'px'; st.flexShrink = '0'; wPct = null; break;
      case 'height': case 'requiredHeight': st.height = px(g.get('height', 0)) + 'px'; st.flexShrink = '0'; hPct = null; break;
      case 'size': case 'requiredSize': {
        const w = g.get('width', 0, g.get('size')), h = g.get('height', 1, w);
        st.width = px(w) + 'px'; st.height = px(h) + 'px'; st.flexShrink = '0'; wPct = hPct = null; break;
      }
      case 'widthIn': if (g.get('min', 0) !== undefined) st.minWidth = px(g.get('min', 0)) + 'px'; if (g.get('max', 1) !== undefined) st.maxWidth = px(g.get('max', 1)) + 'px'; break;
      case 'heightIn': if (g.get('min', 0) !== undefined) st.minHeight = px(g.get('min', 0)) + 'px'; if (g.get('max', 1) !== undefined) st.maxHeight = px(g.get('max', 1)) + 'px'; break;
      case 'sizeIn': case 'defaultMinSize':
        if (g.get('minWidth', 0) !== undefined) st.minWidth = px(g.get('minWidth', 0)) + 'px';
        if (g.get('minHeight', 1) !== undefined) st.minHeight = px(g.get('minHeight', 1)) + 'px';
        break;
      case 'background': {
        const c = g.get('color', 0, g.get('brush'));
        if (css(c)) st.background = css(c);
        const sh = g.get('shape', 1);
        if (sh instanceof KShape) st.borderRadius = sh.radius;
        break;
      }
      case 'clip': { const sh = g.get('shape', 0); if (sh instanceof KShape) st.borderRadius = sh.radius; st.overflow = 'hidden'; break; }
      case 'border': {
        let w = g.get('width', 0), c = g.get('color', 1), sh = g.get('shape', 2);
        if (w && w.isStroke) { sh = c; c = w.color; w = w.width; }
        st.border = `${px(w)}px solid ${css(c) || '#000'}`;
        if (sh instanceof KShape) st.borderRadius = sh.radius;
        break;
      }
      case 'clickable': case 'combinedClickable': case 'selectable': {
        if (g.get('enabled') === false) break;
        const f = a.trailing || a.named.onClick || (op.name === 'selectable' ? null : a.pos[0]);
        if (f) { node.on.click = () => I.runHandler(f, []); st.cursor = 'pointer'; node.cls = (node.cls || '') + ' k-click'; }
        break;
      }
      case 'toggleable': {
        const v = g.get('value', 0), f = a.trailing || a.named.onValueChange;
        if (f) { node.on.click = () => I.runHandler(f, [!v]); st.cursor = 'pointer'; }
        break;
      }
      case 'weight': st.flex = `${N(g.get('weight', 0, 1))} 1 0px`; st.minWidth = '0'; st.minHeight = '0'; break;
      case 'alpha': st.opacity = String(N(g.get('alpha', 0, 1))); break;
      case 'offset': transforms.push(`translate(${px(g.get('x', 0))}px, ${px(g.get('y', 1))}px)`); break;
      case 'rotate': transforms.push(`rotate(${N(g.get('degrees', 0, 0))}deg)`); break;
      case 'scale': transforms.push(`scale(${N(g.get('scale', 0, 1))})`); break;
      case 'align': {
        const al = g.get('alignment', 0);
        const x = al && ALIGN[al.name];
        if (x) { if (x[0] && x[1]) st.placeSelf = `${x[0]} ${x[1]}`; else st.alignSelf = FLEX[x[0] || x[1]]; }
        break;
      }
      case 'verticalScroll': st.overflowY = 'auto'; st.minHeight = st.minHeight || '0'; break;
      case 'horizontalScroll': st.overflowX = 'auto'; st.minWidth = st.minWidth || '0'; break;
      case 'shadow': { const e = px(g.get('elevation', 0)); st.boxShadow = `0 ${e / 2}px ${e}px rgba(0,0,0,.25)`; const sh = g.get('shape', 1); if (sh instanceof KShape) st.borderRadius = sh.radius; break; }
      case 'aspectRatio': st.aspectRatio = String(N(g.get('ratio', 0, 1))); break;
      case 'zIndex': st.zIndex = String(Math.round(N(g.get('zIndex', 0, 0)))); st.position = st.position || 'relative'; break;
      case 'testTag': node.attrs['data-tag'] = kstr(a.pos[0]); break;
      default: break; // wrapContentSize、semantics など、見た目に関わらない物は無視
    }
  });
  const sum = p => p.t || p.r || p.b || p.l;
  const pxs = p => `${p.t}px ${p.r}px ${p.b}px ${p.l}px`;
  let mh = 0, mv = 0;
  if (anyPaint) {
    if (sum(outer)) { st.margin = pxs(outer); mh = outer.l + outer.r; mv = outer.t + outer.b; }
    if (sum(inner)) st.padding = pxs(inner);
  } else if (sum(outer)) st.padding = pxs(outer);
  if (wPct !== null) { st.width = mh ? `calc(${wPct}% - ${mh}px)` : wPct + '%'; st.alignSelf = st.alignSelf || 'stretch'; if (wPct === 100 && !mh) { st.width = '100%'; node.fillW = true; } st.flexShrink = '0'; }
  if (hPct !== null) { st.height = mv ? `calc(${hPct}% - ${mv}px)` : hPct + '%'; if (hPct === 100 && !mv) node.fillH = true; }
  if (transforms.length) st.transform = transforms.join(' ');
}

// ---------- 仮の木を作る ----------
function needComp(I, name) {
  if (!I.comp) throw new KError(`「${name}」は、画面を作る関数（@Composable）の中でしか使えません`);
  return I.comp;
}
function runContent(I, content, cargs) {
  if (!content) return;
  if (typeof content === 'function') content();
  else I.callFn(content, cargs || []);
}
function emit(I, tag, o, content, cargs) {
  const comp = needComp(I, o.name || tag);
  const node = { tag, style: Object.assign({}, o.style || {}), attrs: o.attrs || {}, on: o.on || {}, text: o.text, children: o.children || [], cls: o.cls || '' };
  if (o.mod) applyMod(I, node, o.mod, o.painted);
  comp.builder[comp.builder.length - 1].push(node);
  if (content) {
    comp.builder.push(node.children);
    try { runContent(I, content, cargs); } finally { comp.builder.pop(); }
    fixFill(node);
    keepSize(node);
  }
  return node;
}
// 送る向きには、「いっぱい」にする大きさが無いので、中身の大きさに戻す（Compose と同じ）。
// 中の方の指定で、途中の入れ物に付いた分も戻す。大きさを決めた入れ物の中は、そのまま
function unfill(node, side) {
  const fill = side === 'height' ? 'fillH' : 'fillW';
  if (node[fill]) { delete node.style[side]; node[fill] = false; }
  if (node.grown === side) { delete node.style.flex; delete node.style[side === 'height' ? 'minHeight' : 'minWidth']; }
  if (!node.style[side]) for (const ch of node.children) unfill(ch, side);
}
// 並べる向きに送れる箱か
function scrollsAlong(st) {
  return st.display === 'flex' && (st.flexDirection === 'column' ? st.overflowY : st.overflowX) === 'auto';
}
// 送れる箱（LazyColumn、LazyRow、verticalScroll、horizontalScroll）の中の子は、縮めない。
// 縮められると、はみ出しを隠す子（Card など）が、高さ 0 までつぶれて、中身が見えなくなる
function keepSize(node) {
  if (!scrollsAlong(node.style)) return;
  for (const ch of node.children) if (!ch.style.flex) ch.style.flexShrink = '0';
}
// Compose では「幅いっぱい」の子は、幅の決まっていない親を突き抜けて広がる。CSS で同じにする
function fixFill(node) {
  const st = node.style;
  const dir = st.display === 'flex' ? (st.flexDirection || 'row') : (st.display === 'grid' ? 'grid' : null);
  if (!dir) return;
  const along = scrollsAlong(st);
  for (const ch of node.children) {
    const cs = ch.style;
    if (along) {
      if (dir === 'row' && ch.fillW && cs.alignSelf === 'stretch' && !ch.fillH) delete cs.alignSelf;
      unfill(ch, dir === 'row' ? 'width' : 'height');
    }
    if (ch.fillW) {
      if (dir === 'column') { delete cs.width; cs.alignSelf = 'stretch'; }
      else if (dir === 'row') { delete cs.width; if (!cs.flex) { ch.grown = 'width'; cs.flex = '1 1 0px'; } cs.minWidth = '0'; if (cs.alignSelf === 'stretch' && !ch.fillH) delete cs.alignSelf; }
      else cs.justifySelf = 'stretch';
    }
    if (ch.fillH) {
      if (dir === 'column') { delete cs.height; if (!cs.flex) { ch.grown = 'height'; cs.flex = '1 1 0px'; } cs.minHeight = '0'; }
      else if (dir === 'row') { delete cs.height; cs.alignSelf = 'stretch'; }
      else cs.alignSelf = 'stretch';
    }
  }
  if (!st.width && node.children.some(c => c.fillW)) node.fillW = true;
  if (!st.height && node.children.some(c => c.fillH)) node.fillH = true;
}
function composeText(I, f) {
  if (!f) return '';
  if (typeof f === 'string') return f;
  const comp = needComp(I, 'Text');
  const tmp = [];
  comp.builder.push(tmp);
  try { I.callFn(f, []); } finally { comp.builder.pop(); }
  const out = [];
  const walk = ns => ns.forEach(n => { if (n.text !== undefined && n.text !== null) out.push(n.text); walk(n.children); });
  walk(tmp);
  return out.join(' ');
}
function findAsset(I, name) {
  if (!name) return null;
  const k = String(name).toLowerCase();
  const base = k.replace(/^.*\//, '');
  const noext = base.replace(/\.[^.]+$/, '');
  return I.assets.get(k) || I.assets.get(base) || I.assets.get(noext) || null;
}

const ICONS = {
  Add: '+', Delete: '🗑', Favorite: '♥', FavoriteBorder: '♡', Home: '⌂', Settings: '⚙', Search: '🔍', ArrowBack: '←',
  ArrowForward: '→', KeyboardArrowDown: '⌄', KeyboardArrowUp: '⌃', KeyboardArrowRight: '›', KeyboardArrowLeft: '‹',
  Check: '✓', Close: '✕', Clear: '✕', Menu: '☰', Star: '★', StarBorder: '☆', Person: '👤', AccountCircle: '👤', Share: '⤴',
  Edit: '✎', Info: 'ℹ', Warning: '⚠', Notifications: '🔔', Email: '✉', Phone: '☎', Place: '📍', LocationOn: '📍',
  ShoppingCart: '🛒', DateRange: '📅', DateRange2: '📅', Refresh: '↻', MoreVert: '⋮', MoreHoriz: '⋯', PlayArrow: '▶',
  Pause: '⏸', Lock: '🔒', ThumbUp: '👍', List: '☰', Done: '✓', Send: '➤', Call: '☎', Face: '☺', Build: '🔧',
  CheckCircle: '✔', Create: '✎', ExitToApp: '⇥', AddCircle: '⊕', Remove: '−', ArrowDropDown: '▾', Visibility: '👁',
};

// ---------- ナビゲーション ----------
// 画面の移りを、枠の外へ知らせる（決まり「移った先の画面」の Kotlin の版）。path は shared/github.ts の isScreenPath と同じ形だけ
function isScreenPath(v) {
  // 制御文字と空白は、path に使えない（わざと制御文字を探す）
  // oxlint-disable-next-line no-control-regex
  if (typeof v !== 'string' || v.length < 1 || v.length > 512 || v.charAt(0) !== '/' || v.startsWith('//') || /[\x00-\x20\x7f?#\\]/.test(v)) return false;
  try { return new URL(v, 'http://app.invalid').pathname === v; } catch (x) { return false; }
}
// 行き先の名前を、path にする。始まりの行き先は「/」、ほかは「/」に名前を続けた物（「?」から後ろは除く）
function routePath(route, start) {
  const r = String(route).split('?')[0];
  return r === String(start).split('?')[0] ? '/' : '/' + r;
}
// 枠の名前（window.name）の「pre-11:screen:/cart」の行の path。無い時と、形が違う時は null
function frameScreen() {
  const n = typeof globalThis.name === 'string' ? globalThis.name : '';
  for (const line of n.split('\n')) {
    if (line.startsWith('pre-11:screen:')) { const p = line.slice(14); return isScreenPath(p) ? p : null; }
  }
  return null;
}
function tellScreen(path) {
  if (!isScreenPath(path)) return;
  try {
    const up = typeof parent === 'object' && parent && parent !== globalThis ? parent : null;
    if (up) up.postMessage({ kind: 'pre-11:html-frame', screen: path }, '*');
  } catch (x) { /* 知らせられない時は、何もしない */ }
}

class NavCtl {
  constructor(I) { this.I = I; this.stack = []; this.routes = []; this.start = null; this.shown = '/'; }
  kstr() { return 'NavController'; }
  // 今の行き先の path が前と変わった時だけ、外へ知らせる
  tell() {
    if (!this.stack.length || this.start === null) return;
    const path = routePath(this.stack[this.stack.length - 1], this.start);
    if (path === this.shown) return;
    this.shown = path;
    tellScreen(path);
  }
  callMember(name, a) {
    switch (name) {
      case 'navigate': {
        const route = kstr(a.pos[0]);
        if (a.trailing) { /* navigate(route) { popUpTo(...) } は無視 */ }
        this.stack.push(route); this.tell(); this.I.scheduleRender(); return UNIT;
      }
      case 'popBackStack': case 'navigateUp': {
        if (this.stack.length > 1) { this.stack.pop(); this.tell(); this.I.scheduleRender(); return true; }
        return false;
      }
    }
    return NOTFOUND;
  }
  prop(name) {
    if (name === 'currentDestination' || name === 'currentBackStackEntry') {
      const r = this.stack[this.stack.length - 1];
      return new NS('NavDestination', { route: r, destination: new NS('NavDestination', { route: r }) });
    }
    if (name === 'previousBackStackEntry') return this.stack.length > 1 ? new NS('Entry', {}) : null;
  }
}
function matchRoute(pattern, route) {
  const pp = pattern.split('?')[0].split('/'), rr = route.split('?')[0].split('/');
  if (pp.length !== rr.length) return null;
  const args = {};
  for (let i = 0; i < pp.length; i++) {
    const m = /^\{(.+)\}$/.exec(pp[i]);
    if (m) args[m[1]] = decodeURIComponent(rr[i]);
    else if (pp[i] !== rr[i]) return null;
  }
  return args;
}

function installCompose(I) {
  const g = I.builtins;
  const def = (name, v) => g.define(name, { v });
  const fn = (name, f) => def(name, B(name, f));
  const sch = () => I.scheme;

  Interp.prototype.resetTheme = function () { this.scheme = schemeOf(LIGHT); this.typo = defaultTypo(); this.backHandler = null; };
  I.resetTheme();

  // ----- 値の仲間 -----
  def('Modifier', new KModifier([]));
  const colorNS = {
    Red: new KColor(255, 0, 0), Green: new KColor(0, 255, 0), Blue: new KColor(0, 0, 255), Black: new KColor(0, 0, 0),
    White: new KColor(255, 255, 255), Gray: new KColor(136, 136, 136), LightGray: new KColor(204, 204, 204),
    DarkGray: new KColor(68, 68, 68), Yellow: new KColor(255, 255, 0), Cyan: new KColor(0, 255, 255),
    Magenta: new KColor(255, 0, 255), Transparent: new KColor(0, 0, 0, 0), Unspecified: null,
  };
  def('Color', new NS('Color', colorNS, a => {
    const p = a.pos;
    if (p.length === 1) return hexColor(p[0]);
    const anyD = p.some(isDbl);
    const c = v => anyD ? Math.round(N(v) * 255) : N(v);
    return new KColor(c(p[0]), c(p[1]), c(p[2]), p.length > 3 ? (anyD ? N(p[3]) : N(p[3]) / 255) : 1);
  }));
  fn('lightColorScheme', a => new NS('ColorScheme', schemeOf(LIGHT, a.named)));
  fn('darkColorScheme', a => new NS('ColorScheme', schemeOf(DARK, a.named)));
  fn('lightColors', a => new NS('ColorScheme', schemeOf(LIGHT, a.named)));
  fn('darkColors', a => new NS('ColorScheme', schemeOf(DARK, a.named)));
  fn('dynamicLightColorScheme', () => new NS('ColorScheme', schemeOf(LIGHT)));
  fn('dynamicDarkColorScheme', () => new NS('ColorScheme', schemeOf(DARK)));
  fn('isSystemInDarkTheme', () => false);
  def('Build', new NS('Build', { VERSION: new NS('VERSION', { SDK_INT: 34 }), VERSION_CODES: new NS('VERSION_CODES', { S: 31, TIRAMISU: 33, O: 26, P: 28, Q: 29, R: 30 }) }));
  fn('Typography', a => { const t = defaultTypo(); for (const k of Object.keys(a.named)) if (a.named[k] instanceof KTextStyle) t[k] = a.named[k]; return new NS('Typography', t); });
  fn('Shapes', () => new NS('Shapes', { small: new KShape('8px'), medium: new KShape('12px'), large: new KShape('16px'), extraSmall: new KShape('4px'), extraLarge: new KShape('28px') }));
  fn('TextStyle', a => new KTextStyle(textStyleArgs(a)));
  def('MaterialTheme', new NS('MaterialTheme', {
    colorScheme: I2 => new NS('ColorScheme', I2.scheme),
    colors: I2 => new NS('Colors', I2.scheme),
    typography: I2 => new NS('Typography', I2.typo),
    shapes: new NS('Shapes', { small: new KShape('8px'), medium: new KShape('12px'), large: new KShape('16px'), extraSmall: new KShape('4px'), extraLarge: new KShape('28px') }),
  }, (a) => {
    const gg = G(a);
    const prevS = I.scheme, prevT = I.typo;
    const cs = gg.get('colorScheme', 0, gg.get('colors'));
    if (cs instanceof NS) I.scheme = Object.assign({}, I.scheme, cs.props);
    const ty = gg.get('typography');
    if (ty instanceof NS) I.typo = Object.assign({}, I.typo, ty.props);
    try { runContent(I, gg.content()); } finally { I.scheme = prevS; I.typo = prevT; }
    return UNIT;
  }));
  def('FontWeight', new NS('FontWeight', {
    Thin: new KFontWeight(100), ExtraLight: new KFontWeight(200), Light: new KFontWeight(300), Normal: new KFontWeight(400),
    Medium: new KFontWeight(500), SemiBold: new KFontWeight(600), Bold: new KFontWeight(700), ExtraBold: new KFontWeight(800), Black: new KFontWeight(900),
    W100: new KFontWeight(100), W200: new KFontWeight(200), W300: new KFontWeight(300), W400: new KFontWeight(400), W500: new KFontWeight(500),
    W600: new KFontWeight(600), W700: new KFontWeight(700), W800: new KFontWeight(800), W900: new KFontWeight(900),
  }, a => new KFontWeight(N(a.pos[0]))));
  def('FontStyle', new NS('FontStyle', { Italic: 'italic', Normal: 'normal' }));
  def('FontFamily', new NS('FontFamily', { Default: 'inherit', SansSerif: 'sans-serif', Serif: 'serif', Monospace: 'monospace', Cursive: 'cursive' }));
  def('TextAlign', new NS('TextAlign', { Center: 'center', Start: 'start', End: 'end', Left: 'left', Right: 'right', Justify: 'justify' }));
  def('TextDecoration', new NS('TextDecoration', { Underline: 'underline', LineThrough: 'line-through', None: 'none' }));
  def('TextOverflow', new NS('TextOverflow', { Ellipsis: 'ellipsis', Clip: 'clip', Visible: 'visible' }));
  def('ContentScale', new NS('ContentScale', { Crop: 'cover', Fit: 'contain', FillBounds: 'fill', FillWidth: 'cover', FillHeight: 'cover', Inside: 'contain', None: 'none' }));
  def('Alignment', new NS('Alignment', Object.keys(ALIGN).reduce((o, k) => { o[k] = new KAlign(k); return o; }, {})));
  const arrNS = {
    Top: new KArr('flex-start', 0), Start: new KArr('flex-start', 0), Center: new KArr('center', 0), Bottom: new KArr('flex-end', 0),
    End: new KArr('flex-end', 0), SpaceBetween: new KArr('space-between', 0), SpaceAround: new KArr('space-around', 0), SpaceEvenly: new KArr('space-evenly', 0),
    spacedBy: B('spacedBy', a => { const al = a.pos[1]; let kind = 'flex-start'; if (al instanceof KAlign) kind = al.name.includes('Center') ? 'center' : (/End|Bottom/.test(al.name) ? 'flex-end' : 'flex-start'); return new KArr(kind, px(a.pos[0])); }),
  };
  arrNS.Absolute = new NS('Absolute', arrNS);
  def('Arrangement', new NS('Arrangement', arrNS));
  fn('RoundedCornerShape', a => {
    const gg = G(a);
    if (a.pos.length === 1) { const v = a.pos[0]; return new KShape(v instanceof KUnit ? v.v + 'px' : (typeof v === 'number' && Number.isInteger(v) && !(v instanceof KUnit) ? v + '%' : px(v) + 'px')); }
    if (a.pos.length === 4) return new KShape(a.pos.map(v => px(v) + 'px').join(' '));
    const c = k => px(gg.get(k)) + 'px';
    if (Object.keys(a.named).length) return new KShape(`${c('topStart')} ${c('topEnd')} ${c('bottomEnd')} ${c('bottomStart')}`);
    return new KShape('0');
  });
  fn('CutCornerShape', a => new KShape(px(a.pos[0]) / 2 + 'px'));
  def('CircleShape', new KShape('50%'));
  def('RectangleShape', new KShape('0'));
  fn('BorderStroke', a => ({ isStroke: true, width: a.pos[0] || a.named.width, color: a.pos[1] || a.named.color }));
  fn('PaddingValues', a => { const p = padVals(a); return new KPad(p.l, p.t, p.r, p.b); });
  fn('Dp', a => new KUnit(N(a.pos[0]), 'dp'));
  def('Brush', new NS('Brush', {
    verticalGradient: B('verticalGradient', a => new KBrush(`linear-gradient(to bottom, ${(a.pos[0] || a.named.colors || a.pos).map(css).join(', ')})`)),
    horizontalGradient: B('horizontalGradient', a => new KBrush(`linear-gradient(to right, ${(a.pos[0] || a.named.colors || a.pos).map(css).join(', ')})`)),
    linearGradient: B('linearGradient', a => new KBrush(`linear-gradient(135deg, ${(a.pos[0] || a.named.colors || a.pos).map(css).join(', ')})`)),
    radialGradient: B('radialGradient', a => new KBrush(`radial-gradient(${(a.pos[0] || a.named.colors || a.pos).map(css).join(', ')})`)),
  }));
  const iconSet = new NS('IconSet', nm => new KIcon(nm));
  const icons = { Default: iconSet, Filled: iconSet, Outlined: iconSet, Rounded: iconSet, Sharp: iconSet, TwoTone: iconSet, AutoMirrored: new NS('AutoMirrored', { Filled: iconSet, Outlined: iconSet, Rounded: iconSet, Default: iconSet }) };
  def('Icons', new NS('Icons', icons));
  // import …Icons.Filled のように読み込んで、Filled.Add と書く形
  for (const n of ['Filled', 'Outlined', 'Rounded', 'Sharp', 'TwoTone', 'AutoMirrored']) def(n, icons[n]);
  const resKind = kind => new NS('R.' + kind, nm => new KRes(kind, nm));
  def('R', new NS('R', { drawable: resKind('drawable'), mipmap: resKind('mipmap'), string: resKind('string'), color: resKind('color'), raw: resKind('raw'), layout: resKind('layout') }));
  fn('painterResource', a => { const r = G(a).get('id', 0); return new KImg(r instanceof KRes ? r.name : kstr(r)); });
  fn('image', a => new KImg(kstr(a.pos[0])));
  fn('ImageBitmap', a => new KImg(kstr(a.pos[0])));
  fn('data', (a, I2, node) => { const f = findAsset(I, kstr(a.pos[0])); if (!f || f.text === undefined) throw I.err(`データ「${kstr(a.pos[0])}」が見つかりません（zip の assets フォルダに入れてください）`, node); return f.text; });
  fn('stringResource', a => {
    const r = G(a).get('id', 0);
    let s = r instanceof KRes ? (I.strings.has(r.name) ? I.strings.get(r.name) : r.name) : kstr(r);
    const rest = a.pos.slice(1);
    s = s.replace(/%(\d+)\$[sd]/g, (m, n) => kstr(rest[+n - 1])).replace(/%[sd]/g, () => kstr(rest.shift()));
    return s;
  });
  fn('colorResource', () => new KColor(128, 128, 128));
  const makeDefaults = name => new NS(name, nm => B(nm, a => Object.assign({ __defaults: true }, a.named)));
  for (const n of ['ButtonDefaults', 'CardDefaults', 'TopAppBarDefaults', 'TextFieldDefaults', 'OutlinedTextFieldDefaults', 'SwitchDefaults', 'CheckboxDefaults', 'IconButtonDefaults', 'FloatingActionButtonDefaults', 'NavigationBarItemDefaults', 'SliderDefaults', 'ChipDefaults', 'FilterChipDefaults', 'AssistChipDefaults']) def(n, makeDefaults(n));
  def('PasswordVisualTransformation', B('PasswordVisualTransformation', () => ({ password: true })));
  def('VisualTransformation', new NS('VisualTransformation', { None: { password: false } }));
  def('KeyboardOptions', new NS('KeyboardOptions', { Default: {} }, () => ({})));
  def('KeyboardType', new NS('KeyboardType', nm => nm));
  def('ImeAction', new NS('ImeAction', nm => nm));
  def('KeyboardActions', new NS('KeyboardActions', { Default: {} }, () => ({})));
  def('GridCells', new NS('GridCells', { Fixed: B('Fixed', a => ({ grid: `repeat(${N(a.pos[0])}, minmax(0, 1fr))` })), Adaptive: B('Adaptive', a => ({ grid: `repeat(auto-fill, minmax(${px(a.pos[0])}px, 1fr))` })) }));
  def('StaggeredGridCells', new NS('StaggeredGridCells', { Fixed: B('Fixed', a => ({ grid: `repeat(${N(a.pos[0])}, minmax(0, 1fr))` })), Adaptive: B('Adaptive', a => ({ grid: `repeat(auto-fill, minmax(${px(a.pos[0])}px, 1fr))` })) }));
  // アニメーションは動かさないので、Spring の数は、どれも 0
  def('Spring', new NS('Spring', () => 0));
  for (const n of ['fadeIn', 'fadeOut', 'slideInVertically', 'slideOutVertically', 'slideInHorizontally', 'slideOutHorizontally', 'expandVertically', 'shrinkVertically', 'expandHorizontally', 'shrinkHorizontally', 'scaleIn', 'scaleOut', 'tween', 'spring', 'keyframes', 'expandIn', 'shrinkOut']) fn(n, () => new KAnim());
  def('Toast', new NS('Toast', {
    LENGTH_SHORT: 0, LENGTH_LONG: 1,
    makeText: B('makeText', a => { const text = a.pos[1]; return { callMember(n) { if (n === 'show') { I.ui.toast(text instanceof KRes ? (I.strings.get(text.name) || text.name) : kstr(text)); return UNIT; } return NOTFOUND; } }; }),
  }));
  const ctx = { kstr() { return 'Context'; }, callMember(n, a) { if (n === 'getString') { const r = a.pos[0]; return r instanceof KRes ? (I.strings.get(r.name) || r.name) : kstr(r); } return UNIT; }, prop() { return null; } };
  def('LocalContext', new NS('LocalContext', { current: ctx }));
  // isInEditMode を true にすると、ステータスバーの色を変える所（Android の窓の操作）が飛ばされる
  const view = {
    kstr() { return 'View'; },
    callMember(n) { return n === 'performHapticFeedback' || n === 'playSoundEffect' ? UNIT : NOTFOUND; },
    prop(n) { return n === 'isInEditMode' ? true : n === 'context' ? ctx : undefined; },
  };
  def('LocalView', new NS('LocalView', { current: view }));
  // 振動と音は出さないので、番号は、どれも 0
  for (const n of ['HapticFeedbackConstants', 'SoundEffectConstants']) def(n, new NS(n, () => 0));
  def('LocalConfiguration', new NS('LocalConfiguration', { current: new NS('Configuration', { screenWidthDp: 360, screenHeightDp: 720, orientation: 1 }) }));
  def('LocalDensity', new NS('LocalDensity', { current: new NS('Density', { density: D(1) }) }));
  def('LocalContentColor', new NS('LocalContentColor', { current: I2 => I2.scheme.onSurface }));
  def('LocalTextStyle', new NS('LocalTextStyle', { current: I2 => I2.typo.bodyLarge }));

  // ----- 起動 -----
  fn('setContent', a => { I.root = G(a).content(); return UNIT; });
  fn('enableEdgeToEdge', () => UNIT);
  fn('setContentView', (a, I2, node) => { throw I.err('setContentView（XML で作った画面）は、動かせません', node); });

  // ----- 状態 -----
  const rememberImpl = (a, node) => {
    const comp = needComp(I, 'remember');
    const key = comp.key();
    const calc = a.trailing || a.named.calculation || a.named.init;
    const keys = a.pos.filter(x => x !== calc);
    const prev = I.slots.get(key);
    comp.used.add(key);
    if (prev && keq(prev.keys, keys)) return prev.value;
    const value = I.callFn(calc, [], node);
    I.slots.set(key, { value, keys });
    return value;
  };
  fn('remember', (a, I2, node) => rememberImpl(a, node));
  fn('rememberSaveable', (a, I2, node) => rememberImpl(a, node));
  const rememberObj = (name, make) => fn(name, (a, I2, node) => rememberImpl({ pos: [], named: {}, trailing: B(name, () => make(a)) }, node));
  rememberObj('rememberScrollState', () => ({ kstr() { return 'ScrollState'; }, prop: () => 0, callMember: () => UNIT }));
  rememberObj('rememberLazyListState', () => ({ kstr() { return 'LazyListState'; }, prop: () => 0, callMember: () => UNIT }));
  rememberObj('rememberLazyGridState', () => ({ kstr() { return 'LazyGridState'; }, prop: () => 0, callMember: () => UNIT }));
  rememberObj('rememberCoroutineScope', () => ({ kstr() { return 'CoroutineScope'; }, callMember: (n, a) => { if (n === 'launch' || n === 'async') { I.callFn(a.trailing || a.pos[a.pos.length - 1], []); return UNIT; } return NOTFOUND; } }));
  rememberObj('rememberNavController', () => new NavCtl(I));
  rememberObj('rememberDrawerState', () => ({ prop: () => false, callMember: () => UNIT }));
  rememberObj('rememberModalBottomSheetState', () => ({ prop: () => false, callMember: () => UNIT }));
  rememberObj('remember_SnackbarHostState', () => ({}));
  fn('SnackbarHostState', () => ({ callMember: (n, a) => { if (n === 'showSnackbar') { I.ui.toast(kstr(a.pos[0] || a.named.message)); return UNIT; } return NOTFOUND; } }));
  for (const n of ['mutableStateOf', 'mutableIntStateOf', 'mutableFloatStateOf', 'mutableLongStateOf', 'mutableDoubleStateOf']) fn(n, a => new KState(a.pos[0], I));
  fn('mutableStateListOf', a => reactiveArray(I, a.pos));
  fn('mutableStateMapOf', a => reactiveMap(I, a.pos.map(p => [p.first, p.second])));
  fn('derivedStateOf', a => new KDerived(lamOf(a), I));
  for (const n of ['animateFloatAsState', 'animateDpAsState', 'animateColorAsState', 'animateIntAsState', 'animateOffsetAsState', 'animateValueAsState']) fn(n, a => new KConst(G(a).get('targetValue', 0)));
  fn('key', (a, I2, node) => {
    const comp = needComp(I, 'key');
    comp.enter('key:' + a.pos.map(kstr).join(','));
    try { return I.callFn(lamOf(a), [], node); } finally { comp.exit(); }
  });
  fn('LaunchedEffect', (a, I2, node) => {
    const comp = needComp(I, 'LaunchedEffect');
    const key = comp.key();
    const keys = a.pos.slice();
    const prev = I.slots.get(key);
    comp.used.add(key);
    if (!(prev && keq(prev.keys, keys))) {
      I.slots.set(key, { keys });
      const f = lamOf(a);
      I.effects.push(() => I.runHandler(f, []));
    }
    return UNIT;
  });
  fn('DisposableEffect', (a, I2, node) => {
    const comp = needComp(I, 'DisposableEffect');
    const key = comp.key(); const keys = a.pos.slice(); const prev = I.slots.get(key);
    comp.used.add(key);
    if (!(prev && keq(prev.keys, keys))) { I.slots.set(key, { keys }); const f = lamOf(a); I.effects.push(() => I.runHandler(f, [])); }
    return UNIT;
  });
  fn('onDispose', () => UNIT);
  fn('SideEffect', a => { const f = lamOf(a); I.effects.push(() => I.runHandler(f, [])); return UNIT; });
  fn('BackHandler', a => { const gg = G(a); if (gg.get('enabled', 0, true) !== false) I.backHandler = gg.content('onBack'); return UNIT; });

  // ----- 並べる部品 -----
  const base = { boxSizing: 'border-box', minWidth: '0' };
  fn('Column', a => {
    const gg = G(a);
    const st = Object.assign({ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }, base);
    const va = gg.get('verticalArrangement', 1), ha = gg.get('horizontalAlignment', 2);
    if (va) applyArr(st, va);
    if (ha) st.alignItems = hAlign(ha);
    emit(I, 'div', { name: 'Column', style: st, mod: gg.get('modifier', 0) }, gg.content());
    return UNIT;
  });
  fn('Row', a => {
    const gg = G(a);
    const st = Object.assign({ display: 'flex', flexDirection: 'row', alignItems: 'flex-start' }, base);
    const ha = gg.get('horizontalArrangement', 1), va = gg.get('verticalAlignment', 2);
    if (ha) applyArr(st, ha);
    if (va) st.alignItems = vAlign(va);
    emit(I, 'div', { name: 'Row', style: st, mod: gg.get('modifier', 0) }, gg.content());
    return UNIT;
  });
  fn('FlowRow', a => {
    const gg = G(a);
    const st = Object.assign({ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' }, base);
    const ha = gg.get('horizontalArrangement', 1), va = gg.get('verticalArrangement', 2);
    if (ha) applyArr(st, ha);
    if (va && va.gap) st.rowGap = va.gap + 'px';
    emit(I, 'div', { name: 'FlowRow', style: st, mod: gg.get('modifier', 0) }, gg.content());
    return UNIT;
  });
  const boxImpl = (a, name) => {
    const gg = G(a);
    const al = gg.get('contentAlignment', 1);
    const x = al && ALIGN[al.name];
    const st = Object.assign({ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)', placeItems: x ? `${x[0] || 'start'} ${x[1] || 'start'}` : 'start start' }, base);
    const node = emit(I, 'div', { name, style: st, mod: gg.get('modifier', 0) }, gg.content());
    for (const ch of node.children) if (!ch.style.gridArea) ch.style.gridArea = '1 / 1';
    return UNIT;
  };
  fn('Box', a => boxImpl(a, 'Box'));
  fn('BoxWithConstraints', a => boxImpl(a, 'BoxWithConstraints'));
  fn('Spacer', a => { emit(I, 'div', { name: 'Spacer', style: { flexShrink: '0' }, mod: G(a).get('modifier', 0) }); return UNIT; });
  fn('Surface', a => {
    const gg = G(a);
    const color = gg.get('color'), cc = gg.get('contentColor'), sh = gg.get('shape');
    const st = Object.assign({ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }, base);
    if (css(color)) st.background = css(color);
    if (cc instanceof KColor) st.color = cc.css;
    if (sh instanceof KShape) { st.borderRadius = sh.radius; st.overflow = 'hidden'; }
    const el = px(gg.get('shadowElevation')) || px(gg.get('elevation'));
    if (el) st.boxShadow = `0 ${el / 2}px ${el}px rgba(0,0,0,.25)`;
    const oc = gg.get('onClick');
    const node = emit(I, 'div', { name: 'Surface', style: st, mod: gg.get('modifier', 0), painted: !!color }, gg.content());
    if (oc) { node.on.click = () => I.runHandler(oc, []); node.style.cursor = 'pointer'; }
    return UNIT;
  });

  // ----- 文字 -----
  fn('Text', a => {
    const gg = G(a);
    let text = gg.get('text', 0, '');
    const st = { whiteSpace: 'pre-wrap', wordBreak: 'break-word', minWidth: '0', boxSizing: 'border-box' };
    applyTextStyle(st, gg.get('style'));
    applyTextStyle(st, textStyleArgs(a));
    const ml = gg.get('maxLines');
    if (ml !== undefined && N(ml) === 1) { st.whiteSpace = 'nowrap'; st.overflow = 'hidden'; st.textOverflow = gg.get('overflow') === 'ellipsis' ? 'ellipsis' : 'clip'; st.maxWidth = '100%'; }
    else if (ml !== undefined && N(ml) > 1 && N(ml) < 1000) { st.display = '-webkit-box'; st.webkitLineClamp = String(N(ml)); st.webkitBoxOrient = 'vertical'; st.overflow = 'hidden'; }
    emit(I, 'div', { name: 'Text', text: kstr(text), style: st, mod: gg.get('modifier', 1) });
    return UNIT;
  });
  fn('buildAnnotatedString', (a, I2, node) => { const sb = new KStringBuilder(''); sb.callMember = function (n, aa) { if (n === 'withStyle' || n === 'pushStyle') { if (aa.trailing) I.callWithThis(aa.trailing, this, [], node); return UNIT; } if (n === 'pop' || n === 'addStyle') return UNIT; return KStringBuilder.prototype.callMember.call(this, n, aa); }; I.callWithThis(lamOf(a), sb, [], node); return sb.s; });
  fn('SpanStyle', () => ({}));
  fn('withStyle', (a, I2, node) => { I.callFn(lamOf(a), [], node); return UNIT; });

  // ----- ボタン -----
  const btn = (name, defaults) => fn(name, a => {
    const gg = G(a);
    const onClick = gg.get('onClick', 0);
    const enabled = gg.get('enabled', 2, true) !== false;
    const colors = gg.get('colors');
    const s = sch();
    const st = Object.assign({
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', border: 'none', borderRadius: '20px',
      padding: '10px 24px', fontSize: '14px', fontWeight: '500', minHeight: '40px', cursor: 'pointer', fontFamily: 'inherit', flexShrink: '0',
      lineHeight: '20px', boxSizing: 'border-box',
    }, defaults(s));
    if (colors && colors.containerColor instanceof KColor) st.background = colors.containerColor.css;
    if (colors && colors.contentColor instanceof KColor) st.color = colors.contentColor.css;
    const sh = gg.get('shape');
    if (sh instanceof KShape) st.borderRadius = sh.radius;
    const border = gg.get('border');
    if (border && border.isStroke) st.border = `${px(border.width)}px solid ${css(border.color)}`;
    const cp = gg.get('contentPadding');
    if (cp instanceof KPad) st.padding = `${cp.t}px ${cp.r}px ${cp.b}px ${cp.l}px`;
    if (!enabled) { st.opacity = '0.38'; st.cursor = 'default'; }
    const node = emit(I, 'button', { name, style: st, mod: gg.get('modifier', 1), painted: true, attrs: enabled ? {} : { disabled: true }, cls: 'k-btn' }, gg.content());
    if (enabled && onClick) node.on.click = () => I.runHandler(onClick, []);
    return UNIT;
  });
  btn('Button', s => ({ background: s.primary.css, color: s.onPrimary.css }));
  btn('ElevatedButton', s => ({ background: s.surfaceContainerLow.css, color: s.primary.css, boxShadow: '0 1px 3px rgba(0,0,0,.3)' }));
  btn('FilledTonalButton', s => ({ background: s.secondaryContainer.css, color: s.onSecondaryContainer.css }));
  btn('OutlinedButton', s => ({ background: 'transparent', color: s.primary.css, border: `1px solid ${s.outline.css}` }));
  btn('TextButton', s => ({ background: 'transparent', color: s.primary.css, padding: '10px 12px' }));
  btn('IconButton', s => ({ background: 'transparent', color: 'inherit', padding: '0', width: '40px', height: '40px', minHeight: '40px', borderRadius: '50%' }));
  btn('FilledIconButton', s => ({ background: s.primary.css, color: s.onPrimary.css, padding: '0', width: '40px', height: '40px', borderRadius: '50%' }));
  btn('FloatingActionButton', s => ({ background: s.primaryContainer.css, color: s.onPrimaryContainer.css, padding: '0', width: '56px', height: '56px', borderRadius: '16px', boxShadow: '0 3px 6px rgba(0,0,0,.3)', fontSize: '22px' }));
  btn('SmallFloatingActionButton', s => ({ background: s.primaryContainer.css, color: s.onPrimaryContainer.css, padding: '0', width: '40px', height: '40px', borderRadius: '12px', boxShadow: '0 3px 6px rgba(0,0,0,.3)' }));
  btn('LargeFloatingActionButton', s => ({ background: s.primaryContainer.css, color: s.onPrimaryContainer.css, padding: '0', width: '96px', height: '96px', borderRadius: '28px', boxShadow: '0 3px 6px rgba(0,0,0,.3)', fontSize: '32px' }));
  fn('ExtendedFloatingActionButton', a => {
    const gg = G(a);
    const s = sch();
    const onClick = gg.get('onClick');
    const node = emit(I, 'button', {
      name: 'ExtendedFloatingActionButton', painted: true, cls: 'k-btn',
      style: { display: 'inline-flex', alignItems: 'center', gap: '12px', border: 'none', borderRadius: '16px', padding: '0 20px', height: '56px', background: s.primaryContainer.css, color: s.onPrimaryContainer.css, boxShadow: '0 3px 6px rgba(0,0,0,.3)', fontSize: '14px', fontWeight: '500', cursor: 'pointer', fontFamily: 'inherit' },
      mod: gg.get('modifier'),
    }, () => { runContent(I, gg.get('icon')); runContent(I, gg.get('text')); runContent(I, gg.content()); });
    if (onClick) node.on.click = () => I.runHandler(onClick, []);
    return UNIT;
  });

  // ----- 画像とアイコン -----
  fn('Icon', a => {
    const gg = G(a);
    const v = gg.get('imageVector', 0, gg.get('painter', 0));
    const tint = gg.get('tint', 3);
    const st = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', fontSize: '20px', lineHeight: '1', flexShrink: '0' };
    if (tint instanceof KColor) st.color = tint.css;
    if (v instanceof KImg) {
      const f = findAsset(I, v.name);
      if (f && f.url) { emit(I, 'img', { name: 'Icon', attrs: { src: f.url, alt: '' }, style: Object.assign(st, { objectFit: 'contain' }), mod: gg.get('modifier', 2) }); return UNIT; }
    }
    const glyph = v instanceof KIcon ? (ICONS[v.name] || '◆') : '◆';
    emit(I, 'span', { name: 'Icon', text: glyph, style: st, mod: gg.get('modifier', 2), attrs: { title: v instanceof KIcon ? v.name : '' } });
    return UNIT;
  });
  fn('Image', a => {
    const gg = G(a);
    const p = gg.get('painter', 0, gg.get('bitmap', 0, gg.get('imageVector', 0)));
    const desc = gg.get('contentDescription', 1);
    const mod = gg.get('modifier', 2);
    const fit = gg.get('contentScale', 4, 'contain');
    if (p instanceof KIcon) {
      emit(I, 'span', { name: 'Image', text: ICONS[p.name] || '◆', style: { fontSize: '40px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }, mod });
      return UNIT;
    }
    const name = p instanceof KImg ? p.name : kstr(p);
    const f = findAsset(I, name);
    if (!f || !f.url) {
      emit(I, 'div', { name: 'Image', text: `画像が見つかりません: ${name}`, style: { background: '#eee', color: '#777', fontSize: '12px', padding: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '48px', boxSizing: 'border-box', textAlign: 'center' }, mod });
      return UNIT;
    }
    emit(I, 'img', { name: 'Image', attrs: { src: f.url, alt: desc ? kstr(desc) : '' }, style: { objectFit: fit, display: 'block', maxWidth: '100%', minWidth: '0', boxSizing: 'border-box' }, mod });
    return UNIT;
  });
  fn('AsyncImage', a => {
    const gg = G(a);
    const model = gg.get('model', 0);
    const f = findAsset(I, kstr(model));
    const url = f ? f.url : (typeof model === 'string' && /^(https?:|data:)/.test(model) ? model : null);
    emit(I, 'img', { name: 'AsyncImage', attrs: { src: url || '', alt: kstr(gg.get('contentDescription', 1) || '') }, style: { objectFit: gg.get('contentScale', null, 'cover'), display: 'block', maxWidth: '100%', background: '#eee' }, mod: gg.get('modifier', 2) });
    return UNIT;
  });

  // ----- カード -----
  const card = (name, defaults) => fn(name, a => {
    const gg = G(a);
    const s = sch();
    const colors = gg.get('colors');
    const st = Object.assign({ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', borderRadius: '12px', overflow: 'hidden', color: s.onSurface.css }, base, defaults(s));
    if (colors && colors.containerColor instanceof KColor) st.background = colors.containerColor.css;
    if (colors && colors.contentColor instanceof KColor) st.color = colors.contentColor.css;
    const sh = gg.get('shape');
    if (sh instanceof KShape) st.borderRadius = sh.radius;
    const border = gg.get('border');
    if (border && border.isStroke) st.border = `${px(border.width)}px solid ${css(border.color)}`;
    const onClick = gg.get('onClick');
    const node = emit(I, 'div', { name, style: st, mod: gg.get('modifier', onClick ? 1 : 0), painted: true }, gg.content());
    if (onClick) { node.on.click = () => I.runHandler(onClick, []); node.style.cursor = 'pointer'; node.cls += ' k-click'; }
    return UNIT;
  });
  card('Card', s => ({ background: s.surfaceContainerHighest.css }));
  card('ElevatedCard', s => ({ background: s.surfaceContainerLow.css, boxShadow: '0 1px 3px rgba(0,0,0,.3)' }));
  card('OutlinedCard', s => ({ background: s.surface.css, border: `1px solid ${s.outlineVariant.css}` }));

  // ----- 入力 -----
  const textField = (name, outlined) => fn(name, a => {
    const gg = G(a);
    const s = sch();
    const value = kstr(gg.get('value', 0, ''));
    const onCh = gg.get('onValueChange', 1);
    const enabled = gg.get('enabled', null, true) !== false;
    const label = composeText(I, gg.get('label'));
    const ph = composeText(I, gg.get('placeholder'));
    const vt = gg.get('visualTransformation');
    const ko = gg.get('keyboardOptions');
    const multi = gg.get('singleLine') !== true && (N(gg.get('minLines', null, 1)) > 1);
    const type = vt && vt.password ? 'password' : 'text';
    const wrap = { display: 'flex', flexDirection: 'column', gap: '2px', width: '280px', boxSizing: 'border-box', minWidth: '0' };
    const box = outlined
      ? { border: `1px solid ${s.outline.css}`, borderRadius: '4px', padding: '6px 14px 8px', background: 'transparent' }
      : { borderBottom: `1px solid ${s.onSurfaceVariant.css}`, borderRadius: '4px 4px 0 0', padding: '6px 14px 8px', background: s.surfaceContainerHighest.css };
    const children = [];
    if (label) children.push({ tag: 'span', style: { fontSize: '12px', color: s.primary.css }, text: label, attrs: {}, on: {}, children: [] });
    const inputNode = {
      tag: multi ? 'textarea' : 'input:' + type, style: { border: 'none', outline: 'none', background: 'transparent', fontSize: '16px', fontFamily: 'inherit', padding: '2px 0', width: '100%', color: 'inherit', resize: 'none' },
      attrs: { value, placeholder: ph || '', disabled: !enabled, rows: multi ? String(N(gg.get('minLines'))) : undefined, inputmode: ko && /Number|Phone|Decimal/.test(kstr(ko.keyboardType)) ? 'numeric' : undefined },
      on: { input: e => I.runHandler(onCh, [e.target.value]) }, children: [],
    };
    children.push(inputNode);
    const supp = gg.get('supportingText');
    const node = emit(I, 'label', { name, style: Object.assign(wrap, box), mod: gg.get('modifier', 2), children, painted: true });
    if (supp) node.children.push({ tag: 'span', style: { fontSize: '12px', color: s.onSurfaceVariant.css }, text: composeText(I, supp), attrs: {}, on: {}, children: [] });
    return UNIT;
  });
  textField('TextField', false);
  textField('OutlinedTextField', true);
  textField('BasicTextField', true);
  const check = (name, kind) => fn(name, a => {
    const gg = G(a);
    const s = sch();
    const v = kind === 'radio' ? gg.get('selected', 0) === true : gg.get('checked', 0) === true;
    const f = kind === 'radio' ? gg.get('onClick', 1) : gg.get('onCheckedChange', 1);
    const enabled = gg.get('enabled', null, true) !== false && !!f;
    const st = { accentColor: s.primary.css, width: kind === 'switch' ? '52px' : '18px', height: kind === 'switch' ? '32px' : '18px', margin: kind === 'switch' ? '4px' : '11px', cursor: 'pointer', flexShrink: '0' };
    const tag = kind === 'radio' ? 'input:radio' : 'input:checkbox';
    const node = emit(I, tag, { name, style: st, attrs: { checked: v, disabled: !enabled }, mod: gg.get('modifier', 2), cls: kind === 'switch' ? 'k-switch' : '' });
    if (enabled) node.on.click = e => { e.preventDefault(); I.runHandler(f, kind === 'radio' ? [] : [!v]); };
    return UNIT;
  });
  check('Checkbox', 'checkbox');
  check('Switch', 'switch');
  check('RadioButton', 'radio');
  fn('Slider', a => {
    const gg = G(a);
    const s = sch();
    const v = N(gg.get('value', 0, 0));
    const f = gg.get('onValueChange', 1);
    const r = gg.get('valueRange');
    const min = r instanceof KRange ? r.start : 0, max = r instanceof KRange ? r.end : 1;
    const steps = gg.get('steps');
    const step = steps ? (max - min) / (N(steps) + 1) : (max - min) / 1000;
    emit(I, 'input:range', { name: 'Slider', style: { width: '100%', accentColor: s.primary.css, boxSizing: 'border-box' }, attrs: { min: String(min), max: String(max), step: String(step), value: String(v) }, on: { input: e => I.runHandler(f, [D(+e.target.value)]) }, mod: gg.get('modifier', 2) });
    return UNIT;
  });

  // ----- 進み具合・区切り -----
  fn('LinearProgressIndicator', a => {
    const gg = G(a);
    const s = sch();
    let p = gg.get('progress', 0);
    if (p instanceof KFn || p instanceof KBuiltin) p = I.callFn(p, []);
    const bar = { height: '4px', width: '100%', background: s.surfaceContainerHighest.css, borderRadius: '2px', overflow: 'hidden', boxSizing: 'border-box' };
    const fill = p === undefined
      ? { tag: 'div', cls: 'k-indet', style: { height: '100%', width: '40%', background: s.primary.css }, attrs: {}, on: {}, children: [] }
      : { tag: 'div', style: { height: '100%', width: Math.max(0, Math.min(1, N(p))) * 100 + '%', background: s.primary.css }, attrs: {}, on: {}, children: [] };
    emit(I, 'div', { name: 'LinearProgressIndicator', style: bar, mod: gg.get('modifier', 1), children: [fill] });
    return UNIT;
  });
  fn('CircularProgressIndicator', a => {
    const gg = G(a);
    const s = sch();
    let p = gg.get('progress', 0);
    if (p instanceof KFn || p instanceof KBuiltin) p = I.callFn(p, []);
    const st = { width: '40px', height: '40px', borderRadius: '50%', flexShrink: '0', boxSizing: 'border-box' };
    if (p === undefined) Object.assign(st, { border: `4px solid ${s.surfaceContainerHighest.css}`, borderTopColor: s.primary.css });
    else Object.assign(st, { background: `conic-gradient(${s.primary.css} ${N(p) * 360}deg, ${s.surfaceContainerHighest.css} 0)`, WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 4px))', mask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 4px))' });
    emit(I, 'div', { name: 'CircularProgressIndicator', style: st, mod: gg.get('modifier', 1), cls: p === undefined ? 'k-spin' : '' });
    return UNIT;
  });
  const divider = vertical => a => {
    const gg = G(a);
    const t = gg.get('thickness') !== undefined ? px(gg.get('thickness')) : 1;
    const c = gg.get('color');
    const st = vertical ? { width: t + 'px', alignSelf: 'stretch', flexShrink: '0' } : { height: t + 'px', width: '100%', flexShrink: '0', alignSelf: 'stretch' };
    st.background = css(c) || sch().outlineVariant.css;
    emit(I, 'div', { name: 'Divider', style: st, mod: gg.get('modifier', 0) });
    return UNIT;
  };
  fn('HorizontalDivider', divider(false));
  fn('Divider', divider(false));
  fn('VerticalDivider', divider(true));

  // ----- 並び（Lazy） -----
  const lazy = (name, dir) => fn(name, a => {
    const gg = G(a);
    const st = Object.assign({ display: 'flex', flexDirection: dir, flex: dir === 'column' ? '0 1 auto' : undefined, alignItems: 'flex-start', minHeight: '0', overflowY: dir === 'column' ? 'auto' : 'hidden', overflowX: dir === 'row' ? 'auto' : 'hidden' }, base);
    const arr = gg.get(dir === 'column' ? 'verticalArrangement' : 'horizontalArrangement');
    if (arr) applyArr(st, arr);
    const al = gg.get(dir === 'column' ? 'horizontalAlignment' : 'verticalAlignment');
    if (al) st.alignItems = dir === 'column' ? hAlign(al) : vAlign(al);
    const cp = gg.get('contentPadding');
    if (cp instanceof KPad) st.padding = `${cp.t}px ${cp.r}px ${cp.b}px ${cp.l}px`;
    emit(I, 'div', { name, style: st, mod: gg.get('modifier', 0) }, gg.content());
    return UNIT;
  });
  lazy('LazyColumn', 'column');
  lazy('LazyRow', 'row');
  const grid = name => fn(name, a => {
    const gg = G(a);
    const cols = gg.get('columns', 0);
    const st = Object.assign({ display: 'grid', gridTemplateColumns: cols && cols.grid ? cols.grid : 'repeat(2, minmax(0,1fr))', alignContent: 'start', gridAutoRows: 'max-content', overflowY: 'auto', minHeight: '0' }, base);
    const va = gg.get('verticalArrangement'), ha = gg.get('horizontalArrangement');
    if (va && va.gap) st.rowGap = va.gap + 'px';
    if (ha && ha.gap) st.columnGap = ha.gap + 'px';
    const cp = gg.get('contentPadding');
    if (cp instanceof KPad) st.padding = `${cp.t}px ${cp.r}px ${cp.b}px ${cp.l}px`;
    emit(I, 'div', { name, style: st, mod: gg.get('modifier', 1) }, gg.content());
    return UNIT;
  });
  grid('LazyVerticalGrid');
  grid('LazyVerticalStaggeredGrid');
  fn('items', (a, I2, node) => {
    const gg = G(a);
    const src = gg.get('items', 0, gg.get('count'));
    const f = a.trailing || a.named.itemContent;
    if (isNum(src)) { for (let i = 0; i < N(src); i++) I.callFn(f, [i], node); }
    else for (const x of I.iterable(src, node)) I.callFn(f, [x], node);
    return UNIT;
  });
  fn('itemsIndexed', (a, I2, node) => {
    const gg = G(a);
    const src = gg.get('items', 0);
    const f = a.trailing || a.named.itemContent;
    [...I.iterable(src, node)].forEach((x, i) => I.callFn(f, [i, x], node));
    return UNIT;
  });
  fn('item', (a, I2, node) => { I.callFn(lamOf(a), [], node); return UNIT; });
  fn('stickyHeader', (a, I2, node) => { I.callFn(lamOf(a), [], node); return UNIT; });

  // ----- 画面の枠 -----
  fn('Scaffold', a => {
    const gg = G(a);
    const s = sch();
    const top = gg.get('topBar'), bottom = gg.get('bottomBar'), fab = gg.get('floatingActionButton'), snack = gg.get('snackbarHost');
    const bg = gg.get('containerColor');
    const content = gg.content();
    emit(I, 'div', {
      name: 'Scaffold', style: Object.assign({ display: 'flex', flexDirection: 'column', position: 'relative', width: '100%', height: '100%', background: css(bg) || s.background.css, color: s.onBackground.css }, base),
      mod: gg.get('modifier', 0),
    }, () => {
      if (top) emit(I, 'div', { name: 'topBar', style: { flexShrink: '0', width: '100%' } }, top);
      emit(I, 'div', { name: 'content', style: Object.assign({ flex: '1 1 0px', minHeight: '0', overflow: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', position: 'relative' }, base) }, content, [new KPad(0, 0, 0, 0)]);
      if (bottom) emit(I, 'div', { name: 'bottomBar', style: { flexShrink: '0', width: '100%' } }, bottom);
      if (fab) emit(I, 'div', { name: 'fab', style: { position: 'absolute', right: '16px', bottom: bottom ? '96px' : '16px', zIndex: '5' } }, fab);
      if (snack) runContent(I, snack);
    });
    return UNIT;
  });
  fn('SnackbarHost', () => UNIT);
  const topBar = (name, center, tall) => fn(name, a => {
    const gg = G(a);
    const s = sch();
    const colors = gg.get('colors') || {};
    const st = { display: 'flex', alignItems: 'center', gap: '4px', minHeight: tall ? '112px' : '64px', padding: '0 4px', background: (colors.containerColor instanceof KColor ? colors.containerColor.css : s.surface.css), color: (colors.titleContentColor instanceof KColor ? colors.titleContentColor.css : s.onSurface.css), width: '100%', boxSizing: 'border-box', flexShrink: '0' };
    if (tall) { st.alignItems = 'flex-end'; st.paddingBottom = '20px'; }
    const nav = gg.get('navigationIcon'), actions = gg.get('actions'), title = gg.get('title', 0);
    emit(I, 'div', { name, style: st, mod: gg.get('modifier') }, () => {
      if (nav) emit(I, 'div', { name: 'nav', style: { display: 'flex', alignItems: 'center' } }, nav);
      emit(I, 'div', { name: 'title', style: { flex: '1 1 0px', minWidth: '0', fontSize: tall ? '28px' : '22px', lineHeight: tall ? '36px' : '28px', paddingLeft: nav ? '4px' : '12px', textAlign: center ? 'center' : 'start', display: 'flex', justifyContent: center ? 'center' : 'flex-start', whiteSpace: 'nowrap', overflow: 'hidden' } }, title);
      if (actions) emit(I, 'div', { name: 'actions', style: { display: 'flex', alignItems: 'center' } }, actions);
    });
    return UNIT;
  });
  topBar('TopAppBar', false);
  topBar('SmallTopAppBar', false);
  topBar('CenterAlignedTopAppBar', true);
  topBar('MediumTopAppBar', false, true);
  topBar('LargeTopAppBar', false, true);
  fn('BottomAppBar', a => {
    const gg = G(a);
    const s = sch();
    emit(I, 'div', { name: 'BottomAppBar', style: { display: 'flex', alignItems: 'center', gap: '8px', height: '80px', padding: '0 16px', background: s.surfaceContainer.css, boxSizing: 'border-box', width: '100%' }, mod: gg.get('modifier') }, () => { runContent(I, gg.get('actions')); runContent(I, gg.content()); });
    return UNIT;
  });
  fn('NavigationBar', a => {
    const gg = G(a);
    const s = sch();
    emit(I, 'div', { name: 'NavigationBar', style: { display: 'flex', alignItems: 'stretch', height: '80px', background: s.surfaceContainer.css, boxSizing: 'border-box', width: '100%' }, mod: gg.get('modifier', 0) }, gg.content());
    return UNIT;
  });
  fn('NavigationBarItem', a => {
    const gg = G(a);
    const s = sch();
    const sel = gg.get('selected', 0) === true;
    const onClick = gg.get('onClick', 1);
    const node = emit(I, 'button', { name: 'NavigationBarItem', cls: 'k-btn', style: { flex: '1 1 0px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: '12px', fontWeight: '500', color: sel ? s.onSurface.css : s.onSurfaceVariant.css } }, () => {
      emit(I, 'div', { name: 'indicator', style: { width: '64px', height: '32px', borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: sel ? s.secondaryContainer.css : 'transparent' } }, gg.get('icon', 2));
      if (gg.get('label')) runContent(I, gg.get('label'));
    });
    if (onClick) node.on.click = () => I.runHandler(onClick, []);
    return UNIT;
  });
  fn('AlertDialog', a => {
    const gg = G(a);
    const s = sch();
    const dismiss = gg.get('onDismissRequest', 0);
    const overlay = emit(I, 'div', { name: 'AlertDialog', style: { position: 'fixed', inset: '0', background: 'rgba(0,0,0,.32)', zIndex: '50', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, () => {
      emit(I, 'div', { name: 'dialog', style: { background: s.surfaceContainerHigh.css, color: s.onSurface.css, borderRadius: '28px', padding: '24px', width: '280px', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: '16px', boxSizing: 'border-box' } }, () => {
        if (gg.get('icon')) emit(I, 'div', { name: 'icon', style: { display: 'flex', justifyContent: 'center' } }, gg.get('icon'));
        if (gg.get('title')) emit(I, 'div', { name: 'title', style: { fontSize: '24px', lineHeight: '32px' } }, gg.get('title'));
        if (gg.get('text')) emit(I, 'div', { name: 'text', style: { fontSize: '14px', lineHeight: '20px', color: s.onSurfaceVariant.css } }, gg.get('text'));
        emit(I, 'div', { name: 'buttons', style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } }, () => { runContent(I, gg.get('dismissButton')); runContent(I, gg.get('confirmButton')); });
        runContent(I, gg.content());
      });
    });
    if (dismiss) overlay.on.click = e => { if (e.target === e.currentTarget) I.runHandler(dismiss, []); };
    return UNIT;
  });
  fn('Dialog', a => {
    const gg = G(a);
    const dismiss = gg.get('onDismissRequest', 0);
    const overlay = emit(I, 'div', { name: 'Dialog', style: { position: 'fixed', inset: '0', background: 'rgba(0,0,0,.32)', zIndex: '50', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, gg.content());
    if (dismiss) overlay.on.click = e => { if (e.target === e.currentTarget) I.runHandler(dismiss, []); };
    return UNIT;
  });
  fn('DropdownMenu', a => {
    const gg = G(a);
    const s = sch();
    if (gg.get('expanded', 0) !== true) return UNIT;
    emit(I, 'div', { name: 'DropdownMenu', style: { position: 'relative', width: '0', height: '0' } }, () => {
      emit(I, 'div', { name: 'menu', style: { position: 'absolute', top: '0', right: '0', zIndex: '40', background: s.surfaceContainer.css, boxShadow: '0 2px 8px rgba(0,0,0,.3)', borderRadius: '4px', minWidth: '140px', padding: '8px 0', display: 'flex', flexDirection: 'column' } }, gg.content());
    });
    return UNIT;
  });
  fn('DropdownMenuItem', a => {
    const gg = G(a);
    const onClick = gg.get('onClick', 1);
    const node = emit(I, 'div', { name: 'DropdownMenuItem', cls: 'k-click', style: { display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', cursor: 'pointer', fontSize: '14px' }, mod: gg.get('modifier') }, () => { runContent(I, gg.get('leadingIcon')); runContent(I, gg.get('text', 0)); runContent(I, gg.get('trailingIcon')); });
    if (onClick) node.on.click = () => I.runHandler(onClick, []);
    return UNIT;
  });
  const chip = name => fn(name, a => {
    const gg = G(a);
    const s = sch();
    const sel = gg.get('selected') === true;
    const onClick = gg.get('onClick');
    const node = emit(I, 'button', { name, cls: 'k-btn', painted: true, style: { display: 'inline-flex', alignItems: 'center', gap: '8px', height: '32px', padding: '0 16px', borderRadius: '8px', border: sel ? 'none' : `1px solid ${s.outline.css}`, background: sel ? s.secondaryContainer.css : 'transparent', color: s.onSurfaceVariant.css, fontSize: '14px', fontFamily: 'inherit', cursor: 'pointer', flexShrink: '0' }, mod: gg.get('modifier') }, () => {
      if (sel && name === 'FilterChip') emit(I, 'span', { name: 'check', text: '✓', style: {} });
      runContent(I, gg.get('leadingIcon')); runContent(I, gg.get('label')); runContent(I, gg.get('trailingIcon'));
    });
    if (onClick) node.on.click = () => I.runHandler(onClick, []);
    return UNIT;
  });
  chip('FilterChip'); chip('AssistChip'); chip('SuggestionChip'); chip('InputChip'); chip('ElevatedFilterChip');
  fn('Badge', a => { const gg = G(a); const s = sch(); emit(I, 'div', { name: 'Badge', style: { minWidth: '16px', height: '16px', borderRadius: '8px', background: s.error.css, color: s.onError.css, fontSize: '11px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', boxSizing: 'border-box' } }, gg.content()); return UNIT; });
  fn('BadgedBox', a => { const gg = G(a); emit(I, 'div', { name: 'BadgedBox', style: { position: 'relative', display: 'inline-flex' } }, () => { runContent(I, gg.content()); emit(I, 'div', { name: 'badge', style: { position: 'absolute', top: '-4px', right: '-8px' } }, gg.get('badge', 0)); }); return UNIT; });
  fn('ListItem', a => {
    const gg = G(a);
    const s = sch();
    emit(I, 'div', { name: 'ListItem', style: Object.assign({ display: 'flex', alignItems: 'center', gap: '16px', padding: '8px 16px', minHeight: '56px', width: '100%' }, base), mod: gg.get('modifier') }, () => {
      runContent(I, gg.get('leadingContent'));
      emit(I, 'div', { name: 'texts', style: { flex: '1 1 0px', minWidth: '0', display: 'flex', flexDirection: 'column' } }, () => {
        if (gg.get('overlineContent')) emit(I, 'div', { name: 'over', style: { fontSize: '12px', color: s.onSurfaceVariant.css } }, gg.get('overlineContent'));
        emit(I, 'div', { name: 'headline', style: { fontSize: '16px' } }, gg.get('headlineContent', 0));
        if (gg.get('supportingContent')) emit(I, 'div', { name: 'support', style: { fontSize: '14px', color: s.onSurfaceVariant.css } }, gg.get('supportingContent'));
      });
      runContent(I, gg.get('trailingContent'));
    });
    return UNIT;
  });

  // ----- 見せたり隠したり -----
  fn('AnimatedVisibility', a => { const gg = G(a); if (gg.get('visible', 0) === true) runContent(I, gg.content()); return UNIT; });
  fn('AnimatedContent', a => { const gg = G(a); I.callFn(gg.content(), [gg.get('targetState', 0)]); return UNIT; });
  fn('Crossfade', a => { const gg = G(a); I.callFn(gg.content(), [gg.get('targetState', 0)]); return UNIT; });
  fn('SelectionContainer', a => { runContent(I, G(a).content()); return UNIT; });
  fn('CompositionLocalProvider', a => { runContent(I, G(a).content()); return UNIT; });
  fn('ProvideTextStyle', a => { runContent(I, G(a).content()); return UNIT; });

  // ----- ナビゲーション -----
  fn('NavHost', (a, I2, node) => {
    const gg = G(a);
    const nav = gg.get('navController', 0);
    const start = kstr(gg.get('startDestination', 1));
    const routes = [];
    const prevReg = I.navReg;
    I.navReg = routes;
    try { I.callFn(gg.content('builder'), [], node); } finally { I.navReg = prevReg; }
    if (!(nav instanceof NavCtl)) throw I.err('NavHost には rememberNavController() で作った物を渡してください', node);
    if (!nav.stack.length) {
      nav.start = start;
      nav.stack.push(start);
      // 枠の名前の行き先（移った先の画面のタブ）から始める。無い行き先と「/」は、始まりの行き先から。知らせは送らない
      const from = frameScreen();
      const route = from === null ? '' : from.slice(1);
      if (route && route !== start.split('?')[0] && routes.some(r => { try { return matchRoute(r.route, route); } catch (x) { return null; } })) { nav.stack.push(route); nav.shown = from; }
    }
    const cur = nav.stack[nav.stack.length - 1];
    for (const r of routes) {
      const args = matchRoute(r.route, cur);
      if (args) {
        const entry = new NS('NavBackStackEntry', {
          arguments: new NS('Bundle', { getString: B('getString', aa => args[kstr(aa.pos[0])] ?? null), getInt: B('getInt', aa => parseInt(args[kstr(aa.pos[0])], 10)) }),
          destination: new NS('NavDestination', { route: r.route }),
        });
        const comp = needComp(I, 'NavHost');
        comp.enter('route:' + cur);
        try {
          emit(I, 'div', { name: 'NavHost', style: Object.assign({ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: '100%', height: '100%' }, base), mod: gg.get('modifier') }, r.content, [entry]);
        } finally { comp.exit(); }
        return UNIT;
      }
    }
    throw I.err(`行き先「${cur}」が NavHost にありません`, node);
  });
  fn('composable', (a, I2, node) => {
    if (!I.navReg) throw I.err('composable(...) は NavHost の中で使ってください', node);
    I.navReg.push({ route: kstr(G(a).get('route', 0)), content: a.trailing || a.named.content });
    return UNIT;
  });
  fn('navArgument', () => ({}));
  def('NavType', new NS('NavType', nm => nm));
}

function installBuiltins(I) {
  installStdlib(I);
  installCompose(I);
}

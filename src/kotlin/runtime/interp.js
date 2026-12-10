'use strict';
// ============================================================
//  Kotlin のインタプリタ（木をたどって実行する）
// ============================================================

class KThrow extends Error { constructor(value, line) { super(value && value.message ? String(value.message) : '例外'); this.value = value; this.kline = line; } }
class ReturnSig { constructor(v) { this.value = v; } }
const BREAK = { sig: 'break' }, CONTINUE = { sig: 'continue' };
const MISSING = Symbol('missing'), NOTFOUND = Symbol('notfound');
const UNIT = { toString() { return 'kotlin.Unit'; } };

class KDbl { constructor(v) { this.v = v; } }
const N = x => x instanceof KDbl ? x.v : x;
const isDbl = x => x instanceof KDbl || (typeof x === 'number' && !Number.isInteger(x));
const isNum = x => typeof x === 'number' || x instanceof KDbl;
const mkNum = (v, d) => d && Number.isInteger(v) ? new KDbl(v) : v;
const D = v => mkNum(v, true);

class KUnit { constructor(v, u) { this.v = v; this.u = u; } }
class KPair { constructor(a, b) { this.first = a; this.second = b; } }
class KEntry { constructor(k, v) { this.key = k; this.value = v; } }
class KIndexed { constructor(i, v) { this.index = i; this.value = v; } }
/** 範囲を1つずつ数える時の上限。これより多いと、終わらない繰り返しとみなす */
const MAX_ITEMS = 1000000;
const TOO_LONG = '処理が長すぎます（終わらない繰り返しかもしれません）';
class KRange {
  constructor(s, e, step, incl, chars) { this.start = s; this.end = e; this.step = step; this.incl = incl; this.chars = !!chars; }
  *[Symbol.iterator]() {
    const { start: s, end: e, step: st, incl } = this;
    const out = v => this.chars ? String.fromCharCode(v) : v;
    let n = 0;
    const count = () => { if (++n > MAX_ITEMS) throw new KError(TOO_LONG); };
    if (st > 0) { for (let i = s; incl ? i <= e : i < e; i += st) { count(); yield out(i); } }
    else { for (let i = s; incl ? i >= e : i > e; i += st) { count(); yield out(i); } }
  }
  /** 中の数の個数。広げずに計算する */
  size() {
    if (!this.step) return 0;
    const last = this.incl ? this.end : this.end - Math.sign(this.step);
    return Math.max(0, Math.floor((last - this.start) / this.step) + 1);
  }
  at(i) { const v = this.start + i * this.step; return this.chars ? String.fromCharCode(v) : v; }
  has(x) {
    x = this.chars && typeof x === 'string' ? x.charCodeAt(0) : N(x);
    if (this.step > 0) return x >= this.start && (this.incl ? x <= this.end : x < this.end);
    return x <= this.start && (this.incl ? x >= this.end : x > this.end);
  }
}
class KState {
  constructor(v, I) { this._v = v; this.I = I; }
  get value() { return this._v; }
  set value(v) { const ch = v !== this._v || (typeof v === 'object' && v !== null); this._v = v; if (ch) this.I.scheduleRender(); }
}
class KDerived { constructor(fn, I) { this.fn = fn; this.I = I; } get value() { return this.I.callFn(this.fn, []); } }
class KConst { constructor(v) { this.value = v; } }
class KLazy { constructor(fn) { this.fn = fn; this.done = false; } get(I) { if (!this.done) { this.v = I.callFn(this.fn, []); this.done = true; } return this.v; } }
class KFn { constructor(o) { Object.assign(this, o); } }
class KBuiltin { constructor(name, fn) { this.name = name; this.fn = fn; } }
class NS {
  // props: { 名前: 値 | KBuiltin | (I)=>値 }  か  (名前, I)=>値
  constructor(name, props, call) { this.name = name; this.props = props; this.call = call; }
  get(nm, I) {
    const p = this.props;
    if (typeof p === 'function') { const v = p(nm, I); return v === undefined ? NOTFOUND : v; }
    if (Object.prototype.hasOwnProperty.call(p, nm)) {
      const v = p[nm];
      return (typeof v === 'function') ? v(I) : v;
    }
    return NOTFOUND;
  }
}
class KClass {
  constructor(name, decl, I) { this.name = name; this.decl = decl; this.I = I; this.methods = new Map(); this.superCls = null; this.superNames = []; this.props = []; }
  findMethod(name) { let c = this; while (c) { const m = c.methods.get(name); if (m) return m; c = c.superCls; } return null; }
  isSub(name) { let c = this; while (c) { if (c.name === name || c.superNames.includes(name)) return true; c = c.superCls; } return false; }
}
class KObj {
  constructor(cls) { this.cls = cls; this.fields = new Map(); }
  lookupSlot(name) {
    const f = this.fields.get(name);
    if (f) return f;
    const m = this.cls.findMethod(name);
    if (m) return { v: this.cls.I.bindMethod(m, this) };
    return null;
  }
}
const SUPER = { isSuper: true };

class Env {
  constructor(parent = null) { this.vars = new Map(); this.parent = parent; this.obj = null; }
  lookup(name) {
    let e = this;
    while (e) {
      const s = e.vars.get(name);
      if (s) return s;
      if (e.obj) { const r = e.obj.lookupSlot(name); if (r) return r; }
      e = e.parent;
    }
    return null;
  }
  define(name, slot) { this.vars.set(name, slot); }
}

let CUR = null; // 今のインタプリタ（文字列にする時に使う）

function fmtDouble(v) {
  if (!isFinite(v)) return v > 0 ? 'Infinity' : v < 0 ? '-Infinity' : 'NaN';
  if (Number.isInteger(v) && Math.abs(v) < 1e7) return v.toFixed(1);
  return String(v);
}
function kstr(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'string') return v;
  if (v instanceof KDbl) return fmtDouble(v.v);
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return '[' + v.map(kstr).join(', ') + ']';
  if (v instanceof Map) return '{' + [...v].map(([k, x]) => kstr(k) + '=' + kstr(x)).join(', ') + '}';
  if (v instanceof KPair) return `(${kstr(v.first)}, ${kstr(v.second)})`;
  if (v instanceof KEntry) return `${kstr(v.key)}=${kstr(v.value)}`;
  if (v instanceof KIndexed) return `IndexedValue(index=${v.index}, value=${kstr(v.value)})`;
  if (v instanceof KRange) { const c = x => v.chars ? String.fromCharCode(x) : x; const last = v.incl ? v.end : v.end - Math.sign(v.step); return v.step < 0 ? `${c(v.start)} downTo ${c(last)} step ${-v.step}` : (v.step !== 1 ? `${c(v.start)}..${c(last)} step ${v.step}` : `${c(v.start)}..${c(last)}`); }
  if (v instanceof KObj) return CUR ? CUR.objToString(v) : v.cls.name;
  if (v instanceof KUnit) return fmtDouble(v.v) + '.' + v.u;
  if (v instanceof KState) return 'MutableState(value=' + kstr(v.value) + ')';
  if (v instanceof KClass) return 'class ' + v.name;
  if (v === UNIT) return 'kotlin.Unit';
  if (v instanceof KFn || v instanceof KBuiltin) return '(関数)';
  if (v && v.kstr) return v.kstr();
  if (v && v.message !== undefined && v.__exc) return v.__exc + ': ' + kstr(v.message);
  return String(v);
}
function keq(a, b) {
  if (isNum(a) && isNum(b)) return N(a) === N(b);
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => keq(x, b[i]));
  if (a instanceof KPair && b instanceof KPair) return keq(a.first, b.first) && keq(a.second, b.second);
  if (a instanceof KUnit && b instanceof KUnit) return a.v === b.v && a.u === b.u;
  if (a instanceof KObj && b instanceof KObj && a.cls === b.cls && a.cls.isData) {
    return a.cls.props.every(p => keq(CUR.readSlot(a.fields.get(p)), CUR.readSlot(b.fields.get(p))));
  }
  if (a instanceof Map && b instanceof Map) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && keq(v, b.get(k)));
  if (a && a.css !== undefined && b && b.css !== undefined) return a.css === b.css;
  return false;
}
function typeNameOf(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'string') return 'String';
  if (v instanceof KDbl) return 'Double';
  if (typeof v === 'number') return Number.isInteger(v) ? 'Int' : 'Double';
  if (typeof v === 'boolean') return 'Boolean';
  if (Array.isArray(v)) return 'List';
  if (v instanceof Map) return 'Map';
  if (v instanceof KObj) return v.cls.name;
  if (v instanceof NS) return v.name;
  if (v && v.constructor) return v.constructor.name.replace(/^K/, '');
  return typeof v;
}
function kformat(fmt, args) {
  let ai = 0;
  return fmt.replace(/%([-0+ ,]*)(\d+)?(?:\.(\d+))?([dsfx%])/g, (m, flags, width, prec, conv) => {
    if (conv === '%') return '%';
    const v = args[ai++];
    let s;
    if (conv === 'd') { s = String(Math.trunc(N(v))); if (flags.includes(',')) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
    else if (conv === 'f') { s = N(v).toFixed(prec !== undefined ? +prec : 6); }
    else if (conv === 'x') s = Math.trunc(N(v)).toString(16);
    else s = kstr(v);
    if (width) { const w = +width; const pad = flags.includes('0') && conv !== 's' ? '0' : ' '; s = flags.includes('-') ? s.padEnd(w) : s.padStart(w, pad); }
    return s;
  });
}

class Interp {
  constructor(ui) {
    this.ui = ui;
    this.builtins = new Env();
    this.global = new Env(this.builtins);
    this.ext = new Map();
    this.extProps = new Map();
    this.steps = 0;
    this.comp = null;
    this.slots = new Map();
    this.root = null;
    this.pending = false;
    this.assets = new Map();
    this.strings = new Map();
    this.effects = [];
    CUR = this;
    installBuiltins(this);
  }

  err(msg, node) { return new KError(msg, node ? node.line : undefined); }
  tick(node) { if (node && node.line) this.line = node.line; if (++this.steps > 4000000) throw new KError(TOO_LONG, node && node.line); }

  // ---------- 読み込み ----------
  load(decls) {
    // 先に関数とクラスを登録し、トップレベルの val は、初めて使う時に計算する
    for (const d of decls) {
      if (d.type === 'Fun') this.defineFun(d, this.global);
      else if (d.type === 'Class') this.defineClass(d, this.global);
    }
    for (const d of decls) {
      if (d.type === 'VarDecl' && d.receiver && d.getter) {
        const isBlock = d.getter.type === 'Block';
        this.extProps.set(d.name, new KFn({ name: d.name, params: [], body: d.getter, isExpr: !isBlock, closure: this.global, ann: [], isLambda: false }));
      } else if (d.type === 'VarDecl') {
        if (d.destructure) this.exec(d, this.global);
        else this.global.define(d.name, { lazyDecl: d, lenv: this.global, mutable: d.mutable });
      } else if (d.type === 'ObjectDecl') this.global.define(d.name, { lazyObj: d, lenv: this.global });
      else if (d.type !== 'Fun' && d.type !== 'Class') this.exec(d, this.global);
    }
  }
  defineFun(d, env) {
    const fn = this.makeFn(d, env);
    if (d.receiver) this.ext.set(d.name, fn);
    else env.define(d.name, { v: fn });
    return fn;
  }
  makeFn(d, env) {
    return new KFn({ name: d.name, params: d.params, body: d.body, isExpr: d.isExpr, closure: env, ann: d.ann || [], isLambda: false, decl: d });
  }

  // ---------- 変数の読み書き ----------
  readSlot(slot) {
    if (slot.lazyDecl) {
      const d = slot.lazyDecl; slot.lazyDecl = null;
      slot.initializing = true;
      try { Object.assign(slot, this.makeSlot(d, slot.lenv)); } finally { slot.initializing = false; }
    }
    if (slot.lazyObj) { const d = slot.lazyObj; slot.lazyObj = null; slot.v = this.makeObject(d, slot.lenv); }
    if (slot.delegate !== undefined) {
      const d = slot.delegate;
      if (d instanceof KLazy) return d.get(this);
      if (d && typeof d === 'object' && 'value' in d) return d.value;
      return d;
    }
    if (slot.getter) {
      if (slot.getter.type === 'Block') { try { return this.execBlock(slot.getter, new Env(slot.genv)); } catch (x) { if (x instanceof ReturnSig) return x.value; throw x; } }
      return this.eval(slot.getter, slot.genv);
    }
    return slot.v;
  }
  writeSlot(slot, v, name, node) {
    if (slot.lazyDecl) this.readSlot(slot);
    if (slot.delegate !== undefined) {
      if (slot.delegate && typeof slot.delegate === 'object' && 'value' in slot.delegate) { slot.delegate.value = v; return; }
      throw this.err(`「${name}」には代入できません`, node);
    }
    if (!slot.mutable) throw this.err(`「${name}」は val なので、代入できません（var にしてください）`, node);
    slot.v = v;
  }
  makeSlot(d, env) {
    if (d.delegate) return { delegate: this.eval(d.delegate, env), mutable: d.mutable };
    if (d.getter) return { getter: d.getter, genv: env, mutable: d.mutable };
    return { v: d.init ? this.eval(d.init, env) : null, mutable: d.mutable };
  }

  // ---------- 文 ----------
  execBlock(block, env) {
    let last = UNIT;
    for (const s of block.stmts) last = this.exec(s, env);
    return last;
  }
  exec(s, env) {
    this.tick(s);
    switch (s.type) {
      case 'ExprStmt': return this.eval(s.expr, env);
      case 'VarDecl': {
        if (s.destructure) {
          const v = this.eval(s.init, env);
          s.destructure.forEach((n, i) => env.define(n, { v: this.component(v, i, s), mutable: s.mutable }));
        } else env.define(s.name, this.makeSlot(s, env));
        return UNIT;
      }
      case 'Assign': this.assign(s, env); return UNIT;
      case 'Fun': this.defineFun(s, env); return UNIT;
      case 'Class': this.defineClass(s, env); return UNIT;
      case 'ObjectDecl': env.define(s.name, { v: this.makeObject(s, env) }); return UNIT;
      case 'For': return this.execFor(s, env);
      case 'While': {
        while (this.truthy(this.eval(s.cond, env), s)) {
          this.tick(s);
          try { this.execBlock(s.body, new Env(env)); }
          catch (x) { if (x === BREAK) break; if (x === CONTINUE) continue; throw x; }
        }
        return UNIT;
      }
      case 'DoWhile': {
        do {
          this.tick(s);
          const le = new Env(env);
          try { this.execBlock(s.body, le); }
          catch (x) { if (x === BREAK) break; if (x === CONTINUE) continue; throw x; }
        } while (this.truthy(this.eval(s.cond, env), s));
        return UNIT;
      }
      case 'Return': throw new ReturnSig(s.value ? this.eval(s.value, env) : UNIT);
      case 'Break': throw BREAK;
      case 'Continue': throw CONTINUE;
      case 'Throw': throw new KThrow(this.eval(s.value, env), s.line);
      case 'Empty': return UNIT;
      case 'Init': return this.execBlock(s.body, new Env(env));
      default: return this.eval(s, env);
    }
  }
  truthy(v, node) {
    if (v === true) return true;
    if (v === false) return false;
    throw this.err(`条件が true / false ではありません（${typeNameOf(v)}）`, node);
  }
  execFor(s, env) {
    const it = this.eval(s.iter, env);
    const seq = this.iterable(it, s);
    for (const v of seq) {
      this.tick(s);
      const le = new Env(env);
      if (s.names.length === 1) le.define(s.names[0], { v });
      else s.names.forEach((n, i) => le.define(n, { v: this.component(v, i, s) }));
      try { this.execBlock(s.body, le); }
      catch (x) { if (x === BREAK) break; if (x === CONTINUE) continue; throw x; }
    }
    return UNIT;
  }
  iterable(v, node) {
    if (Array.isArray(v)) return v.slice();
    if (v instanceof KRange) return v;
    if (typeof v === 'string') return [...v];
    if (v instanceof Map) return [...v].map(([k, x]) => new KEntry(k, x));
    throw this.err(`「${typeNameOf(v)}」は for で回せません`, node);
  }
  component(v, i, node) {
    if (v instanceof KPair) return i === 0 ? v.first : v.second;
    if (v instanceof KEntry) return i === 0 ? v.key : v.value;
    if (v instanceof KIndexed) return i === 0 ? v.index : v.value;
    if (Array.isArray(v)) return v[i];
    if (v instanceof KState) return i === 0 ? v.value : new KBuiltin('setValue', a => { v.value = a.pos[0]; return UNIT; });
    if (v instanceof KObj && v.cls.isData) return this.readSlot(v.fields.get(v.cls.props[i]));
    throw this.err(`「${typeNameOf(v)}」は分けて受け取れません`, node);
  }

  assign(s, env) {
    let val = this.eval(s.value, env);
    const t = s.target;
    const op = s.op;
    const combine = old => op === '=' ? val : this.binary(op[0], old, val, s);
    if (t.type === 'Ident') {
      const slot = env.lookup(t.name);
      if (!slot) {
        const th = env.lookup('this');
        if (th) { const o = this.readSlot(th); this.setMember(o, t.name, op === '=' ? val : combine(this.getMember(o, t.name, s)), s); return; }
        throw this.err(`「${t.name}」が見つかりません`, s);
      }
      if (op !== '=') {
        const old = this.readSlot(slot);
        if ((Array.isArray(old) || old instanceof Map) && !slot.mutable && (op === '+=' || op === '-=')) {
          if (op === '+=') listOps.addAll(this, old, Array.isArray(val) ? val : [val]);
          else listOps.removeVal(this, old, val);
          return;
        }
        val = combine(old);
      }
      this.writeSlot(slot, val, t.name, s);
      return;
    }
    if (t.type === 'Member') {
      const o = this.eval(t.obj, env);
      if (o == null) { if (t.safe) return; throw this.err(`null の「${t.name}」には代入できません`, s); }
      if (op !== '=') val = combine(this.getMember(o, t.name, s));
      this.setMember(o, t.name, val, s);
      return;
    }
    if (t.type === 'Index') {
      const o = this.eval(t.obj, env), i = this.eval(t.index, env);
      if (op !== '=') val = combine(this.index(o, i, s));
      this.setIndex(o, i, val, s);
      return;
    }
    throw this.err('ここには代入できません', s);
  }
  setMember(o, name, v, node) {
    if (o instanceof KObj) {
      const f = o.fields.get(name);
      if (!f) throw this.err(`「${o.cls.name}」に「${name}」はありません`, node);
      this.writeSlot(f, v, name, node); return;
    }
    if (o && typeof o === 'object' && name === 'value' && 'value' in o) { o.value = v; return; }
    throw this.err(`「${typeNameOf(o)}」の「${name}」には代入できません`, node);
  }
  setIndex(o, i, v, node) {
    if (Array.isArray(o)) { const k = N(i); if (k < 0 || k >= o.length) throw this.err(`番号 ${k} は範囲の外です（大きさ ${o.length}）`, node); o[k] = v; notifyMut(o); return; }
    if (o instanceof Map) { o.set(i, v); notifyMut(o); return; }
    if (o instanceof KObj) { const m = o.cls.findMethod('set'); if (m) { this.rawCall(this.bindMethod(m, o), { pos: [i, v], named: {}, trailing: null }, node); return; } }
    throw this.err(`「${typeNameOf(o)}」には [ ] で代入できません`, node);
  }
  index(o, i, node) {
    if (Array.isArray(o)) { const k = N(i); if (k < 0 || k >= o.length) throw this.err(`番号 ${k} は範囲の外です（大きさ ${o.length}）`, node); return o[k]; }
    if (typeof o === 'string') { const k = N(i); if (k < 0 || k >= o.length) throw this.err(`番号 ${k} は範囲の外です（長さ ${o.length}）`, node); return o[k]; }
    if (o instanceof Map) { return o.has(i) ? o.get(i) : null; }
    if (o instanceof KObj) { const m = o.cls.findMethod('get'); if (m) return this.rawCall(this.bindMethod(m, o), { pos: [i], named: {}, trailing: null }, node); }
    throw this.err(`「${typeNameOf(o)}」は [ ] で読めません`, node);
  }

  // ---------- 式 ----------
  eval(e, env) {
    switch (e.type) {
      case 'Num': return e.dbl ? D(e.v) : e.v;
      case 'Str': {
        if (e.parts.length === 1 && typeof e.parts[0] === 'string') return e.parts[0];
        let s = '';
        for (const p of e.parts) s += typeof p === 'string' ? p : kstr(this.eval(p.expr, env));
        return s;
      }
      case 'Bool': return e.v;
      case 'Null': return null;
      case 'Ident': return this.lookupIdent(e, env);
      case 'This': { const t = env.lookup('this'); if (!t) throw this.err('ここでは this は使えません', e); return this.readSlot(t); }
      case 'Super': return SUPER;
      case 'Unary': {
        const v = this.eval(e.e, env);
        if (e.op === '!') return !this.truthy(v, e);
        if (e.op === '-') { if (v instanceof KUnit) return new KUnit(-v.v, v.u); this.needNum(v, e); return mkNum(-N(v), isDbl(v)); }
        return v;
      }
      case 'Binary': return this.binary(e.op, this.eval(e.l, env), this.eval(e.r, env), e);
      case 'Logic': {
        const l = this.truthy(this.eval(e.l, env), e);
        if (e.op === '&&') return l ? this.truthy(this.eval(e.r, env), e) : false;
        return l ? true : this.truthy(this.eval(e.r, env), e);
      }
      case 'Elvis': { const l = this.eval(e.l, env); return (l === null || l === undefined) ? this.eval(e.r, env) : l; }
      case 'Range': {
        const l = this.eval(e.l, env), r = this.eval(e.r, env);
        if (typeof l === 'string' && typeof r === 'string') return new KRange(l.charCodeAt(0), r.charCodeAt(0), 1, !e.excl, true);
        return new KRange(N(l), N(r), 1, !e.excl);
      }
      case 'Infix': return this.infix(e, env);
      case 'In': { const l = this.eval(e.l, env), r = this.eval(e.r, env); const res = this.contains(r, l, e); return e.neg ? !res : res; }
      case 'Is': { const r = this.isType(this.eval(e.l, env), e.tn); return e.neg ? !r : r; }
      case 'If': {
        const c = this.truthy(this.eval(e.cond, env), e);
        if (c) return this.execBlock(e.then, new Env(env));
        if (e.els) return this.execBlock(e.els, new Env(env));
        return UNIT;
      }
      case 'When': return this.evalWhen(e, env);
      case 'Member': {
        const o = this.eval(e.obj, env);
        if (o === null || o === undefined) { if (e.safe) return null; throw this.err(`null の「${e.name}」は読めません（?. を使うか、null でないか確かめてください）`, e); }
        if (e.ref) return this.getMember(o, e.name, e);
        return this.getMember(o, e.name, e);
      }
      case 'Call': return this.evalCall(e, env);
      case 'Index': return this.index(this.eval(e.obj, env), this.eval(e.index, env), e);
      case 'Lambda': return new KFn({ name: 'ラムダ', params: e.params, body: e.body, isExpr: false, closure: env, isLambda: true });
      case 'NotNull': { const v = this.eval(e.e, env); if (v === null || v === undefined) throw this.err('NullPointerException（!! を付けた値が null でした）', e); return v; }
      case 'Inc': return this.evalInc(e, env);
      case 'Try': return this.evalTry(e, env);
      case 'ObjectExpr': return this.makeObject(e.decl, env);
      case 'Block': return this.execBlock(e, new Env(env));
      default: throw this.err(`まだ使えない書き方です（${e.type}）`, e);
    }
  }
  needNum(v, node) { if (!isNum(v)) throw this.err(`数ではない物（${typeNameOf(v)}）で計算しようとしました`, node); }
  lookupIdent(e, env) {
    let slot = env.lookup(e.name);
    if (slot && slot.initializing) slot = this.builtins.lookup(e.name) || slot; // val Typography = Typography(...) のような形
    if (slot) return this.readSlot(slot);
    const th = env.lookup('this');
    if (th) {
      const o = this.readSlot(th);
      const v = this.getMember(o, e.name, e, true);
      if (v !== NOTFOUND) return v;
    }
    throw this.err(`「${e.name}」が見つかりません`, e);
  }
  evalInc(e, env) {
    const t = e.target;
    const step = old => { this.needNum(old, e); return mkNum(N(old) + e.delta, isDbl(old)); };
    let old, nv;
    if (t.type === 'Ident') {
      const slot = env.lookup(t.name);
      if (!slot) throw this.err(`「${t.name}」が見つかりません`, e);
      old = this.readSlot(slot); nv = step(old); this.writeSlot(slot, nv, t.name, e);
    } else if (t.type === 'Member') {
      const o = this.eval(t.obj, env);
      old = this.getMember(o, t.name, e); nv = step(old); this.setMember(o, t.name, nv, e);
    } else if (t.type === 'Index') {
      const o = this.eval(t.obj, env), i = this.eval(t.index, env);
      old = this.index(o, i, e); nv = step(old); this.setIndex(o, i, nv, e);
    } else throw this.err('++ / -- は、変数にしか使えません', e);
    return e.post ? old : nv;
  }
  evalWhen(e, env) {
    const env2 = new Env(env);
    const has = e.subject !== null;
    let subj;
    if (has) { subj = this.eval(e.subject, env); if (e.subjName) env2.define(e.subjName, { v: subj }); }
    for (const br of e.branches) {
      let ok = br.isElse;
      if (!ok) {
        for (const c of br.conds) {
          if (c.kind === 'eq') { const v = this.eval(c.e, env2); ok = has ? keq(subj, v) : v === true; }
          else if (c.kind === 'in' || c.kind === '!in') { const r = this.contains(this.eval(c.e, env2), subj, e); ok = c.kind === 'in' ? r : !r; }
          else { const r = this.isType(subj, c.tn); ok = c.kind === 'is' ? r : !r; }
          if (ok) break;
        }
      }
      if (ok) return this.execBlock(br.body, new Env(env2));
    }
    return UNIT;
  }
  evalTry(e, env) {
    try { return this.execBlock(e.body, new Env(env)); }
    catch (x) {
      let val = null;
      if (x instanceof KThrow) val = x.value;
      else if (x instanceof KError && !/処理が長すぎます/.test(x.message)) val = { __exc: 'RuntimeException', message: x.message };
      else throw x;
      for (const c of e.catches) {
        if (['Exception', 'Throwable', 'RuntimeException', 'Error'].includes(c.tn) || (val && (val.__exc === c.tn || (val instanceof KObj && val.cls.isSub(c.tn))))) {
          const le = new Env(env); le.define(c.name, { v: val });
          return this.execBlock(c.body, le);
        }
      }
      throw x;
    } finally {
      if (e.fin) this.execBlock(e.fin, new Env(env));
    }
  }
  isType(v, tn) {
    switch (tn) {
      case 'Any': return v !== null && v !== undefined;
      case 'String': case 'CharSequence': return typeof v === 'string';
      case 'Char': return typeof v === 'string' && v.length === 1;
      case 'Int': case 'Long': case 'Short': case 'Byte': return typeof v === 'number' && Number.isInteger(v);
      case 'Double': case 'Float': return isDbl(v);
      case 'Number': return isNum(v);
      case 'Boolean': return typeof v === 'boolean';
      case 'List': case 'MutableList': case 'Collection': case 'Iterable': case 'ArrayList': case 'Set': case 'MutableSet': return Array.isArray(v);
      case 'Map': case 'MutableMap': case 'HashMap': return v instanceof Map;
      case 'Pair': return v instanceof KPair;
      case 'Unit': return v === UNIT;
    }
    if (v instanceof KObj) return v.cls.isSub(tn);
    if (v && v.__exc) return v.__exc === tn || tn === 'Exception' || tn === 'Throwable';
    return false;
  }
  contains(coll, x, node) {
    if (coll instanceof KRange) return coll.has(x);
    if (Array.isArray(coll)) return coll.some(y => keq(y, x));
    if (typeof coll === 'string') return coll.includes(kstr(x));
    if (coll instanceof Map) return coll.has(x);
    throw this.err(`「${typeNameOf(coll)}」に in は使えません`, node);
  }
  binary(op, a, b, node) {
    switch (op) {
      case '==': return keq(a, b);
      case '!=': return !keq(a, b);
      case '===': return a === b || (isNum(a) && isNum(b) && N(a) === N(b));
      case '!==': return !(a === b || (isNum(a) && isNum(b) && N(a) === N(b)));
      case '+':
        if (typeof a === 'string') return a + kstr(b);
        if (Array.isArray(a)) return Array.isArray(b) ? [...a, ...b] : [...a, b];
        if (a instanceof Map && b instanceof Map) return new Map([...a, ...b]);
        if (a instanceof Map && b instanceof KPair) { const m = new Map(a); m.set(b.first, b.second); return m; }
        break;
      case '-':
        if (Array.isArray(a)) return Array.isArray(b) ? a.filter(x => !b.some(y => keq(x, y))) : (() => { const r = a.slice(); const i = r.findIndex(x => keq(x, b)); if (i >= 0) r.splice(i, 1); return r; })();
        break;
    }
    if (a instanceof KUnit || b instanceof KUnit) {
      const u = (a instanceof KUnit ? a : b).u;
      const x = a instanceof KUnit ? a.v : N(a), y = b instanceof KUnit ? b.v : N(b);
      switch (op) {
        case '+': return new KUnit(x + y, u); case '-': return new KUnit(x - y, u);
        case '*': return new KUnit(x * y, u); case '/': return (a instanceof KUnit && b instanceof KUnit) ? D(x / y) : new KUnit(x / y, u);
        case '<': return x < y; case '>': return x > y; case '<=': return x <= y; case '>=': return x >= y;
      }
    }
    if (['<', '>', '<=', '>='].includes(op)) {
      let x = a, y = b;
      if (isNum(a) && isNum(b)) { x = N(a); y = N(b); }
      else if (!(typeof a === 'string' && typeof b === 'string')) {
        if (a instanceof KObj && a.cls.findMethod('compareTo')) { x = N(this.rawCall(this.bindMethod(a.cls.findMethod('compareTo'), a), { pos: [b], named: {}, trailing: null }, node)); y = 0; }
        else throw this.err(`「${typeNameOf(a)}」と「${typeNameOf(b)}」は比べられません`, node);
      }
      switch (op) { case '<': return x < y; case '>': return x > y; case '<=': return x <= y; case '>=': return x >= y; }
    }
    if (a instanceof KObj) {
      const nm = { '+': 'plus', '-': 'minus', '*': 'times', '/': 'div', '%': 'rem' }[op];
      const m = nm && a.cls.findMethod(nm);
      if (m) return this.rawCall(this.bindMethod(m, a), { pos: [b], named: {}, trailing: null }, node);
    }
    if (!(isNum(a) && isNum(b))) {
      const nm = { '+': 'plus', '-': 'minus', '*': 'times', '/': 'div', '%': 'rem' }[op];
      const ext = nm && this.ext.get(nm);
      if (ext) return this.callWithThis(ext, a, [b], node);
    }
    if (!isNum(a) || !isNum(b)) throw this.err(`「${typeNameOf(a)}」と「${typeNameOf(b)}」で「${op}」の計算はできません`, node);
    const d = isDbl(a) || isDbl(b), x = N(a), y = N(b);
    switch (op) {
      case '+': return mkNum(x + y, d);
      case '-': return mkNum(x - y, d);
      case '*': return mkNum(x * y, d);
      case '/':
        if (d) return D(x / y);
        if (y === 0) throw this.err('ArithmeticException（0 で割りました）', node);
        return Math.trunc(x / y);
      case '%':
        if (!d && y === 0) throw this.err('ArithmeticException（0 で割りました）', node);
        return mkNum(x % y, d);
    }
    throw this.err(`「${op}」は使えません`, node);
  }
  infix(e, env) {
    const l = this.eval(e.l, env), r = this.eval(e.r, env);
    switch (e.name) {
      case 'to': return new KPair(l, r);
      case 'until': return new KRange(N(l), N(r), 1, false);
      case 'downTo': return new KRange(N(l), N(r), -1, true);
      case 'step': { if (!(l instanceof KRange)) throw this.err('step は範囲（1..10 など）にしか使えません', e); const s = N(r); return new KRange(l.start, l.end, l.step < 0 ? -s : s, l.incl, l.chars); }
      case 'and': return typeof l === 'boolean' ? (l && r) : (N(l) & N(r));
      case 'or': return typeof l === 'boolean' ? (l || r) : (N(l) | N(r));
      case 'xor': return typeof l === 'boolean' ? (l !== r) : (N(l) ^ N(r));
      case 'shl': return N(l) << N(r);
      case 'shr': return N(l) >> N(r);
      case 'ushr': return N(l) >>> N(r);
    }
    return this.callMember(l, e.name, { pos: [r], named: {}, trailing: null }, e);
  }

  // ---------- 呼び出し ----------
  evalArgs(nodes, trailing, env) {
    const a = { pos: [], named: {}, trailing: null };
    for (const arg of nodes) {
      const v = this.eval(arg.value, env);
      if (arg.name) a.named[arg.name] = v;
      else if (arg.spread && Array.isArray(v)) a.pos.push(...v);
      else a.pos.push(v);
    }
    if (trailing) a.trailing = this.eval(trailing, env);
    return a;
  }
  evalCall(e, env) {
    const c = e.callee;
    if (c.type === 'Member') {
      const obj = this.eval(c.obj, env);
      if ((obj === null || obj === undefined) && !c.safe) {
        const nullOk = { isNullOrEmpty: true, isNullOrBlank: true, orEmpty: '', toString: 'null', hashCode: 0 };
        if (c.name in nullOk) return nullOk[c.name];
        if (c.name === 'equals') { const args = this.evalArgs(e.args, e.trailing, env); return args.pos[0] == null; }
        if (this.ext.has(c.name)) { const args = this.evalArgs(e.args, e.trailing, env); return this.callWithThis(this.ext.get(c.name), null, args.pos, e); }
      }
      if (obj === null || obj === undefined) { if (c.safe) return null; throw this.err(`null の「${c.name}()」は呼べません（?. を使うか、null でないか確かめてください）`, e); }
      const args = this.evalArgs(e.args, e.trailing, env);
      return this.callMember(obj, c.name, args, e);
    }
    let callee;
    if (c.type === 'Ident') {
      let slot = env.lookup(c.name);
      if (slot && slot.initializing) slot = this.builtins.lookup(c.name) || slot;
      if (!slot) {
        const th = env.lookup('this');
        if (th) { const args = this.evalArgs(e.args, e.trailing, env); return this.callMember(this.readSlot(th), c.name, args, e); }
        const ext = this.ext.get(c.name);
        if (ext) throw this.err(`「${c.name}」は拡張関数です（「値.${c.name}()」の形で呼んでください）`, e);
        throw this.err(`関数「${c.name}」が見つかりません`, e);
      }
      callee = this.readSlot(slot);
    } else callee = this.eval(c, env);
    const args = this.evalArgs(e.args, e.trailing, env);
    return this.invoke(callee, args, e);
  }
  invoke(f, args, node) {
    const comp = this.comp;
    if (comp) comp.enter(node.id);
    try { return this.rawCall(f, args, node); }
    finally { if (comp) comp.exit(); }
  }
  rawCall(f, args, node) {
    if (f instanceof KFn) return this.callUser(f, args, node);
    if (f instanceof KBuiltin) return f.fn(args, this, node);
    if (f instanceof KClass) return this.construct(f, args, node);
    if (f instanceof NS && f.call) return f.call(args, this, node);
    if (f instanceof KObj) { const m = f.cls.findMethod('invoke'); if (m) return this.callUser(this.bindMethod(m, f), args, node); }
    throw this.err(`「${typeNameOf(f)}」は関数ではないので、呼べません`, node);
  }
  callFn(f, posArgs, node) { return this.rawCall(f, { pos: posArgs, named: {}, trailing: null }, node); }
  callWithThis(f, obj, posArgs, node) {
    if (f instanceof KFn) {
      const g = new KFn(Object.assign({}, f, { thisObj: obj }));
      return this.callUser(g, { pos: posArgs || [], named: {}, trailing: null }, node);
    }
    return this.callFn(f, posArgs || [], node);
  }
  bindParams(ps, args, env, fname, node, isLambda) {
    const bound = new Array(ps.length).fill(MISSING);
    const pos = args.pos.slice();
    for (const k of Object.keys(args.named)) {
      const i = ps.findIndex(p => p.name === k);
      if (i < 0) throw this.err(`「${fname}」に、引数「${k}」はありません`, node);
      bound[i] = args.named[k];
    }
    if (args.trailing !== null && args.trailing !== undefined) {
      const last = ps.length - 1;
      if (last >= 0 && bound[last] === MISSING) bound[last] = args.trailing;
      else pos.push(args.trailing);
    }
    let pi = 0;
    for (let i = 0; i < ps.length; i++) {
      if (bound[i] !== MISSING) continue;
      if (ps[i].vararg) { bound[i] = pos.slice(pi); pi = pos.length; continue; }
      if (pi < pos.length) bound[i] = pos[pi++];
    }
    if (pi < pos.length && !isLambda) throw this.err(`「${fname}」の引数が多すぎます`, node);
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      let v = bound[i];
      if (v === MISSING) {
        if (p.def) v = this.eval(p.def, env);
        else if (isLambda) v = null;
        else throw this.err(`「${fname}」の引数「${p.name}」がありません`, node);
      }
      if (p.destructure) p.destructure.forEach((n, j) => env.define(n, { v: this.component(v, j, node) }));
      else env.define(p.name, { v, mutable: !!p.prop && p.prop === 'var' });
    }
  }
  callUser(f, args, node) {
    const env = new Env(f.closure);
    if (f.thisObj !== undefined) {
      env.define('this', { v: f.thisObj });
      if (f.thisObj instanceof KObj) env.obj = f.thisObj;
    }
    if (f.isLambda && f.params === null) {
      const all = args.pos.slice();
      if (args.trailing) all.push(args.trailing);
      if (all.length >= 1) env.define('it', { v: all[0] });
    } else {
      this.bindParams(f.params, args, env, f.name, node, f.isLambda);
    }
    try {
      if (f.isExpr) return this.eval(f.body, env);
      if (!f.body) return UNIT;
      const r = this.execBlock(f.body, env);
      return f.isLambda ? r : UNIT;
    } catch (x) {
      if (x instanceof ReturnSig) return x.value;
      throw x;
    }
  }

  // ---------- クラス ----------
  defineClass(s, env, defineName = true) {
    const cls = new KClass(s.name, s, this);
    cls.isData = s.isData; cls.isEnum = s.isEnum; cls.isIface = s.isIface;
    if (defineName) env.define(s.name, { v: cls });
    cls.staticEnv = new Env(env);
    cls.staticEnv.define(s.name, { v: cls });
    for (const sp of s.supers) {
      const sl = env.lookup(sp.name);
      const sv = sl ? this.readSlot(sl) : null;
      if (sv instanceof KClass) { cls.superCls = sv; cls.superArgs = sp.args; break; }
    }
    cls.superNames = s.supers.map(x => x.name);
    for (const m of s.members) if (m.type === 'Fun' && m.body) { m.__cls = cls; cls.methods.set(m.name, m); }
    cls.props = s.ctor.filter(p => p.prop).map(p => p.name);
    for (const m of s.members) {
      if (m.type === 'Class') this.defineClass(m, cls.staticEnv);
      else if (m.type === 'ObjectDecl') {
        if (m.isCompanion) {
          for (const cm of m.members) {
            if (cm.type === 'Fun') this.defineFun(cm, cls.staticEnv);
            else if (cm.type === 'VarDecl') cls.staticEnv.define(cm.name, { lazyDecl: cm, lenv: cls.staticEnv, mutable: cm.mutable });
            else this.exec(cm, cls.staticEnv);
          }
        } else cls.staticEnv.define(m.name, { lazyObj: m, lenv: cls.staticEnv });
      }
    }
    if (s.isEnum) {
      cls.entries = (s.enumEntries || []).map((en, i) => {
        const o = this.construct(cls, this.evalArgs(en.args, null, cls.staticEnv), s);
        o.fields.set('name', { v: en.name });
        o.fields.set('ordinal', { v: i });
        o.enumName = en.name;
        cls.staticEnv.define(en.name, { v: o });
        return o;
      });
    }
    return cls;
  }
  makeObject(d, env) {
    const decl = { type: 'Class', name: d.name, ctor: [], supers: d.supers, members: d.members, enumEntries: null, isData: false, isIface: false, isEnum: false, line: d.line };
    const cls = this.defineClass(decl, env, false);
    const o = this.construct(cls, { pos: [], named: {}, trailing: null }, d);
    o.isObject = true;
    cls.staticEnv.define(d.name, { v: o });
    return o;
  }
  construct(cls, args, node) {
    if (cls.isIface) throw this.err(`「${cls.name}」はインターフェースなので、作れません`, node);
    const o = new KObj(cls);
    this.initInstance(cls, o, args, node);
    return o;
  }
  initInstance(cls, o, args, node) {
    const s = cls.decl;
    const cenv = new Env(cls.staticEnv);
    cenv.obj = o;
    cenv.define('this', { v: o });
    this.bindParams(s.ctor, args, cenv, cls.name, node, false);
    if (cls.superCls) {
      const sargs = cls.superArgs ? this.evalArgs(cls.superArgs, null, cenv) : { pos: [], named: {}, trailing: null };
      this.initInstance(cls.superCls, o, sargs, node);
    }
    for (const p of s.ctor) if (p.prop) o.fields.set(p.name, { v: cenv.vars.get(p.name).v, mutable: p.prop === 'var' });
    for (const m of s.members) {
      if (m.type === 'VarDecl' && !m.destructure) o.fields.set(m.name, this.makeSlot(m, cenv));
      else if (m.type === 'Init') this.execBlock(m.body, new Env(cenv));
    }
  }
  objEnv(o, cls) {
    const e = new Env(cls ? cls.staticEnv : this.global);
    if (o instanceof KObj) e.obj = o;
    e.define('this', { v: o });
    return e;
  }
  bindMethod(m, o) {
    if (m instanceof KFn) return new KFn(Object.assign({}, m, { thisObj: o }));
    const fn = this.makeFn(m, this.objEnv(o, m.__cls));
    fn.thisObj = o;
    return fn;
  }
  objToString(o) {
    const m = o.cls.findMethod('toString');
    if (m) return kstr(this.rawCall(this.bindMethod(m, o), { pos: [], named: {}, trailing: null }, null));
    if (o.enumName) return o.enumName;
    if (o.isObject) return o.cls.name;
    if (o.cls.isData) return `${o.cls.name}(` + o.cls.props.map(p => `${p}=${kstr(this.readSlot(o.fields.get(p)))}`).join(', ') + ')';
    return o.cls.name + '@' + (Math.abs(hashStr(o.cls.name)) % 0xffffff).toString(16);
  }

  // ---------- メンバー ----------
  getMember(o, name, node, soft) {
    if (o instanceof KObj) {
      const f = o.fields.get(name);
      if (f) return this.readSlot(f);
      const m = o.cls.findMethod(name);
      if (m) return this.bindMethod(m, o);
      if (name === 'name' && o.enumName) return o.enumName;
    } else if (o instanceof KClass) {
      const s = o.staticEnv.vars.get(name);
      if (s) return this.readSlot(s);
      if (o.isEnum && name === 'entries') return o.entries.slice();
    } else if (o instanceof NS) {
      const v = o.get(name, this);
      if (v !== NOTFOUND) return v;
    } else {
      const v = builtinProp(this, o, name, node);
      if (v !== NOTFOUND) return v;
    }
    const ep = this.extProps.get(name);
    if (ep) return this.callWithThis(ep, o, [], node);
    if (soft) return NOTFOUND;
    throw this.err(`「${typeNameOf(o)}」に「${name}」はありません`, node);
  }
  callMember(o, name, args, node) {
    const comp = this.comp;
    if (comp) comp.enter(node.id);
    try { return this.callMemberRaw(o, name, args, node); }
    finally { if (comp) comp.exit(); }
  }
  callMemberRaw(o, name, args, node) {
    if (o === SUPER) return UNIT; // super.onCreate(...) などは何もしない
    if (o instanceof KObj) {
      const m = o.cls.findMethod(name);
      if (m) return this.rawCall(this.bindMethod(m, o), args, node);
      const f = o.fields.get(name);
      if (f) return this.rawCall(this.readSlot(f), args, node);
      if (o.cls.isData && name === 'copy') {
        const named = {};
        for (const p of o.cls.props) named[p] = this.readSlot(o.fields.get(p));
        Object.assign(named, args.named);
        return this.construct(o.cls, { pos: [], named, trailing: null }, node);
      }
      const cm = /^component(\d+)$/.exec(name);
      if (cm && o.cls.isData) return this.component(o, +cm[1] - 1, node);
    } else if (o instanceof KClass) {
      const s = o.staticEnv.vars.get(name);
      if (s) return this.rawCall(this.readSlot(s), args, node);
      if (o.isEnum && name === 'values') return o.entries.slice();
      if (o.isEnum && name === 'valueOf') { const r = o.entries.find(x => x.enumName === args.pos[0]); if (!r) throw this.err(`「${args.pos[0]}」はありません`, node); return r; }
    } else if (o instanceof NS) {
      const v = o.get(name, this);
      if (v !== NOTFOUND) return this.rawCall(v, args, node);
    } else {
      const r = builtinMember(this, o, name, args, node);
      if (r !== NOTFOUND) return r;
    }
    const ext = this.ext.get(name);
    if (ext) return this.callUser(new KFn(Object.assign({}, ext, { thisObj: o })), args, node);
    const lam = args.trailing || args.pos[0];
    switch (name) {
      case 'let': return this.callFn(lam, [o], node);
      case 'also': this.callFn(lam, [o], node); return o;
      case 'apply': this.callWithThis(lam, o, [], node); return o;
      case 'run': case 'with': return this.callWithThis(lam, o, [], node);
      case 'takeIf': return this.callFn(lam, [o], node) === true ? o : null;
      case 'takeUnless': return this.callFn(lam, [o], node) === true ? null : o;
      case 'toString': return kstr(o);
      case 'equals': return keq(o, args.pos[0]);
      case 'hashCode': return hashStr(kstr(o));
    }
    const pv = this.getMember(o, name, node, true);
    if (pv !== NOTFOUND && pv !== null && (pv instanceof KFn || pv instanceof KBuiltin || pv instanceof KClass)) return this.rawCall(pv, args, node);
    throw this.err(`「${typeNameOf(o)}」に「${name}()」はありません`, node);
  }

  // ---------- 画面の組み立て ----------
  scheduleRender() {
    if (this.pending || !this.root) return;
    this.pending = true;
    this.frame = requestAnimationFrame(() => { this.pending = false; this.render(); });
  }
  // 待っている描き直しを、取り消す
  cancelRender() {
    if (!this.pending) return;
    cancelAnimationFrame(this.frame);
    this.pending = false;
  }
  render() {
    if (!this.root) return;
    const comp = new Comp();
    this.comp = comp;
    this.steps = 0;
    this.resetTheme();
    try {
      this.callFn(this.root, [], null);
    } catch (x) {
      this.comp = null;
      this.ui.showError(x);
      return;
    }
    this.comp = null;
    for (const k of [...this.slots.keys()]) if (!comp.used.has(k)) this.slots.delete(k);
    this.ui.patch(comp.rootChildren);
    const eff = this.effects; this.effects = [];
    for (const f of eff) f();
  }
  runHandler(fn, args) {
    if (!fn) return;
    this.steps = 0;
    try { this.callFn(fn, args || [], null); }
    catch (x) {
      // エラーの時は、描き直さない（画面は、エラーの前のまま残る）
      if (!(x instanceof ReturnSig)) { this.cancelRender(); this.ui.showError(x); return; }
    }
    this.scheduleRender();
  }
}

function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }

// 位置で覚える仕組み（remember のための鍵）
class Comp {
  constructor() {
    this.used = new Set();
    this.stack = [{ key: 'r', counts: new Map() }];
    this.rootChildren = [];
    this.builder = [this.rootChildren];
  }
  enter(id) {
    const top = this.stack[this.stack.length - 1];
    const c = top.counts.get(id) || 0;
    top.counts.set(id, c + 1);
    this.stack.push({ key: top.key + '/' + id + '.' + c, counts: new Map() });
  }
  exit() { this.stack.pop(); }
  key() { return this.stack[this.stack.length - 1].key; }
}

// 中身が変わると画面を描き直すリスト・マップ
function notifyMut(o) { if (o && o.__I) o.__I.scheduleRender(); }

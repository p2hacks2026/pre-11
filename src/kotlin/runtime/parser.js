'use strict';
// ============================================================
//  Kotlin の字句解析と構文解析（Kotlin の一部だけ）
// ============================================================

class KError extends Error {
  constructor(msg, line) { super(msg); this.kline = line; }
}

const HARD_KW = new Set(['fun', 'val', 'var', 'if', 'else', 'when', 'for', 'while', 'do', 'return',
  'break', 'continue', 'in', 'is', 'as', 'true', 'false', 'null', 'class', 'object', 'this', 'super',
  'interface', 'typealias']);
const SOFT_MODS = new Set(['private', 'public', 'internal', 'protected', 'override', 'open', 'abstract',
  'final', 'data', 'suspend', 'inline', 'const', 'lateinit', 'sealed', 'enum', 'companion', 'operator',
  'infix', 'tailrec', 'external', 'annotation', 'inner', 'value', 'vararg', 'noinline', 'crossinline', 'expect', 'actual']);
const KNOWN_INFIX = new Set(['to', 'until', 'downTo', 'step', 'and', 'or', 'xor', 'shl', 'shr', 'ushr']);
const OPS = ['===', '!==', '..<', '?.', '?:', '!!', '->', '..', '==', '!=', '<=', '>=', '&&', '||',
  '+=', '-=', '*=', '/=', '%=', '++', '--', '::'];

function lex(src, baseLine = 1) {
  const toks = [];
  let i = 0, line = baseLine;
  const n = src.length;
  const push = (t, v, extra) => { const tok = { t, v, line }; if (extra) Object.assign(tok, extra); toks.push(tok); return tok; };
  const isIdStart = c => /[A-Za-z_À-￿]/.test(c);
  const isId = c => /[A-Za-z0-9_À-￿]/.test(c);
  const nl = () => { if (toks.length && toks[toks.length - 1].t !== 'nl') push('nl'); };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { nl(); line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '　' || c === '﻿') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      let d = 1; i += 2;
      while (i < n && d > 0) {
        if (src[i] === '/' && src[i + 1] === '*') { d++; i += 2; }
        else if (src[i] === '*' && src[i + 1] === '/') { d--; i += 2; }
        else { if (src[i] === '\n') line++; i++; }
      }
      continue;
    }
    if (c === ';') { nl(); i++; continue; }
    if (/[0-9]/.test(c)) {
      let s = '', dbl = false;
      if (c === '0' && /[xX]/.test(src[i + 1] || '')) {
        i += 2; while (i < n && /[0-9a-fA-F_]/.test(src[i])) { if (src[i] !== '_') s += src[i]; i++; }
        if (/[uUL]/.test(src[i] || '')) i++;
        if (src[i] === 'L') i++;
        push('num', parseInt(s, 16)); continue;
      }
      if (c === '0' && /[bB]/.test(src[i + 1] || '')) {
        i += 2; while (i < n && /[01_]/.test(src[i])) { if (src[i] !== '_') s += src[i]; i++; }
        if (src[i] === 'L') i++;
        push('num', parseInt(s, 2)); continue;
      }
      while (i < n && /[0-9_]/.test(src[i])) { if (src[i] !== '_') s += src[i]; i++; }
      if (src[i] === '.' && /[0-9]/.test(src[i + 1] || '')) {
        dbl = true; s += '.'; i++;
        while (i < n && /[0-9_]/.test(src[i])) { if (src[i] !== '_') s += src[i]; i++; }
      }
      if (/[eE]/.test(src[i] || '') && /[0-9+-]/.test(src[i + 1] || '')) {
        dbl = true; s += 'e'; i++;
        if (/[+-]/.test(src[i])) { s += src[i]; i++; }
        while (i < n && /[0-9]/.test(src[i])) { s += src[i]; i++; }
      }
      if (/[fFdD]/.test(src[i] || '')) { dbl = true; i++; }
      else if (src[i] === 'L') i++;
      push('num', parseFloat(s), { dbl }); continue;
    }
    if (c === '"') {
      const raw = src.startsWith('"""', i);
      const startLine = line;
      i += raw ? 3 : 1;
      const parts = []; let buf = '';
      for (;;) {
        if (i >= n) throw new KError('文字列が閉じていません', startLine);
        if (raw ? src.startsWith('"""', i) : src[i] === '"') {
          if (raw) { while (src[i + 3] === '"') { buf += '"'; i++; } i += 3; } else i++;
          break;
        }
        const ch = src[i];
        if (ch === '\n') {
          if (!raw) throw new KError('文字列が閉じていません', startLine);
          line++; buf += ch; i++; continue;
        }
        if (ch === '\\' && !raw) {
          const e = src[i + 1];
          const map = { n: '\n', t: '\t', r: '\r', '"': '"', "'": "'", '\\': '\\', $: '$', b: '\b' };
          if (e === 'u') { buf += String.fromCharCode(parseInt(src.substr(i + 2, 4), 16)); i += 6; }
          else { buf += (e in map) ? map[e] : e; i += 2; }
          continue;
        }
        if (ch === '$' && src[i + 1] === '{') {
          if (buf) { parts.push(buf); buf = ''; }
          let d = 1, j = i + 2;
          while (j < n && d > 0) { if (src[j] === '{') d++; else if (src[j] === '}') d--; if (d > 0) j++; }
          parts.push({ src: src.slice(i + 2, j), line });
          i = j + 1; continue;
        }
        if (ch === '$' && /[A-Za-z_]/.test(src[i + 1] || '')) {
          if (buf) { parts.push(buf); buf = ''; }
          let j = i + 1; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
          parts.push({ src: src.slice(i + 1, j), line });
          i = j; continue;
        }
        buf += ch; i++;
      }
      if (buf || parts.length === 0) parts.push(buf);
      push('str', parts); continue;
    }
    if (c === "'") {
      let ch = src[i + 1], len = 3;
      if (ch === '\\') {
        const e = src[i + 2];
        const map = { n: '\n', t: '\t', r: '\r', '"': '"', "'": "'", '\\': '\\', $: '$', b: '\b' };
        if (e === 'u') { ch = String.fromCharCode(parseInt(src.substr(i + 3, 4), 16)); len = 8; }
        else { ch = (e in map) ? map[e] : e; len = 4; }
      }
      if (src[i + len - 1] !== "'") throw new KError('文字（\'a\'）が閉じていません', line);
      push('str', [ch], { isChar: true }); i += len; continue;
    }
    if (c === '`') {
      const j = src.indexOf('`', i + 1);
      if (j < 0) throw new KError('` が閉じていません', line);
      push('id', src.slice(i + 1, j)); i = j + 1; continue;
    }
    if (isIdStart(c)) {
      let j = i; while (j < n && isId(src[j])) j++;
      const w = src.slice(i, j); i = j;
      push(HARD_KW.has(w) ? 'kw' : 'id', w); continue;
    }
    const m = OPS.find(o => src.startsWith(o, i));
    if (m) { push('op', m); i += m.length; continue; }
    if ('+-*/%=<>!(){}[],.:?@&|#'.includes(c)) { push('op', c); i++; continue; }
    throw new KError(`読めない文字「${c}」があります`, line);
  }
  push('eof');
  return toks;
}

function tokText(k) {
  if (!k) return '?';
  if (k.t === 'eof') return '(ファイルの終わり)';
  if (k.t === 'nl') return '(改行)';
  if (k.t === 'str') return '文字列';
  return String(k.v);
}

let NODE_ID = 0;

class Parser {
  constructor(toks) {
    this.toks = toks; this.p = 0;
    this.infixNames = new Set(KNOWN_INFIX);
    for (let i = 0; i < toks.length - 2; i++) {
      if (toks[i].t === 'id' && toks[i].v === 'infix') {
        for (let j = i + 1; j < Math.min(toks.length, i + 8); j++) {
          if (toks[j].t === 'kw' && toks[j].v === 'fun') {
            let k = j + 1; let last = null;
            while (k < toks.length && !(toks[k].t === 'op' && toks[k].v === '(')) { if (toks[k].t === 'id') last = toks[k].v; k++; }
            if (last) this.infixNames.add(last);
            break;
          }
        }
      }
    }
  }
  // 文字列の中の ${…} を読む。中置関数は、外と同じ物が使える
  subParser(p) { const sub = new Parser(lex(p.src, p.line)); sub.infixNames = this.infixNames; return sub; }
  peek(k = 0) { return this.toks[Math.min(this.p + k, this.toks.length - 1)]; }
  next() { return this.toks[this.p++]; }
  is(t, v) { const k = this.peek(); return k.t === t && (v === undefined || k.v === v); }
  isOp(v) { return this.is('op', v); }
  isKw(v) { return this.is('kw', v); }
  isId(v) { return this.is('id', v); }
  eat(t, v) { return this.is(t, v) ? this.next() : null; }
  expect(t, v) {
    if (this.is(t, v)) return this.next();
    const k = this.peek();
    throw new KError(`「${v ?? (t === 'id' ? '名前' : t)}」があるはずの所に「${tokText(k)}」があります`, k.line);
  }
  skipNL() { while (this.is('nl')) this.p++; }
  peekPastNL() { let k = this.p; while (this.toks[k].t === 'nl') k++; return this.toks[k]; }
  node(type, props, line) { return Object.assign({ type, id: ++NODE_ID, line }, props); }

  skipBalanced(open, close) {
    this.expect('op', open);
    let d = 1;
    while (d > 0) {
      const t = this.next();
      if (t.t === 'eof') throw new KError(`「${close}」が足りません`, t.line);
      if (t.t === 'op' && t.v === open) d++;
      else if (t.t === 'op' && t.v === close) d--;
    }
  }

  // ---------- 型（読み飛ばす） ----------
  skipAnnotation(inType) {
    this.expect('op', '@');
    this.expect('id');
    while (this.isOp('.') && this.peek(1).t === 'id') { this.next(); this.next(); }
    if (this.isOp(':')) { this.next(); this.expect('id'); }
    if (!inType && this.isOp('(')) this.skipBalanced('(', ')');
  }
  skipType() {
    while (this.isOp('@')) this.skipAnnotation(true);
    while (this.isId('suspend')) this.next();
    if (this.isOp('(')) {
      this.skipBalanced('(', ')');
      if (this.isOp('->')) { this.next(); this.skipType(); return; }
    } else {
      if (this.isOp('*')) { this.next(); return; }
      this.expect('id');
      if (this.isOp('<')) this.skipBalanced('<', '>');
      while (this.isOp('.') && this.peek(1).t === 'id') {
        this.next(); this.next();
        if (this.isOp('<')) this.skipBalanced('<', '>');
      }
      if (this.isOp('.') && this.peek(1).t === 'op' && this.peek(1).v === '(') {
        this.next(); this.skipBalanced('(', ')'); this.expect('op', '->'); this.skipType(); return;
      }
    }
    if (this.isOp('?')) this.next();
  }
  typeName() {
    let name = this.expect('id').v;
    while (this.isOp('.') && this.peek(1).t === 'id') { this.next(); name = this.next().v; }
    if (this.isOp('<')) this.skipBalanced('<', '>');
    if (this.isOp('?')) this.next();
    return name;
  }

  // ---------- 全体と文 ----------
  parseProgram() {
    const decls = [];
    this.skipNL();
    while (!this.is('eof')) {
      if (this.isId('package') || this.isId('import')) {
        while (!this.is('nl') && !this.is('eof')) this.next();
        this.skipNL(); continue;
      }
      if (this.isOp('@') && this.peek(1).t === 'id' && this.peek(1).v === 'file') {
        while (!this.is('nl') && !this.is('eof')) this.next();
        this.skipNL(); continue;
      }
      decls.push(this.parseStatement());
      if (!this.is('nl') && !this.is('eof')) throw new KError(`ここで文が終わるはずです（「${tokText(this.peek())}」）`, this.peek().line);
      this.skipNL();
    }
    return decls;
  }

  isDeclAhead() {
    const k = this.peek(1);
    if (k.t === 'kw' && ['fun', 'val', 'var', 'class', 'object', 'interface'].includes(k.v)) return true;
    if (k.t === 'id' && SOFT_MODS.has(k.v)) return true;
    if (k.t === 'op' && k.v === '@') return true;
    return false;
  }
  parseModsAndAnns() {
    const ann = [], mods = new Set();
    for (;;) {
      if (this.isOp('@')) {
        const save = this.p;
        this.next();
        if (!this.is('id')) { this.p = save; break; }
        const name = this.peek().v;
        this.p = save;
        this.skipAnnotation();
        ann.push(name);
        this.skipNL();
        continue;
      }
      if (this.is('id') && SOFT_MODS.has(this.peek().v) && this.isDeclAhead()) { mods.add(this.next().v); continue; }
      break;
    }
    return { ann, mods };
  }

  parseStatement() {
    const line = this.peek().line;
    // ラベル（loop@ for ...）
    if (this.is('id') && this.peek(1).t === 'op' && this.peek(1).v === '@' && (this.peek(2).t === 'kw')) { this.next(); this.next(); }
    const { ann, mods } = this.parseModsAndAnns();
    if (this.isKw('fun')) return this.parseFun(ann, mods);
    if (this.isKw('val') || this.isKw('var')) return this.parseVarDecl(mods);
    if (this.isKw('class') || this.isKw('interface')) return this.parseClass(mods);
    if (this.isKw('object') && this.peek(1).t !== 'op') return this.parseObject(mods);
    if (this.isKw('object') && mods.has('companion')) return this.parseObject(mods);
    if (this.isKw('typealias')) { while (!this.is('nl') && !this.is('eof')) this.next(); return this.node('Empty', {}, line); }
    if (this.isKw('for')) return this.parseFor();
    if (this.isKw('while')) return this.parseWhile();
    if (this.isKw('do')) return this.parseDoWhile();
    if (this.isKw('return')) {
      this.next();
      if (this.isOp('@')) { this.next(); this.expect('id'); }
      let value = null;
      if (!this.is('nl') && !this.isOp('}') && !this.is('eof') && !this.isOp(')')) value = this.parseExpression();
      return this.node('Return', { value }, line);
    }
    if (this.isKw('break')) { this.next(); if (this.isOp('@')) { this.next(); this.next(); } return this.node('Break', {}, line); }
    if (this.isKw('continue')) { this.next(); if (this.isOp('@')) { this.next(); this.next(); } return this.node('Continue', {}, line); }
    if (this.isId('throw')) { this.next(); return this.node('Throw', { value: this.parseExpression() }, line); }
    const expr = this.parseExpression();
    if (this.is('op') && ['=', '+=', '-=', '*=', '/=', '%='].includes(this.peek().v)) {
      const op = this.next().v; this.skipNL();
      const value = this.parseExpression();
      return this.node('Assign', { target: expr, op, value }, line);
    }
    return this.node('ExprStmt', { expr }, line);
  }

  parseBlock() {
    const line = this.expect('op', '{').line;
    const stmts = [];
    this.skipNL();
    while (!this.isOp('}')) {
      if (this.is('eof')) throw new KError('「}」が足りません（ここで始まったかっこ）', line);
      stmts.push(this.parseStatement());
      if (!this.isOp('}') && !this.is('nl')) throw new KError(`ここで文が終わるはずです（「${tokText(this.peek())}」）`, this.peek().line);
      this.skipNL();
    }
    this.next();
    return this.node('Block', { stmts }, line);
  }
  parseBody() {
    if (this.isOp('{')) return this.parseBlock();
    const pk = this.peekPastNL();
    if (pk.t === 'op' && pk.v === '{') { this.skipNL(); return this.parseBlock(); }
    this.skipNL();
    const s = this.parseStatement();
    return this.node('Block', { stmts: [s] }, s.line);
  }

  parseFun(ann, mods) {
    const line = this.next().line;
    if (this.isOp('<')) this.skipBalanced('<', '>');
    let receiver = null;
    let name = this.expect('id').v;
    if (this.isOp('<')) this.skipBalanced('<', '>');
    if (this.isOp('?') && this.peek(1).t === 'op' && this.peek(1).v === '.') this.next();
    while (this.isOp('.') || this.isOp('?.')) { this.next(); receiver = name; name = this.expect('id').v; }
    const params = this.parseParams();
    if (this.isOp(':')) { this.next(); this.skipType(); }
    if (this.isId('where')) { while (!this.isOp('{') && !this.isOp('=') && !this.is('eof')) this.next(); }
    let body = null, isExpr = false;
    if (this.isOp('=')) { this.next(); this.skipNL(); body = this.parseExpression(); isExpr = true; }
    else if (this.isOp('{')) body = this.parseBlock();
    else { const pk = this.peekPastNL(); if (pk.t === 'op' && pk.v === '{') { this.skipNL(); body = this.parseBlock(); } }
    return this.node('Fun', { name, params, body, isExpr, receiver, ann, mods }, line);
  }
  parseParams() {
    this.expect('op', '(');
    const ps = [];
    this.skipNL();
    while (!this.isOp(')')) {
      let vararg = false;
      for (;;) {
        if (this.isOp('@')) { this.skipAnnotation(); this.skipNL(); continue; }
        if (this.is('id') && SOFT_MODS.has(this.peek().v) && (this.peek(1).t === 'id' || (this.peek(1).t === 'kw' && (this.peek(1).v === 'val' || this.peek(1).v === 'var')))) {
          if (this.next().v === 'vararg') vararg = true; continue;
        }
        break;
      }
      let prop = null;
      if (this.isKw('val') || this.isKw('var')) prop = this.next().v;
      const name = this.expect('id').v;
      let def = null;
      if (this.isOp(':')) { this.next(); this.skipType(); }
      if (this.isOp('=')) { this.next(); this.skipNL(); def = this.parseExpression(); }
      ps.push({ name, def, prop, vararg });
      this.skipNL();
      if (!this.eat('op', ',')) break;
      this.skipNL();
    }
    this.skipNL();
    this.expect('op', ')');
    return ps;
  }
  parseVarDecl(mods) {
    const line = this.peek().line;
    const mutable = this.next().v === 'var';
    if (this.isOp('<')) this.skipBalanced('<', '>');
    let destructure = null, name = null, receiver = null;
    if (this.isOp('(')) {
      this.next(); destructure = [];
      while (!this.isOp(')')) {
        destructure.push(this.expect('id').v);
        if (this.isOp(':')) { this.next(); this.skipType(); }
        this.eat('op', ',');
      }
      this.next();
    } else {
      name = this.expect('id').v;
      if (this.isOp('<')) this.skipBalanced('<', '>');
      while (this.isOp('.')) { this.next(); receiver = name; name = this.expect('id').v; } // 拡張プロパティ
    }
    if (this.isOp(':')) { this.next(); this.skipType(); }
    let init = null, delegate = null, getter = null;
    if (this.isOp('=')) { this.next(); this.skipNL(); init = this.parseExpression(); }
    else if (this.isId('by')) { this.next(); this.skipNL(); delegate = this.parseExpression(); }
    const pk = this.peekPastNL();
    if (pk.t === 'id' && pk.v === 'get') {
      const save = this.p;
      this.skipNL(); this.next();
      if (this.isOp('(') && this.peek(1).t === 'op' && this.peek(1).v === ')') {
        this.next(); this.next();
        if (this.isOp(':')) { this.next(); this.skipType(); }
        if (this.isOp('=')) { this.next(); this.skipNL(); getter = this.parseExpression(); }
        else if (this.isOp('{')) getter = this.parseBlock();
        else this.p = save;
      } else this.p = save;
    }
    return this.node('VarDecl', { name, mutable, init, delegate, getter, mods, destructure, receiver }, line);
  }
  parseClass(mods) {
    const line = this.peek().line;
    const isIface = this.next().v === 'interface';
    const name = this.expect('id').v;
    if (this.isOp('<')) this.skipBalanced('<', '>');
    let ctor = [];
    while (this.is('id') && SOFT_MODS.has(this.peek().v)) this.next();
    if (this.isId('constructor')) this.next();
    if (this.isOp('(')) ctor = this.parseParams();
    const supers = [];
    if (this.isOp(':')) {
      this.next();
      do {
        this.skipNL();
        const sn = this.typeName();
        let sargs = null;
        if (this.isOp('(')) sargs = this.parseArgs();
        if (this.isId('by')) { this.next(); this.parseExpression(); }
        supers.push({ name: sn, args: sargs });
      } while (this.eat('op', ','));
    }
    let members = [], enumEntries = null;
    const pk = this.peekPastNL();
    if (pk.t === 'op' && pk.v === '{') {
      this.skipNL();
      ({ members, enumEntries } = this.parseClassBody(mods.has('enum')));
    }
    return this.node('Class', { name, ctor, supers, members, enumEntries, isData: mods.has('data'), isIface, isEnum: mods.has('enum') }, line);
  }
  parseClassBody(isEnum) {
    this.expect('op', '{');
    this.skipNL();
    let enumEntries = null;
    if (isEnum) {
      enumEntries = [];
      while (this.is('id')) {
        const nm = this.next().v;
        let args = [];
        if (this.isOp('(')) args = this.parseArgs();
        if (this.isOp('{')) this.skipBalanced('{', '}');
        enumEntries.push({ name: nm, args });
        this.skipNL();
        if (!this.eat('op', ',')) break;
        this.skipNL();
      }
      this.skipNL();
    }
    const members = [];
    while (!this.isOp('}')) {
      if (this.is('eof')) throw new KError('クラスの「}」が足りません', this.peek().line);
      if (this.isId('init') && (this.peek(1).t === 'op' && this.peek(1).v === '{')) {
        const line = this.next().line;
        members.push(this.node('Init', { body: this.parseBlock() }, line));
      } else {
        members.push(this.parseStatement());
      }
      this.skipNL();
    }
    this.next();
    return { members, enumEntries };
  }
  parseObject(mods) {
    const line = this.next().line;
    let name = null;
    if (this.is('id')) name = this.next().v;
    const supers = [];
    if (this.isOp(':')) {
      this.next();
      do {
        this.skipNL();
        const sn = this.typeName();
        let sargs = null;
        if (this.isOp('(')) sargs = this.parseArgs();
        supers.push({ name: sn, args: sargs });
      } while (this.eat('op', ','));
    }
    let members = [];
    const pk = this.peekPastNL();
    if (pk.t === 'op' && pk.v === '{') { this.skipNL(); members = this.parseClassBody(false).members; }
    return this.node('ObjectDecl', { name: name || 'Companion', supers, members, isCompanion: mods.has('companion') }, line);
  }
  parseFor() {
    const line = this.next().line;
    this.expect('op', '(');
    let names;
    if (this.isOp('(')) {
      this.next(); names = [];
      while (!this.isOp(')')) {
        names.push(this.expect('id').v);
        if (this.isOp(':')) { this.next(); this.skipType(); }
        this.eat('op', ',');
      }
      this.next();
    } else {
      names = [this.expect('id').v];
      if (this.isOp(':')) { this.next(); this.skipType(); }
    }
    this.expect('kw', 'in');
    const iter = this.parseExpression();
    this.expect('op', ')');
    const body = this.parseBody();
    return this.node('For', { names, iter, body }, line);
  }
  parseWhile() {
    const line = this.next().line;
    this.expect('op', '('); this.skipNL();
    const cond = this.parseExpression(); this.skipNL();
    this.expect('op', ')');
    const body = this.parseBody();
    return this.node('While', { cond, body }, line);
  }
  parseDoWhile() {
    const line = this.next().line;
    const body = this.parseBlock();
    this.skipNL();
    this.expect('kw', 'while');
    this.expect('op', '(');
    const cond = this.parseExpression();
    this.expect('op', ')');
    return this.node('DoWhile', { cond, body }, line);
  }

  // ---------- 式 ----------
  parseExpression() { return this.parseDisjunction(); }
  parseExpressionOnly() {
    this.skipNL();
    const e = this.parseExpression();
    this.skipNL();
    if (!this.is('eof')) throw new KError(`文字列の中の \${...} が読めません（「${tokText(this.peek())}」）`, this.peek().line);
    return e;
  }
  parseDisjunction() {
    let l = this.parseConjunction();
    for (;;) {
      const pk = this.peekPastNL();
      if (!(pk.t === 'op' && pk.v === '||')) break;
      this.skipNL(); const line = this.next().line; this.skipNL();
      l = this.node('Logic', { op: '||', l, r: this.parseConjunction() }, line);
    }
    return l;
  }
  parseConjunction() {
    let l = this.parseEquality();
    for (;;) {
      const pk = this.peekPastNL();
      if (!(pk.t === 'op' && pk.v === '&&')) break;
      this.skipNL(); const line = this.next().line; this.skipNL();
      l = this.node('Logic', { op: '&&', l, r: this.parseEquality() }, line);
    }
    return l;
  }
  parseEquality() {
    let l = this.parseComparison();
    while (this.is('op') && ['==', '!=', '===', '!=='].includes(this.peek().v)) {
      const t = this.next(); this.skipNL();
      l = this.node('Binary', { op: t.v, l, r: this.parseComparison() }, t.line);
    }
    return l;
  }
  parseComparison() {
    let l = this.parseNamedCheck();
    while (this.is('op') && ['<', '>', '<=', '>='].includes(this.peek().v)) {
      const t = this.next(); this.skipNL();
      l = this.node('Binary', { op: t.v, l, r: this.parseNamedCheck() }, t.line);
    }
    return l;
  }
  parseNamedCheck() {
    let l = this.parseElvis();
    for (;;) {
      const line = this.peek().line;
      if (this.isKw('in')) { this.next(); this.skipNL(); l = this.node('In', { l, r: this.parseElvis(), neg: false }, line); continue; }
      if (this.isOp('!') && this.peek(1).t === 'kw' && this.peek(1).v === 'in') { this.next(); this.next(); this.skipNL(); l = this.node('In', { l, r: this.parseElvis(), neg: true }, line); continue; }
      if (this.isKw('is')) { this.next(); l = this.node('Is', { l, tn: this.typeName(), neg: false }, line); continue; }
      if (this.isOp('!') && this.peek(1).t === 'kw' && this.peek(1).v === 'is') { this.next(); this.next(); l = this.node('Is', { l, tn: this.typeName(), neg: true }, line); continue; }
      break;
    }
    return l;
  }
  parseElvis() {
    let l = this.parseInfix();
    for (;;) {
      const pk = this.peekPastNL();
      if (!(pk.t === 'op' && pk.v === '?:')) break;
      this.skipNL(); const line = this.next().line; this.skipNL();
      l = this.node('Elvis', { l, r: this.parseInfix() }, line);
    }
    return l;
  }
  parseInfix() {
    let l = this.parseRange();
    while (this.is('id') && this.infixNames.has(this.peek().v)) {
      const t = this.next(); this.skipNL();
      l = this.node('Infix', { name: t.v, l, r: this.parseRange() }, t.line);
    }
    return l;
  }
  parseRange() {
    let l = this.parseAdditive();
    while (this.isOp('..') || this.isOp('..<')) {
      const t = this.next(); this.skipNL();
      l = this.node('Range', { l, r: this.parseAdditive(), excl: t.v === '..<' }, t.line);
    }
    return l;
  }
  parseAdditive() {
    let l = this.parseMultiplicative();
    while (this.isOp('+') || this.isOp('-')) {
      const t = this.next(); this.skipNL();
      l = this.node('Binary', { op: t.v, l, r: this.parseMultiplicative() }, t.line);
    }
    return l;
  }
  parseMultiplicative() {
    let l = this.parseAs();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const t = this.next(); this.skipNL();
      l = this.node('Binary', { op: t.v, l, r: this.parseAs() }, t.line);
    }
    return l;
  }
  parseAs() {
    let l = this.parsePrefix();
    while (this.isKw('as')) {
      this.next();
      if (this.isOp('?')) this.next();
      this.skipType();
    }
    return l;
  }
  parsePrefix() {
    const t = this.peek();
    if (t.t === 'op') {
      if (t.v === '-' || t.v === '+' || t.v === '!') { this.next(); return this.node('Unary', { op: t.v, e: this.parsePrefix() }, t.line); }
      if (t.v === '++' || t.v === '--') { this.next(); return this.node('Inc', { target: this.parsePrefix(), delta: t.v === '++' ? 1 : -1, post: false }, t.line); }
      if (t.v === '@') { this.skipAnnotation(); this.skipNL(); return this.parsePrefix(); }
    }
    if (t.t === 'id' && this.peek(1).t === 'op' && this.peek(1).v === '@' && this.peek(2).t === 'op' && this.peek(2).v === '{') {
      this.next(); this.next(); // ラベル付きラムダ
    }
    return this.parsePostfix();
  }
  looksLikeTypeArgs() {
    let k = this.p, d = 0;
    for (;;) {
      const t = this.toks[k];
      if (!t || t.t === 'eof' || t.t === 'nl') return false;
      if (t.t === 'op' && t.v === '<') d++;
      else if (t.t === 'op' && t.v === '>') { d--; if (d === 0) break; }
      else if (t.t === 'id') { /* ok */ }
      else if (t.t === 'op' && [',', '.', '?', '*', '(', ')', '->'].includes(t.v)) { /* ok */ }
      else return false;
      k++;
    }
    const after = this.toks[k + 1];
    return after && after.t === 'op' && (after.v === '(' || after.v === '{' || after.v === '::');
  }
  parsePostfix() {
    let e = this.parsePrimary();
    for (;;) {
      const pk = this.peekPastNL();
      if (pk.t === 'op' && (pk.v === '.' || pk.v === '?.')) {
        this.skipNL();
        const safe = this.next().v === '?.';
        this.skipNL();
        const nt = this.next();
        if (nt.t !== 'id' && nt.t !== 'kw') throw new KError(`「.」の後に名前がありません`, nt.line);
        e = this.node('Member', { obj: e, name: nt.v, safe }, nt.line);
        continue;
      }
      if (this.isOp('(')) {
        const line = this.peek().line;
        const args = this.parseArgs();
        let trailing = null;
        if (this.isOp('{')) trailing = this.parseLambda();
        e = this.node('Call', { callee: e, args, trailing }, line);
        continue;
      }
      if (this.isOp('{') && (e.type === 'Ident' || e.type === 'Member')) {
        const line = this.peek().line;
        e = this.node('Call', { callee: e, args: [], trailing: this.parseLambda() }, line);
        continue;
      }
      if (this.isOp('[')) {
        const line = this.next().line; this.skipNL();
        const index = this.parseExpression(); this.skipNL();
        this.expect('op', ']');
        e = this.node('Index', { obj: e, index }, line);
        continue;
      }
      if (this.isOp('!!')) { const line = this.next().line; e = this.node('NotNull', { e }, line); continue; }
      if (this.isOp('++') || this.isOp('--')) { const t = this.next(); e = this.node('Inc', { target: e, delta: t.v === '++' ? 1 : -1, post: true }, t.line); continue; }
      if (this.isOp('<') && (e.type === 'Ident' || e.type === 'Member') && this.looksLikeTypeArgs()) { this.skipBalanced('<', '>'); continue; }
      if (this.isOp('::')) { const line = this.next().line; const nt = this.next(); e = this.node('Member', { obj: e, name: nt.v, safe: false, ref: true }, line); continue; }
      break;
    }
    return e;
  }
  parseArgs() {
    this.expect('op', '(');
    const args = [];
    this.skipNL();
    while (!this.isOp(')')) {
      let name = null;
      if (this.is('id') && this.peek(1).t === 'op' && this.peek(1).v === '=') { name = this.next().v; this.next(); this.skipNL(); }
      let spread = false;
      if (this.isOp('*')) { this.next(); spread = true; }
      const value = this.parseExpression();
      args.push({ name, value, spread });
      this.skipNL();
      if (!this.eat('op', ',')) break;
      this.skipNL();
    }
    this.skipNL();
    this.expect('op', ')');
    return args;
  }
  tryLambdaParams() {
    const ps = [];
    if (this.isOp('->')) { this.next(); return ps; }
    for (;;) {
      if (this.isOp('(')) {
        this.next();
        const names = [];
        while (!this.isOp(')')) {
          const t = this.next();
          if (t.t !== 'id') return null;
          names.push(t.v);
          if (this.isOp(':')) { this.next(); try { this.skipType(); } catch (e) { return null; } }
          this.eat('op', ',');
        }
        this.next();
        ps.push({ name: null, destructure: names });
      } else if (this.is('id')) {
        const name = this.next().v;
        if (this.isOp(':')) { this.next(); try { this.skipType(); } catch (e) { return null; } }
        ps.push({ name });
      } else return null;
      if (this.isOp(',')) { this.next(); this.skipNL(); continue; }
      if (this.isOp('->')) { this.next(); return ps; }
      return null;
    }
  }
  parseLambda() {
    const line = this.expect('op', '{').line;
    this.skipNL();
    let params = null;
    const save = this.p;
    const ps = this.tryLambdaParams();
    if (ps) params = ps; else this.p = save;
    const stmts = [];
    this.skipNL();
    while (!this.isOp('}')) {
      if (this.is('eof')) throw new KError('ラムダ（{ }）の「}」が足りません', line);
      stmts.push(this.parseStatement());
      if (!this.isOp('}') && !this.is('nl')) throw new KError(`ここで文が終わるはずです（「${tokText(this.peek())}」）`, this.peek().line);
      this.skipNL();
    }
    this.next();
    return this.node('Lambda', { params, body: this.node('Block', { stmts }, line) }, line);
  }
  parsePrimary() {
    const t = this.peek();
    const line = t.line;
    if (t.t === 'num') { this.next(); return this.node('Num', { v: t.v, dbl: !!t.dbl }, line); }
    if (t.t === 'str') {
      this.next();
      const parts = t.v.map(p => typeof p === 'string' ? p : { expr: this.subParser(p).parseExpressionOnly() });
      return this.node('Str', { parts }, line);
    }
    if (t.t === 'kw') {
      switch (t.v) {
        case 'true': case 'false': this.next(); return this.node('Bool', { v: t.v === 'true' }, line);
        case 'null': this.next(); return this.node('Null', {}, line);
        case 'if': return this.parseIf();
        case 'when': return this.parseWhen();
        case 'this': this.next(); if (this.isOp('@')) { this.next(); this.expect('id'); } return this.node('This', {}, line);
        case 'super': this.next(); if (this.isOp('<')) this.skipBalanced('<', '>'); return this.node('Super', {}, line);
        case 'object': {
          // 名前の無い object 式（object : Foo { ... }）
          const o = this.parseObject(new Set());
          return this.node('ObjectExpr', { decl: o }, line);
        }
      }
    }
    if (t.t === 'id') {
      if (t.v === 'try' && this.peek(1).t === 'op' && (this.peek(1).v === '{' )) return this.parseTry();
      if (t.v === 'try' && this.peek(1).t === 'nl') return this.parseTry();
      this.next();
      return this.node('Ident', { name: t.v }, line);
    }
    if (this.isOp('(')) {
      this.next(); this.skipNL();
      const e = this.parseExpression();
      this.skipNL();
      this.expect('op', ')');
      return e;
    }
    if (this.isOp('{')) return this.parseLambda();
    if (this.isOp('::')) { this.next(); const nt = this.expect('id'); return this.node('Ident', { name: nt.v }, line); }
    throw new KError(`ここに「${tokText(t)}」は置けません`, line);
  }
  parseBranch() {
    if (this.isOp('{')) return this.parseBlock();
    const pk = this.peekPastNL();
    if (pk.t === 'op' && pk.v === '{') { this.skipNL(); return this.parseBlock(); }
    this.skipNL();
    const s = this.parseStatement();
    return this.node('Block', { stmts: [s] }, s.line);
  }
  parseIf() {
    const line = this.next().line;
    this.expect('op', '('); this.skipNL();
    const cond = this.parseExpression(); this.skipNL();
    this.expect('op', ')');
    const then = this.parseBranch();
    let els = null;
    const pk = this.peekPastNL();
    if (pk.t === 'kw' && pk.v === 'else') { this.skipNL(); this.next(); els = this.parseBranch(); }
    return this.node('If', { cond, then, els }, line);
  }
  parseWhen() {
    const line = this.next().line;
    let subject = null, subjName = null;
    if (this.isOp('(')) {
      this.next(); this.skipNL();
      if (this.isKw('val')) {
        this.next(); subjName = this.expect('id').v;
        if (this.isOp(':')) { this.next(); this.skipType(); }
        this.expect('op', '=');
      }
      subject = this.parseExpression(); this.skipNL();
      this.expect('op', ')');
    }
    this.skipNL();
    this.expect('op', '{');
    const branches = [];
    this.skipNL();
    while (!this.isOp('}')) {
      if (this.is('eof')) throw new KError('when の「}」が足りません', line);
      const conds = []; let isElse = false;
      if (this.isKw('else')) { this.next(); isElse = true; }
      else {
        do {
          this.skipNL();
          if (this.isKw('in')) { this.next(); conds.push({ kind: 'in', e: this.parseExpression() }); }
          else if (this.isOp('!') && this.peek(1).t === 'kw' && this.peek(1).v === 'in') { this.next(); this.next(); conds.push({ kind: '!in', e: this.parseExpression() }); }
          else if (this.isKw('is')) { this.next(); conds.push({ kind: 'is', tn: this.typeName() }); }
          else if (this.isOp('!') && this.peek(1).t === 'kw' && this.peek(1).v === 'is') { this.next(); this.next(); conds.push({ kind: '!is', tn: this.typeName() }); }
          else conds.push({ kind: 'eq', e: this.parseExpression() });
          this.skipNL();
        } while (this.eat('op', ','));
      }
      this.skipNL();
      this.expect('op', '->');
      this.skipNL();
      const body = this.isOp('{') ? this.parseBlock() : (() => { const s = this.parseStatement(); return this.node('Block', { stmts: [s] }, s.line); })();
      branches.push({ conds, isElse, body });
      this.skipNL();
    }
    this.next();
    return this.node('When', { subject, subjName, branches }, line);
  }
  parseTry() {
    const line = this.next().line;
    this.skipNL();
    const body = this.parseBlock();
    const catches = [];
    let fin = null;
    for (;;) {
      const pk = this.peekPastNL();
      if (pk.t === 'id' && pk.v === 'catch') {
        this.skipNL(); this.next();
        this.expect('op', '(');
        const name = this.expect('id').v;
        let tn = 'Exception';
        if (this.isOp(':')) { this.next(); tn = this.typeName(); }
        this.expect('op', ')');
        this.skipNL();
        catches.push({ name, tn, body: this.parseBlock() });
        continue;
      }
      if (pk.t === 'id' && pk.v === 'finally') { this.skipNL(); this.next(); this.skipNL(); fin = this.parseBlock(); }
      break;
    }
    return this.node('Try', { body, catches, fin }, line);
  }
}

function parseKotlin(src) {
  return new Parser(lex(src)).parseProgram();
}

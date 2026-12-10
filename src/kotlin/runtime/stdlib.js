'use strict';
// ============================================================
//  Kotlin の標準の関数（一部）: println、リスト、文字列、マップなど
// ============================================================

function B(name, fn) { return new KBuiltin(name, fn); }
function lamOf(a) { return a.trailing || a.pos[a.pos.length - 1]; }
/** chunked などの大きさ。0 以下だと、終わらない */
function positive(I, n, node) { if (!(n >= 1)) throw I.err('大きさは 1 以上にしてください', node); return n; }
/** 作る文字の長さ（count × unit）が大きすぎないか。count を返す */
function fits(I, count, unit, node) { if (count * unit > MAX_ITEMS) throw I.err('大きすぎる文字を作ろうとしました', node); return count; }
function reactiveArray(I, items) { const a = items.slice(); Object.defineProperty(a, '__I', { value: I, enumerable: false }); return a; }
function reactiveMap(I, entries) { const m = new Map(entries); Object.defineProperty(m, '__I', { value: I, enumerable: false }); return m; }
function cmp(a, b) {
  if (isNum(a) && isNum(b)) return N(a) - N(b);
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0);
  return 0;
}
function sumOf(arr) { let d = false, s = 0; for (const x of arr) { if (isDbl(x)) d = true; s += N(x); } return mkNum(s, d); }

const listOps = {
  addAll(I, arr, items) { if (arr instanceof Map) { for (const p of items) arr.set(p.first, p.second); } else arr.push(...items); notifyMut(arr); },
  removeVal(I, arr, v) { if (arr instanceof Map) { arr.delete(v); } else { const i = arr.findIndex(x => keq(x, v)); if (i >= 0) arr.splice(i, 1); } notifyMut(arr); },
};

function arrayMember(I, arr, name, a, node) {
  const c = (f, ...xs) => I.callFn(f, xs, node);
  const L = () => lamOf(a);
  const p0 = a.pos[0];
  switch (name) {
    case 'get': return I.index(arr, p0, node);
    case 'getOrNull': { const k = N(p0); return k >= 0 && k < arr.length ? arr[k] : null; }
    case 'getOrElse': { const k = N(p0); return k >= 0 && k < arr.length ? arr[k] : c(L(), p0); }
    case 'elementAt': return I.index(arr, p0, node);
    case 'set': I.setIndex(arr, p0, a.pos[1], node); return UNIT;
    case 'add': if (a.pos.length === 2) arr.splice(N(p0), 0, a.pos[1]); else arr.push(p0); notifyMut(arr); return true;
    case 'addAll': listOps.addAll(I, arr, Array.isArray(p0) ? p0 : [...I.iterable(p0, node)]); return true;
    case 'remove': { const i = arr.findIndex(x => keq(x, p0)); if (i >= 0) { arr.splice(i, 1); notifyMut(arr); return true; } return false; }
    case 'removeAt': { const k = N(p0); if (k < 0 || k >= arr.length) throw I.err(`番号 ${k} は範囲の外です（大きさ ${arr.length}）`, node); const v = arr.splice(k, 1)[0]; notifyMut(arr); return v; }
    case 'removeLast': { if (!arr.length) throw I.err('空のリストからは取り出せません', node); const v = arr.pop(); notifyMut(arr); return v; }
    case 'removeFirst': { if (!arr.length) throw I.err('空のリストからは取り出せません', node); const v = arr.shift(); notifyMut(arr); return v; }
    case 'removeAll': case 'removeIf': { const f = L(); const before = arr.length; for (let i = arr.length - 1; i >= 0; i--) if (Array.isArray(f) ? f.some(y => keq(y, arr[i])) : c(f, arr[i]) === true) arr.splice(i, 1); notifyMut(arr); return arr.length !== before; }
    case 'retainAll': { const f = L(); for (let i = arr.length - 1; i >= 0; i--) if (c(f, arr[i]) !== true) arr.splice(i, 1); notifyMut(arr); return true; }
    case 'clear': arr.length = 0; notifyMut(arr); return UNIT;
    case 'contains': return arr.some(x => keq(x, p0));
    case 'containsAll': return p0.every(y => arr.some(x => keq(x, y)));
    case 'indexOf': return arr.findIndex(x => keq(x, p0));
    case 'lastIndexOf': { for (let i = arr.length - 1; i >= 0; i--) if (keq(arr[i], p0)) return i; return -1; }
    case 'indexOfFirst': return arr.findIndex(x => c(L(), x) === true);
    case 'indexOfLast': { for (let i = arr.length - 1; i >= 0; i--) if (c(L(), arr[i]) === true) return i; return -1; }
    case 'isEmpty': return arr.length === 0;
    case 'isNotEmpty': return arr.length > 0;
    case 'isNullOrEmpty': return arr.length === 0;
    case 'first': { if (a.trailing || a.pos.length) { const r = arr.find(x => c(L(), x) === true); if (r === undefined) throw I.err('条件に合う物がありません', node); return r; } if (!arr.length) throw I.err('空のリストです（first）', node); return arr[0]; }
    case 'last': { if (a.trailing || a.pos.length) { const r = [...arr].reverse().find(x => c(L(), x) === true); if (r === undefined) throw I.err('条件に合う物がありません', node); return r; } if (!arr.length) throw I.err('空のリストです（last）', node); return arr[arr.length - 1]; }
    case 'firstOrNull': { if (a.trailing || a.pos.length) { const r = arr.find(x => c(L(), x) === true); return r === undefined ? null : r; } return arr.length ? arr[0] : null; }
    case 'lastOrNull': { if (a.trailing || a.pos.length) { const r = [...arr].reverse().find(x => c(L(), x) === true); return r === undefined ? null : r; } return arr.length ? arr[arr.length - 1] : null; }
    case 'find': { const r = arr.find(x => c(L(), x) === true); return r === undefined ? null : r; }
    case 'findLast': { const r = [...arr].reverse().find(x => c(L(), x) === true); return r === undefined ? null : r; }
    case 'single': if (arr.length !== 1) throw I.err('ちょうど1つではありません', node); return arr[0];
    case 'forEach': for (const x of arr.slice()) c(L(), x); return UNIT;
    case 'forEachIndexed': arr.slice().forEach((x, i) => c(L(), i, x)); return UNIT;
    case 'onEach': for (const x of arr.slice()) c(L(), x); return arr;
    case 'map': return arr.map(x => c(L(), x));
    case 'mapIndexed': return arr.map((x, i) => c(L(), i, x));
    case 'mapNotNull': return arr.map(x => c(L(), x)).filter(x => x !== null && x !== undefined);
    case 'flatMap': return arr.flatMap(x => { const r = c(L(), x); return Array.isArray(r) ? r : [...I.iterable(r, node)]; });
    case 'flatten': return arr.flat();
    case 'filter': return arr.filter(x => c(L(), x) === true);
    case 'filterIndexed': return arr.filter((x, i) => c(L(), i, x) === true);
    case 'filterNot': return arr.filter(x => c(L(), x) !== true);
    case 'filterNotNull': return arr.filter(x => x !== null && x !== undefined);
    case 'filterIsInstance': return arr;
    case 'partition': { const y = [], n = []; for (const x of arr) (c(L(), x) === true ? y : n).push(x); return new KPair(y, n); }
    case 'any': return a.trailing || a.pos.length ? arr.some(x => c(L(), x) === true) : arr.length > 0;
    case 'all': return arr.every(x => c(L(), x) === true);
    case 'none': return a.trailing || a.pos.length ? !arr.some(x => c(L(), x) === true) : arr.length === 0;
    case 'count': return a.trailing || a.pos.length ? arr.filter(x => c(L(), x) === true).length : arr.length;
    case 'sum': return sumOf(arr);
    case 'sumOf': return sumOf(arr.map(x => c(L(), x)));
    case 'average': return D(arr.length ? arr.reduce((s, x) => s + N(x), 0) / arr.length : NaN);
    case 'max': case 'maxOrNull': { if (!arr.length) { if (name === 'max') throw I.err('空のリストです（max）', node); return null; } return arr.reduce((m, x) => cmp(x, m) > 0 ? x : m); }
    case 'min': case 'minOrNull': { if (!arr.length) { if (name === 'min') throw I.err('空のリストです（min）', node); return null; } return arr.reduce((m, x) => cmp(x, m) < 0 ? x : m); }
    case 'maxBy': case 'maxByOrNull': { if (!arr.length) return null; return arr.reduce((m, x) => cmp(c(L(), x), c(L(), m)) > 0 ? x : m); }
    case 'minBy': case 'minByOrNull': { if (!arr.length) return null; return arr.reduce((m, x) => cmp(c(L(), x), c(L(), m)) < 0 ? x : m); }
    case 'maxOf': return arr.map(x => c(L(), x)).reduce((m, x) => cmp(x, m) > 0 ? x : m);
    case 'minOf': return arr.map(x => c(L(), x)).reduce((m, x) => cmp(x, m) < 0 ? x : m);
    case 'sorted': return arr.slice().sort(cmp);
    case 'sortedDescending': return arr.slice().sort((x, y) => cmp(y, x));
    case 'sortedBy': return arr.slice().sort((x, y) => cmp(c(L(), x), c(L(), y)));
    case 'sortedByDescending': return arr.slice().sort((x, y) => cmp(c(L(), y), c(L(), x)));
    case 'sortedWith': return arr.slice().sort((x, y) => N(c(L(), x, y)));
    case 'sort': arr.sort(cmp); notifyMut(arr); return UNIT;
    case 'sortBy': arr.sort((x, y) => cmp(c(L(), x), c(L(), y))); notifyMut(arr); return UNIT;
    case 'sortByDescending': arr.sort((x, y) => cmp(c(L(), y), c(L(), x))); notifyMut(arr); return UNIT;
    case 'reverse': arr.reverse(); notifyMut(arr); return UNIT;
    case 'shuffle': for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } notifyMut(arr); return UNIT;
    case 'reversed': case 'asReversed': return arr.slice().reverse();
    case 'shuffled': { const r = arr.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
    case 'random': if (!arr.length) throw I.err('空のリストです（random）', node); return arr[Math.floor(Math.random() * arr.length)];
    case 'take': return arr.slice(0, N(p0));
    case 'takeLast': return N(p0) === 0 ? [] : arr.slice(-N(p0));
    case 'drop': return arr.slice(N(p0));
    case 'dropLast': return arr.slice(0, Math.max(0, arr.length - N(p0)));
    case 'takeWhile': { const r = []; for (const x of arr) { if (c(L(), x) !== true) break; r.push(x); } return r; }
    case 'dropWhile': { let i = 0; while (i < arr.length && c(L(), arr[i]) === true) i++; return arr.slice(i); }
    case 'subList': return arr.slice(N(p0), N(a.pos[1]));
    case 'slice': return [...I.iterable(p0, node)].map(i => arr[i]);
    case 'chunked': { const n = positive(I, N(p0), node), r = []; for (let i = 0; i < arr.length; i += n) r.push(arr.slice(i, i + n)); return r; }
    case 'windowed': { const n = positive(I, N(p0), node), r = []; for (let i = 0; i + n <= arr.length; i++) r.push(arr.slice(i, i + n)); return r; }
    case 'zip': return arr.slice(0, Math.min(arr.length, p0.length)).map((x, i) => a.trailing ? c(a.trailing, x, p0[i]) : new KPair(x, p0[i]));
    case 'withIndex': return arr.map((x, i) => new KIndexed(i, x));
    case 'distinct': { const r = []; for (const x of arr) if (!r.some(y => keq(x, y))) r.push(x); return r; }
    case 'distinctBy': { const r = [], ks = []; for (const x of arr) { const k = c(L(), x); if (!ks.some(y => keq(k, y))) { ks.push(k); r.push(x); } } return r; }
    case 'groupBy': { const m = new Map(); for (const x of arr) { const k = c(L(), x); const kk = [...m.keys()].find(y => keq(y, k)); if (kk === undefined) m.set(k, [x]); else m.get(kk).push(x); } return m; }
    case 'associate': return new Map(arr.map(x => { const p = c(L(), x); return [p.first, p.second]; }));
    case 'associateBy': return new Map(arr.map(x => [c(L(), x), x]));
    case 'associateWith': return new Map(arr.map(x => [x, c(L(), x)]));
    case 'fold': { let acc = p0; for (const x of arr) acc = c(a.trailing || a.pos[1], acc, x); return acc; }
    case 'reduce': { if (!arr.length) throw I.err('空のリストは reduce できません', node); let acc = arr[0]; for (let i = 1; i < arr.length; i++) acc = c(L(), acc, arr[i]); return acc; }
    case 'joinToString': {
      const sep = a.named.separator !== undefined ? a.named.separator : (typeof p0 === 'string' ? p0 : ', ');
      const pre = a.named.prefix || '', post = a.named.postfix || '';
      const tf = a.trailing || a.named.transform;
      return pre + arr.map(x => kstr(tf ? c(tf, x) : x)).join(sep) + post;
    }
    case 'toList': case 'toTypedArray': case 'toIntArray': case 'asList': case 'asSequence': case 'toCollection': return arr.slice();
    case 'toMutableList': case 'toMutableSet': return arr.slice();
    case 'toSet': case 'toHashSet': { const r = []; for (const x of arr) if (!r.some(y => keq(x, y))) r.push(x); return r; }
    case 'toMap': return new Map(arr.map(p => [p.first, p.second]));
    case 'plus': return I.binary('+', arr, p0, node);
    case 'minus': return I.binary('-', arr, p0, node);
    case 'intersect': return arr.filter(x => p0.some(y => keq(x, y)));
    case 'union': { const r = arr.slice(); for (const y of p0) if (!r.some(x => keq(x, y))) r.push(y); return r; }
    case 'subtract': return arr.filter(x => !p0.some(y => keq(x, y)));
    case 'toMutableStateList': return reactiveArray(I, arr);
    case 'copyOf': return arr.slice();
    case 'fill': arr.fill(p0); notifyMut(arr); return UNIT;
  }
  return NOTFOUND;
}

function stringMember(I, s, name, a, node) {
  const c = (f, ...xs) => I.callFn(f, xs, node);
  const p0 = a.pos[0];
  const ic = a.named.ignoreCase === true;
  const low = x => ic ? x.toLowerCase() : x;
  switch (name) {
    case 'uppercase': case 'toUpperCase': return s.toUpperCase();
    case 'lowercase': case 'toLowerCase': return s.toLowerCase();
    case 'capitalize': case 'replaceFirstChar': return a.trailing ? (s ? kstr(c(a.trailing, s[0])) + s.slice(1) : s) : (s.charAt(0).toUpperCase() + s.slice(1));
    case 'trim': return s.trim();
    case 'trimStart': return s.trimStart();
    case 'trimEnd': return s.trimEnd();
    case 'trimIndent': { const lines = s.replace(/^\n/, '').replace(/\n[ \t]*$/, '').split('\n'); const ind = Math.min(...lines.filter(l => l.trim()).map(l => l.match(/^[ \t]*/)[0].length)); return lines.map(l => l.slice(ind)).join('\n'); }
    case 'trimMargin': return s.split('\n').map(l => l.replace(/^\s*\|/, '')).join('\n').replace(/^\n/, '');
    case 'isEmpty': return s.length === 0;
    case 'isNotEmpty': return s.length > 0;
    case 'isBlank': return s.trim().length === 0;
    case 'isNotBlank': return s.trim().length > 0;
    case 'isNullOrEmpty': return s.length === 0;
    case 'isNullOrBlank': return s.trim().length === 0;
    case 'contains': return low(s).includes(low(kstr(p0)));
    case 'startsWith': return low(s).startsWith(low(kstr(p0)));
    case 'endsWith': return low(s).endsWith(low(kstr(p0)));
    case 'equals': return ic ? low(s) === low(kstr(p0)) : s === p0;
    case 'indexOf': return s.indexOf(kstr(p0));
    case 'lastIndexOf': return s.lastIndexOf(kstr(p0));
    case 'replace': return s.split(kstr(p0)).join(kstr(a.pos[1]));
    case 'replaceFirst': return s.replace(kstr(p0), kstr(a.pos[1]));
    case 'split': { const seps = a.pos.filter(x => typeof x === 'string'); if (!seps.length) return [s]; let parts = [s]; for (const sp of seps) parts = parts.flatMap(x => x.split(sp)); return parts; }
    case 'lines': return s.split(/\r?\n/);
    case 'substring': return a.pos.length > 1 ? s.substring(N(p0), N(a.pos[1])) : s.substring(N(p0));
    case 'substringBefore': { const i = s.indexOf(p0); return i < 0 ? s : s.slice(0, i); }
    case 'substringAfter': { const i = s.indexOf(p0); return i < 0 ? s : s.slice(i + p0.length); }
    case 'take': return s.slice(0, N(p0));
    case 'takeLast': return N(p0) === 0 ? '' : s.slice(-N(p0));
    case 'drop': return s.slice(N(p0));
    case 'dropLast': return s.slice(0, Math.max(0, s.length - N(p0)));
    case 'toInt': case 'toLong': { const t = s.trim(); if (!/^[+-]?\d+$/.test(t)) throw new KThrow({ __exc: 'NumberFormatException', message: `「${s}」は整数ではありません` }, node.line); return parseInt(t, 10); }
    case 'toIntOrNull': case 'toLongOrNull': { const t = s.trim(); return /^[+-]?\d+$/.test(t) ? parseInt(t, 10) : null; }
    case 'toDouble': case 'toFloat': { const v = Number(s.trim()); if (s.trim() === '' || isNaN(v)) throw new KThrow({ __exc: 'NumberFormatException', message: `「${s}」は数ではありません` }, node.line); return D(v); }
    case 'toDoubleOrNull': case 'toFloatOrNull': { const v = Number(s.trim()); return (s.trim() === '' || isNaN(v)) ? null : D(v); }
    case 'toBoolean': return s.toLowerCase() === 'true';
    case 'repeat': return s.repeat(Math.max(0, fits(I, N(p0), s.length, node)));
    case 'padStart': return s.padStart(fits(I, N(p0), 1, node), a.pos[1] !== undefined ? a.pos[1] : ' ');
    case 'padEnd': return s.padEnd(fits(I, N(p0), 1, node), a.pos[1] !== undefined ? a.pos[1] : ' ');
    case 'reversed': return [...s].reverse().join('');
    case 'first': if (!s) throw I.err('空の文字列です（first）', node); return s[0];
    case 'last': if (!s) throw I.err('空の文字列です（last）', node); return s[s.length - 1];
    case 'firstOrNull': return s ? s[0] : null;
    case 'lastOrNull': return s ? s[s.length - 1] : null;
    case 'get': return I.index(s, p0, node);
    case 'format': return kformat(s, a.pos);
    case 'plus': return s + kstr(p0);
    case 'compareTo': return s < p0 ? -1 : s > p0 ? 1 : 0;
    case 'toList': case 'toCharArray': return [...s];
    case 'code': return s.charCodeAt(0);
    case 'isDigit': return /^\d$/.test(s);
    case 'isLetter': return /^\p{L}$/u.test(s);
    case 'isLetterOrDigit': return /^[\p{L}\d]$/u.test(s);
    case 'isWhitespace': return /^\s$/.test(s);
    case 'isUpperCase': return s === s.toUpperCase() && s !== s.toLowerCase();
    case 'isLowerCase': return s === s.toLowerCase() && s !== s.toUpperCase();
    case 'digitToInt': return parseInt(s, 10);
    case 'matches': return new RegExp('^(?:' + (p0 && p0.re ? p0.re.source : kstr(p0)) + ')$').test(s);
    case 'ifEmpty': return s.length ? s : c(lamOf(a));
    case 'ifBlank': return s.trim().length ? s : c(lamOf(a));
    case 'orEmpty': return s;
    case 'chunked': { const n = positive(I, N(p0), node), r = []; for (let i = 0; i < s.length; i += n) r.push(s.slice(i, i + n)); return r; }
    case 'encodeToByteArray': return [...new TextEncoder().encode(s)];
  }
  // 文字の並びとして扱える物は、リストの関数に回す
  const r = arrayMember(I, [...s], name, a, node);
  if (r !== NOTFOUND) {
    if (['filter', 'filterNot', 'take', 'drop', 'reversed', 'sorted', 'distinct'].includes(name) && Array.isArray(r)) return r.join('');
    return r;
  }
  return NOTFOUND;
}

function numberMember(I, x, name, a, node) {
  const v = N(x);
  const p0 = a.pos[0];
  switch (name) {
    case 'toInt': case 'toLong': case 'toShort': case 'toByte': return Math.trunc(v);
    case 'toDouble': case 'toFloat': return D(v);
    case 'toString': return a.pos.length ? Math.trunc(v).toString(N(p0)) : kstr(x);
    case 'toChar': return String.fromCharCode(v);
    case 'roundToInt': case 'roundToLong': return Math.round(v);
    case 'coerceIn': { if (p0 instanceof KRange) return mkNum(Math.min(Math.max(v, p0.start), p0.end), isDbl(x)); return mkNum(Math.min(Math.max(v, N(p0)), N(a.pos[1])), isDbl(x) || isDbl(p0)); }
    case 'coerceAtLeast': return mkNum(Math.max(v, N(p0)), isDbl(x) || isDbl(p0));
    case 'coerceAtMost': return mkNum(Math.min(v, N(p0)), isDbl(x) || isDbl(p0));
    case 'pow': return D(Math.pow(v, N(p0)));
    case 'rem': return I.binary('%', x, p0, node);
    case 'plus': return I.binary('+', x, p0, node);
    case 'minus': return I.binary('-', x, p0, node);
    case 'times': return I.binary('*', x, p0, node);
    case 'div': return I.binary('/', x, p0, node);
    case 'compareTo': return Math.sign(v - N(p0));
    case 'mod': return mkNum(((v % N(p0)) + N(p0)) % N(p0), isDbl(x));
    case 'floorDiv': return Math.floor(v / N(p0));
    case 'isNaN': return isNaN(v);
    case 'absoluteValue': return mkNum(Math.abs(v), isDbl(x));
  }
  return NOTFOUND;
}

function mapMember(I, m, name, a, node) {
  const c = (f, ...xs) => I.callFn(f, xs, node);
  const p0 = a.pos[0];
  const L = () => lamOf(a);
  const find = k => { if (m.has(k)) return k; for (const kk of m.keys()) if (keq(kk, k)) return kk; return MISSING; };
  const entries = () => [...m].map(([k, v]) => new KEntry(k, v));
  const callKV = (f, e) => (f instanceof KFn && f.params && f.params.length === 2) ? c(f, e.key, e.value) : c(f, e);
  switch (name) {
    case 'get': { const k = find(p0); return k === MISSING ? null : m.get(k); }
    case 'getValue': { const k = find(p0); if (k === MISSING) throw I.err(`鍵「${kstr(p0)}」がありません`, node); return m.get(k); }
    case 'getOrDefault': { const k = find(p0); return k === MISSING ? a.pos[1] : m.get(k); }
    case 'getOrElse': { const k = find(p0); return k === MISSING ? c(L()) : m.get(k); }
    case 'getOrPut': { const k = find(p0); if (k !== MISSING) return m.get(k); const v = c(L()); m.set(p0, v); notifyMut(m); return v; }
    case 'put': case 'set': { const k = find(p0); const old = k === MISSING ? null : m.get(k); m.set(k === MISSING ? p0 : k, a.pos[1]); notifyMut(m); return old; }
    case 'putAll': for (const [k, v] of (p0 instanceof Map ? p0 : p0.map(p => [p.first, p.second]))) m.set(k, v); notifyMut(m); return UNIT;
    case 'remove': { const k = find(p0); if (k === MISSING) return null; const v = m.get(k); m.delete(k); notifyMut(m); return v; }
    case 'clear': m.clear(); notifyMut(m); return UNIT;
    case 'containsKey': return find(p0) !== MISSING;
    case 'containsValue': return [...m.values()].some(v => keq(v, p0));
    case 'isEmpty': return m.size === 0;
    case 'isNotEmpty': return m.size > 0;
    case 'forEach': for (const e of entries()) callKV(L(), e); return UNIT;
    case 'map': return entries().map(e => callKV(L(), e));
    case 'mapValues': return new Map(entries().map(e => [e.key, callKV(L(), e)]));
    case 'mapKeys': return new Map(entries().map(e => [callKV(L(), e), e.value]));
    case 'filter': return new Map(entries().filter(e => callKV(L(), e) === true).map(e => [e.key, e.value]));
    case 'filterKeys': return new Map(entries().filter(e => c(L(), e.key) === true).map(e => [e.key, e.value]));
    case 'filterValues': return new Map(entries().filter(e => c(L(), e.value) === true).map(e => [e.key, e.value]));
    case 'count': return a.trailing ? entries().filter(e => callKV(L(), e) === true).length : m.size;
    case 'any': return entries().some(e => callKV(L(), e) === true);
    case 'all': return entries().every(e => callKV(L(), e) === true);
    case 'toList': return entries().map(e => new KPair(e.key, e.value));
    case 'toMap': case 'toMutableMap': return new Map(m);
    case 'plus': return I.binary('+', m, p0, node);
    case 'minus': { const r = new Map(m); r.delete(p0); return r; }
    case 'maxByOrNull': return entries().reduce((b, e) => b === null || cmp(callKV(L(), e), callKV(L(), b)) > 0 ? e : b, null);
    case 'minByOrNull': return entries().reduce((b, e) => b === null || cmp(callKV(L(), e), callKV(L(), b)) < 0 ? e : b, null);
  }
  return NOTFOUND;
}

function builtinMember(I, o, name, a, node) {
  if (Array.isArray(o)) return arrayMember(I, o, name, a, node);
  if (typeof o === 'string') return stringMember(I, o, name, a, node);
  if (isNum(o)) return numberMember(I, o, name, a, node);
  if (o instanceof Map) return mapMember(I, o, name, a, node);
  if (o instanceof KRange) {
    if (name === 'contains') return o.has(a.pos[0]);
    // 大きい範囲（1..Int.MAX_VALUE など）でも、配列に広げずに答える
    const size = o.size();
    if (name === 'random' && size) return o.at(Math.floor(Math.random() * size));
    if (!a.pos.length && !a.trailing) {
      if (name === 'count') return size;
      if ((name === 'first' || name === 'last') && size) return o.at(name === 'first' ? 0 : size - 1);
    }
    if (name === 'reversed') return new KRange(o.incl ? o.end : o.end - Math.sign(o.step), o.start, -o.step, true, o.chars);
    if (name === 'step') return new KRange(o.start, o.end, o.step < 0 ? -N(a.pos[0]) : N(a.pos[0]), o.incl, o.chars);
    return arrayMember(I, [...o], name, a, node);
  }
  if (typeof o === 'boolean') {
    if (name === 'not') return !o;
    if (name === 'and') return o && a.pos[0];
    if (name === 'or') return o || a.pos[0];
  }
  if (o instanceof KPair) { if (name === 'toList') return [o.first, o.second]; if (name === 'component1') return o.first; if (name === 'component2') return o.second; }
  if (o instanceof KEntry) { if (name === 'component1') return o.key; if (name === 'component2') return o.value; }
  if (o && typeof o.callMember === 'function') {
    const r = o.callMember(name, a, I, node);
    if (r !== NOTFOUND && r !== undefined) return r;
  }
  return NOTFOUND;
}

function builtinProp(I, o, name, node) {
  if (Array.isArray(o)) {
    switch (name) {
      case 'size': return o.length;
      case 'indices': return new KRange(0, o.length, 1, false);
      case 'lastIndex': return o.length - 1;
    }
    return NOTFOUND;
  }
  if (typeof o === 'string') {
    switch (name) {
      case 'length': return o.length;
      case 'indices': return new KRange(0, o.length, 1, false);
      case 'lastIndex': return o.length - 1;
      case 'code': return o.charCodeAt(0);
    }
    return NOTFOUND;
  }
  if (isNum(o)) {
    switch (name) {
      case 'dp': return new KUnit(N(o), 'dp');
      case 'sp': return new KUnit(N(o), 'sp');
      case 'em': return new KUnit(N(o), 'em');
      case 'absoluteValue': return mkNum(Math.abs(N(o)), isDbl(o));
      case 'sign': return Math.sign(N(o));
      case 'milliseconds': return N(o);
      case 'seconds': return N(o) * 1000;
    }
    return NOTFOUND;
  }
  if (o instanceof Map) {
    switch (name) {
      case 'size': return o.size;
      case 'keys': return [...o.keys()];
      case 'values': return [...o.values()];
      case 'entries': return [...o].map(([k, v]) => new KEntry(k, v));
    }
    return NOTFOUND;
  }
  if (o instanceof KPair) { if (name === 'first') return o.first; if (name === 'second') return o.second; return NOTFOUND; }
  if (o instanceof KEntry) { if (name === 'key') return o.key; if (name === 'value') return o.value; return NOTFOUND; }
  if (o instanceof KIndexed) { if (name === 'index') return o.index; if (name === 'value') return o.value; return NOTFOUND; }
  if (o instanceof KRange) {
    switch (name) {
      case 'first': case 'start': return o.chars ? String.fromCharCode(o.start) : o.start;
      case 'last': case 'endInclusive': { const l = o.incl ? o.end : o.end - 1; return o.chars ? String.fromCharCode(l) : l; }
      case 'step': return o.step;
    }
    return NOTFOUND;
  }
  if (o instanceof KUnit) { if (name === 'value') return D(o.v); return NOTFOUND; }
  if (o && (o instanceof KState || o instanceof KDerived || o instanceof KConst)) { if (name === 'value') return o.value; return NOTFOUND; }
  if (o && o.__exc) { if (name === 'message' || name === 'localizedMessage') return o.message; return NOTFOUND; }
  if (o && typeof o.prop === 'function') { const r = o.prop(name, I); if (r !== undefined) return r; }
  return NOTFOUND;
}

function excCtor(kind) {
  return B(kind, a => ({ __exc: kind, message: a.pos[0] !== undefined ? a.pos[0] : (a.named.message !== undefined ? a.named.message : null) }));
}

function installStdlib(I) {
  const g = I.builtins;
  const def = (name, v) => g.define(name, { v });
  const fn = (name, f) => def(name, B(name, f));
  fn('println', a => { I.ui.log(a.pos.length ? kstr(a.pos[0]) : ''); return UNIT; });
  fn('print', a => { I.ui.log(kstr(a.pos[0]), true); return UNIT; });
  fn('readLine', () => null);
  fn('readln', () => '');
  fn('listOf', a => a.pos.slice());
  fn('listOfNotNull', a => a.pos.filter(x => x !== null && x !== undefined));
  fn('mutableListOf', a => a.pos.slice());
  fn('arrayListOf', a => a.pos.slice());
  fn('arrayOf', a => a.pos.slice());
  fn('intArrayOf', a => a.pos.slice());
  fn('doubleArrayOf', a => a.pos.slice());
  fn('emptyList', () => []);
  fn('emptyArray', () => []);
  fn('setOf', a => arrayMember(I, a.pos, 'distinct', { pos: [], named: {}, trailing: null }));
  fn('mutableSetOf', a => arrayMember(I, a.pos, 'distinct', { pos: [], named: {}, trailing: null }));
  fn('hashSetOf', a => arrayMember(I, a.pos, 'distinct', { pos: [], named: {}, trailing: null }));
  fn('emptySet', () => []);
  fn('mapOf', a => new Map(a.pos.map(p => [p.first, p.second])));
  fn('mutableMapOf', a => new Map(a.pos.map(p => [p.first, p.second])));
  fn('hashMapOf', a => new Map(a.pos.map(p => [p.first, p.second])));
  fn('linkedMapOf', a => new Map(a.pos.map(p => [p.first, p.second])));
  fn('emptyMap', () => new Map());
  fn('Pair', a => new KPair(a.pos[0], a.pos[1]));
  fn('List', (a, I2, node) => { const n = N(a.pos[0]), f = lamOf(a); const r = []; for (let i = 0; i < n; i++) { I.tick(node); r.push(I.callFn(f, [i], node)); } return r; });
  fn('MutableList', (a, I2, node) => { const n = N(a.pos[0]), f = lamOf(a); const r = []; for (let i = 0; i < n; i++) { I.tick(node); r.push(I.callFn(f, [i], node)); } return r; });
  fn('Array', (a, I2, node) => { const n = N(a.pos[0]), f = lamOf(a); const r = []; for (let i = 0; i < n; i++) { I.tick(node); r.push(I.callFn(f, [i], node)); } return r; });
  fn('IntArray', (a, I2, node) => { const n = N(a.pos[0]), f = a.trailing; const r = []; for (let i = 0; i < n; i++) { I.tick(node); r.push(f ? I.callFn(f, [i], node) : 0); } return r; });
  fn('buildList', (a, I2, node) => { const r = []; I.callWithThis(lamOf(a), r, [], node); return r; });
  fn('buildString', (a, I2, node) => { const sb = new KStringBuilder(''); I.callWithThis(lamOf(a), sb, [], node); return sb.s; });
  fn('StringBuilder', a => new KStringBuilder(a.pos.length ? kstr(a.pos[0]) : ''));
  fn('repeat', (a, I2, node) => { const n = N(a.pos[0]), f = lamOf(a); for (let i = 0; i < n; i++) { I.tick(node); I.callFn(f, [i], node); } return UNIT; });
  fn('maxOf', a => { const xs = a.pos.length === 1 && Array.isArray(a.pos[0]) ? a.pos[0] : a.pos; return xs.reduce((m, x) => cmp(x, m) > 0 ? x : m); });
  fn('minOf', a => { const xs = a.pos.length === 1 && Array.isArray(a.pos[0]) ? a.pos[0] : a.pos; return xs.reduce((m, x) => cmp(x, m) < 0 ? x : m); });
  fn('abs', a => mkNum(Math.abs(N(a.pos[0])), isDbl(a.pos[0])));
  fn('sqrt', a => D(Math.sqrt(N(a.pos[0]))));
  fn('cbrt', a => D(Math.cbrt(N(a.pos[0]))));
  fn('sin', a => D(Math.sin(N(a.pos[0]))));
  fn('cos', a => D(Math.cos(N(a.pos[0]))));
  fn('tan', a => D(Math.tan(N(a.pos[0]))));
  fn('atan2', a => D(Math.atan2(N(a.pos[0]), N(a.pos[1]))));
  fn('floor', a => D(Math.floor(N(a.pos[0]))));
  fn('ceil', a => D(Math.ceil(N(a.pos[0]))));
  fn('round', a => D(Math.round(N(a.pos[0]))));
  fn('ln', a => D(Math.log(N(a.pos[0]))));
  fn('log10', a => D(Math.log10(N(a.pos[0]))));
  fn('exp', a => D(Math.exp(N(a.pos[0]))));
  fn('max', a => { const d = isDbl(a.pos[0]) || isDbl(a.pos[1]); return mkNum(Math.max(N(a.pos[0]), N(a.pos[1])), d); });
  fn('min', a => { const d = isDbl(a.pos[0]) || isDbl(a.pos[1]); return mkNum(Math.min(N(a.pos[0]), N(a.pos[1])), d); });
  def('PI', D(Math.PI));
  def('E', D(Math.E));
  def('Unit', UNIT);
  fn('error', (a, I2, node) => { throw new KThrow({ __exc: 'IllegalStateException', message: kstr(a.pos[0]) }, node && node.line); });
  fn('TODO', (a, I2, node) => { throw new KThrow({ __exc: 'NotImplementedError', message: 'まだ作られていません' + (a.pos[0] ? '：' + kstr(a.pos[0]) : '') }, node && node.line); });
  fn('require', (a, I2, node) => { if (a.pos[0] !== true) throw new KThrow({ __exc: 'IllegalArgumentException', message: a.trailing ? kstr(I.callFn(a.trailing, [], node)) : 'Failed requirement.' }, node && node.line); return UNIT; });
  fn('check', (a, I2, node) => { if (a.pos[0] !== true) throw new KThrow({ __exc: 'IllegalStateException', message: a.trailing ? kstr(I.callFn(a.trailing, [], node)) : 'Check failed.' }, node && node.line); return UNIT; });
  fn('requireNotNull', (a, I2, node) => { if (a.pos[0] == null) throw new KThrow({ __exc: 'IllegalArgumentException', message: 'Required value was null.' }, node && node.line); return a.pos[0]; });
  fn('checkNotNull', (a, I2, node) => { if (a.pos[0] == null) throw new KThrow({ __exc: 'IllegalStateException', message: 'Required value was null.' }, node && node.line); return a.pos[0]; });
  for (const k of ['Exception', 'RuntimeException', 'IllegalStateException', 'IllegalArgumentException', 'NumberFormatException', 'IndexOutOfBoundsException', 'NullPointerException', 'ArithmeticException', 'UnsupportedOperationException', 'Throwable', 'Error']) def(k, excCtor(k));
  fn('with', (a, I2, node) => I.callWithThis(lamOf(a), a.pos[0], [], node));
  fn('run', (a, I2, node) => I.callFn(lamOf(a), [], node));
  fn('lazy', a => new KLazy(lamOf(a)));
  fn('Regex', a => ({ re: new RegExp(kstr(a.pos[0])), kstr() { return this.re.source; } }));
  fn('compareBy', (a, I2, node) => B('cmp', b => cmp(I.callFn(lamOf(a), [b.pos[0]], node), I.callFn(lamOf(a), [b.pos[1]], node))));
  fn('compareByDescending', (a, I2, node) => B('cmp', b => cmp(I.callFn(lamOf(a), [b.pos[1]], node), I.callFn(lamOf(a), [b.pos[0]], node))));
  def('String', new NS('String', { format: B('format', a => kformat(kstr(a.pos[0]), a.pos.slice(1))) }, a => a.pos.length ? kstr(a.pos[0]) : ''));
  def('Random', new NS('Random', {
    nextInt: B('nextInt', a => { if (a.pos.length === 2) return N(a.pos[0]) + Math.floor(Math.random() * (N(a.pos[1]) - N(a.pos[0]))); if (a.pos.length === 1) return Math.floor(Math.random() * N(a.pos[0])); return Math.floor(Math.random() * 2147483647); }),
    nextDouble: B('nextDouble', () => D(Math.random())),
    nextFloat: B('nextFloat', () => D(Math.random())),
    nextBoolean: B('nextBoolean', () => Math.random() < 0.5),
  }));
  def('Math', new NS('Math', {
    abs: B('abs', a => mkNum(Math.abs(N(a.pos[0])), isDbl(a.pos[0]))), max: B('max', a => mkNum(Math.max(N(a.pos[0]), N(a.pos[1])), isDbl(a.pos[0]) || isDbl(a.pos[1]))),
    min: B('min', a => mkNum(Math.min(N(a.pos[0]), N(a.pos[1])), isDbl(a.pos[0]) || isDbl(a.pos[1]))), sqrt: B('sqrt', a => D(Math.sqrt(N(a.pos[0])))),
    pow: B('pow', a => D(Math.pow(N(a.pos[0]), N(a.pos[1])))), random: B('random', () => D(Math.random())), PI: D(Math.PI),
    round: B('round', a => Math.round(N(a.pos[0]))), floor: B('floor', a => D(Math.floor(N(a.pos[0])))), ceil: B('ceil', a => D(Math.ceil(N(a.pos[0])))),
  }));
  def('System', new NS('System', { currentTimeMillis: B('currentTimeMillis', () => Date.now()), nanoTime: B('nanoTime', () => Math.round(performance.now() * 1e6)), out: new NS('out', { println: B('println', a => { I.ui.log(kstr(a.pos[0])); return UNIT; }) }) }));
  def('Int', new NS('Int', { MAX_VALUE: 2147483647, MIN_VALUE: -2147483648 }));
  def('Double', new NS('Double', { MAX_VALUE: D(Number.MAX_VALUE), MIN_VALUE: D(Number.MIN_VALUE), NaN: NaN, POSITIVE_INFINITY: Infinity, NEGATIVE_INFINITY: -Infinity }));
  def('Float', new NS('Float', { MAX_VALUE: D(3.4028235e38), NaN: NaN }));
  def('Log', new NS('Log', ['d', 'i', 'w', 'e', 'v'].reduce((o, k) => { o[k] = B(k, a => { I.ui.log(`[${k.toUpperCase()}] ${kstr(a.pos[0])}: ${kstr(a.pos[1])}`); return 0; }); return o; }, {})));
  fn('delay', (a, I2, node) => { throw I.err('delay（待つ処理）は、使えません', node); });
}

class KStringBuilder {
  constructor(s) { this.s = s; }
  kstr() { return this.s; }
  prop(name) { if (name === 'length') return this.s.length; }
  callMember(name, a) {
    switch (name) {
      case 'append': this.s += a.pos.map(kstr).join(''); return this;
      case 'appendLine': this.s += (a.pos.length ? kstr(a.pos[0]) : '') + '\n'; return this;
      case 'insert': this.s = this.s.slice(0, N(a.pos[0])) + kstr(a.pos[1]) + this.s.slice(N(a.pos[0])); return this;
      case 'clear': this.s = ''; return this;
      case 'reverse': this.s = [...this.s].reverse().join(''); return this;
      case 'toString': return this.s;
      case 'isEmpty': return this.s.length === 0;
      case 'setLength': this.s = this.s.slice(0, N(a.pos[0])); return UNIT;
    }
    return NOTFOUND;
  }
}

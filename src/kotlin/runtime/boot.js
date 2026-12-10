'use strict';
// ============================================================
//  起動: Kotlin のファイルを読み、始まりの場所を呼んで、最初の画面を作る。DOM には触らない
// ============================================================

// 始まりの場所。Activity のクラス → fun App() → @Preview の付いた関数、の順（決まり「Kotlin の取り込み」）
function findEntry(I) {
  const vars = I.global.vars;
  const noArgs = v => v instanceof KFn && (!v.params || v.params.every(p => p.def));
  const isActivity = v => v instanceof KClass && !v.isIface && ['ComponentActivity', 'AppCompatActivity', 'FragmentActivity', 'Activity'].some(n => v.isSub(n));
  const activities = [...vars.values()].map(slot => slot.v).filter(isActivity);
  const activity = activities.find(c => c.name === 'MainActivity') || activities[0];
  if (activity) return { kind: 'activity', cls: activity };
  const app = vars.get('App');
  if (app && noArgs(app.v)) return { kind: 'fn', fn: app.v };
  for (const [, slot] of vars) {
    const v = slot.v;
    if (noArgs(v) && v.ann && v.ann.includes('Preview')) return { kind: 'fn', fn: v };
  }
  return null;
}

// いくつものファイルを、行の番号が重ならないように読む。start は、そのファイルの 1 行目の番号
function parseFiles(files) {
  const parsers = files.map(f => {
    try { return new Parser(lex(f.text, f.start)); }
    catch (x) { x.file = f; throw x; }
  });
  // 中置関数は、ほかのファイルで決めた物も使える
  const infix = new Set();
  for (const p of parsers) for (const name of p.infixNames) infix.add(name);
  const decls = [];
  parsers.forEach((p, i) => {
    p.infixNames = infix;
    try { for (const d of p.parseProgram()) decls.push(d); }
    catch (x) { x.file = files[i]; throw x; }
  });
  return decls;
}

// エラーを、「ファイルの名前と、行と、エラーの中身」の文にする
function errorText(files, x, lastLine) {
  let msg, line;
  if (x instanceof KThrow) {
    const v = x.value;
    msg = `例外 ${v && v.__exc ? v.__exc : ''}：${v && v.message != null ? kstr(v.message) : ''}`;
    line = x.kline;
  } else if (x instanceof KError) { msg = x.message; line = x.kline; }
  else if (x instanceof RangeError) msg = /stack|recursion/i.test(x.message) ? '呼び出しが深すぎます（終わらない再帰かもしれません）' : '大きすぎる値を作ろうとしました';
  else msg = '動かす仕組みの中でエラーになりました：' + (x && x.message);
  const at = line || lastLine;
  let file = (x && x.file) || null;
  if (at) for (const f of files) if (f.start <= at) file = f;
  if (!file) return msg;
  const name = file.name.replace(/^.*\//, '');
  return at ? `${name} の ${at - file.start + 1} 行目：${msg}` : `${name}：${msg}`;
}

// data は { sources, assets, strings }。ui は { patch, showError, log, toast }。
// 返すのは、最初の画面を出せたか。出せた後のエラーは、ui.showError に文で渡す
function startKotlin(data, ui) {
  const files = [];
  let start = 1;
  for (const s of data.sources) {
    files.push({ name: s.name, text: s.text, start });
    start += s.text.split('\n').length + 1;
  }
  let I = null, shown = false, failed = null;
  const bridge = {
    log: text => ui.log(text),
    toast: text => ui.toast(text),
    patch(children) { ui.patch(children); shown = true; },
    showError(x) {
      const text = errorText(files, x, I && I.line);
      if (shown) ui.showError(text);
      else if (failed === null) failed = text;
    },
  };
  try {
    const decls = parseFiles(files);
    I = new Interp(bridge);
    I.assets = new Map(Object.entries(data.assets));
    I.strings = new Map(Object.entries(data.strings));
    I.load(decls);
    const entry = findEntry(I);
    if (!entry) return { ok: false, reason: 'no_entry', detail: '' };
    if (entry.kind === 'activity') {
      const obj = I.construct(entry.cls, { pos: [], named: {}, trailing: null }, { id: 'entry' });
      if (obj.cls.findMethod('onCreate')) I.callMember(obj, 'onCreate', { pos: [null], named: {}, trailing: null }, { id: 'entry' });
    } else I.root = entry.fn;
    if (I.root) I.render();
    // 最初に1回だけ動く処理（LaunchedEffect）が状態を変えた分も、HTML を開き終える前に、描き終える（部品の地図を測るため）
    for (let k = 0; k < 5 && I.pending; k++) { I.cancelRender(); I.render(); }
  } catch (x) {
    if (!(x instanceof ReturnSig)) bridge.showError(x);
  }
  if (shown) return { ok: true };
  const detail = failed || '画面が出ませんでした（setContent で作る画面が、ありません）';
  ui.showError(detail);
  return { ok: false, reason: 'error', detail };
}

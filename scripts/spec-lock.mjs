#!/usr/bin/env node
// ABF（Attack Before Freeze）の鍵。
//   freeze … そろっていれば、仕様書の指紋を spec.lock に書く（固める鍵）
//   check  … spec.lock の指紋が、今の仕様書と合っているかを見る
//   hook   … Claude Code のフックから呼ぶ。固まっていない間、docs/ の外への書き込みを止める（作る側の鍵）
//   hash   … 今の仕様書の指紋を出す（作り始めの判定の記録に書く）
//   guard  … PR の検査（check）に入れる。固まっていない間に docs/ の外を変えた枝を落とす
//            （フックは Bash などのコマンドでの書き込みを止められないので、ここで拾う）
// 使う物は Node だけ。外のライブラリは使わない。
//
// 記録の書き方（docs/spec-attack/ の中）
//   attack-1.md・attack-2.md … 攻撃の報告。指摘ごとに、行の頭へ **Y1** の形で番号を付ける。
//                               番号は2つの報告で重ならないようにする。指摘が無い報告は「指摘: 無い」と1行書く
//   sort-1.md など           … 仕分けの記録。表の行 | Y1 | 足す | 書いた所や理由 |
//                               返事を取り消す時は、後の行に | Y1 | 返事はまだ | | か「Y1: 返事はまだ」と書く
//   start-check-1.md など    … 作り始めの判定。「判定: 作り始められる」の行と、「仕様書の指紋: 」の行

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 固まっていなくても AI が書ける、ただ1つのフォルダ */
const OPEN_DIR = 'docs';
const SORT_WORDS = '足す|作らない|未定|変えない';
/** 仕分けの欄は、言葉だけか、言葉＋かっこの補足だけ。「足すか検討中」は読まない */
const SORT_CELL = new RegExp(`^(${SORT_WORDS})\\s*(?:[（(].*[）)])?$`);
const SORT_PLAIN = new RegExp(`^\\s*(?:[-*]\\s*)?([A-Z]\\d+)\\s*[:：]?\\s*(${SORT_WORDS})(?=$|[\\s（(:：。、])(.*)$`);
/** ふつうの行で、前の返事を取り消す書き方: Y1: 返事はまだ */
const SORT_PENDING = /^\s*(?:[-*]\s*)?([A-Z]\d+)\s*[:：]?\s*返事はまだ/;
const SORT_TABLE = /^\s*\|\s*([A-Z]\d+)\s*\|([^|]*)\|(.*)$/;
const REQUIRED_REPORTS = ['attack-1.md', 'attack-2.md'];
const NO_FINDINGS_LINE = /^指摘:\s*無い\s*$/m;
const PASS_LINE = /^判定:\s*作り始められる\s*$/m;
const FINGERPRINT_LINE = /仕様書の指紋:\s*`?([0-9a-f]{64})`?/;
const FINDING_ID = /^\*\*([A-Z]\d+)\*\*/gm;
/** Windows と macOS は、ふつう大文字と小文字を区別しない */
const CASE_INSENSITIVE = process.platform === 'win32' || process.platform === 'darwin';

function parseArgs(argv) {
  const opts = {
    root: process.env.CLAUDE_PROJECT_DIR || process.cwd(),
    spec: 'docs/spec.md',
    dir: 'docs/spec-attack',
    lock: 'docs/spec.lock',
    base: 'origin/main',
  };
  const [command, ...rest] = argv;
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i].replace(/^--/, '');
    if (!(key in opts) || rest[i + 1] === undefined) {
      throw new Error(`分からない引数: ${rest[i]}`);
    }
    opts[key] = rest[i + 1];
  }
  return { command, opts };
}

function readText(path) {
  return readFileSync(path, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
}

function foldCase(text) {
  return CASE_INSENSITIVE ? text.toLowerCase() : text;
}

/** 仕様書の指紋。改行の違い（CRLF と LF）では変わらない */
export function fingerprint(text) {
  const normalized = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/** 攻撃の報告から、指摘の番号（**Y1** の形）を、出てきた順に全部集める（重なりもそのまま） */
export function findingIds(reportText) {
  return [...reportText.matchAll(FINDING_ID)].map((m) => m[1]);
}

/**
 * 仕分けの記録の1行を読む。読める形は2つ。
 *   表の行:   | Y1 | 足す | 書いた所や理由 |   （仕分けの欄は「足す」か「足す（補足）」だけ）
 *   ふつうの行: Y1 変えない（理由）           （番号のすぐ後ろに言葉がある行だけ）
 *   取り消す行: Y1: 返事はまだ               （前の返事を取り消す。word が null になる）
 * 表の行で、仕分けの欄が4つの言葉でない時は、word が null になる（返事がまだ、の意味）。
 */
export function parseSortLine(line) {
  const table = line.match(SORT_TABLE);
  if (table) {
    const cell = table[2].trim().match(SORT_CELL);
    const note = table[3].replace(/\|/g, ' ').trim();
    return { id: table[1], word: cell ? cell[1] : null, note };
  }
  const pending = line.match(SORT_PENDING);
  if (pending) return { id: pending[1], word: null, note: '' };
  const plain = line.match(SORT_PLAIN);
  if (plain) {
    const note = plain[3].replace(/^[\s:：。、（(]+|[\s）)]+$/g, '');
    return { id: plain[1], word: plain[2], note };
  }
  return null;
}

/** 仕分けの記録を全部読む。同じ番号が何度も出たら、後の行が勝つ（「返事はまだ」に戻した時も） */
export function readSorts(texts) {
  const sorts = new Map();
  for (const text of texts) {
    for (const line of text.split('\n')) {
      const parsed = parseSortLine(line);
      if (parsed) sorts.set(parsed.id, parsed);
    }
  }
  return sorts;
}

/** 名前の中の数字を数として比べる（start-check-9 の後に start-check-10 が来る） */
function byNumber(a, b) {
  return a.localeCompare(b, 'en', { numeric: true });
}

function listFiles(dir, pattern) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => pattern.test(name)).sort(byNumber);
}

function reportProblems(dir, reports) {
  const problems = [];
  const missing = REQUIRED_REPORTS.filter((name) => !reports.includes(name));
  if (missing.length > 0) {
    problems.push(`攻撃の報告が足りない: ${missing.join('、')}（${dir} に置く）`);
  }
  const ids = [];
  const seenIn = new Map();
  for (const name of reports) {
    const text = readText(join(dir, name));
    const found = findingIds(text);
    if (found.length === 0 && !NO_FINDINGS_LINE.test(text)) {
      problems.push(`${name} に、指摘の番号（行の頭の **Y1** の形）が1つも無い。指摘が無い時は「指摘: 無い」と1行書く`);
    }
    for (const id of found) {
      if (seenIn.has(id)) {
        const where = seenIn.get(id) === name ? `${name} の中で2回` : `${seenIn.get(id)} と ${name}`;
        problems.push(`指摘の番号が重なっている: ${id}（${where}）`);
      } else {
        seenIn.set(id, name);
        ids.push(id);
      }
    }
  }
  return { problems, ids };
}

function startCheckProblem(dir, specPrint) {
  const startChecks = listFiles(dir, /^start-check.*\.md$/);
  if (startChecks.length === 0) return `作り始めの判定の記録が無い（${dir} の start-check-1.md）`;
  const latestName = startChecks[startChecks.length - 1];
  const latest = readText(join(dir, latestName));
  if (!PASS_LINE.test(latest)) return `作り始めの判定が「作り始められる」になっていない（${latestName}）`;
  const judged = latest.match(FINGERPRINT_LINE);
  if (!judged || judged[1] !== specPrint) {
    return '作り始めの判定は、今の仕様書とは違う版にした物。判定をやり直す（記録に「仕様書の指紋: 」の行が要る）';
  }
  return null;
}

/** 固められない理由を集める。空なら固めてよい */
export function findProblems({ specPath, dir }) {
  if (!existsSync(specPath)) return { problems: [`仕様書が無い: ${specPath}`], facts: {} };
  const specPrint = fingerprint(readText(specPath));
  const reports = listFiles(dir, /^attack-\d+\.md$/);
  const { problems, ids } = reportProblems(dir, reports);

  const sortFiles = listFiles(dir, /^(sort|writeback).*\.md$/);
  const sorts = readSorts(sortFiles.map((name) => readText(join(dir, name))));
  const unanswered = ids.filter((id) => !sorts.get(id)?.word);
  if (unanswered.length > 0) {
    problems.push(`仕分けの言葉が付いていない指摘が ${unanswered.length} 件: ${unanswered.join('、')}`);
  }
  const noReason = ids.filter((id) => sorts.get(id)?.word === '変えない' && sorts.get(id).note.length < 2);
  if (noReason.length > 0) {
    problems.push(`「変えない」に理由が無い指摘が ${noReason.length} 件: ${noReason.join('、')}`);
  }
  const startProblem = startCheckProblem(dir, specPrint);
  if (startProblem) problems.push(startProblem);
  return { problems, facts: { specPrint, reports, findings: ids.length } };
}

/** spec.lock の様子。ok でなければ reason に理由が入る。確かめられない時も ok にしない */
export function lockState({ specPath, lockPath }) {
  if (!existsSync(lockPath)) return { ok: false, reason: 'spec.lock が無い（仕様書が、まだ固まっていない）' };
  let locked;
  try {
    locked = JSON.parse(readText(lockPath)).fingerprint;
  } catch {
    return { ok: false, reason: 'spec.lock が読めない' };
  }
  if (!existsSync(specPath)) return { ok: false, reason: '固めた仕様書が無くなっている' };
  let current;
  try {
    current = fingerprint(readText(specPath));
  } catch {
    return { ok: false, reason: '仕様書が読めない' };
  }
  if (locked !== current) {
    return { ok: false, reason: '固めた後に、仕様書が変わっている（spec.lock の指紋と合わない）' };
  }
  return { ok: true, reason: '' };
}

function paths(opts) {
  const root = resolve(opts.root);
  return {
    root,
    specPath: resolve(root, opts.spec),
    dir: resolve(root, opts.dir),
    lockPath: resolve(root, opts.lock),
  };
}

function runFreeze(opts) {
  const p = paths(opts);
  const { problems, facts } = findProblems(p);
  if (problems.length > 0) {
    console.error('固められません。足りない物:');
    for (const problem of problems) console.error(`- ${problem}`);
    return 1;
  }
  const lock = {
    fingerprint: facts.specPrint,
    frozenAt: new Date().toISOString(),
    reports: facts.reports,
    findings: facts.findings,
  };
  writeFileSync(p.lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
  console.log(`固めました: ${relative(p.root, p.lockPath)}（報告 ${facts.reports.length} つ、指摘 ${facts.findings} 件）`);
  return 0;
}

function runCheck(opts) {
  const state = lockState(paths(opts));
  if (!state.ok) {
    console.error(`固まっていません: ${state.reason}`);
    return 1;
  }
  console.log('固まっています（spec.lock の指紋が、今の仕様書と合っている）');
  return 0;
}

function runHash(opts) {
  const p = paths(opts);
  if (!existsSync(p.specPath)) {
    console.error(`仕様書が無い: ${p.specPath}`);
    return 1;
  }
  console.log(fingerprint(readText(p.specPath)));
  return 0;
}

/** docs/ の中か、プロジェクトの外なら true（鍵の対象ではない） */
export function isOpenPath(root, filePath) {
  const rel = relative(root, resolve(root, filePath));
  const outside = rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
  if (outside) return true;
  return foldCase(rel.split(sep)[0]) === foldCase(OPEN_DIR);
}

/** フックの判断。止める時は理由の文を返し、通す時は null を返す */
export function hookVerdict(input, opts) {
  const p = paths(opts);
  const filePath = input?.tool_input?.file_path ?? input?.tool_input?.notebook_path;
  if (typeof filePath !== 'string' || filePath === '') return null;
  if (foldCase(resolve(p.root, filePath)) === foldCase(p.lockPath)) {
    return 'ABF の鍵: spec.lock は、`node scripts/spec-lock.mjs freeze` が書く物です。直接は書きません。記録がそろっていれば、freeze を動かしてください。';
  }
  if (isOpenPath(p.root, filePath)) return null;
  // 仕様書も spec.lock もまだ無い間（土日の試し作り）は、止めない
  if (!existsSync(p.specPath) && !existsSync(p.lockPath)) return null;
  const state = lockState(p);
  if (state.ok) return null;
  return [
    `ABF の鍵: ${state.reason}。`,
    `固まるまで、AI が書けるのは ${OPEN_DIR}/ の中だけです。`,
    '攻撃2回と仕分け、作り始めの判定がそろったら、`node scripts/spec-lock.mjs freeze` を動かします。',
    'spec.lock を直接書いたり、この鍵を外したりはしません。足りない物が分からない時は、止まって、聞いてください。',
  ].join('\n');
}

function git(root, args) {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function mergeBaseOf(root, base) {
  return git(root, ['merge-base', base, 'HEAD']).trim();
}

/** 分かれた所の時点で、そのファイルがあったか */
function existedAt(root, commit, filePath) {
  const rel = relative(root, filePath).split(sep).join('/');
  try {
    git(root, ['cat-file', '-e', `${commit}:./${rel}`]);
    return true;
  } catch {
    return false;
  }
}

/** base と分かれた所から後に変わったファイル（コミット済み・コミット前・新しいファイル）を集める。移したファイルは、移す前と後の両方 */
export function changedFiles(root, mergeBase) {
  const diff = git(root, ['diff', '--name-only', '--no-renames', '--relative', '-z', mergeBase]);
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '-z']);
  return [...new Set(`${diff}${untracked}`.split(' ').filter(Boolean))];
}

function runGuard(opts) {
  const p = paths(opts);
  const hasFiles = existsSync(p.specPath) || existsSync(p.lockPath);
  let mergeBase;
  try {
    mergeBase = mergeBaseOf(p.root, opts.base);
  } catch (error) {
    if (!hasFiles) {
      // 比べる相手が無く、仕様書も spec.lock も無い。試し作りの段と見て通す
      console.log(`仕様書がまだ無いので、通します（${opts.base} とは比べられませんでした）`);
      return 0;
    }
    console.error(`ABF の検査: ${opts.base} と比べられませんでした。${opts.base} が手元にあるかを確かめてください（CI では履歴を全部取る）。`);
    console.error(String(error.stderr || error.message).trim());
    return 1;
  }
  let state;
  if (hasFiles) {
    state = lockState(p);
  } else if (existedAt(p.root, mergeBase, p.specPath) || existedAt(p.root, mergeBase, p.lockPath)) {
    state = { ok: false, reason: '仕様書が、この枝で消されている' };
  } else {
    console.log('仕様書がまだ無いので、通します');
    return 0;
  }
  if (state.ok) {
    console.log('固まっています');
    return 0;
  }
  const outside = changedFiles(p.root, mergeBase).filter((name) => !isOpenPath(p.root, name));
  if (outside.length === 0) {
    console.log(`固まっていませんが、変わったのは ${OPEN_DIR}/ の中だけなので、通します`);
    return 0;
  }
  console.error(`ABF の検査: ${state.reason}。`);
  console.error(`固まるまで、${OPEN_DIR}/ の外は変えられません。変わっているファイル（${outside.length} 件）:`);
  for (const name of outside.slice(0, 20)) console.error(`- ${name}`);
  if (outside.length > 20) console.error(`- ほか ${outside.length - 20} 件`);
  console.error('仕様書を固めてから（`node scripts/spec-lock.mjs freeze`）、もう一度動かしてください。');
  return 1;
}

function runHook(opts) {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return 0; // フックへの入力が読めない時は止めない（鍵のせいで、何も出来なくなるのを避ける）
  }
  let reason;
  try {
    reason = hookVerdict(input, opts);
  } catch (error) {
    reason = `ABF の鍵: 固まっているかを確かめられませんでした（${error.message}）。止まって、人に聞いてください。`;
  }
  if (reason === null) return 0;
  console.error(reason);
  return 2; // Claude Code は、終了コード 2 でその操作を止める
}

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  const commands = { freeze: runFreeze, check: runCheck, hash: runHash, hook: runHook, guard: runGuard };
  const run = commands[parsed.command];
  if (!run) {
    console.error('使い方: node scripts/spec-lock.mjs <freeze|check|hash|hook|guard> [--root . --spec docs/spec.md --dir docs/spec-attack --lock docs/spec.lock --base origin/main]');
    return 1;
  }
  return run(parsed.opts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}

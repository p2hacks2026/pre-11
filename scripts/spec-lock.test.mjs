// spec-lock.mjs のテスト。動かし方: node --test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fingerprint, parseSortLine } from './spec-lock.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'spec-lock.mjs');
const SPEC = '# 仕様書: 例\n\n## 一文で\n押すと色が出る。\n';

/** 固められる状態のリポジトリを、一時フォルダに作る。over で一部を差し替える */
function makeRepo(over = {}) {
  const root = mkdtempSync(join(tmpdir(), 'spec-lock-'));
  const files = {
    'docs/spec.md': SPEC,
    'docs/spec-attack/attack-1.md': '**Y1**\n- ずれ: …\n\n**A1**\n- 無い物: …\n',
    'docs/spec-attack/attack-2.md': '**B1** ズル: …\n',
    'docs/spec-attack/sort-1.md': '| 指摘 | 仕分け | 書いた所 |\n|---|---|---|\n| Y1 | 足す | 「一文で」 |\n| A1 | 変えない | 確かめるほどではないため |\n',
    'docs/spec-attack/sort-2.md': '| B1 | 未定 | 「まだ決めていないこと」 |\n',
    'docs/spec-attack/start-check-1.md': `仕様書の指紋: \`${fingerprint(SPEC)}\`\n\n判定: 作り始められる\n`,
    ...over,
  };
  for (const [name, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text, 'utf8');
  }
  return root;
}

function run(root, command, stdin) {
  return spawnSync(process.execPath, [SCRIPT, command, '--root', root], { input: stdin, encoding: 'utf8' });
}

function hook(root, filePath) {
  return run(root, 'hook', JSON.stringify({ tool_name: 'Write', tool_input: { file_path: filePath } }));
}

function withRepo(over, body) {
  const root = makeRepo(over);
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('そろっていれば固まり、spec.lock が出来る', () => {
  withRepo({}, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(root, 'docs/spec.lock')));
    assert.equal(run(root, 'check').status, 0);
  });
});

test('仕分けの言葉が付いていない指摘があると、番号が出て、固まらない', () => {
  withRepo({ 'docs/spec-attack/sort-2.md': '| B1 | 返事はまだ | 足すかもしれない |\n' }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /B1/);
    assert.ok(!existsSync(join(root, 'docs/spec.lock')));
  });
});

test('攻撃の報告が1つだと、固まらない', () => {
  withRepo({ 'docs/spec-attack/attack-2.md': null, 'docs/spec-attack/sort-2.md': null }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /攻撃の報告が足りない: attack-2\.md/);
  });
});

test('「変えない」に理由が無いと、固まらない', () => {
  withRepo({ 'docs/spec-attack/sort-1.md': '| Y1 | 足す | 「一文で」 |\n| A1 | 変えない | |\n' }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /理由が無い.*A1/);
  });
});

test('作り始めの判定が「作り始められない」だと、固まらない', () => {
  const failed = `仕様書の指紋: \`${fingerprint(SPEC)}\`\n\n判定: 作り始められない\n`;
  withRepo({ 'docs/spec-attack/start-check-1.md': failed }, (root) => {
    assert.equal(run(root, 'freeze').status, 1);
  });
});

test('判定の後に仕様書を直すと、固まらない', () => {
  withRepo({ 'docs/spec.md': `${SPEC}\n足した文。\n` }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /違う版/);
  });
});

test('固まるまで、docs の外への書き込みは止まり、docs の中は通る', () => {
  withRepo({}, (root) => {
    const outside = hook(root, join(root, 'src', 'app.js'));
    assert.equal(outside.status, 2);
    assert.match(outside.stderr, /spec\.lock が無い/);
    assert.equal(hook(root, join(root, 'docs', 'spec.md')).status, 0);
    assert.equal(hook(root, 'docs/notes/memo.md').status, 0);
  });
});

test('固めた後は、docs の外にも書ける。仕様書を直すと、また止まる', () => {
  withRepo({}, (root) => {
    assert.equal(run(root, 'freeze').status, 0);
    assert.equal(hook(root, join(root, 'src', 'app.js')).status, 0);
    writeFileSync(join(root, 'docs/spec.md'), `${SPEC}!`, 'utf8');
    const blocked = hook(root, join(root, 'src', 'app.js'));
    assert.equal(blocked.status, 2);
    assert.match(blocked.stderr, /仕様書が変わっている/);
    assert.equal(hook(root, join(root, 'docs', 'spec.md')).status, 0);
  });
});

test('仕様書がまだ無い間は、止めない', () => {
  withRepo({ 'docs/spec.md': null }, (root) => {
    assert.equal(hook(root, join(root, 'src', 'app.js')).status, 0);
  });
});

test('AI は spec.lock を書けない（固まる前も後も）', () => {
  withRepo({}, (root) => {
    assert.equal(hook(root, join(root, 'docs', 'spec.lock')).status, 2);
    assert.equal(run(root, 'freeze').status, 0);
    assert.equal(hook(root, 'docs/spec.lock').status, 2);
  });
});

test('docs の外へ抜ける書き方（docs/../src）は、外として扱う', () => {
  withRepo({}, (root) => {
    assert.equal(hook(root, 'docs/../src/app.js').status, 2);
  });
});

test('改行が CRLF でも、指紋は同じ', () => {
  assert.equal(fingerprint('a\r\nb\r\n'), fingerprint('a\nb\n'));
});

test('仕分けの行を読む（表の行と、ふつうの行）', () => {
  assert.deepEqual(parseSortLine('| C1 | 足す（言葉の意味） | 決まりに足した |'), { id: 'C1', word: '足す', note: '決まりに足した' });
  assert.deepEqual(parseSortLine('| C1 | （定義を足す） | 決まりに足した |'), { id: 'C1', word: null, note: '決まりに足した' });
  assert.deepEqual(parseSortLine('| C4 | 返事はまだ | 案を足すかも |'), { id: 'C4', word: null, note: '案を足すかも' });
  assert.deepEqual(parseSortLine('- A4 変えない（そこまで確かめなくてよい）'), { id: 'A4', word: '変えない', note: 'そこまで確かめなくてよい' });
  assert.equal(parseSortLine('ふつうの文。足す。'), null);
});

// ここから下は、Codex の点検（docs/reviews/2026-12-04_codex_docs_abf-spec-of-spec.md）の指摘を再現するテスト

test('番号の無い報告は、指摘0件として通さない（「指摘: 無い」と書いてあれば通す）', () => {
  withRepo({ 'docs/spec-attack/attack-2.md': '弱い所が3つありました。\n', 'docs/spec-attack/sort-2.md': null }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /attack-2\.md/);
  });
  withRepo({ 'docs/spec-attack/attack-2.md': '指摘: 無い\n', 'docs/spec-attack/sort-2.md': null }, (root) => {
    assert.equal(run(root, 'freeze').status, 0);
  });
});

test('固めた後に仕様書が無くなったら、docs の外への書き込みを止める', () => {
  withRepo({}, (root) => {
    assert.equal(run(root, 'freeze').status, 0);
    rmSync(join(root, 'docs/spec.md'));
    assert.equal(hook(root, join(root, 'src', 'app.js')).status, 2);
  });
});

test('2つの報告で同じ番号を使っていたら、固まらない', () => {
  withRepo({ 'docs/spec-attack/attack-2.md': '**Y1** 別の指摘\n', 'docs/spec-attack/sort-2.md': null }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /番号が重なっている.*Y1/);
  });
});

test('後の記録で「返事はまだ」に戻した指摘は、返事が無い物として数える', () => {
  withRepo({ 'docs/spec-attack/sort-2.md': '| B1 | 未定 | 表に置いた |\n| Y1 | 返事はまだ | 考え直す |\n' }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Y1/);
  });
});

test('「足すか検討中」は、仕分けの言葉として数えない', () => {
  withRepo({ 'docs/spec-attack/sort-2.md': '| B1 | 足すか検討中 | まだ |\n' }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /B1/);
  });
  assert.equal(parseSortLine('B1 足すか検討中'), null);
  assert.deepEqual(parseSortLine('| Y1 | 足す（仕組みに） | 決まりに足した |'), { id: 'Y1', word: '足す', note: '決まりに足した' });
});

test('attack-1.md が無く、attack-2.md と attack-3.md だけでは、固まらない', () => {
  withRepo({ 'docs/spec-attack/attack-1.md': null, 'docs/spec-attack/attack-3.md': '**Y1**\n**A1**\n' }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /attack-1\.md/);
  });
});

test('仕様書が読めない時（フォルダになっている）も、フックは止める', () => {
  withRepo({ 'docs/spec.md': null, 'docs/spec.md/x.txt': 'x', 'docs/spec.lock': '{"fingerprint":"0"}\n' }, (root) => {
    assert.equal(hook(root, join(root, 'src', 'app.js')).status, 2);
  });
});

test('作り始めの判定は、回数のいちばん大きい物を見る（9 より 10）', () => {
  const pass = `仕様書の指紋: \`${fingerprint(SPEC)}\`\n\n判定: 作り始められる\n`;
  const fail = `仕様書の指紋: \`${fingerprint(SPEC)}\`\n\n判定: 作り始められない\n`;
  withRepo({ 'docs/spec-attack/start-check-1.md': null, 'docs/spec-attack/start-check-9.md': fail, 'docs/spec-attack/start-check-10.md': pass }, (root) => {
    assert.equal(run(root, 'freeze').status, 0);
  });
});

test('名前が .. で始まるフォルダは、プロジェクトの外として扱わない', () => {
  withRepo({}, (root) => {
    assert.equal(hook(root, join(root, '..cache', 'a.js')).status, 2);
  });
});

// ここから下は、PR の検査（guard）。固まっていない間に docs の外を変えた枝を、check で落とす（D116）

function git(root, ...args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
}

/** main に最初のコミットがあり、作業の枝 work に居る状態の git リポジトリを作る */
function withGitRepo(over, body) {
  withRepo(over, (root) => {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.email', 'test@example.com');
    git(root, 'config', 'user.name', 'test');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    git(root, 'checkout', '-q', '-b', 'work');
    body(root);
  });
}

function guard(root, base = 'main') {
  return spawnSync(process.execPath, [SCRIPT, 'guard', '--root', root, '--base', base], { encoding: 'utf8' });
}

function addFile(root, name, text = 'x\n') {
  mkdirSync(dirname(join(root, name)), { recursive: true });
  writeFileSync(join(root, name), text, 'utf8');
}

test('guard: 固まっていない間に、docs の外を変えた枝は落ちる（ファイル名が出る）', () => {
  withGitRepo({}, (root) => {
    addFile(root, 'src/app.js');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'code');
    const result = guard(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /src\/app\.js/);
  });
});

test('guard: コミットしていない新しいファイルも拾う', () => {
  withGitRepo({}, (root) => {
    addFile(root, 'src/new.js');
    const result = guard(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /src\/new\.js/);
  });
});

test('guard: 固まっていなくても、変えたのが docs の中だけなら通る', () => {
  withGitRepo({}, (root) => {
    addFile(root, 'docs/notes/memo.md');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'docs');
    assert.equal(guard(root).status, 0);
  });
});

test('guard: 固まっていれば、docs の外を変えても通る', () => {
  withGitRepo({}, (root) => {
    assert.equal(run(root, 'freeze').status, 0);
    addFile(root, 'src/app.js');
    assert.equal(guard(root).status, 0);
  });
});

test('guard: 仕様書がまだ無い間は、通す', () => {
  withGitRepo({ 'docs/spec.md': null }, (root) => {
    addFile(root, 'src/app.js');
    assert.equal(guard(root).status, 0);
  });
});

test('guard: 比べる相手の枝が無い時は、通さずに理由を出す', () => {
  withGitRepo({}, (root) => {
    addFile(root, 'src/app.js');
    const result = guard(root, 'origin/main');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /origin\/main/);
  });
});

// ここから下は、Codex の2回目の点検（docs/reviews/2026-12-04_codex_docs_abf-spec-of-spec-2.md）の指摘を再現するテスト

test('guard: docs の外のファイルを docs の中へ移した枝も、落ちる（移す前の名前が出る）', () => {
  withGitRepo({ 'src/old.js': 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\n' }, (root) => {
    git(root, 'mv', 'src/old.js', 'docs/old.js');
    git(root, 'commit', '-q', '-m', 'move');
    const result = guard(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /src\/old\.js/);
  });
});

test('guard: 固まっていない仕様書を、この枝で消しても、通さない', () => {
  withGitRepo({}, (root) => {
    git(root, 'rm', '-q', 'docs/spec.md');
    addFile(root, 'src/app.js');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'remove spec');
    const result = guard(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /src\/app\.js/);
  });
});

test('1つの報告の中で同じ番号を2回使っていたら、固まらない', () => {
  withRepo({ 'docs/spec-attack/attack-2.md': '**B1** ズル1\n\n**B1** ズル2\n' }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /番号が重なっている.*B1/);
  });
});

test('ふつうの行の「Y1: 返事はまだ」でも、前の返事を取り消す', () => {
  withRepo({ 'docs/spec-attack/sort-2.md': '| B1 | 未定 | 表に置いた |\n\n- Y1: 返事はまだ（考え直す）\n' }, (root) => {
    const result = run(root, 'freeze');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Y1/);
  });
  assert.deepEqual(parseSortLine('- Y1: 返事はまだ（考え直す）'), { id: 'Y1', word: null, note: '' });
  assert.equal(parseSortLine('- Y1: 頼む文の中身は、本人は言っていない。足す時に書いた'), null);
});

test('フックが止める時の文は、freeze を動かすのを人に限らない（AI が動かす）', () => {
  withRepo({}, (root) => {
    const outside = hook(root, join(root, 'src', 'app.js'));
    assert.equal(outside.status, 2);
    assert.match(outside.stderr, /spec-lock\.mjs freeze/);
    assert.doesNotMatch(outside.stderr, /人が/);
    const lock = hook(root, join(root, 'docs', 'spec.lock'));
    assert.equal(lock.status, 2);
    assert.match(lock.stderr, /直接は書きません/);
    assert.doesNotMatch(lock.stderr, /人が/);
  });
});

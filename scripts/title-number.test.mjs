// title-number.mjs のテスト。動かし方: node --test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closingIssueOf, numberedTitle, planFor, stripNumber, targetOf } from './title-number.mjs';

test('題の頭に、番号を付ける', () => {
  assert.equal(numberedTitle('決まり「場の作り方」', 14), '#14 決まり「場の作り方」');
  assert.equal(numberedTitle('  `check` と CI を作る ', 7), '#7 `check` と CI を作る');
});

test('もう番号が付いている題は、変わらない（2つ重ねない）', () => {
  assert.equal(numberedTitle('#14 決まり「場の作り方」', 14), '#14 決まり「場の作り方」');
});

test('違う番号や、重なった番号や、ちがう書き方は、正しい番号1つに付け直す', () => {
  assert.equal(numberedTitle('#15 決まり「場の作り方」', 14), '#14 決まり「場の作り方」');
  assert.equal(numberedTitle('#14 #14 決まり「場の作り方」', 14), '#14 決まり「場の作り方」');
  assert.equal(numberedTitle('#14: 決まり「場の作り方」', 14), '#14 決まり「場の作り方」');
  assert.equal(numberedTitle('#14　決まり「場の作り方」', 14), '#14 決まり「場の作り方」');
  assert.equal(numberedTitle('#14決まり「場の作り方」', 14), '#14 決まり「場の作り方」');
});

test('題の途中の番号は、そのまま残す', () => {
  assert.equal(stripNumber('【マージしない】#7 の AT-2 の確かめ用'), '【マージしない】#7 の AT-2 の確かめ用');
  assert.equal(numberedTitle('決まり「「!」を足す」（#19 の後）', 22), '#22 決まり「「!」を足す」（#19 の後）');
});

test('題が番号だけの時は、番号だけにする', () => {
  assert.equal(numberedTitle('#3', 14), '#14');
  assert.equal(numberedTitle('', 14), '#14');
});

test('PR の本文から、閉じる Issue の番号を読む', () => {
  assert.equal(closingIssueOf('## 関連 Issue\nCloses #14\n'), 14);
  assert.equal(closingIssueOf('closes #7'), 7);
  assert.equal(closingIssueOf('Fixes #120 。'), 120);
  assert.equal(closingIssueOf('Resolved: #9'), 9);
});

test('閉じる Issue が書いていない本文は、null', () => {
  assert.equal(closingIssueOf('## 関連 Issue\nCloses #\n'), null);
  assert.equal(closingIssueOf('#14 を見てください'), null);
  assert.equal(closingIssueOf('Closes 14'), null);
  assert.equal(closingIssueOf(''), null);
  assert.equal(closingIssueOf(null), null);
});

test('ひな形の注（コメント）の中の Closes は、読まない', () => {
  assert.equal(closingIssueOf('<!-- 例: Closes #3 -->\nCloses #\n'), null);
  assert.equal(closingIssueOf('<!-- 例: Closes #3 -->\nCloses #14\n'), 14);
});

test('コードの例の中の Closes は、読まない', () => {
  assert.equal(closingIssueOf('本文に `Closes #3` と書くと、閉じる。\n\n## 関連 Issue\nCloses #14\n'), 14);
  assert.equal(closingIssueOf('```\nCloses #3\n```\n\nCloses #14\n'), 14);
  assert.equal(closingIssueOf('~~~md\nCloses #3\n~~~\n'), null);
  assert.equal(closingIssueOf('例: `Closes #3`'), null);
});

test('閉じる Issue が2つ書いてある時は、最初の1つ', () => {
  assert.equal(closingIssueOf('Closes #14\nCloses #15\n'), 14);
});

test('Issue を作った時: その Issue の番号を付ける', () => {
  assert.deepEqual(planFor({ issue: { number: 77, title: '題に番号を付ける' } }), { number: 77, title: '#77 題に番号を付ける' });
});

test('Issue: もう正しい番号が付いている時は、直さない', () => {
  assert.equal(planFor({ issue: { number: 77, title: '#77 題に番号を付ける' } }), null);
});

test('PR を作った時: 閉じる Issue の番号を付ける（PR 自身の番号ではない）', () => {
  const event = { pull_request: { number: 75, title: '決まり「場の作り方」', body: '## 関連 Issue\nCloses #14\n' } };
  assert.deepEqual(planFor(event), { number: 75, title: '#14 決まり「場の作り方」' });
});

test('PR: 閉じる Issue が無い時は、題を変えない（番号が付いていても、いなくても）', () => {
  assert.equal(planFor({ pull_request: { number: 5, title: '仕様書を5版に直す', body: 'Closes #\n' } }), null);
  assert.equal(planFor({ pull_request: { number: 5, title: '#3 仕様書を5版に直す', body: null } }), null);
});

test('PR: もう正しい番号が付いている時は、直さない', () => {
  assert.equal(planFor({ pull_request: { number: 75, title: '#14 決まり「場の作り方」', body: 'Closes #14' } }), null);
});

test('PR に付いた Issue のイベントと、関係ないイベントは、直さない', () => {
  assert.equal(planFor({ issue: { number: 75, title: '決まり「場の作り方」', pull_request: {} } }), null);
  assert.equal(planFor({}), null);
});

test('イベントから、直す相手（番号と、PR かどうか）を読む', () => {
  assert.deepEqual(targetOf({ issue: { number: 77, title: '古い題' } }), { number: 77, isPullRequest: false });
  assert.deepEqual(targetOf({ pull_request: { number: 78, title: '古い題', body: '' } }), { number: 78, isPullRequest: true });
  assert.equal(targetOf({ issue: { number: 78, pull_request: {} } }), null);
  assert.equal(targetOf({}), null);
});

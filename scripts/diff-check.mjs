// 直しの検算の道具: 画面の「直す前」と「直した後」のスクリーンショット（PNG）を2枚受けて、変わった所を数で出す。
// AI は呼ばない。位相限定相関法でずれを測り、大津の方法で変わった画素を分け、かたまりにして数える（diff-check-core.mjs）。
//
// 使い方:
//   node scripts/diff-check.mjs <前.png> <後.png> [--region x,y,width,height] [--window 256] [--no-retry]
//
//   --region  頼んだ所を、絵の左上からの割合（0〜1）で渡す。例: --region 0.1,0.2,0.3,0.05
//             「その中が変わったか」と「その外で変わった所の数」を分けて出す。
//             場所は、直す前の絵の上で渡す。後の絵では、画素ごとに測ったずれの分だけ動かして見る（動いた先の四角も出す）。
//   --window  窓の一辺（2 の累乗、32 以上。既定 128）。窓を動かす幅は、その半分。測れるずれは ±(窓の半分 − 1) まで。
//             画面の倍率 2 で撮った絵（CSS の 40 画素が 80 画素になる）で、大きく動いた時は 256 にする。
//   --no-retry 「判定できない」窓の試し直しをしない（#101 と同じ動き。試し直しの前と後を比べる時に使う）
//
// 出す物:
//   標準出力   結果の JSON（窓ごとのずれと点検の値 windows、変わった所の四角 changes、判定できた面積の割合
//              judgedFraction、見ていない所の四角 unseen、試し直しの結果 retry、場所の結果 region など）。
//              ファイルに残す時は `> result.json`
//   標準エラー 人が読める数行のまとめ
//
// 終わり方: 測れたら 0（変わった所があっても 0）。読めない絵、大きさの違う絵、使い方の誤りは、理由の文を出して 1。
//
// 読める PNG: 8ビットの、色の型 0（灰色）・2（RGB）・6（RGBA）。同じ大きさの2枚。
// 測るのは、窓ごとの平行なずれだけ（伸び縮み・回転は測らない）。ずれは明るさで測り、差は R・G・B の差の大きい方で取る。
// 「判定できない」窓（点検を通らない窓）の中は、当てずっぽうで比べない。その分は judgedFraction が下がる。
// 条件の値と理由は、diff-check-core.mjs の DEFAULTS に書いてある。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { measureChanges } from './diff-check-core.mjs';
import { decodePng } from './diff-check-png.mjs';

const USAGE = '使い方: node scripts/diff-check.mjs <前.png> <後.png> [--region x,y,width,height] [--window 256] [--no-retry]';

/** コマンドの引数を読む。誤りは Error を投げる */
export function parseArgs(argv) {
  const files = [];
  let region = null;
  let windowSize = null;
  let retry = true;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--region') {
      const value = argv[++i];
      if (value === undefined) throw new Error(`--region の後に、x,y,width,height を書いてください\n${USAGE}`);
      const parts = value.split(',').map((s) => s.trim());
      const nums = parts.map(Number);
      if (nums.length !== 4 || parts.some((s) => s === '') || nums.some((v) => !Number.isFinite(v))) {
        throw new Error(`--region は、4つの数（0〜1 の割合）をコンマで区切って書いてください（${value}）`);
      }
      region = { x: nums[0], y: nums[1], width: nums[2], height: nums[3] };
    } else if (arg === '--window') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 32 || (value & (value - 1)) !== 0) {
        throw new Error(`--window は、32 以上の 2 の累乗にしてください（${argv[i]}）`);
      }
      windowSize = value;
    } else if (arg === '--no-retry') {
      retry = false;
    } else if (arg.startsWith('--')) {
      throw new Error(`知らない指定です（${arg}）\n${USAGE}`);
    } else {
      files.push(arg);
    }
  }
  if (files.length !== 2) throw new Error(`絵を2枚（前と後）渡してください\n${USAGE}`);
  return { before: files[0], after: files[1], region, windowSize, retry };
}

function readPng(path, label) {
  let bytes;
  try {
    bytes = readFileSync(path);
  } catch (e) {
    throw new Error(`${label}の絵を読めません（${path}）: ${e.code ?? e.message}`);
  }
  try {
    return decodePng(bytes);
  } catch (e) {
    throw new Error(`${label}の絵（${path}）: ${e.message}`);
  }
}

/** 結果を、人が読める数行にする */
export function summaryLines(result) {
  const lines = [];
  const { windowCounts: c } = result;
  const total = c.ok + c.flat + c.unsure;
  const shifts = result.shifts.slice(0, 3).map((s) => `(${s.dx},${s.dy}) が ${s.windows} 窓`).join('、');
  lines.push(`窓 ${total} 個（${result.windowSize} 画素、${result.windowStep} おき）: ずれを測れた ${c.ok}、平らで変わらない ${c.flat}、判定できない ${c.unsure}`);
  lines.push(`ずれ: ${shifts || '測れた窓が無い'}`);
  const rt = result.retry;
  if (rt) {
    if (rt.skipped === 'disabled') lines.push('試し直し: しない（--no-retry）');
    else if (rt.skipped === 'low_judged') {
      lines.push(
        `試し直し: しない。判定できた面積が低い（${(rt.judgedBeforeRetry * 100).toFixed(1)}%）ので、試し直していません。` +
          '倍率 1 で撮るか、--window を大きくしてください',
      );
    } else if (rt.skipped === 'no_other_shift') lines.push('試し直し: しない（(0,0) のほかに測れたずれが無く、比べる相手が無い）');
    else if (!rt.performed) lines.push('試し直し: しない（試し直す区画が無い）');
    else {
      lines.push(`試し直し: 判定できない窓の区画 ${rt.blocksTried} 個を試し、${rt.blocksAdopted} 個でずれを決めた（窓 ${c.retried} 個）`);
      // 少ない窓のずれが、多くの区画で採られていないかを、読む人が見られるように
      for (const s of rt.shifts) lines.push(`  (${s.dx},${s.dy}): ${s.windows} 窓で測れた → ${s.blocksAdopted} 区画で採った`);
    }
  }
  lines.push(`判定できた面積: ${(result.judgedFraction * 100).toFixed(1)}%　差のしきい値: ${result.threshold.used}（大津 ${result.threshold.otsu}）`);
  lines.push(`変わった所: ${result.changes.length} 個（小さくて捨てた物 ${result.droppedSmall} 個）`);
  for (const b of result.changes.slice(0, 10)) {
    const where = b.inside === undefined ? '' : b.inside && b.outside ? '　場所をまたぐ' : b.inside ? '　場所の中' : '　場所の外';
    lines.push(`  x=${b.x} y=${b.y} 幅=${b.width} 高さ=${b.height}（${b.pixels} 画素）${where}`);
  }
  if (result.changes.length > 10) lines.push(`  ほか ${result.changes.length - 10} 個`);
  if (result.unseen) {
    const total = result.unseen.reduce((sum, b) => sum + b.pixels, 0);
    const share = ((total / (result.width * result.height)) * 100).toFixed(1);
    lines.push(`見ていない所: ${result.unseen.length} 個（合計 ${total} 画素、全体の ${share}%）。ここは比べていない`);
    for (const b of result.unseen.slice(0, 5)) lines.push(`  x=${b.x} y=${b.y} 幅=${b.width} 高さ=${b.height}（${b.pixels} 画素）`);
    if (result.unseen.length > 5) lines.push(`  ほか ${result.unseen.length - 5} 個`);
  }
  if (result.region) {
    const r = result.region;
    const state = r.changedInside === true ? '変わった' : r.changedInside === false ? '変わっていない' : '判定できない';
    lines.push(`場所の中: ${state}（比べられた所 ${(r.judgedFraction * 100).toFixed(1)}%）　場所の外で変わった所: ${r.outsideCount} 個`);
    if (r.movedBox) {
      const m = r.movedBox;
      const shifts = r.movedShifts.slice(0, 3).map((t) => `(${t.dx},${t.dy})`).join('、');
      const more = r.movedShifts.length > 3 ? ` ほか ${r.movedShifts.length - 3} 個` : '';
      lines.push(`場所の動いた先（後の絵）: x=${m.x} y=${m.y} 幅=${m.width} 高さ=${m.height}（ずれ ${shifts}${more}）`);
    } else {
      lines.push('場所の動いた先（後の絵）: 判定できないので、出さない');
    }
    if (r.unseenOutsideCount > 0) {
      lines.push(`注意: 場所の外に、見ていない所が ${r.unseenOutsideCount} 個（合計 ${r.unseenOutsidePixels} 画素）ある。そこで変わった物は、上の数に入っていない`);
    }
  }
  return lines;
}

export function run(argv) {
  const args = parseArgs(argv);
  const before = readPng(args.before, '前');
  const after = readPng(args.after, '後');
  if (before.width !== after.width || before.height !== after.height) {
    throw new Error(
      `絵の大きさが違います（前 ${before.width}×${before.height}、後 ${after.width}×${after.height}）。同じ大きさで撮ってください`,
    );
  }
  return measureChanges(before.luminance, after.luminance, before.width, before.height, {
    region: args.region ?? undefined,
    color: { before: before.rgb, after: after.rgb },
    settings: {
      ...(args.windowSize ? { windowSize: args.windowSize, windowStep: args.windowSize / 2 } : {}),
      retry: args.retry,
    },
  });
}

// このファイルを、直接動かした時だけ（テストから読み込んだ時は、動かさない）
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const result = run(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.stderr.write(`${summaryLines(result).join('\n')}\n`);
  } catch (e) {
    process.stderr.write(`測れませんでした: ${e.message}\n`);
    process.exitCode = 1;
  }
}

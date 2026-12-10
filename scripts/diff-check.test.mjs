// diff-check（直しの検算の道具）のテスト。動かし方: node --test scripts/diff-check.test.mjs
// 絵は、すべてテストの中で作る（種を決めた乱数の模様、四角、縞）。絵のファイルは、リポジトリに置かない。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { DEFAULTS, fft2d, labelBlobs, measureChanges, otsuThreshold } from './diff-check-core.mjs';
import { parseArgs, summaryLines } from './diff-check.mjs';
import { decodePng } from './diff-check-png.mjs';

const CLI = fileURLToPath(new URL('./diff-check.mjs', import.meta.url));

// ---------------------------------------------------------------- 絵を作る道具

/** 種を決めた乱数（mulberry32） */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 乱数の模様（明るさ 0〜255） */
function texture(width, height, seed) {
  const r = random(seed);
  const img = new Float32Array(width * height);
  for (let i = 0; i < img.length; i++) img[i] = Math.floor(r() * 256);
  return img;
}

/** 大きな絵から、(x0, y0) を左上にして切り出す */
function crop(src, srcWidth, x0, y0, width, height) {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + x] = src[(y0 + y) * srcWidth + x0 + x];
  return out;
}

/** 四角の中の色を変える（明るさに 128 を足して 256 で割った余り。どの画素も、差が 128 になる） */
function recolor(img, width, rect) {
  const out = Float32Array.from(img);
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) out[y * width + x] = (out[y * width + x] + 128) % 256;
  }
  return out;
}

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// ---------------------------------------------------------------- PNG を作る道具（テストの中だけ。node:zlib を使う）

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/**
 * PNG を作る。pixels は、1画素 channels バイトの並び。行ごとにフィルタ 0〜4 を順に使う（読む側の外し方を全部試すため）。
 */
function encodePng(width, height, colorType, pixels, { bitDepth = 8, interlace = 0, extra = [], padRows = 0 } = {}) {
  const channels = { 0: 1, 2: 3, 3: 1, 6: 4 }[colorType];
  const stride = width * channels;
  // padRows: 幅と高さより多い行を、わざと足す（壊れたファイルを作るため）
  const raw = Buffer.alloc((stride + 1) * (height + padRows));
  for (let y = 0; y < height; y++) {
    const filter = y % 5;
    raw[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const v = pixels[y * stride + x];
      const left = x >= channels ? pixels[y * stride + x - channels] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels] : 0;
      let pred = 0;
      if (filter === 1) pred = left;
      if (filter === 2) pred = up;
      if (filter === 3) pred = (left + up) >> 1;
      if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      raw[y * (stride + 1) + 1 + x] = (v - pred) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  ihdr[12] = interlace;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...extra.map(([type, data]) => chunk(type, data)),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 明るさの配列を、灰色の PNG にする */
function grayPng(img, width, height) {
  return encodePng(width, height, 0, Uint8Array.from(img, (v) => Math.round(v)));
}

// ---------------------------------------------------------------- 計算の部品

test('条件の値は、作り始める時に決めた値のまま', () => {
  assert.equal(DEFAULTS.minSharpness, 30);
  assert.equal(DEFAULTS.minPeakRatio, 2.0);
  assert.equal(DEFAULTS.minOtsuThreshold, 12);
  assert.equal(DEFAULTS.windowSize, 128);
  assert.equal(DEFAULTS.windowStep, 64);
  assert.equal(DEFAULTS.minBlobPixels, 40);
  // 点検の後で足した・直した値（PR の備考に書いた）
  assert.equal(DEFAULTS.mergeDistance, 7);
  assert.equal(DEFAULTS.repeatTolerance, 1);
  assert.equal(DEFAULTS.minRegionJudged, 0.9);
  // #103 試し直しの条件（計算を書く前に決めた値）
  assert.equal(DEFAULTS.retryBlockSize, 32);
  assert.equal(DEFAULTS.retryPixelTolerance, 12);
  assert.equal(DEFAULTS.retryMinMatch, 0.5);
  assert.equal(DEFAULTS.retryMinMargin, 0.2);
  assert.equal(DEFAULTS.retryMinValid, 0.5);
  // #103 結果を見た後に足した値（PR の備考に書いた）
  assert.equal(DEFAULTS.retryMinJudged, 0.5);
});

test('FFT は、そのまま計算した DFT と同じ値になり、逆変換で元に戻る', () => {
  const n = 8;
  const r = random(1);
  const re = Float64Array.from({ length: n * n }, () => r() * 10);
  const im = new Float64Array(n * n);
  const original = Float64Array.from(re);
  fft2d(re, im, n);
  for (const [u, v] of [[0, 0], [1, 0], [3, 5], [7, 7]]) {
    let sr = 0;
    let si = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const a = (-2 * Math.PI * (u * x + v * y)) / n;
        sr += original[y * n + x] * Math.cos(a);
        si += original[y * n + x] * Math.sin(a);
      }
    }
    assert.ok(Math.abs(re[v * n + u] - sr) < 1e-9, `実部 (${u},${v})`);
    assert.ok(Math.abs(im[v * n + u] - si) < 1e-9, `虚部 (${u},${v})`);
  }
  fft2d(re, im, n, true);
  for (let i = 0; i < n * n; i++) assert.ok(Math.abs(re[i] - original[i]) < 1e-9);
});

test('大津のしきい値は、2つの山の間に来る。分けられない時は 0', () => {
  const hist = new Float64Array(256);
  hist[10] = 500;
  hist[12] = 300;
  hist[200] = 100;
  hist[210] = 80;
  const t = otsuThreshold(hist);
  assert.ok(t >= 12 && t < 200, `しきい値 ${t}`);
  const flat = new Float64Array(256);
  flat[0] = 1000;
  assert.equal(otsuThreshold(flat), 0);
});

test('かたまり: 近い点はまとまり、離れた点は分かれる。画素の数は、印の付いた画素だけを数える', () => {
  const w = 20;
  const h = 10;
  const mask = new Uint8Array(w * h);
  mask[2 * w + 2] = 1;
  mask[2 * w + 5] = 1; // 3 画素離れている → まとまる
  mask[8 * w + 18] = 1; // 遠い → 別
  const { blobs } = labelBlobs(mask, w, h, 3);
  assert.equal(blobs.length, 2);
  assert.deepEqual(
    blobs.map((b) => [b.x, b.y, b.width, b.height, b.pixels]),
    [[2, 2, 4, 1, 2], [18, 8, 1, 1, 1]],
  );
  assert.equal(labelBlobs(mask, w, h, 0).blobs.length, 3);
});

test('かたまり: まとめる距離は、ちょうど merge まで（点検の後で足した）', () => {
  const w = 20;
  const h = 20;
  const count = (pairs) => {
    const mask = new Uint8Array(w * h);
    for (const [x, y] of pairs) mask[y * w + x] = 1;
    return labelBlobs(mask, w, h, 3).blobs.length;
  };
  assert.equal(count([[5, 5], [8, 5]]), 1, '横に 3');
  assert.equal(count([[5, 5], [9, 5]]), 2, '横に 4');
  assert.equal(count([[5, 5], [8, 8]]), 1, '斜めに 3');
  assert.equal(count([[5, 8], [8, 5]]), 1, '逆の斜めに 3');
  assert.equal(count([[5, 5], [9, 6]]), 2, '横に 4、縦に 1');
  assert.equal(count([[9, 5], [5, 7]]), 2, '左へ 4、下へ 2');
});

test('ずれの向き: 左へ 5、下へ 3 動かした絵は (-5, 3)', () => {
  const big = texture(300, 300, 11);
  const before = crop(big, 300, 40, 40, 192, 192);
  const after = crop(big, 300, 45, 37, 192, 192);
  const result = measureChanges(before, after, 192, 192);
  assert.deepEqual(result.shifts.map((s) => [s.dx, s.dy]), [[-5, 3]]);
});

// ---------------------------------------------------------------- 受け入れテスト項目

test('AT-1 模様の絵と、右へ 7、下へ 40 ずらした絵 → ずれ (7, 40)', () => {
  const W = 256;
  const H = 320;
  const big = texture(W + 60, H + 60, 1);
  // 後の (x, y) が、前の (x - 7, y - 40) と同じになるように切り出す
  const before = crop(big, W + 60, 10, 50, W, H);
  const after = crop(big, W + 60, 10 - 7, 50 - 40, W, H);
  const result = measureChanges(before, after, W, H);
  assert.equal(result.windowCounts.unsure, 0, '判定できない窓は無い');
  assert.deepEqual(result.shifts.map((s) => [s.dx, s.dy]), [[7, 40]]);
  for (const w of result.windows) {
    assert.ok(w.sharpness >= DEFAULTS.minSharpness && w.ratio >= DEFAULTS.minPeakRatio);
  }
  // 新しく見えた所（上の 40 行・左の 7 列）は、前の絵に無いので判定しない。それ以外は、変わっていない
  assert.equal(result.changes.length, 0);
  assert.ok(Math.abs(result.judgedFraction - ((W - 7) * (H - 40)) / (W * H)) < 0.001);
});

test('AT-2 同じ絵が2枚 → 変わった所は 0 個', () => {
  const img = texture(256, 256, 2);
  const result = measureChanges(img, Float32Array.from(img), 256, 256);
  assert.equal(result.changes.length, 0);
  assert.deepEqual(result.shifts.map((s) => [s.dx, s.dy]), [[0, 0]]);
  assert.equal(result.judgedFraction, 1);
});

const AT3 = (() => {
  const W = 256;
  const H = 256;
  const rect = { x: 150, y: 90, width: 40, height: 30 };
  const before = texture(W, H, 3);
  const after = recolor(before, W, rect);
  return { W, H, rect, before, after };
})();

test('AT-3 四角1つの色だけを変えた絵 → 変わった所が 1 個で、変えた四角と重なる', () => {
  const { W, H, rect, before, after } = AT3;
  const result = measureChanges(before, after, W, H);
  assert.equal(result.changes.length, 1);
  assert.ok(overlaps(result.changes[0], rect));
  assert.deepEqual(result.changes[0], { x: 150, y: 90, width: 40, height: 30, pixels: 1200 });
});

test('AT-4 途中に高さ 40 の帯を足して下を 40 下げ、四角1つの色を変えた絵 → 四角が出て、下がっただけの所は出ない', () => {
  const W = 256;
  const H = 512;
  const bandTop = 200;
  const bandHeight = 40;
  const before = texture(W, H, 4);
  const band = texture(W, bandHeight, 40);
  let after = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v;
      if (y < bandTop) v = before[y * W + x];
      else if (y < bandTop + bandHeight) v = band[(y - bandTop) * W + x];
      else v = before[(y - bandHeight) * W + x];
      after[y * W + x] = v;
    }
  }
  // 色を変える四角は、下がった所の中に置く（ずれ (0, 40) で比べないと、見つからない）
  const rect = { x: 120, y: 380, width: 40, height: 30 };
  after = recolor(after, W, rect);
  const result = measureChanges(before, after, W, H);

  const bandBox = { x: 0, y: bandTop, width: W, height: bandHeight };
  const onRect = result.changes.filter((b) => overlaps(b, rect));
  const onBand = result.changes.filter((b) => overlaps(b, bandBox) && !overlaps(b, rect));
  const wrong = result.changes.filter((b) => !overlaps(b, rect) && !overlaps(b, bandBox));
  // 色を変えた四角は、ちょうどその四角として出る
  assert.equal(onRect.length, 1);
  assert.deepEqual(onRect[0], { x: 120, y: 380, width: 40, height: 30, pixels: 1200 });
  // 足した帯そのものは、新しい中身なので、変わった所として出てよい（1 個）
  assert.equal(onBand.length, 1);
  // 下がっただけの所（帯にも四角にも重ならない所）は、出ない
  assert.equal(wrong.length, 0);
  // 限界の記録: 帯のかたまりが、帯の上下の境目からはみ出した行の数（誤って出た所）。0 にしようと作り込まない
  const band0 = onBand[0];
  const spillAbove = Math.max(0, bandTop - band0.y);
  const spillBelow = Math.max(0, band0.y + band0.height - (bandTop + bandHeight));
  assert.deepEqual({ spillAbove, spillBelow, wrongBoxes: wrong.length }, { spillAbove: 0, spillBelow: 0, wrongBoxes: 0 });
});

test('AT-5 同じ縞が繰り返すだけの絵が2枚 → ずれを採用せず、「判定できない」', () => {
  const W = 256;
  const H = 256;
  const img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img[y * W + x] = Math.floor(x / 8) % 2 === 0 ? 40 : 220;
  const result = measureChanges(img, Float32Array.from(img), W, H);
  assert.equal(result.windowCounts.ok, 0, 'ずれを採用した窓は無い');
  assert.equal(result.windowCounts.unsure, result.windows.length);
  for (const w of result.windows) {
    assert.equal(w.dx, null);
    assert.equal(w.dy, null);
  }
  assert.deepEqual(result.shifts, []);
  assert.equal(result.judgedFraction, 0);
  assert.equal(result.changes.length, 0);
});

test('AT-6 AT-3 の絵と、変えた四角を囲む場所 → 中が変わった、外で変わった所は 0 個', () => {
  const { W, H, before, after } = AT3;
  // 四角 (150, 90, 40, 30) を囲む場所（割合）
  const region = { x: 140 / W, y: 80 / H, width: 60 / W, height: 50 / H };
  const result = measureChanges(before, after, W, H, { region });
  assert.equal(result.region.changedInside, true);
  assert.equal(result.region.outsideCount, 0);
});

test('AT-7 AT-3 の絵と、変えていない所を囲む場所 → 中は変わっていない、外で変わった所は 1 個', () => {
  const { W, H, before, after } = AT3;
  const region = { x: 0.05, y: 0.6, width: 0.3, height: 0.3 };
  const result = measureChanges(before, after, W, H, { region });
  assert.equal(result.region.changedInside, false);
  assert.equal(result.region.outsideCount, 1);
});

test('色: 明るさのほぼ同じ色どうしの変更（青→赤）は、色を渡すと出る。明るさだけでは出ない', () => {
  const W = 192;
  const H = 192;
  const r = random(6);
  const rgbBefore = Uint8Array.from({ length: W * H * 3 }, () => Math.floor(r() * 256));
  const rect = { x: 60, y: 70, width: 40, height: 20 };
  const rgbAfter = Uint8Array.from(rgbBefore);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      const inRect = x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
      if (!inRect) continue;
      rgbBefore.set([30, 120, 220], p); // 青（明るさ 104.5）
      rgbAfter.set([220, 60, 60], p); // 赤（明るさ 107.8）
    }
  }
  const lum = (rgb) => Float32Array.from({ length: W * H }, (_, i) => 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2]);
  const before = lum(rgbBefore);
  const after = lum(rgbAfter);
  assert.equal(measureChanges(before, after, W, H).changes.length, 0, '明るさだけでは見えない（限界）');
  const withColor = measureChanges(before, after, W, H, { color: { before: rgbBefore, after: rgbAfter } });
  assert.deepEqual(withColor.changes, [{ ...rect, pixels: 800 }]);
  assert.throws(() => measureChanges(before, after, W, H, { color: { before: rgbBefore, after: new Uint8Array(3) } }), /色の配列の長さ/);
});

test('入力の誤り: 配列の長さ、小さすぎる絵、絵からはみ出す場所は、理由の文を付けて断る', () => {
  const img = texture(64, 64, 8);
  assert.throws(() => measureChanges(img, img, 64, 32), /配列の長さ/);
  assert.throws(() => measureChanges(new Float32Array(20 * 20), new Float32Array(20 * 20), 20, 20), /小さすぎます/);
  assert.throws(() => measureChanges(img, img, 64, 64, { region: { x: 0.5, y: 0.5, width: 0.6, height: 0.1 } }), /収まる/);
});

test('繰り返し: 同じ市松模様が2枚 → ずれを採用しない（点検の後で足した）', () => {
  const W = 256;
  const H = 256;
  const img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img[y * W + x] = (Math.floor(x / 10) + Math.floor(y / 10)) % 2 ? 230 : 30;
  const result = measureChanges(img, Float32Array.from(img), W, H);
  assert.equal(result.windowCounts.ok, 0);
  assert.ok(result.windows.every((w) => w.reason === 'repeated' || w.reason === 'second_peak'));
});

test('窓の半分ちょうどのずれは、向きが決まらないので採用しない（点検の後で足した）', () => {
  const big = texture(260, 200, 12);
  const before = crop(big, 260, 0, 0, 192, 192);
  const after = crop(big, 260, 32, 0, 192, 192); // 左へ 32。窓 64 の半分
  // ハン窓のため、半分ずれた窓の山は低く、ふつうは鋭さ（30）で落ちる。ここでは、半分の決まりだけを確かめるため、
  // 鋭さと 1番÷2番 の下限を 0 にする
  const settings = { windowSize: 64, windowStep: 32, minSharpness: 0, minPeakRatio: 0 };
  const result = measureChanges(before, after, 192, 192, { settings });
  assert.ok(result.windows.every((w) => w.status !== 'ok' || Math.abs(w.dx) !== 32));
  assert.ok(result.windows.some((w) => w.reason === 'out_of_range'));
  assert.ok(measureChanges(before, after, 192, 192, { settings: { windowSize: 64, windowStep: 32 } }).windows.every((w) => w.reason === 'not_sharp'), 'ふつうの条件では、鋭さで落ちる');
});

test('平ら: 明るさは平らでも色の違う模様は「平ら」にしない（点検の後で足した）', () => {
  const W = 192;
  const H = 192;
  // 青 (30,120,220) と 赤 (220,60,60) の縞（明るさは 104.5 と 107.8）を、右へ 5 動かす
  const paint = (offset) => {
    const rgb = new Uint8Array(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgb.set(Math.floor((x - offset + 1000) / 6) % 2 ? [30, 120, 220] : [220, 60, 60], (y * W + x) * 3);
    return rgb;
  };
  const rgbBefore = paint(0);
  const rgbAfter = paint(5);
  const lum = (rgb) => Float32Array.from({ length: W * H }, (_, i) => 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2]);
  const result = measureChanges(lum(rgbBefore), lum(rgbAfter), W, H, { color: { before: rgbBefore, after: rgbAfter } });
  assert.equal(result.windowCounts.flat, 0);
  assert.equal(result.changes.length, 0, '動いただけの縞を、変わった所と言わない');
});

test('場所: またぐかたまりは外にも数え、比べられない場所は「判定できない」、小数の誤差ではみ出さない（点検の後で足した）', () => {
  const { W, H, before, after } = AT3;
  // 四角 (150, 90, 40, 30) の左半分だけを囲む場所
  const half = measureChanges(before, after, W, H, { region: { x: 140 / W, y: 80 / H, width: 30 / W, height: 50 / H } });
  assert.equal(half.region.changedInside, true);
  assert.equal(half.region.outsideCount, 1);
  assert.deepEqual([half.changes[0].inside, half.changes[0].outside], [true, true]);

  // AT-1 と同じ下へ 40 のずれ。前の絵の下の 40 行は、後の絵の外へ出るので比べられない
  // 【#124 で直した】場所は前の絵の上の四角になったので、前の絵の下の 30 行で確かめる（前は、後の絵の上の 30 行で確かめていた）
  const big = texture(256, 360, 1);
  const shiftedBefore = crop(big, 256, 0, 40, 256, 256);
  const shiftedAfter = crop(big, 256, 0, 0, 256, 256);
  const bottom = measureChanges(shiftedBefore, shiftedAfter, 256, 256, { region: { x: 0, y: 226 / 256, width: 1, height: 30 / 256 } });
  assert.equal(bottom.region.judgedFraction, 0);
  assert.equal(bottom.region.changedInside, null);
  assert.equal(bottom.region.movedBox, null);

  const box = measureChanges(texture(100, 64, 13), texture(100, 64, 13), 100, 64, { region: { x: 0.1, y: 0, width: 0.2, height: 1 } }).region.box;
  assert.deepEqual(box, { x: 10, y: 0, width: 20, height: 64 });
});

test('大津: しきい値は、度数分布と同じ丸めた値で当てる（点検の後で足した）', () => {
  const W = 192;
  const H = 192;
  const r = random(14);
  const before = Float32Array.from({ length: W * H }, () => Math.floor(r() * 200));
  const after = before.map((v) => v + 20.25);
  for (let y = 60; y < 90; y++) for (let x = 60; x < 100; x++) after[y * W + x] = before[y * W + x] + 100;
  const result = measureChanges(before, after, W, H);
  assert.deepEqual(result.changes, [{ x: 60, y: 60, width: 40, height: 30, pixels: 1200 }]);
});

// ---------------------------------------------------------------- PNG の読み取り

test('PNG: 色の型 0・2・6 を、全部のフィルタの型で読める', () => {
  const w = 7;
  const h = 6;
  const r = random(5);
  const gray = Uint8Array.from({ length: w * h }, () => Math.floor(r() * 256));
  const rgb = Uint8Array.from({ length: w * h * 3 }, () => Math.floor(r() * 256));
  const rgba = Uint8Array.from({ length: w * h * 4 }, () => Math.floor(r() * 256));
  const g = decodePng(encodePng(w, h, 0, gray));
  assert.equal(g.width, w);
  assert.equal(g.height, h);
  assert.deepEqual(Array.from(g.luminance), Array.from(gray));
  assert.deepEqual(Array.from(g.rgb.subarray(0, 6)), [gray[0], gray[0], gray[0], gray[1], gray[1], gray[1]]);
  const c = decodePng(encodePng(w, h, 2, rgb));
  assert.deepEqual(Array.from(c.rgb), Array.from(rgb));
  for (let i = 0; i < w * h; i++) {
    const y = 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2];
    assert.ok(Math.abs(c.luminance[i] - y) < 1e-3);
  }
  const a = decodePng(encodePng(w, h, 6, rgba));
  for (let i = 0; i < w * h; i++) {
    const y = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    const al = rgba[i * 4 + 3] / 255;
    assert.ok(Math.abs(a.luminance[i] - (y * al + 255 * (1 - al))) < 1e-3);
  }
});

test('PNG: 読めない型・壊れたファイルは、理由の文を付けて断る', () => {
  const px = new Uint8Array(16);
  assert.throws(() => decodePng(Buffer.from('hello, not a png')), /PNG ではありません/);
  assert.throws(() => decodePng(encodePng(4, 4, 3, px)), /色の型 3/);
  assert.throws(() => decodePng(encodePng(4, 4, 0, px, { bitDepth: 16 })), /16 ビット/);
  assert.throws(() => decodePng(encodePng(4, 4, 0, px, { interlace: 1 })), /インターレース/);
  const broken = encodePng(4, 4, 0, px);
  broken[broken.length - 20] ^= 0xff; // IDAT の中を壊す
  assert.throws(() => decodePng(broken), /壊れています/);
  assert.throws(() => decodePng(encodePng(4, 4, 0, px).subarray(0, 30)), /途中で切れています/);
  // 点検の後で足した: 透明の色（tRNS）付き、幅と高さより多い絵のデータ
  assert.throws(() => decodePng(encodePng(4, 4, 2, new Uint8Array(48), { extra: [['tRNS', Buffer.from([0, 0, 0, 0, 0, 0])]] })), /tRNS/);
  assert.throws(() => decodePng(encodePng(4, 4, 0, px, { padRows: 1000 })), /幅と高さより多い/);
  assert.throws(() => decodePng(encodePng(4, 4, 0, px, { padRows: 1 })), /幅と高さより多い|長さが、幅と高さと合いません/);
});

// ---------------------------------------------------------------- コマンド

test('コマンドの引数: 2枚と場所を読み、誤りは断る', () => {
  assert.deepEqual(parseArgs(['a.png', 'b.png', '--region', '0.1,0.2,0.3,0.4']), {
    before: 'a.png',
    after: 'b.png',
    region: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
    windowSize: null,
    retry: true,
  });
  assert.equal(parseArgs(['a.png', 'b.png', '--no-retry']).retry, false);
  assert.equal(parseArgs(['a.png', 'b.png', '--window', '256']).windowSize, 256);
  assert.throws(() => parseArgs(['a.png', 'b.png', '--window', '100']), /2 の累乗/);
  assert.throws(() => parseArgs(['a.png', 'b.png', '--window', '16']), /2 の累乗/);
  assert.throws(() => parseArgs(['a.png']), /2枚/);
  assert.throws(() => parseArgs(['a.png', 'b.png', '--region', '0.1,0.2']), /4つの数/);
  assert.throws(() => parseArgs(['a.png', 'b.png', '--region', ',0,0.2,1']), /4つの数/);
  assert.throws(() => parseArgs(['a.png', 'b.png', '--nope']), /知らない指定/);
});

test('コマンド: 2枚の PNG を測り、JSON とまとめを出して 0 で終わる。AT-8 大きさ違い・PNG でない物は、理由を出して 0 でない終わり方', () => {
  const dir = mkdtempSync(join(tmpdir(), 'diff-check-'));
  try {
    const { W, H, before, after } = AT3;
    const a = join(dir, 'before.png');
    const b = join(dir, 'after.png');
    writeFileSync(a, grayPng(before, W, H));
    writeFileSync(b, grayPng(after, W, H));
    const ok = spawnSync(process.execPath, [CLI, a, b, '--region', `${140 / W},${80 / H},${60 / W},${50 / H}`], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    const json = JSON.parse(ok.stdout);
    assert.equal(json.changes.length, 1);
    assert.equal(json.region.changedInside, true);
    assert.match(ok.stderr, /変わった所: 1 個/);
    assert.match(ok.stderr, /場所の中: 変わった（比べられた所 100.0%）/);

    // AT-8: 大きさの違う絵
    const small = join(dir, 'small.png');
    writeFileSync(small, grayPng(texture(128, 128, 9), 128, 128));
    const diffSize = spawnSync(process.execPath, [CLI, a, small], { encoding: 'utf8' });
    assert.notEqual(diffSize.status, 0);
    assert.match(diffSize.stderr, /大きさが違います/);
    assert.equal(diffSize.stdout, '');

    // AT-8: PNG でないファイル
    const text = join(dir, 'not-png.png');
    writeFileSync(text, 'this is not a png');
    const notPng = spawnSync(process.execPath, [CLI, a, text], { encoding: 'utf8' });
    assert.notEqual(notPng.status, 0);
    assert.match(notPng.stderr, /PNG ではありません/);
    assert.doesNotMatch(notPng.stderr, /at .*\.mjs/, '落ちた時の呼び出しの跡を出さない');

    // 無いファイル
    const missing = spawnSync(process.execPath, [CLI, a, join(dir, 'missing.png')], { encoding: 'utf8' });
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /読めません/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ================================================================ #103 判定できなかった所を出し、試し直す

// AT-1 の絵での、試し直しで採ったずれ: [dx, dy, 測れた窓の数, 採った区画の数]（記録）
const RETRY_SHIFTS_AT1 = [[0, 0, 0, 16], [0, 40, 49, 39]];

/**
 * 390×844 の画面らしい絵（色）。上に動かない頭（高さ 56、(50,60,110)。右上に白い 5×5 の点が3つ）、
 * その下に字のような模様のカード3枚と、ボタン。
 * band: 頭のすぐ下（y=56）に高さ 40 の帯を入れ、下を全部 40 下げる。dots: 頭の点3つを残すか
 */
function headPage({ band, dots }) {
  const W = 390;
  const H = 844;
  const r = random(21);
  const base = new Uint8Array(W * (H + 40) * 3).fill(255);
  const rect = (x, y, w, h, c) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) base.set(c, (yy * W + xx) * 3);
  };
  rect(0, 0, W, 56, [50, 60, 110]);
  for (const x of [346, 356, 366]) rect(x, 26, 5, 5, [255, 255, 255]);
  for (const top of [80, 300, 520]) {
    rect(16, top, W - 32, 200, [210, 210, 210]);
    rect(18, top + 2, W - 36, 196, [255, 255, 255]);
    for (let line = 0; line < 8; line++) {
      let x = 30;
      const y0 = top + 16 + line * 22;
      while (x < W - 50) {
        const letters = 2 + Math.floor(r() * 6);
        for (let c = 0; c < letters; c++) {
          for (let k = 0; k < 12; k++) if (r() < 0.4) rect(x + (k % 3) * 2, y0 + Math.floor(k / 3) * 3, 2, 3, [40, 40, 40]);
          x += 8;
        }
        x += 8;
      }
    }
  }
  rect(24, 750, 160, 44, [30, 120, 220]); // ボタン
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const src = !band || y < 56 ? y : y < 96 ? -1 : y - 40;
      const c = src < 0 ? [255, 230, 150] : base.subarray((src * W + x) * 3, (src * W + x) * 3 + 3);
      out.set(c, (y * W + x) * 3);
    }
  }
  if (!dots) for (const x of [346, 356, 366]) for (let yy = 26; yy < 31; yy++) for (let xx = x; xx < x + 5; xx++) out.set([50, 60, 110], (yy * W + xx) * 3);
  return out;
}

const luminanceOf = (rgb) =>
  Float32Array.from({ length: rgb.length / 3 }, (_, i) => 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2]);

function measureColor(rgbBefore, rgbAfter, width, height, options = {}) {
  return measureChanges(luminanceOf(rgbBefore), luminanceOf(rgbAfter), width, height, {
    ...options,
    color: { before: rgbBefore, after: rgbAfter },
  });
}

const HEAD = (() => {
  const before = headPage({ band: false, dots: true });
  return {
    before,
    after: headPage({ band: true, dots: false }), // 帯を入れ、点3つを消した
    bandOnly: headPage({ band: true, dots: true }), // 帯だけ
    dotsBox: { x: 346, y: 26, width: 25, height: 5 },
    head: { x: 0, y: 0, width: 390, height: 56 },
  };
})();

test('#103 AT-1 動かない頭の点3つを消し、頭の下に帯を入れた絵 → 点のあった所に、変わった所が出る', () => {
  const { before, after, dotsBox } = HEAD;
  const without = measureColor(before, after, 390, 844, { settings: { retry: false } });
  const result = measureColor(before, after, 390, 844);
  // 試し直す前（#101 の動き）は、いちばん上の段の窓が「判定できない」になり、点を見落としていた
  assert.equal(without.changes.filter((b) => overlaps(b, dotsBox)).length, 0, '試し直す前は見落とす（#103 の発端）');
  assert.ok(without.windows.filter((w) => w.y === 0).every((w) => w.status === 'unsure'));
  // 試し直した後は、点の所がちょうど出る
  assert.deepEqual(result.changes.filter((b) => overlaps(b, dotsBox)), [{ ...dotsBox, pixels: 75 }]);
  assert.ok(result.windowCounts.retried > 0);
  // 記録: 判定できた面積（試し直しの前 → 後）と、変わった所の数
  assert.deepEqual(
    { before: without.judgedFraction, after: result.judgedFraction, changesBefore: without.changes.length, changesAfter: result.changes.length },
    { before: 0.758, after: 0.865, changesBefore: 0, changesAfter: 1 },
  );
  // 試し直しで決めた区画は、測れたずれと見分けられる（窓の status は unsure のまま、retry.blocks にずれ）
  const top = result.windows.find((w) => w.x === 0 && w.y === 0);
  assert.equal(top.status, 'unsure');
  assert.equal(top.dx, null);
  assert.ok(top.retry.blocks.some((b) => b.dx === 0 && b.dy === 0));
  assert.deepEqual(result.retry.candidates, [{ dx: 0, dy: 0 }, { dx: 0, dy: 40 }]);
  // 採ったずれごとに、何窓で測れたずれか・何区画で採ったか（記録）
  assert.equal(result.retry.performed, true);
  assert.deepEqual(
    result.retry.shifts.map((v) => [v.dx, v.dy, v.windows, v.blocksAdopted]),
    RETRY_SHIFTS_AT1,
  );
  assert.ok(summaryLines(result).includes('  (0,40): 49 窓で測れた → ' + RETRY_SHIFTS_AT1[1][3] + ' 区画で採った'));
});

test('#103 AT-2 AT-1 の2枚と、変えていないボタンを囲む場所 → 中は変わっていない、外に頭の点の所が入る', () => {
  const { before, after, dotsBox } = HEAD;
  // ボタン（前の絵では x=24 y=750 幅=160 高さ=44。後の絵では 40 下がる）を囲む場所
  // 【#124 で直した】場所は前の絵の上の四角になったので、前の絵の座標で渡す（前は、後の絵の座標 y=782 で渡していた）
  const region = { x: 16 / 390, y: 742 / 844, width: 176 / 390, height: 60 / 844 };
  const result = measureColor(before, after, 390, 844, { region });
  assert.equal(result.region.changedInside, false);
  assert.deepEqual(result.region.movedBox, { x: 16, y: 782, width: 176, height: 60 });
  const dots = result.changes.filter((b) => overlaps(b, dotsBox));
  assert.equal(dots.length, 1);
  assert.equal(dots[0].outside, true);
  assert.ok(result.region.outsideCount >= 1);
  // 場所の外に見ていない所が残る時は、まとめにその事が1行出る
  assert.ok(result.region.unseenOutsideCount > 0);
  assert.ok(summaryLines(result).some((l) => /^注意: 場所の外に、見ていない所が \d+ 個/.test(l)));
});

test('#103 AT-3 帯だけを入れた絵（点は残る） → 頭の中に、変わった所は出ない（試し直しが誤りを増やさない）', () => {
  const { before, bandOnly, head } = HEAD;
  const without = measureColor(before, bandOnly, 390, 844, { settings: { retry: false } });
  const result = measureColor(before, bandOnly, 390, 844);
  assert.equal(result.changes.filter((b) => overlaps(b, head)).length, 0);
  // 記録: 変わった所の数は、試し直しの前と後で同じ（0 → 0）
  assert.deepEqual({ before: without.changes.length, after: result.changes.length }, { before: 0, after: 0 });
});

test('#103 AT-4 判定できない窓が残る2枚（縞） → 見ていない所の四角が返り、まとめに出る', () => {
  const W = 256;
  const H = 256;
  const img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img[y * W + x] = Math.floor(x / 8) % 2 === 0 ? 40 : 220;
  const result = measureChanges(img, Float32Array.from(img), W, H);
  assert.deepEqual(result.unseen, [{ x: 0, y: 0, width: 256, height: 256, pixels: 256 * 256 }]);
  assert.equal(result.retry.skipped, 'no_other_shift', '比べる相手のずれが無いので、試し直さない');
  assert.ok(summaryLines(result).some((l) => l.startsWith('見ていない所: 1 個（合計 65536 画素、全体の 100.0%）')));
  // 試し直しは、縞を (0,0) と決めない（#101 の AT-5 を壊さない）
  assert.equal(result.windowCounts.ok, 0);
  assert.equal(result.judgedFraction, 0);
});

test('#103 AT-5 判定できない窓で、試したどのずれでも差が大きい → 「判定できない」のまま', () => {
  const W = 256;
  const H = 384;
  const big = texture(W, H + 40, 31);
  const before = crop(big, W, 0, 40, W, H);
  const after = crop(big, W, 0, 0, W, H); // 全体が下へ 40
  // 右下（x 128〜、y 192〜）を、どこにも無い新しい模様にする
  const fresh = texture(128, 192, 32);
  for (let y = 0; y < 192; y++) for (let x = 0; x < 128; x++) after[(192 + y) * W + 128 + x] = fresh[y * 128 + x];
  const result = measureChanges(before, after, W, H);
  assert.deepEqual(result.retry.candidates, [{ dx: 0, dy: 0 }, { dx: 0, dy: 40 }]);
  const inside = result.windows.filter((w) => w.x === 128 && w.y >= 192);
  assert.ok(inside.length > 0);
  for (const w of inside) {
    assert.equal(w.status, 'unsure');
    assert.equal(w.dx, null);
    for (const b of w.retry?.blocks ?? []) {
      assert.equal(b.dx, null, '当てずっぽうのずれは採らない');
      assert.equal(b.reason, 'no_match');
    }
  }
  // 新しい模様の真ん中（どの窓でも測れない所）は、見ていない所として返る
  assert.ok(result.unseen.some((b) => overlaps(b, { x: 200, y: 260, width: 40, height: 40 })));
});

test('#103 判定できた面積が 0.5 未満の絵は、試し直さない（結果を見た後に足した条件）。まとめに1行出る', () => {
  const W = 256;
  const H = 384;
  const big = texture(W, H + 40, 41);
  const before = crop(big, W, 0, 40, W, H);
  const after = crop(big, W, 0, 0, W, H); // 全体が下へ 40
  // 下の 2/3 を、どこにも無い新しい模様にする（測れる窓が、上の 3 つだけになる）
  const fresh = texture(W, 256, 42);
  for (let y = 0; y < 256; y++) for (let x = 0; x < W; x++) after[(128 + y) * W + x] = fresh[y * W + x];
  const result = measureChanges(before, after, W, H);
  assert.equal(result.retry.performed, false);
  assert.equal(result.retry.skipped, 'low_judged');
  assert.equal(result.retry.judgedBeforeRetry, 0.229);
  assert.equal(result.retry.blocksTried, 0);
  assert.ok(result.windows.every((w) => w.retry === undefined));
  assert.ok(
    summaryLines(result).some((l) =>
      l.startsWith('試し直し: しない。判定できた面積が低い（22.9%）ので、試し直していません。倍率 1 で撮るか、--window を大きくしてください'),
    ),
  );
  // 同じ絵で、条件を外すと試し直す（分かれ道が、この条件で決まっている事の確かめ）
  assert.equal(measureChanges(before, after, W, H, { settings: { retryMinJudged: 0 } }).retry.performed, true);
});

test('#103 点検の指摘: 試し直しが、測れた窓で見つけた変化を消さない（しきい値は、試し直しの前の画素で決める）', () => {
  const { before, after } = HEAD;
  // 下がった中身の中（x=150 y=430、10×10）の赤を 25 下げる。測れた窓で見つかる、小さな変化
  const patched = Uint8Array.from(after);
  for (let y = 430; y < 440; y++) for (let x = 150; x < 160; x++) patched[(y * 390 + x) * 3] -= 25;
  const patch = { x: 150, y: 430, width: 10, height: 10 };
  const without = measureColor(before, patched, 390, 844, { settings: { retry: false } });
  const result = measureColor(before, patched, 390, 844);
  assert.equal(without.changes.filter((b) => overlaps(b, patch)).length, 1);
  assert.equal(result.changes.filter((b) => overlaps(b, patch)).length, 1, '試し直しても、消えない');
  assert.equal(result.threshold.used, without.threshold.used);
});

test('#103 点検の指摘: 場所の外の見ていない画素は、外の分だけ数える。区画の一辺の誤り、試し直す区画が無い時', () => {
  const W = 256;
  const H = 256;
  const img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img[y * W + x] = Math.floor(x / 8) % 2 === 0 ? 40 : 220;
  const half = measureChanges(img, Float32Array.from(img), W, H, { region: { x: 0, y: 0, width: 0.5, height: 1 } });
  assert.equal(half.region.unseenOutsideCount, 1);
  assert.equal(half.region.unseenOutsidePixels, 128 * 256);

  assert.throws(() => measureChanges(img, img, W, H, { settings: { retryBlockSize: 0 } }), /区画の一辺/);
  assert.throws(() => measureChanges(img, img, W, H, { settings: { retryBlockSize: 7.5 } }), /区画の一辺/);

  // 全体が同じだけ動いた絵（判定できない窓が無い）: 試し直しは、実際にはしない
  const big = texture(300, 360, 1);
  const shifted = measureChanges(crop(big, 300, 10, 50, 256, 256), crop(big, 300, 3, 10, 256, 256), 256, 256);
  assert.equal(shifted.windowCounts.unsure, 0);
  assert.deepEqual([shifted.retry.performed, shifted.retry.blocksTried, shifted.retry.skipped], [false, 0, null]);
  assert.ok(summaryLines(shifted).includes('試し直し: しない（試し直す区画が無い）'));
});

test('#103 点検の指摘（2回目）: 比べられる画素が無いずれは、合う割合を 0 にする。全部判定できた時は、見ていない所は空', () => {
  const { before, after } = HEAD;
  const result = measureColor(before, after, 390, 844, { settings: { retryMinValid: 0 } });
  const blocks = result.windows.flatMap((w) => w.retry?.blocks ?? []);
  assert.ok(blocks.length > 0);
  assert.ok(blocks.every((b) => Number.isFinite(b.match) && Number.isFinite(b.margin)), '割合が NaN にならない');

  const img = texture(256, 256, 2);
  const same = measureChanges(img, Float32Array.from(img), 256, 256, { region: { x: 0, y: 0, width: 0.5, height: 0.5 } });
  assert.deepEqual(same.unseen, []);
  assert.deepEqual([same.region.unseenOutsideCount, same.region.unseenOutsidePixels], [0, 0]);
});

test('#103 点検の指摘（3回目）: 区画の合う割合は、試し直す画素だけで数える（すでに判定できた画素で、ずれを決めない）', () => {
  const W = 256;
  const H = 256;
  const before = texture(W, H, 61);
  const fresh = texture(W, H, 62);
  const after = new Float32Array(W * H);
  // 上の 8 行は動かない帯、その下は全部 8 下がる。右（x 160〜）は新しい模様（真ん中の窓を「判定できない」にする）
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) after[y * W + x] = x >= 160 ? fresh[y * W + x] : y < 8 ? before[y * W + x] : before[(y - 8) * W + x];
  }
  // 帯の中（x 136〜143、y 0〜7）を変える。(0,8) のずれでは、この 8 行を比べられない
  for (let y = 0; y < 8; y++) for (let x = 136; x < 144; x++) after[y * W + x] = (after[y * W + x] + 128) % 256;
  const result = measureChanges(before, after, W, H, { region: { x: 136 / W, y: 0, width: 8 / W, height: 8 / H } });
  assert.equal(result.region.judgedFraction, 1);
  assert.equal(result.region.changedInside, true);
  const block = result.windows.find((w) => w.x === 128 && w.y === 0).retry.blocks.find((b) => b.x === 128 && b.y === 0);
  assert.deepEqual([block.dx, block.dy], [0, 0]);
});

// ---------------------------------------------------------------- #124 頼んだ所を、測ったずれの分だけ動かして見る

/** #101 の AT-4 と同じ形: 256×512 の模様の y=200 に高さ 40 の帯を足し、下を 40 下げる。前の絵は、下を動かさない */
function bandPair(before) {
  const W = 256;
  const H = 512;
  const band = texture(W, 40, 40);
  const after = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      after[y * W + x] = y < 200 ? before[y * W + x] : y < 240 ? band[(y - 200) * W + x] : before[(y - 40) * W + x];
    }
  }
  return after;
}

const BAND = (() => {
  const W = 256;
  const H = 512;
  const before = texture(W, H, 4);
  // 色を変える四角は、後の絵で (120, 380, 40, 30)。前の絵では (120, 340, 40, 30)
  const rect = { x: 120, y: 380, width: 40, height: 30 };
  return { W, H, before, after: recolor(bandPair(before), W, rect), rect, px: (x, y, w, h) => ({ x: x / W, y: y / H, width: w / W, height: h / H }) };
})();

test('#124 AT-1 帯で下が 40 下がり、四角の色を変えた2枚と、前の絵で四角を囲む場所 → 中が変わった。動いた先は 40 下', () => {
  const { W, H, before, after, rect, px } = BAND;
  const result = measureChanges(before, after, W, H, { region: px(110, 330, 60, 50) });
  assert.equal(result.region.changedInside, true);
  assert.equal(result.region.judgedFraction, 1);
  // 今の region.box（前の絵の上の四角）は、そのまま残る
  assert.deepEqual(result.region.box, { x: 110, y: 330, width: 60, height: 50 });
  // 動いた先は、渡した場所を 40 下げた所
  assert.deepEqual(result.region.movedBox, { x: 110, y: 370, width: 60, height: 50 });
  assert.deepEqual(result.region.movedShifts, [{ dx: 0, dy: 40, pixels: 3000 }]);
  const inRect = result.changes.filter((b) => overlaps(b, rect));
  assert.equal(inRect.length, 1);
  assert.deepEqual([inRect[0].inside, inRect[0].outside], [true, false]);
  assert.ok(summaryLines(result).includes('場所の動いた先（後の絵）: x=110 y=370 幅=60 高さ=50（ずれ (0,40)）'));
});

test('#124 AT-2 AT-1 の2枚と、前の絵で帯より下の変えていない物を囲む場所 → 中は変わっていない。外に色を変えた四角が入る', () => {
  const { W, H, before, after, rect, px } = BAND;
  const result = measureChanges(before, after, W, H, { region: px(20, 260, 60, 50) });
  assert.equal(result.region.changedInside, false);
  assert.deepEqual(result.region.movedBox, { x: 20, y: 300, width: 60, height: 50 });
  const inRect = result.changes.filter((b) => overlaps(b, rect));
  assert.equal(inRect.length, 1);
  assert.deepEqual([inRect[0].inside, inRect[0].outside], [false, true]);
  // 外で変わった所は、足した帯と、色を変えた四角の 2 個
  assert.equal(result.region.outsideCount, 2);
});

test('#124 AT-3 AT-1 の2枚と、前の絵で帯より上の変えていない物を囲む場所 → 中は変わっていない。動いた先は同じ所', () => {
  const { W, H, before, after, px } = BAND;
  const result = measureChanges(before, after, W, H, { region: px(20, 60, 80, 60) });
  assert.equal(result.region.changedInside, false);
  assert.equal(result.region.judgedFraction, 1);
  assert.deepEqual(result.region.movedBox, result.region.box);
  assert.deepEqual(result.region.movedShifts, [{ dx: 0, dy: 0, pixels: 4800 }]);
});

test('#124 AT-4 動いた先が、ずれを決められなかった所（縞）に入る2枚 → 「判定できない」。動いた先の四角は無い', () => {
  const { W, H, px } = BAND;
  // 前の絵の y=280 から下を、縦の縞にする（どのずれでも合うので、窓も試し直しも、ずれを決められない）
  const before = texture(W, H, 4);
  for (let y = 280; y < H; y++) for (let x = 0; x < W; x++) before[y * W + x] = Math.floor(x / 8) % 2 === 0 ? 40 : 220;
  const result = measureChanges(before, bandPair(before), W, H, { region: px(60, 370, 60, 60) });
  assert.equal(result.region.changedInside, null);
  assert.equal(result.region.judgedFraction, 0);
  assert.equal(result.region.movedBox, null);
  assert.deepEqual(result.region.movedShifts, []);
  // 動いた先（後の絵の y=410〜470）は、見ていない所に入っている
  assert.ok(result.unseen.some((b) => overlaps(b, { x: 60, y: 410, width: 60, height: 60 })));
  assert.ok(summaryLines(result).includes('場所の動いた先（後の絵）: 判定できないので、出さない'));
});

// #124 の前の main（32d4049）で、#101 の AT-6・AT-7 の場所を測った時の region（記録）
const AT5_EXPECTED = {
  at6: { box: { x: 140, y: 80, width: 60, height: 50 }, changedInside: true, judgedFraction: 1, insideCount: 1, outsideCount: 0, unseenOutsideCount: 0, unseenOutsidePixels: 0 },
  at7: { box: { x: 12, y: 153, width: 78, height: 78 }, changedInside: false, judgedFraction: 1, insideCount: 0, outsideCount: 1, unseenOutsideCount: 0, unseenOutsidePixels: 0 },
};

test('#124 AT-5 #101 の AT-6・AT-7 の2枚（ずれが無い） → 今と同じ結果。動いた先は渡した場所と同じ', () => {
  const { W, H, before, after } = AT3;
  // #101 の AT-6・AT-7 と同じ場所。#124 の前の main で出した値（region から、足した movedBox と movedShifts を除いた物）
  const at6 = measureChanges(before, after, W, H, { region: { x: 140 / W, y: 80 / H, width: 60 / W, height: 50 / H } }).region;
  const at7 = measureChanges(before, after, W, H, { region: { x: 0.05, y: 0.6, width: 0.3, height: 0.3 } }).region;
  for (const [r, expected] of [[at6, AT5_EXPECTED.at6], [at7, AT5_EXPECTED.at7]]) {
    const { movedBox, movedShifts, ...rest } = r;
    assert.deepEqual(rest, expected);
    assert.deepEqual(movedBox, r.box);
    assert.deepEqual(movedShifts.map((s) => [s.dx, s.dy]), [[0, 0]]);
  }
});

test('#124 ずれの違う所にまたがる場所（帯を足した所を囲む） → 帯は中の変化。動いた先は、2つのずれにまたがる', () => {
  const { W, H, before, after, px } = BAND;
  // 前の絵の y=170〜230。上の 30 行は動かず、下の 30 行は 40 下がる。帯は、その間に入った
  const result = measureChanges(before, after, W, H, { region: px(20, 170, 60, 60) });
  assert.equal(result.region.changedInside, true);
  // 記録: 1 に少し届かない。動いた下の行で、(0,0) の差がたまたま 0 になった画素は、差が同じ時の決まりで (0,0) を採り、
  // 場所の外（前の絵の同じ座標）へ戻るため（その画素の、前の絵での相手は、比べられていない物と数える）
  assert.equal(result.region.judgedFraction, 0.999);
  assert.deepEqual(result.region.movedBox, { x: 20, y: 170, width: 60, height: 100 });
  assert.deepEqual(result.region.movedShifts.map((s) => [s.dx, s.dy]).sort(), [[0, 0], [0, 40]]);
});

test('#124 点検の指摘: 見ていない画素の「外」は、場所が動いた先で数える。小数の明るさでも、差が同じ時の決まりが効く', () => {
  // 下へ 40 のずれ。後の絵の上の 40 行は、前の絵に無い（見ていない所）。場所は、前の絵の上の 40 行
  const big = texture(256, 360, 1);
  const shiftedBefore = crop(big, 256, 0, 40, 256, 256);
  const shiftedAfter = crop(big, 256, 0, 0, 256, 256);
  const top = measureChanges(shiftedBefore, shiftedAfter, 256, 256, { region: { x: 0, y: 0, width: 1, height: 40 / 256 } }).region;
  assert.deepEqual(top.movedBox, { x: 0, y: 40, width: 256, height: 40 });
  // 見ていない上の 40 行は、動いた先（y=40〜80）の外にある
  assert.equal(top.unseenOutsidePixels, 256 * 40);
  assert.equal(top.unseenOutsideCount, 1);

  // 明るさに 0.2 を足した（小数の）絵でも、ずれの違う所にまたがる場所は、整数の時と同じ結果になる
  const { W, H, before, after, px } = BAND;
  const region = px(20, 170, 60, 60);
  const whole = measureChanges(before, after, W, H, { region }).region;
  const frac = measureChanges(before.map((v) => v + 0.2), after.map((v) => v + 0.2), W, H, { region }).region;
  assert.deepEqual(frac, whole);
});

test('#124 点検の指摘（2回目）: ずれの違う所にまたがる場所でも、新しく見えた所を「外」の注意から消さない', () => {
  // 512×256。左半分は動かず、右半分は下へ 40。右の上の 40 行は、新しく見えた所（前の絵に無い）
  const W = 512;
  const H = 256;
  const before = texture(W, H, 5);
  const fresh = texture(W, 40, 50);
  const after = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) after[y * W + x] = x < 256 ? before[y * W + x] : y < 40 ? fresh[y * W + x] : before[(y - 40) * W + x];
  }
  // 場所は、前の絵の上の 40 行（全部の幅）
  const result = measureChanges(before, after, W, H, { region: { x: 0, y: 0, width: 1, height: 40 / H } });
  const r = result.region;
  assert.deepEqual(r.movedShifts.map((s) => [s.dx, s.dy]).sort(), [[0, 0], [0, 40]]);
  // 右の上の新しく見えた所は、見ていない所になる。(0,0) で動かすと場所に入るが、(0,40) で動かすと入らないので、
  // 決めきれない画素として「外」に数える（どのずれで動かしても場所に入る画素だけが中）。直す前は 0 で、注意が出なかった
  assert.deepEqual(result.unseen, [{ x: 256, y: 0, width: 256, height: 40, pixels: 10240 }]);
  assert.equal(r.unseenOutsideCount, 1);
  assert.equal(r.unseenOutsidePixels, 10240);
  assert.ok(summaryLines(result).some((l) => l.startsWith('注意: 場所の外に、見ていない所が 1 個（合計 10240 画素）')));
});

test('#124 点検の指摘（3回目）: 場所が絵の外へ出て、中と決めた画素が無い時は、絵の中で採ったずれで、見ていない所の外を数える', () => {
  // 左へ 16、下へ 16 のずれ。場所は、前の絵の右下の 16×16（後の絵では、絵の外へ出る）
  const big = texture(288, 288, 6);
  const before = crop(big, 288, 0, 16, 256, 256);
  const after = crop(big, 288, 16, 0, 256, 256);
  const result = measureChanges(before, after, 256, 256, { region: { x: 240 / 256, y: 240 / 256, width: 16 / 256, height: 16 / 256 } });
  assert.deepEqual(result.shifts, [{ dx: -16, dy: 16, windows: result.windows.length }]);
  assert.equal(result.region.changedInside, null);
  assert.equal(result.region.movedBox, null);
  // 見ていない所（後の絵の上と右の、前の絵に無い所）は、全部が場所の外（直す前は、元の座標の 256 画素を中と数えていた）
  const unseenPixels = result.unseen.reduce((sum, b) => sum + b.pixels, 0);
  assert.equal(unseenPixels, 256 * 16 + 240 * 16);
  assert.equal(result.region.unseenOutsidePixels, unseenPixels);
});

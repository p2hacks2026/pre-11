// 直しの検算の道具の、計算の部分（絵の読み書きはしない）。
// 明るさの配列を2つ（前と後）と、幅・高さを受けて、変わった所を返す（色の配列も渡せる）。道具（ライブラリ）は使わない。
//
// 手順:
//   1. 窓ごとに、位相限定相関法（POC）で、前から後へのずれ (dx, dy) を測る（窓の関数はハン窓）
//   2. 山を点検する（鋭さ・1番目の山 ÷ 2番目の山・窓の半分ちょうどのずれでない・ほかの山のずれで同じくらい合わない）。
//      通らない窓は「判定できない」。当てずっぽうのずれは使わない
//   3. 画素ごとに、その画素を覆う、点検を通った窓のずれで、前の絵を動かして差を取る（ずれが複数あれば、差のいちばん小さい物）。
//      色（RGB）も渡された時は、差は R・G・B の差の大きい方。明るさの同じ色どうしの変更（青→赤など）も見えるように
//   3b. 試し直し（#103）: 「判定できない」窓を小さな区画に分け、(0,0) と、ほかの窓で測れたずれだけを試す。
//      区画ごとに、合う画素の割合がいちばん高いずれを採る。どのずれでも合わない時、いちばんと2番目が近い時は、
//      「判定できない」のまま。埋めるのは、まだ判定できていない画素だけ（3 で見つけた変化を隠さない）
//   4. 差を、大津の方法で2つに分ける（しきい値に下限を付ける）
//   5. 近い画素をまとめて、かたまりに番号を付け、小さすぎる物を捨てる
//   6. 判定できなかった画素（見ていない所）も、かたまりにして四角で返す（#103）
//   7. 頼んだ所（前の絵の上の四角）があれば、後の絵の画素ごとに、その画素で採ったずれ（3・3b で差を決めたずれ）の分だけ
//      戻した先が四角に入るかで、中か外かを決める。頼んだ所が後の絵で動いた先の四角も返す（#124）
//   8. pixelMap を頼まれた時は、画素ごとの、採ったずれと、残したかたまりの番号も返す（#133。解決の候補が、電球の所を見るため）
//
// ずれの向き: 後の絵の (x, y) が、前の絵の (x - dx, y - dy) と同じ。右へ動いたら dx > 0、下へ動いたら dy > 0。

/**
 * 点検と足切りの条件。計算を書く前に決めた値（PR #101 の本文にも書く）。
 * テストを通すために後から変えた時は、PR の備考に「何を、どの値からどの値に、なぜ」を書く。
 */
export const DEFAULTS = Object.freeze({
  // 窓の一辺（画素）。FFT のため 2 の累乗。測れるずれは、±(窓の半分 − 1) まで（128 なら ±63）。
  // 画面のスクロール（数十画素）が入り、動きの違う所が1つの窓に混ざりにくい大きさとして 128。
  windowSize: 128,
  // 窓を動かす幅。窓の半分（重なり 50%）。どの画素も、たいてい2つ以上の窓に覆われ、窓の境目の取りこぼしが減る。
  // 最後の窓は、絵の右端・下端に揃える（端まで届かせる）。
  windowStep: 64,
  // 鋭さの下限。鋭さ = (1番目の山 − 山の周りを除いた面の平均) ÷ その面の標準偏差（PSR: peak-to-sidelobe ratio）。
  minSharpness: 30,
  // 1番目の山 ÷ 2番目の山 の下限。2番目の山 = 山の周りを除いた面の最大値。繰り返し模様（どこにずらしても合う）を断る。
  minPeakRatio: 2.0,
  // 「山の周り」として除く範囲の半径（画素）。11×11 を除く。山の裾（1〜2画素）を2番目の山と数えないため。
  peakExclusion: 5,
  // 大津のしきい値の下限（明るさ 0〜255 の差）。差がほとんど無い絵で、細かい揺れを変化と数えないため。
  minOtsuThreshold: 12,
  // 窓の明るさの標準偏差が、前も後もこれ未満なら「平ら」。平らで明るさの平均の差が minOtsuThreshold 未満なら、
  // どうずらしても同じ絵なので「変わっていない（平ら）」と判定する（ずれは測らない）。白い余白の多い画面のため。
  flatStd: 2,
  // 変わった画素どうしを、この距離（画素。縦と横の差の大きい方）までなら、同じかたまりにまとめる。
  // 字の変更は、線がばらばらの小さな点になるので、1語を1つのかたまりにするため。
  // 【点検の後で直した】最初は 3 と書いていたが、コードは実際には 7 までまとめていた（両側へ 3 太らせていた）。
  // 確かめた時と同じ動きのまま、書いた値とコードを合わせるため、7 にした。
  mergeDistance: 7,
  // 【点検の後で足した】繰り返しの点検。山の面で、1番目の山のほかに高い山（上位 8 つ）のずれでも前を動かしてみて、
  // 明るさの差の平均が「1番目の山のずれの差 + この値」以下になるずれがあれば、どこに合うか決められないので「判定できない」。
  // 市松模様や同じ行の並ぶ一覧は、ハン窓を掛けると 1番÷2番 が 2 を超える事があるため。値は、明るさ 0〜255 の差の平均。
  repeatTolerance: 1,
  // 【点検の後で足した】場所の中で、比べられた画素がこの割合未満なら、変わった所が無くても「変わっていない」と言わず
  // 「判定できない」にする。スクロールで新しく見えた細い帯くらいは許し、大きな穴は許さないため。
  minRegionJudged: 0.9,
  // かたまりの下限（変わった画素の数）。これ未満は捨てる。点滅するカーソル（約 2×20 画素）や、字の縁の滲みを数えないため。
  // 字1つの変更（14px の字で、変わる画素が 40〜80 くらい）は残したいので 40。Python で試した時の 60（結果を見た後に
  // 決めた仮の値）より、少し下げた。
  minBlobPixels: 40,

  // ---- 試し直し（#103）。計算を書く前に決めた値（PR #103 の本文にも書く）
  // 試し直すかどうか。false にすると #101 と同じ動き（前と後の数を比べるため）
  retry: true,
  // 区画の一辺（画素）。窓 128 を 4×4 に分ける。高さ 56 くらいの動かない頭と、動いた中身を、別の区画にでき、
  // 字のような模様が区画の中に入る大きさ
  retryBlockSize: 32,
  // 「合う画素」の差の上限（明るさ・色の 0〜255 の差）。大津の下限と同じ 12
  retryPixelTolerance: 12,
  // 「差が小さい」: 合う画素の割合が、これ以上のずれだけを採る。区画の半分以上を、そのずれで説明できる事
  retryMinMatch: 0.5,
  // 「近い」: いちばんと2番目の、合う画素の割合の差が、これ未満なら決めない。2つのずれのどちらとも言えないため
  retryMinMargin: 0.2,
  // 比べられる画素（動かした先が絵の中に入る画素）が、区画の中の判定できていなかった画素のこの割合未満のずれは、
  // 合う割合を 0 とする。合う割合も、判定できていなかった画素だけで数える（3回目の点検の指摘で、数える画素を絞った）
  retryMinValid: 0.5,
  // 試すずれが (0,0) しか無い時（ほかに測れたずれが無い時）は、比べる相手が無いので、試し直さない。
  // 縞だけの絵（どこにずらしても合う）を、(0,0) と決めてしまわないため
  // 【結果を見た後に足した】試し直す前の、判定できた面積の割合がこれ未満なら、試し直さない。測れた窓が少ない絵では、
  // 点検を誤って通った窓のずれが混ざりやすく、それを区画に広げると誤りが増えたため（倍率 2・窓 128 の本物の画面で
  // 変わった所 11 → 24）。足した後は 11 → 11。確かめた組の割合は 24.6% と、75.8% 以上で、0.5 から遠い
  retryMinJudged: 0.5,
});

// ---------------------------------------------------------------- FFT

const fftCache = new Map();

function fftTables(n) {
  let t = fftCache.get(n);
  if (t) return t;
  if (n < 2 || (n & (n - 1)) !== 0) throw new Error(`FFT の長さは 2 の累乗にしてください（${n}）`);
  const bits = Math.log2(n);
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = Math.sin((2 * Math.PI * i) / n);
  }
  t = { rev, cos, sin };
  fftCache.set(n, t);
  return t;
}

/**
 * 1次元の FFT（その場で書き換える）。re と im の、off から stride おきの n 個を使う。
 * inverse のときは逆変換（1/n は掛けない）。
 */
function fft1d(re, im, n, off, stride, inverse, tables) {
  const { rev, cos, sin } = tables;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      const a = off + i * stride;
      const b = off + j * stride;
      let t = re[a]; re[a] = re[b]; re[b] = t;
      t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step];
        const wi = sign * sin[k * step];
        const a = off + (start + k) * stride;
        const b = off + (start + k + half) * stride;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

/** 2次元の FFT（n×n、行の順に並んだ配列。その場で書き換える）。逆変換のときは 1/n² を掛ける */
export function fft2d(re, im, n, inverse = false) {
  const tables = fftTables(n);
  for (let y = 0; y < n; y++) fft1d(re, im, n, y * n, 1, inverse, tables);
  for (let x = 0; x < n; x++) fft1d(re, im, n, x, n, inverse, tables);
  if (inverse) {
    const s = 1 / (n * n);
    for (let i = 0; i < n * n; i++) {
      re[i] *= s;
      im[i] *= s;
    }
  }
}

// ---------------------------------------------------------------- 位相限定相関法

const hannCache = new Map();

function hann2d(n) {
  let w = hannCache.get(n);
  if (w) return w;
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) h[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  w = new Float64Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) w[y * n + x] = h[y] * h[x];
  hannCache.set(n, w);
  return w;
}

/** 窓を切り出す。平均と標準偏差も返す */
function cutWindow(img, width, x0, y0, n) {
  const out = new Float64Array(n * n);
  let sum = 0;
  let sum2 = 0;
  for (let y = 0; y < n; y++) {
    const row = (y0 + y) * width + x0;
    for (let x = 0; x < n; x++) {
      const v = img[row + x];
      out[y * n + x] = v;
      sum += v;
      sum2 += v * v;
    }
  }
  const mean = sum / (n * n);
  const std = Math.sqrt(Math.max(0, sum2 / (n * n) - mean * mean));
  return { data: out, mean, std };
}

/**
 * 同じ大きさの窓2つ（n×n）の、位相限定相関の面を返す。面の (dx, dy) の値が、前を (dx, dy) 動かすと後に合う度合い。
 * 平均を引き、ハン窓を掛けてから測る。
 */
export function phaseCorrelation(before, after, n) {
  const w = hann2d(n);
  const size = n * n;
  let mb = 0;
  let ma = 0;
  for (let i = 0; i < size; i++) {
    mb += before[i];
    ma += after[i];
  }
  mb /= size;
  ma /= size;
  const bRe = new Float64Array(size);
  const bIm = new Float64Array(size);
  const aRe = new Float64Array(size);
  const aIm = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    bRe[i] = (before[i] - mb) * w[i];
    aRe[i] = (after[i] - ma) * w[i];
  }
  fft2d(bRe, bIm, n);
  fft2d(aRe, aIm, n);
  // 後 × 前の共役 を、大きさで割る（位相だけを残す）
  let maxMag = 0;
  for (let i = 0; i < size; i++) {
    const r = aRe[i] * bRe[i] + aIm[i] * bIm[i];
    const m = aIm[i] * bRe[i] - aRe[i] * bIm[i];
    aRe[i] = r;
    aIm[i] = m;
    const mag = Math.hypot(r, m);
    if (mag > maxMag) maxMag = mag;
  }
  const eps = maxMag * 1e-12;
  for (let i = 0; i < size; i++) {
    const mag = Math.hypot(aRe[i], aIm[i]);
    if (mag <= eps || mag === 0) {
      aRe[i] = 0;
      aIm[i] = 0;
    } else {
      aRe[i] /= mag;
      aIm[i] /= mag;
    }
  }
  fft2d(aRe, aIm, n, true);
  return aRe;
}

/**
 * 相関の面の山を点検する。返す物: ずれ（dx, dy）、鋭さ、1番÷2番。
 * 面の添字 p は、p < n/2 なら p、そうでなければ p − n のずれ。
 */
export function inspectPeak(surface, n, exclusion) {
  let peak = -Infinity;
  let pi = 0;
  for (let i = 0; i < n * n; i++) {
    if (surface[i] > peak) {
      peak = surface[i];
      pi = i;
    }
  }
  const px = pi % n;
  const py = (pi - px) / n;
  const near = (a, b) => {
    const d = Math.abs(a - b);
    return Math.min(d, n - d) <= exclusion;
  };
  let count = 0;
  let sum = 0;
  let sum2 = 0;
  let second = -Infinity;
  for (let y = 0; y < n; y++) {
    const ny = near(y, py);
    for (let x = 0; x < n; x++) {
      if (ny && near(x, px)) continue;
      const v = surface[y * n + x];
      count++;
      sum += v;
      sum2 += v * v;
      if (v > second) second = v;
    }
  }
  const mean = sum / count;
  const std = Math.sqrt(Math.max(0, sum2 / count - mean * mean));
  const sharpness = std > 0 ? (peak - mean) / std : peak > mean ? Infinity : 0;
  const ratio = second > 0 ? peak / second : peak > 0 ? Infinity : 0;
  // 山の周りの外の、高い山（周りの 8 画素以上の値の点）を、高い順に 8 つ
  const others = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (near(y, py) && near(x, px)) continue;
      const v = surface[y * n + x];
      let top = true;
      for (let ddy = -1; ddy <= 1 && top; ddy++) {
        for (let ddx = -1; ddx <= 1; ddx++) {
          if ((ddx || ddy) && surface[((y + ddy + n) % n) * n + ((x + ddx + n) % n)] > v) {
            top = false;
            break;
          }
        }
      }
      if (top) others.push({ dx: x < n / 2 ? x : x - n, dy: y < n / 2 ? y : y - n, value: v });
    }
  }
  others.sort((a, b) => b.value - a.value);
  return {
    dx: px < n / 2 ? px : px - n,
    dy: py < n / 2 ? py : py - n,
    peak,
    sharpness,
    ratio,
    others: others.slice(0, 8),
  };
}

// ---------------------------------------------------------------- 窓の並び

/** 0 から始めて step おきに置き、最後の窓を端に揃えた、窓の左端（上端）の一覧 */
function windowStarts(length, size, step) {
  const starts = [];
  for (let s = 0; s + size <= length; s += step) starts.push(s);
  const last = length - size;
  if (starts[starts.length - 1] !== last) starts.push(last);
  return starts;
}

/** 絵の大きさに合わせた窓の一辺。絵が窓より小さい時は、入る 2 の累乗まで小さくする（下限 32） */
export function windowSizeFor(width, height, wanted) {
  let size = wanted;
  while (size > Math.min(width, height)) size >>= 1;
  if (size < 32) throw new Error(`絵が小さすぎます（${width}×${height}）。縦横とも 32 画素以上の絵にしてください`);
  return size;
}

// ---------------------------------------------------------------- 大津の二値化

/** 0〜255 の度数分布から、大津のしきい値（クラス0 が ≤ t）を返す。分けられない時は 0 */
export function otsuThreshold(hist) {
  let total = 0;
  let sumAll = 0;
  for (let i = 0; i < hist.length; i++) {
    total += hist[i];
    sumAll += i * hist[i];
  }
  if (total === 0) return 0;
  let w0 = 0;
  let sum0 = 0;
  let best = -1;
  let bestT = 0;
  for (let t = 0; t < hist.length - 1; t++) {
    w0 += hist[t];
    sum0 += t * hist[t];
    const w1 = total - w0;
    if (w0 === 0 || w1 === 0) continue;
    const m0 = sum0 / w0;
    const m1 = (sumAll - sum0) / w1;
    const between = w0 * w1 * (m0 - m1) * (m0 - m1);
    if (between > best) {
      best = between;
      bestT = t;
    }
  }
  return bestT;
}

// ---------------------------------------------------------------- かたまり

/**
 * 印の付いた画素（mask が 1）を、merge 画素までの距離ならまとめて、かたまりにする。
 * 返す物: かたまりごとの四角（x, y, width, height）と、印の付いた画素の数 pixels、と画素ごとの番号 labels（0 は無し）。
 */
export function labelBlobs(mask, width, height, merge) {
  // まとめるため、印を右と下へ merge − 1 だけ太らせる（縦と横に分けて）。縦横斜めのつながりで数えると、
  // 元の画素どうしの距離（縦と横の差の大きい方）が merge 以下の時だけ、ちょうどつながる
  let grown = mask;
  const k = merge - 1;
  if (k > 0) {
    const tmp = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!mask[y * width + x]) continue;
        const x0 = x;
        const x1 = Math.min(width - 1, x + k);
        for (let xx = x0; xx <= x1; xx++) tmp[y * width + xx] = 1;
      }
    }
    grown = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!tmp[y * width + x]) continue;
        const y0 = y;
        const y1 = Math.min(height - 1, y + k);
        for (let yy = y0; yy <= y1; yy++) grown[yy * width + x] = 1;
      }
    }
  }
  // 太らせた印を、縦横斜めのつながりで番号付けする（積み上げで塗る）
  const labels = new Int32Array(width * height);
  const stack = new Int32Array(width * height);
  const blobs = [];
  for (let start = 0; start < width * height; start++) {
    if (!grown[start] || labels[start]) continue;
    const id = blobs.length + 1;
    const blob = { minX: Infinity, minY: Infinity, maxX: -1, maxY: -1, pixels: 0 };
    let top = 0;
    stack[top++] = start;
    labels[start] = id;
    while (top > 0) {
      const p = stack[--top];
      const x = p % width;
      const y = (p - x) / width;
      if (mask[p]) {
        blob.pixels++;
        if (x < blob.minX) blob.minX = x;
        if (x > blob.maxX) blob.maxX = x;
        if (y < blob.minY) blob.minY = y;
        if (y > blob.maxY) blob.maxY = y;
      }
      for (let ddy = -1; ddy <= 1; ddy++) {
        const yy = y + ddy;
        if (yy < 0 || yy >= height) continue;
        for (let ddx = -1; ddx <= 1; ddx++) {
          const xx = x + ddx;
          if (xx < 0 || xx >= width) continue;
          const q = yy * width + xx;
          if (grown[q] && !labels[q]) {
            labels[q] = id;
            stack[top++] = q;
          }
        }
      }
    }
    blobs.push(blob);
  }
  return {
    labels,
    blobs: blobs.map((b, i) => ({
      id: i + 1,
      x: b.minX,
      y: b.minY,
      width: b.maxX - b.minX + 1,
      height: b.maxY - b.minY + 1,
      pixels: b.pixels,
    })),
  };
}

// ---------------------------------------------------------------- 窓の点検の続き

/** 色（1画素 3 つ）の窓の、R・G・B それぞれの標準偏差の、いちばん大きい物 */
function colorStd(rgb, width, x0, y0, n) {
  let worst = 0;
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    let sum2 = 0;
    for (let y = y0; y < y0 + n; y++) {
      for (let x = x0; x < x0 + n; x++) {
        const v = rgb[(y * width + x) * 3 + c];
        sum += v;
        sum2 += v * v;
      }
    }
    const mean = sum / (n * n);
    worst = Math.max(worst, Math.sqrt(Math.max(0, sum2 / (n * n) - mean * mean)));
  }
  return worst;
}

/** 窓の中で、前を (dx, dy) 動かした時の、明るさの差の平均。比べられる画素が窓の半分未満なら Infinity */
function meanShiftedDiff(before, after, width, height, win, dx, dy) {
  let sum = 0;
  let count = 0;
  for (let y = win.y; y < win.y + win.size; y++) {
    const sy = y - dy;
    if (sy < 0 || sy >= height) continue;
    for (let x = win.x; x < win.x + win.size; x++) {
      const sx = x - dx;
      if (sx < 0 || sx >= width) continue;
      sum += Math.abs(after[y * width + x] - before[sy * width + sx]);
      count++;
    }
  }
  return count * 2 >= win.size * win.size ? sum / count : Infinity;
}

/** 1番目の山のずれと、ほぼ同じくらい合うずれが、ほかの高い山にあるか（繰り返し模様） */
function isRepeated(before, after, width, height, win, peak, tolerance) {
  const main = meanShiftedDiff(before, after, width, height, win, peak.dx, peak.dy);
  for (const o of peak.others) {
    if (o.dx === -win.size / 2 || o.dy === -win.size / 2) continue;
    if (meanShiftedDiff(before, after, width, height, win, o.dx, o.dy) <= main + tolerance) return true;
  }
  return false;
}

// ---------------------------------------------------------------- 全体

function checkInput(before, after, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`幅と高さは、正の整数にしてください（${width}×${height}）`);
  }
  if (before.length !== width * height || after.length !== width * height) {
    throw new Error(
      `明るさの配列の長さが、幅×高さ（${width * height}）と合いません（前 ${before.length}、後 ${after.length}）`,
    );
  }
}

/** 場所（左上からの割合 { x, y, width, height }、0〜1）を、画素の四角にする */
function regionToPixels(region, width, height) {
  const nums = [region.x, region.y, region.width, region.height];
  if (nums.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
    throw new Error('場所は、x, y, width, height の数（0〜1 の割合）で渡してください');
  }
  if (region.x < 0 || region.y < 0 || region.width <= 0 || region.height <= 0 ||
      region.x + region.width > 1 + 1e-9 || region.y + region.height > 1 + 1e-9) {
    throw new Error('場所は、絵の中に収まる割合（0〜1）で渡してください');
  }
  // 0.1 + 0.2 のような小数の誤差で、1 画素はみ出さないよう、整数のすぐ近くは整数に揃える
  const snap = (v) => (Math.abs(v - Math.round(v)) < 1e-6 ? Math.round(v) : v);
  const x0 = Math.floor(snap(region.x * width));
  const y0 = Math.floor(snap(region.y * height));
  const x1 = Math.min(width, Math.ceil(snap((region.x + region.width) * width)));
  const y1 = Math.min(height, Math.ceil(snap((region.y + region.height) * height)));
  return { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
}

/**
 * 絵2枚（明るさ 0〜255 の配列。行の順）を測る。
 * @param {ArrayLike<number>} before 前の絵の明るさ
 * @param {ArrayLike<number>} after 後の絵の明るさ
 * @param {number} width
 * @param {number} height
 * @param {{ region?: { x: number, y: number, width: number, height: number }, color?: { before: ArrayLike<number>, after: ArrayLike<number> }, settings?: Partial<typeof DEFAULTS> }} [options]
 *   region: 頼んだ所（左上からの割合、0〜1）。color: 色（1画素 3 つ、R・G・B の順、0〜255）。ずれは明るさで測り、差は色で取る
 *   pixelMap: true の時は、結果に pixelMap（後の絵の画素ごとの、採ったずれと、残したかたまりの番号）を付ける（#133）
 */
export function measureChanges(before, after, width, height, options = {}) {
  checkInput(before, after, width, height);
  const settings = { ...DEFAULTS, ...(options.settings ?? {}) };
  const regionPx = options.region ? regionToPixels(options.region, width, height) : null;
  const color = options.color ?? null;
  if (color && (color.before?.length !== width * height * 3 || color.after?.length !== width * height * 3)) {
    throw new Error(`色の配列の長さが、幅×高さ×3（${width * height * 3}）と合いません`);
  }
  if (!Number.isInteger(settings.retryBlockSize) || settings.retryBlockSize <= 0) {
    throw new Error(`試し直しの区画の一辺は、正の整数にしてください（${settings.retryBlockSize}）`);
  }
  const n = windowSizeFor(width, height, settings.windowSize);
  const step = Math.max(1, Math.round((settings.windowStep * n) / settings.windowSize));
  const xs = windowStarts(width, n, step);
  const ys = windowStarts(height, n, step);

  // 1〜2. 窓ごとに、ずれを測って点検する
  const windows = [];
  for (const y0 of ys) {
    for (const x0 of xs) {
      const b = cutWindow(before, width, x0, y0, n);
      const a = cutWindow(after, width, x0, y0, n);
      const win = { x: x0, y: y0, size: n, status: 'unsure', reason: null, dx: null, dy: null, sharpness: null, ratio: null };
      const colorFlat = !color || (colorStd(color.before, width, x0, y0, n) < settings.flatStd &&
        colorStd(color.after, width, x0, y0, n) < settings.flatStd);
      if (b.std < settings.flatStd && a.std < settings.flatStd && colorFlat) {
        if (Math.abs(a.mean - b.mean) < settings.minOtsuThreshold) {
          win.status = 'flat';
        } else {
          win.reason = 'flat_but_different';
        }
      } else {
        const surface = phaseCorrelation(b.data, a.data, n);
        const p = inspectPeak(surface, n, settings.peakExclusion);
        win.sharpness = round(p.sharpness);
        win.ratio = round(p.ratio);
        if (p.sharpness < settings.minSharpness) {
          win.reason = 'not_sharp';
        } else if (p.ratio < settings.minPeakRatio) {
          win.reason = 'second_peak';
        } else if (p.dx === -n / 2 || p.dy === -n / 2) {
          // 窓の半分ちょうどのずれは、右へも左へも同じ山になり、向きが決まらない
          win.reason = 'out_of_range';
        } else if (isRepeated(before, after, width, height, win, p, settings.repeatTolerance)) {
          win.reason = 'repeated';
        } else {
          win.status = 'ok';
          win.dx = p.dx;
          win.dy = p.dy;
        }
      }
      windows.push(win);
    }
  }

  // 後の画素 i と、前の画素 j の差。色があれば R・G・B の差の大きい方
  const pixelDiff = (i, j) => {
    if (!color) return Math.abs(after[i] - before[j]);
    const a = i * 3;
    const b = j * 3;
    return Math.max(
      Math.abs(color.after[a] - color.before[b]),
      Math.abs(color.after[a + 1] - color.before[b + 1]),
      Math.abs(color.after[a + 2] - color.before[b + 2]),
    );
  };

  // 3. 画素ごとに、点検を通った窓のずれで差を取り、いちばん小さい差を残す
  const minDiff = new Float32Array(width * height).fill(Infinity);
  // 画素ごとに採ったずれ（差を決めたずれ。shiftList の番号。-1 は無し）。頼んだ所の中か外かを決めるのに使う（#124）。
  // 場所を渡さない時は、持たない（大きな絵で、使わない配列を作らないため）
  const shiftList = [];
  const shiftIds = new Map();
  const shiftOf = regionPx || options.pixelMap ? new Int32Array(width * height).fill(-1) : null;
  const shiftId = (dx, dy) => {
    const key = `${dx},${dy}`;
    if (!shiftIds.has(key)) {
      shiftIds.set(key, shiftList.length);
      shiftList.push({ dx, dy });
    }
    return shiftIds.get(key);
  };
  // 差がいちばん小さいずれを残す。差が同じ時は、(0,0) に近いずれ → dy の小さい方 → dx の小さい方（処理の順番に頼らない）
  // 差は、minDiff と同じ精度（Float32）に丸めてから比べる（丸めの違いで、同じ差が同じと見えなくならないよう）
  const take = (i, d, id) => {
    const f = Math.fround(d);
    if (!shiftOf) {
      if (f < minDiff[i]) minDiff[i] = f;
      return;
    }
    if (f < minDiff[i] || (f === minDiff[i] && preferShift(shiftList[id], shiftList[shiftOf[i]]))) {
      minDiff[i] = f;
      shiftOf[i] = id;
    }
  };
  for (const win of windows) {
    if (win.status === 'unsure') continue;
    const dx = win.dx ?? 0;
    const dy = win.dy ?? 0;
    const id = shiftId(dx, dy);
    for (let y = win.y; y < win.y + n; y++) {
      const sy = y - dy;
      if (sy < 0 || sy >= height) continue;
      for (let x = win.x; x < win.x + n; x++) {
        const sx = x - dx;
        if (sx < 0 || sx >= width) continue;
        const i = y * width + x;
        take(i, pixelDiff(i, sy * width + sx), id);
      }
    }
  }

  // 4. 大津のしきい値（下限付き）。試し直しの前の画素（測れた窓で比べた画素）だけで決める。
  // 試し直しで埋めた画素を入れると、しきい値が上がり、測れた窓で見つけた変化が消える事があるため（#103 の点検の指摘）
  const hist = new Float64Array(256);
  let judgedBeforeRetry = 0;
  for (let i = 0; i < width * height; i++) {
    const d = minDiff[i];
    if (d === Infinity) continue;
    judgedBeforeRetry++;
    hist[Math.min(255, Math.round(d))]++;
  }
  const otsu = otsuThreshold(hist);
  const threshold = Math.max(otsu, settings.minOtsuThreshold);

  // 3b. 試し直し（しきい値を決めた後に。埋めるのは、まだ判定できていない画素だけ）
  const retry = retryUnsure({
    windows, minDiff, pixelDiff, width, height, n, settings,
    judgedBeforeRetry: judgedBeforeRetry / (width * height),
    take,
    // 場所を渡さない時は、ずれの番号を作らない
    shiftId: (dx, dy) => (shiftOf ? shiftId(dx, dy) : -1),
  });
  let judged = 0;
  for (let i = 0; i < width * height; i++) if (minDiff[i] !== Infinity) judged++;

  const mask = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    if (minDiff[i] !== Infinity && Math.min(255, Math.round(minDiff[i])) > threshold) mask[i] = 1;
  }

  // 5. かたまりにして、小さすぎる物を捨てる
  const { labels, blobs } = labelBlobs(mask, width, height, settings.mergeDistance);
  const kept = blobs.filter((b) => b.pixels >= settings.minBlobPixels);
  const dropped = blobs.length - kept.length;

  // 6. 見ていない所（判定できなかった画素）を、縦横斜めのつながりでまとめて、四角にする
  // 全部の画素を判定できた時は、番号付けをしない（大きな絵で、要らない配列を作らないため）
  const allJudged = judged === width * height;
  const unjudgedMask = allJudged ? null : new Uint8Array(width * height);
  if (unjudgedMask) for (let i = 0; i < width * height; i++) if (minDiff[i] === Infinity) unjudgedMask[i] = 1;
  const unseen = unjudgedMask ? labelBlobs(unjudgedMask, width, height, 1) : { labels: null, blobs: [] };

  let region = null;
  if (regionPx) {
    // 頼んだ所は、前の絵の上の四角（#124）。後の絵の画素は、その画素で採ったずれの分だけ戻した先
    // （前の絵の (x − dx, y − dy)）が四角に入れば「中」。ずれの無い画素（見ていない所）は、中にも外にも数えない
    const inRegion = (x, y) => x >= regionPx.x && x < regionPx.x + regionPx.width && y >= regionPx.y && y < regionPx.y + regionPx.height;
    const insideIds = new Set();
    const outsideIds = new Set();
    // 四角の画素（前の絵）のうち、中と決めた後の画素が1つ以上戻ってきた物（比べられた画素）
    const seen = new Uint8Array(regionPx.width * regionPx.height);
    let judgedInside = 0;
    const moved = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const movedCounts = new Map();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const id = shiftOf[i];
        if (id < 0) continue;
        const sx = x - shiftList[id].dx;
        const sy = y - shiftList[id].dy;
        const isIn = inRegion(sx, sy);
        if (isIn) {
          const k = (sy - regionPx.y) * regionPx.width + (sx - regionPx.x);
          if (!seen[k]) {
            seen[k] = 1;
            judgedInside++;
          }
          if (x < moved.x0) moved.x0 = x;
          if (y < moved.y0) moved.y0 = y;
          if (x > moved.x1) moved.x1 = x;
          if (y > moved.y1) moved.y1 = y;
          movedCounts.set(id, (movedCounts.get(id) ?? 0) + 1);
        }
        if (!mask[i]) continue;
        (isIn ? insideIds : outsideIds).add(labels[i]);
      }
    }
    const inside = kept.filter((b) => insideIds.has(b.id));
    const outside = kept.filter((b) => outsideIds.has(b.id));
    const judgedFraction = judgedInside / (regionPx.width * regionPx.height);
    const changedInside = inside.length > 0 ? true : judgedFraction >= settings.minRegionJudged ? false : null;
    region = {
      // 頼んだ所（前の絵の上の四角）
      box: regionPx,
      // 頼んだ所が、後の絵で動いた先（中と決めた画素を囲む四角）。判定できない時は null（当てずっぽうで動かさない）
      movedBox: changedInside === null || moved.x1 < 0 ? null
        : { x: moved.x0, y: moved.y0, width: moved.x1 - moved.x0 + 1, height: moved.y1 - moved.y0 + 1 },
      // 中と決めた画素の、採ったずれごとの画素の数（多い順）。判定できない時は空
      movedShifts: changedInside === null ? [] : [...movedCounts.entries()]
        .map(([id, pixels]) => ({ dx: shiftList[id].dx, dy: shiftList[id].dy, pixels }))
        .sort((a, b) => b.pixels - a.pixels),
      // true: 変わった。false: 変わっていない。null: 比べられた所が少なく、判定できない
      changedInside,
      judgedFraction: round(judgedFraction),
      insideCount: inside.length,
      // 画素が1つでも場所の外にあるかたまりの数（場所をまたぐ物も数える）
      outsideCount: outside.length,
    };
    for (const b of kept) {
      b.inside = insideIds.has(b.id);
      b.outside = outsideIds.has(b.id);
    }
    // 場所の外にある、見ていない所（画素が1つでも外にある物）。見ていない画素には、採ったずれが無い。
    // そこで、中と決めた画素のずれで、頼んだ所の四角を後の絵へ動かし、どの動かし方でも四角に入る画素だけを「中」、
    // ほかを「外」と数える。中か外か決めきれない画素は、外に倒し、注意を多めに出す（ずれの違う所にまたがる場所で、注意が消えないように）。
    // 中と決めた画素が無い時（場所が絵の外へ出た時など）は、絵の中で採った全部のずれを使う。全部が同じずれなら、そのずれで動かす。
    // 採ったずれが1つも無い時だけ、(0,0) で当てる。ずれが (0,0) の絵では、#103 と同じ数え方
    const unseenShifts = movedCounts.size > 0 ? [...movedCounts.keys()].map((id) => shiftList[id])
      : shiftList.length > 0 ? shiftList : [{ dx: 0, dy: 0 }];
    // どの動かし方でも入る所 = 動かした四角の重なり（空なら、全部が外）
    const common = {
      x0: Math.max(...unseenShifts.map((t) => regionPx.x + t.dx)),
      y0: Math.max(...unseenShifts.map((t) => regionPx.y + t.dy)),
      x1: Math.min(...unseenShifts.map((t) => regionPx.x + regionPx.width + t.dx)),
      y1: Math.min(...unseenShifts.map((t) => regionPx.y + regionPx.height + t.dy)),
    };
    const unseenOutside = new Set();
    let unseenOutsidePixels = 0;
    for (let y = 0; unjudgedMask && y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (!unjudgedMask[i]) continue;
        if (x >= common.x0 && x < common.x1 && y >= common.y0 && y < common.y1) continue;
        unseenOutside.add(unseen.labels[i]);
        unseenOutsidePixels++;
      }
    }
    region.unseenOutsideCount = unseenOutside.size;
    // 場所の外にある、見ていない画素の数（場所をまたぐ物は、外の分だけ）
    region.unseenOutsidePixels = unseenOutsidePixels;
  }

  // 8. 画素ごとの地図（#133）。shiftOf: 採ったずれ（shifts の番号。-1 は見ていない画素）。
  // blobOf: 残したかたまり（changes の番号。-1 は、変わった画素でないか、捨てたかたまりの画素）
  let pixelMap = null;
  if (options.pixelMap) {
    const index = new Map(kept.map((b, k) => [b.id, k]));
    const blobOf = new Int32Array(width * height).fill(-1);
    for (let i = 0; i < width * height; i++) if (mask[i]) blobOf[i] = index.get(labels[i]) ?? -1;
    pixelMap = { shiftOf, shifts: shiftList, blobOf };
  }

  return {
    width,
    height,
    settings,
    windowSize: n,
    windowStep: step,
    windows,
    windowCounts: {
      ok: windows.filter((w) => w.status === 'ok').length,
      flat: windows.filter((w) => w.status === 'flat').length,
      unsure: windows.filter((w) => w.status === 'unsure').length,
      // 「判定できない」窓のうち、試し直しで、1つ以上の区画のずれを決めた窓の数
      retried: windows.filter((w) => w.retry && w.retry.adopted > 0).length,
    },
    retry,
    shifts: shiftSummary(windows),
    judgedFraction: round(judged / (width * height)),
    threshold: { otsu, used: threshold },
    changes: kept.map(({ id: _id, ...rest }) => rest),
    droppedSmall: dropped,
    // 見ていない所（判定できなかった画素のかたまり）。大きい順
    unseen: unseen.blobs
      .map(({ id: _id, ...rest }) => rest)
      .sort((a, b) => b.pixels - a.pixels),
    region,
    ...(pixelMap ? { pixelMap } : {}),
  };
}

/**
 * 試し直し（#103）。「判定できない」窓を区画に分け、(0,0) と、点検を通った窓のずれだけを試す。
 * 採った区画の、まだ判定できていない画素に、その区画のずれでの差を入れる（minDiff を書き換える）。
 * 窓には retry（区画ごとの結果）を付ける。返す物は、試し直しのまとめ。
 */
function retryUnsure({ windows, minDiff, pixelDiff, width, height, n, settings, judgedBeforeRetry, take, shiftId }) {
  // 試すずれ: (0,0) と、点検を通った窓のずれ。windows はそのずれを測れた窓の数、blocksAdopted は試し直しで採った区画の数
  const byKey = new Map([['0,0', { dx: 0, dy: 0, windows: 0, blocksAdopted: 0 }]]);
  for (const w of windows) {
    if (w.status !== 'ok') continue;
    const key = `${w.dx},${w.dy}`;
    if (!byKey.has(key)) byKey.set(key, { dx: w.dx, dy: w.dy, windows: 0, blocksAdopted: 0 });
    byKey.get(key).windows++;
  }
  const shifts = [...byKey.values()];
  const candidates = shifts.map(({ dx, dy }) => ({ dx, dy }));
  const summary = {
    enabled: Boolean(settings.retry),
    // 試し直しを、実際にしたか
    performed: false,
    judgedBeforeRetry: round(judgedBeforeRetry),
    candidates,
    shifts,
    blocksTried: 0,
    blocksAdopted: 0,
    skipped: null,
  };
  if (!settings.retry) {
    summary.skipped = 'disabled';
    return summary;
  }
  if (candidates.length < 2) {
    // 比べる相手が無い（ほかに測れたずれが無い）
    summary.skipped = 'no_other_shift';
    return summary;
  }
  if (judgedBeforeRetry < settings.retryMinJudged) {
    // 測れた窓が少なく、測れたずれ自体が怪しいので、広げない
    summary.skipped = 'low_judged';
    return summary;
  }
  const size = Math.min(settings.retryBlockSize, n);
  // 試し直しの前に、判定できていなかった画素（区画の試し方と結果が、試す順番で変わらないよう、ここで固定する）
  const wasUnjudged = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) if (minDiff[i] === Infinity) wasUnjudged[i] = 1;
  const adoptedBlocks = [];
  const tol = settings.retryPixelTolerance;
  // 重なった窓が同じ区画を持つ時は、1回だけ試す（結果を使い回す）
  const tried = new Map();
  for (const win of windows) {
    if (win.status !== 'unsure') continue;
    const blocks = [];
    for (let by = win.y; by < win.y + n; by += size) {
      for (let bx = win.x; bx < win.x + n; bx += size) {
        const bw = Math.min(size, win.x + n - bx);
        const bh = Math.min(size, win.y + n - by);
        let open = 0;
        for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) if (wasUnjudged[y * width + x]) open++;
        const key = `${bx},${by},${bw},${bh}`;
        if (tried.has(key)) {
          blocks.push(tried.get(key));
          continue;
        }
        if (open === 0) continue; // もう、ほかの窓で判定できている
        summary.blocksTried++;
        const scores = candidates.map((c) => {
          let valid = 0;
          let match = 0;
          for (let y = by; y < by + bh; y++) {
            const sy = y - c.dy;
            if (sy < 0 || sy >= height) continue;
            for (let x = bx; x < bx + bw; x++) {
              // 数えるのは、試し直しの前に判定できていなかった画素だけ（そのずれを当てる画素で比べる）
              if (!wasUnjudged[y * width + x]) continue;
              const sx = x - c.dx;
              if (sx < 0 || sx >= width) continue;
              valid++;
              if (pixelDiff(y * width + x, sy * width + sx) <= tol) match++;
            }
          }
          const enough = valid > 0 && valid >= settings.retryMinValid * open;
          return { dx: c.dx, dy: c.dy, match: enough ? match / valid : 0 };
        });
        scores.sort((a, b) => b.match - a.match);
        const [best, second] = scores;
        const margin = best.match - second.match;
        const block = { x: bx, y: by, width: bw, height: bh, dx: null, dy: null, match: round(best.match), margin: round(margin), reason: null };
        if (best.match < settings.retryMinMatch) {
          block.reason = 'no_match';
        } else if (margin < settings.retryMinMargin) {
          block.reason = 'near';
        } else {
          block.dx = best.dx;
          block.dy = best.dy;
          summary.blocksAdopted++;
          byKey.get(`${best.dx},${best.dy}`).blocksAdopted++;
          adoptedBlocks.push(block);
        }
        tried.set(key, block);
        blocks.push(block);
      }
    }
    win.retry = { blocks, adopted: blocks.filter((b) => b.dx !== null).length };
  }
  // 採った区画のずれで、判定できていなかった画素の差を入れる。区画が重なる所（端に揃えた窓の区画など）では、
  // 窓の重なりと同じく、差のいちばん小さい物を使う（先に試した区画が勝つ、という順番の影響を無くす）
  for (const block of adoptedBlocks) {
    const id = shiftId(block.dx, block.dy);
    for (let y = block.y; y < block.y + block.height; y++) {
      const sy = y - block.dy;
      if (sy < 0 || sy >= height) continue;
      for (let x = block.x; x < block.x + block.width; x++) {
        const sx = x - block.dx;
        if (sx < 0 || sx >= width) continue;
        const i = y * width + x;
        if (!wasUnjudged[i]) continue;
        take(i, pixelDiff(i, sy * width + sx), id);
      }
    }
  }
  // 試し直しを実際にしたのは、区画を1つでも試した時（判定できない窓が無ければ、しない）
  summary.performed = summary.blocksTried > 0;
  return summary;
}

/** 差が同じ時に、ずれ a を b より先に採るか。(0,0) に近い（|dx|+|dy| の小さい）方 → dy の小さい方 → dx の小さい方 */
function preferShift(a, b) {
  if (!b) return true;
  const da = Math.abs(a.dx) + Math.abs(a.dy);
  const db = Math.abs(b.dx) + Math.abs(b.dy);
  if (da !== db) return da < db;
  if (a.dy !== b.dy) return a.dy < b.dy;
  return a.dx < b.dx;
}

/** 点検を通った窓のずれを、多い順に数える */
function shiftSummary(windows) {
  const counts = new Map();
  for (const w of windows) {
    if (w.status !== 'ok') continue;
    const key = `${w.dx},${w.dy}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => {
      const [dx, dy] = key.split(',').map(Number);
      return { dx, dy, windows: count };
    })
    .sort((a, b) => b.windows - a.windows);
}

function round(v) {
  return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : v;
}

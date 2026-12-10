// 直しの検算の道具の、PNG を読む部分。Node に入っている node:zlib だけを使う。
// 読める型: 8ビットの、色の型 0（灰色）・2（RGB）・6（RGBA）。インターレースは無し。
// ほかの型は、理由の文を付けた Error を投げる。
import { crc32, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 6: 4 };
// 読む絵の大きさの上限（画素の数）。壊れたファイルや、とても大きな絵で、記憶を使い切らないため
const MAX_PIXELS = 50_000_000;

/**
 * PNG のバイト列を読み、明るさ（0〜255、行の順の Float32Array）と、色（1画素 3 つ、R・G・B の順の Uint8Array）にする。
 * 明るさ = 0.299R + 0.587G + 0.114B。透明な所は、白の上に置いた時の色で数える。灰色の PNG の色は、R = G = B。
 * @param {Uint8Array} bytes
 * @returns {{ width: number, height: number, luminance: Float32Array, rgb: Uint8Array }}
 */
export function decodePng(bytes) {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error('PNG ではありません（ファイルの頭が PNG の印と違います）');
  }
  let pos = 8;
  let header = null;
  const idat = [];
  let ended = false;
  while (pos < buf.length) {
    if (pos + 8 > buf.length) throw new Error('PNG が途中で切れています');
    const length = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const dataStart = pos + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) throw new Error(`PNG が途中で切れています（${type} の所）`);
    const data = buf.subarray(dataStart, dataEnd);
    const expected = buf.readUInt32BE(dataEnd);
    if (crc32(buf.subarray(pos + 4, dataEnd)) !== expected) {
      throw new Error(`PNG が壊れています（${type} の検査の値が合いません）`);
    }
    if (type === 'IHDR') {
      if (length !== 13) throw new Error('PNG が壊れています（IHDR の長さが違います）');
      header = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        interlace: data[12],
      };
    } else if (type === 'tRNS') {
      throw new Error('この PNG は読めません（透明の色 tRNS 付き。透明を使う時は、色の型 6（RGBA）で保存してください）');
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      ended = true;
      break;
    }
    pos = dataEnd + 4;
  }
  if (!header) throw new Error('PNG が壊れています（IHDR がありません）');
  if (!ended) throw new Error('PNG が途中で切れています（IEND がありません）');
  const { width, height, bitDepth, colorType, interlace } = header;
  if (width === 0 || height === 0) throw new Error('PNG の幅か高さが 0 です');
  if (width * height > MAX_PIXELS) throw new Error(`PNG が大きすぎます（${width}×${height}）`);
  if (bitDepth !== 8) throw new Error(`この PNG は読めません（色の深さが ${bitDepth} ビット。読めるのは 8 ビットだけ）`);
  const channels = CHANNELS[colorType];
  if (!channels) {
    throw new Error(`この PNG は読めません（色の型 ${colorType}。読めるのは 0（灰色）・2（RGB）・6（RGBA）だけ）`);
  }
  if (interlace !== 0) throw new Error('この PNG は読めません（インターレース。インターレース無しで保存してください）');
  if (idat.length === 0) throw new Error('PNG が壊れています（IDAT がありません）');

  const stride = width * channels;
  const expected = (stride + 1) * height;
  let raw;
  try {
    // 展開した大きさは、幅と高さから決まる長さまで（それより長いデータで、記憶を使い切らないため）
    raw = inflateSync(Buffer.concat(idat), { maxOutputLength: expected });
  } catch (e) {
    if (e instanceof RangeError || e?.code === 'ERR_BUFFER_TOO_LARGE') {
      throw new Error('PNG が壊れています（絵のデータが、幅と高さより多い）');
    }
    throw new Error('PNG が壊れています（絵のデータを展開できません）');
  }
  if (raw.length !== expected) throw new Error('PNG が壊れています（絵のデータの長さが、幅と高さと合いません）');

  const pixels = unfilter(raw, width, height, channels);
  const luminance = new Float32Array(width * height);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const p = i * channels;
    let r;
    let g;
    let b;
    if (channels === 1) {
      r = g = b = pixels[p];
    } else {
      r = pixels[p];
      g = pixels[p + 1];
      b = pixels[p + 2];
      if (channels === 4) {
        // 白の上に置く
        const a = pixels[p + 3] / 255;
        r = r * a + 255 * (1 - a);
        g = g * a + 255 * (1 - a);
        b = b * a + 255 * (1 - a);
      }
    }
    luminance[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    rgb[i * 3] = Math.round(r);
    rgb[i * 3 + 1] = Math.round(g);
    rgb[i * 3 + 2] = Math.round(b);
  }
  return { width, height, luminance, rgb };
}

/** 行ごとのフィルタ（0 なし、1 左、2 上、3 平均、4 Paeth）を外す */
function unfilter(raw, width, height, bpp) {
  const stride = width * bpp;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    const prev = row - stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x];
      const left = x >= bpp ? out[row + x - bpp] : 0;
      const up = y > 0 ? out[prev + x] : 0;
      const upLeft = y > 0 && x >= bpp ? out[prev + x - bpp] : 0;
      let pred;
      switch (filter) {
        case 0: pred = 0; break;
        case 1: pred = left; break;
        case 2: pred = up; break;
        case 3: pred = (left + up) >> 1; break;
        case 4: pred = paeth(left, up, upLeft); break;
        default: throw new Error(`PNG が壊れています（${y + 1} 行目のフィルタの型 ${filter} が不明です）`);
      }
      out[row + x] = (v + pred) & 0xff;
    }
  }
  return out;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

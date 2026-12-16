/* eslint-disable no-bitwise */
// 仅读取非交错的静态 PNG。按声明的扫描行大小限制解压，原地还原滤波，不创建 RGBA 副本。
import { Inflate } from 'pako/lib/inflate.js';
import crc32 from 'pako/lib/zlib/crc32.js';

function decode64(text) {
  if (typeof Buffer !== 'undefined') return Buffer.from(text, 'base64');
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function paeth(a, b, c) {
  const x = Math.abs(b - c);
  const y = Math.abs(a - c);
  const z = Math.abs(a + b - 2 * c);
  if (x <= y && x <= z) return a;
  return y <= z ? b : c;
}

function unfilter(data, start, stride, step) {
  const filter = data[start];
  if (!filter) return true;
  if (filter > 4) return false;
  for (let i = start + 1; i < start + stride; i++) {
    const left = i > start + step ? data[i - step] : 0;
    const up = start ? data[i - stride] : 0;
    const diagonal = start && i > start + step ? data[i - stride - step] : 0;
    if (filter === 1) data[i] += left;
    if (filter === 2) data[i] += up;
    if (filter === 3) data[i] += (left + up) >> 1;
    if (filter === 4) data[i] += paeth(left, up, diagonal);
  }
  return true;
}

function measure(data, w, h, stride, step, depth, type, palette, alpha) {
  let left = w;
  let top = h;
  let right = -1;
  let bottom = -1;
  let visible = 0;
  let first;
  let uniform = true;
  for (let y = 0; y < h; y++) {
    const start = y * stride;
    if (!unfilter(data, start, stride, step)) return null;
    for (let x = 0; x < w; x++) {
      let p = start + 1 + x * step;
      let colors = data;
      let opacity = 255;
      if (type === 3) {
        const bit = x * depth;
        const index = (data[start + 1 + (bit >> 3)] >> (8 - depth - bit % 8)) & ((1 << depth) - 1);
        colors = palette;
        p = index * 3;
        if (p >= palette.length) return null;
        if (alpha && index < alpha.length) opacity = alpha[index];
      } else if (type === 6 || type === 4) {
        opacity = data[p + step - 1];
      }
      if (!opacity) continue;
      const gray = type === 0 || type === 4;
      const rgb = gray ? colors[p] * 0x10101 : colors[p] * 65536 + colors[p + 1] * 256 + colors[p + 2];
      const rgba = rgb * 256 + opacity;
      if (!visible) first = rgba;
      else if (first !== rgba) uniform = false;
      visible++;
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(y, top);
      bottom = y;
    }
  }
  return {
    visible,
    width: visible ? right - left + 1 : 0,
    height: visible ? bottom - top + 1 : 0,
    opacity: uniform && visible === w * h ? first % 256 : null,
  };
}

function read(bytes, w, h) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 45 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) return null;
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 ||
    view.getUint32(16) !== w || view.getUint32(20) !== h || bytes[26] || bytes[27] || bytes[28]) return null;
  const depth = bytes[24];
  const type = bytes[25];
  const step = [ 1, 0, 3, 1, 2, 0, 4 ][type];
  if (!step || (depth !== 8 && !(type === 3 && [ 1, 2, 4 ].includes(depth)))) return null;
  const stride = 1 + Math.ceil(w * step * depth / 8);
  const raw = new Uint8Array(h * stride);
  const stream = new Inflate({ windowBits: 15 });
  let written = 0;
  stream.onData = chunk => {
    raw.set(chunk, written); // 超过预期长度时抛出 RangeError，由外层隔离。
    written += chunk.length;
  };
  let started = false;
  let palette;
  let alpha;
  for (let pos = 8; pos + 12 <= bytes.length;) {
    const length = view.getUint32(pos);
    const end = pos + 8 + length;
    if (end + 4 > bytes.length || (crc32(0, bytes, length + 4, pos + 4) >>> 0) !== view.getUint32(end)) return null;
    const tag = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const chunk = bytes.subarray(pos + 8, end);
    if (tag === 'PLTE') {
      if (started || palette || length % 3 || !length || length > 768 || type === 0 || type === 4) return null;
      palette = chunk;
    } else if (tag === 'tRNS') {
      if (started || alpha || type !== 3 || !palette || !length || length > palette.length / 3) return null;
      alpha = chunk;
    } else if (tag === 'acTL') {
      return null;
    } else if (tag === 'IDAT') {
      started = true;
      if (length && (!stream.push(chunk) || stream.strm.avail_in)) return null;
    } else if (tag === 'IEND') {
      if (end + 4 !== bytes.length || length || !stream.ended || stream.err || written !== raw.length || (type === 3 && !palette)) return null;
      return measure(raw, w, h, stride, step, depth, type, palette, alpha);
    } else if (pos !== 8 && !(bytes[pos + 4] & 32)) {
      return null;
    }
    pos = end + 4;
  }
  return null;
}

export default function inspectPng(base64, w, h) {
  try {
    return read(decode64(base64), w, h);
  } catch (error) {
    // 单个资源损坏或当前环境没有 Base64 解码能力时，继续检测其余资源。
    return null;
  }
}

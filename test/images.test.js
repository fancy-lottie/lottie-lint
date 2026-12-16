import assert from 'assert';
import zlib from 'zlib';
import crc32 from 'pako/lib/zlib/crc32.js';
import linter from '../src';
import { animation, imageFile, layer, mask, precomp, prop } from './helpers/lottie';

function chunk(type, data) {
  const bytes = Buffer.alloc(data.length + 12);
  bytes.writeUInt32BE(data.length, 0);
  bytes.write(type, 4);
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(0, bytes, data.length + 4, 4) >>> 0, bytes.length - 4); // eslint-disable-line no-bitwise
  return bytes;
}

// 用真实 RGBA PNG 覆盖边界，透明像素保留非零 RGB。
function png(w, h, alpha, solid = false) {
  const input = imageFile(w, h);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 6;
  const bytes = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const offset = (w * 4 + 1) * y + 1 + x * 4;
      bytes[offset] = solid ? 42 : x;
      bytes[offset + 1] = 16;
      bytes[offset + 3] = alpha(x, y);
    }
  }
  const data = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(bytes)), chunk('IEND', Buffer.alloc(0)),
  ]);
  Object.assign(input.assets[0], { p: 'data:image/png;base64,' + data.toString('base64'), e: 1, u: '' });
  return input;
}

function report(input, rule) {
  return linter(input).reports.find(r => r.rule === rule);
}

function scale(percent) {
  return prop([ percent, percent, 100 ]);
}

describe('图片内容和裁边', () => {
  it('透明图与半透明纯色图使用独立建议，不重复推荐裁边', () => {
    const empty = png(100, 100, () => 0);
    const solid = png(100, 100, () => 128, true);
    assert.deepStrictEqual(linter(empty).reports.map(r => r.rule), [ 'transparent_image' ]);
    assert.deepStrictEqual(linter(solid).reports.map(r => r.rule), [ 'solid_color_image' ]);
    assert(report(solid, 'solid_color_image').message.includes('50.2%'));
    const [ english ] = linter(solid, 'en').reports;
    assert.strictEqual(english.name, 'Image asset - photo.png');
    assert.strictEqual(english.message, 'This image has a single color at 50.2% opacity. Consider a rectangle of the same size and opacity.');
    assert.deepStrictEqual(linter(png(100, 100, () => 128)).reports, []);
  });

  it('透明边缘与可裁剪面积只按 alpha 判断，保留仅 1/255 的可见像素', () => {
    const input = png(100, 100, (x, y) => (x >= 30 && x < 70 && y >= 30 && y < 70 ? 1 : 0));
    const before = JSON.stringify(input);
    const r = report(input, 'info_image_has_blank');
    assert.strictEqual(r.type, 'info');
    assert.deepStrictEqual(r.element, { asset: 0 });
    assert(r.message.includes('8400') && r.message.includes('84.0%') && r.message.includes('imageBlank'));
    assert.strictEqual(JSON.stringify(input), before);
    Object.assign(input.layers[0], { hasMask: true, masksProperties: [ mask('a') ] });
    const masked = report(input, 'warn_image_has_blank_width_mask');
    assert.strictEqual(masked.type, 'warn');
    assert(!masked.message.includes('imageBlank'));
  });

  it('沿用压缩器的严格边界，节省恰好 100 像素或 5% 时不提示', () => {
    assert.strictEqual(report(png(20, 20, x => (x < 15 ? 255 : 0)), 'info_image_has_blank'), undefined);
    assert.strictEqual(report(png(100, 100, x => (x < 95 ? 255 : 0)), 'info_image_has_blank'), undefined);
    assert(report(png(100, 100, x => (x < 94 ? 255 : 0)), 'info_image_has_blank'));
  });

  it('有效内容分布在四周时只提示稀疏，不能靠裁边节省面积', () => {
    const input = png(100, 100, (x, y) => (x === y ? 255 : 0));
    assert.deepStrictEqual(linter(input).reports.map(r => r.rule), [ 'sparse_image' ]);
  });

  it('损坏的 PNG、实际尺寸不符和外部路径都不会生成像素结论', () => {
    const input = png(50, 50, () => 0);
    input.assets[0].w = 100;
    assert.deepStrictEqual(linter(input).reports, []);
    input.assets[0].w = 50;
    input.assets[0].p = input.assets[0].p.slice(0, -8);
    assert.deepStrictEqual(linter(input).reports, []);
    input.assets[0].p = 'https://example.invalid/a.png';
    assert.deepStrictEqual(linter(input).reports, []);
  });
});

describe('图片尺寸和引用关系', () => {
  for (const [ w, h, percent, expected ] of [
    [ 30, 30, 94, true ], [ 29, 30, 50, false ], [ 30, 30, 95, false ], [ 30, 30, -50, true ],
    [ 100, 100, 0, false ], [ 100, 100, 100, false ],
  ]) {
    it(w + '×' + h + '，缩放 ' + percent + '%', () => {
      const input = png(w, h, () => 255);
      input.layers[0].ks.s = scale(percent);
      const result = report(input, 'info_image_oversize');
      assert.strictEqual(!!result, expected);
      if (expected) assert(result.message.includes('imageResize'));
    });
  }

  it('任一有效引用使用原始尺寸时不缩小，交换图层顺序不影响结果', () => {
    const input = imageFile();
    const small = layer({ ind: 8, ty: 2, refId: 'img' });
    small.ks.s = scale(50);
    input.layers.push(small);
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
    input.layers.reverse();
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
    input.layers[1].ip = 75;
    input.layers[1].op = 150;
    const manual = report(input, 'info_image_oversize');
    assert(manual.message.includes('50%') && !manual.message.includes('imageResize'));
  });

  it('父层和预合成都参与缩放，嵌套场景仅建议人工检查', () => {
    const { layers, assets } = imageFile();
    layers[0].parent = 8;
    layers[0].ks.s = scale(50);
    const parent = layer({ ind: 8 });
    parent.ks.s = scale(200);
    assets.push({ id: 'clip', layers: [ parent, ...layers ] });
    const input = animation([ precomp('clip') ], assets);
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
    input.layers[0].ks.s = scale(50);
    const r = report(input, 'info_image_oversize');
    assert(r.message.includes('50%') && !r.message.includes('imageResize'));
    input.layers.push(precomp('clip', { ind: 9 }));
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
  });

  it('关键帧兼容旧版 e 和新版 s，不能忽略末帧、缓动超调和表达式', () => {
    const input = imageFile();
    const k = [{ t: 0, s: [ 25, 25 ], e: [ 100, 100 ] }, { t: 50 }];
    input.layers[0].ks.s = { a: 1, k };
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
    delete k[0].e;
    k[1].s = [ -75, 60 ];
    assert(report(input, 'info_image_oversize').message.includes('75%'));
    k[0].o = { x: [ 0.3 ], y: [ 1.5 ] };
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
    delete k[0].o;
    input.layers[0].ks.s.x = 'value * 2';
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
  });

  it('图片作为父层、蒙版或遮罩时不推荐缩小', () => {
    for (const flags of [{ td: 1 }, { tt: 1 }, { hasMask: true }, { ddd: 1 }]) {
      const input = imageFile();
      input.layers[0].ks.s = scale(50);
      Object.assign(input.layers[0], flags);
      assert.strictEqual(report(input, 'info_image_oversize'), undefined);
    }
    const input = imageFile();
    input.layers[0].ks.s = scale(50);
    input.layers.push(layer({ ind: 8, parent: 7 }));
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
  });
});

describe('图片资源预算', () => {
  it('已确认全透明的图片即使多次引用，也不计入画布覆盖', () => {
    const input = png(200, 200, () => 0);
    for (let ind = 8; ind < 12; ind++) input.layers.push({ ...input.layers[0], ind });
    assert.deepStrictEqual(linter(input).reports.map(r => r.rule), [ 'transparent_image' ]);
  });

  it('合并内容完全相同的内嵌资源提示，引用次数不等于重复资源', () => {
    const input = png(32, 32, () => 255);
    input.layers.push(layer({ ind: 8, ty: 2, refId: 'img' }));
    assert.deepStrictEqual(linter(input).reports, []);
    input.assets.push({ ...input.assets[0], id: 'copy' });
    input.layers.push(layer({ ind: 9, ty: 2, refId: 'copy' }));
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'duplicate_image' ]);
    assert.deepStrictEqual(reports[0].element, { asset: 1 });
    assert(reports[0].message.includes('img'));
  });

  it('20 个不同的 750×812 图片合计 46.46 MiB，重复引用不增加预算', () => {
    const input = animation([], []);
    for (let i = 0; i < 20; i++) {
      input.assets.push({ id: String(i), w: 750, h: 812, p: i + '.png', u: 'images/' });
      input.layers.push(layer({ ty: 2, refId: String(i), ind: i }));
    }
    input.layers.push(layer({ ty: 2, refId: '0', ind: 20 }));
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'total_image_memory', 'image_coverage' ]);
    // 锚点为左上角，位置 [100,100]，每层只有 100×100 落入 200×200 画布。
    assert(reports[1].message.includes('5.25 倍'));
    assert(reports[0].message.includes('46.46 MiB'));
    assert.deepStrictEqual(reports[0].element, { asset: -1 });
  });
});

describe('图片检测的保守处理', () => {
  it('引用时间未知仍可检查内容，缺少缩放不影响其余规则', () => {
    const input = png(32, 32, () => 0);
    input.layers[0].sr = -1;
    delete input.layers[0].ks.s;
    assert(report(input, 'transparent_image'));
    const other = imageFile();
    other.layers[0].ks.s = scale(50);
    other.layers[0].sr = -1;
    assert.strictEqual(report(other, 'info_image_oversize'), undefined);
  });

  it('存在循环父层、父层缺失或某个实例没有缩放时，不以其他实例的比例推断', () => {
    const input = imageFile();
    const image = input.layers[0];
    image.ks.s = scale(45);
    image.parent = 8;
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
    input.layers.push(layer({ ind: 8, parent: 8 }));
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
    delete image.parent;
    const another = layer({ ind: 9, ty: 2, refId: 'img' });
    delete another.ks.s;
    input.layers.push(another);
    assert.strictEqual(report(input, 'info_image_oversize'), undefined);
  });

  it('缺失 ind 保留原报告，缩图只给手动建议，不在副本填入新编号', () => {
    const input = png(40, 40, () => 255);
    input.layers[0].ks.s = scale(50);
    delete input.layers[0].ind;
    const { json, reports } = linter(input);
    assert.strictEqual(json.layers[0].ind, undefined);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'error_attr_ind_isUndefined', 'info_image_oversize' ]);
    assert(!reports[1].message.includes('imageResize'));
  });

  it('重复内容的首张图未使用时，保留实际引用图的像素结论', () => {
    const input = png(32, 32, () => 0);
    input.assets.unshift({ ...input.assets[0], id: 'unused' });
    assert.deepStrictEqual(report(input, 'transparent_image').element, { asset: 1 });
  });

  it('累计预算计入未引用图片，外部路径相同不能证明文件内容相同', () => {
    const input = imageFile(1024, 1024);
    input.assets.push({ ...input.assets[0], id: 'copy' });
    assert(report(input, 'total_image_memory').message.includes('8.00 MiB'));
    assert.strictEqual(report(input, 'duplicate_image'), undefined);
    input.assets[1].h--;
    assert.strictEqual(report(input, 'total_image_memory'), undefined);
  });
});

describe('内嵌 PNG 读取边界', () => {
  // 9×1，可跨字节验证低位深索引的读取和行尾补位。
  function indexed(raw, extras = [], depth = 1, type = 3) {
    const input = imageFile(9, 1);
    const header = Buffer.from([ 0, 0, 0, 9, 0, 0, 0, 1, depth, type, 0, 0, 0 ]);
    const compressed = zlib.deflateSync(Buffer.from(raw));
    const data = Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), ...extras,
      chunk('IDAT', compressed.slice(0, 3)), chunk('IDAT', compressed.slice(3)), chunk('IEND', Buffer.alloc(0)),
    ]);
    Object.assign(input.assets[0], { p: 'data:image/png;base64,' + data.toString('base64'), e: 1, u: '' });
    return input;
  }

  const palette = chunk('PLTE', Buffer.from([ 0, 0, 0, 255, 255, 255 ]));
  const transparent = chunk('tRNS', Buffer.from([ 0 ]));
  it('低位深索引和 tRNS 能区分末位可见、完全透明及纯色', () => {
    const table = [ palette, transparent ];
    assert(report(indexed([ 0, 0, 127 ], table), 'transparent_image'));
    assert(report(indexed([ 0, 255, 128 ], table), 'solid_color_image'));
    assert.deepStrictEqual(linter(indexed([ 0, 0, 128 ], table)).reports, []);
    assert(report(indexed([ 0, 0, 0, 0 ], table, 2), 'transparent_image'));
    assert(report(indexed([ 0, 0, 0, 0, 0, 0 ], table, 4), 'transparent_image'));
  });

  it('灰度、灰度透明和 RGB 纯色图也按整个矩形判断', () => {
    for (const [ type, channels ] of [[ 0, 1 ], [ 4, 2 ], [ 2, 3 ]]) {
      const input = indexed([ 0, ...Array(9 * channels).fill(63) ], [], 8, type);
      assert(report(input, 'solid_color_image'));
    }
  });

  it('无效索引、无效滤波、异常解压长度、动画 PNG 和未知关键块均放弃像素推断', () => {
    for (const input of [
      indexed([ 0, 0, 0 ], [ palette, transparent, chunk('acTL', Buffer.alloc(8)) ]),
      indexed([ 0, 0, 0 ], [ palette, transparent, chunk('ABCD', Buffer.alloc(1)) ]),
      indexed([ 0, 192, 0, 0 ], [ palette, transparent ], 2),
      indexed([ 5, 0, 0 ], [ palette, transparent ]),
      indexed([ 0, 0 ], [ palette, transparent ]),
      indexed(Buffer.alloc(1024 * 128), [ palette, transparent ]),
    ]) assert.deepStrictEqual(linter(input).reports, []);
  });
});

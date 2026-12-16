import assert from 'assert';
import linter from '../src';
import { animation, imageFile, layer, precomp, prop } from './helpers/lottie';

function animated(...pairs) {
  return { a: 1, k: pairs.map(([ t, v, h ]) => {
    const key = { t, s: Array.isArray(v) ? v : [ v ] };
    if (h) key.h = 1;
    return key;
  }) };
}

function photo(o) {
  const input = imageFile();
  input.layers[0].ks.o = o;
  return input;
}

function advice(input) {
  return linter(input).reports.filter(r => [ 'invisible_layer', 'trim_layer' ].includes(r.rule));
}

describe('首尾不可见区间', () => {
  it('全程透明、隐藏和双轴零缩放合并为一条，保持定位和标注', () => {
    for (const kind of [ 'o', 's', 'hd', 'all' ]) {
      const input = imageFile();
      const item = input.layers[0];
      if ([ 'o', 'all' ].includes(kind)) item.ks.o = prop(0);
      if ([ 's', 'all' ].includes(kind)) item.ks.s = prop([ 0, 0, 100 ]);
      if ([ 'hd', 'all' ].includes(kind)) item.hd = true;
      const result = linter(input);
      assert.deepStrictEqual(result.reports.map(r => r.rule), [ 'invisible_layer' ]);
      assert.strictEqual(result.reports[0].type, 'info');
      assert(result.reports[0].message.includes('75 帧'));
      assert.deepStrictEqual(result.reports[0].element, { asset: -1, layer: 0 });
      assert.strictEqual(result.json.layers[0].reports[0], result.reports[0]);
      assert.strictEqual(item.reports, undefined);
    }
  });

  it('零缩放接续零透明度，前后合并计数，保留中间重新出现的内容', () => {
    const input = photo(animated([ 0, 0 ], [ 8, 0 ], [ 12, 100 ], [ 20, 0 ], [ 40, 0 ], [ 45, 100 ], [ 60.5, 0 ]));
    input.layers[0].ks.s = animated([ 8, [ 0, 0 ]], [ 10.5, [ 0, 0 ]], [ 15, [ 100, 100 ]]);
    const hits = advice(input);
    assert.strictEqual(hits.length, 1);
    assert.strictEqual(hits[0].rule, 'trim_layer');
    assert(hits[0].message.includes('[0, 10.5)') && hits[0].message.includes('[60.5, 75)'));
    assert(hits[0].message.includes('25 帧'));
  });

  it('非零 st 不重复偏移变换关键帧，兼容旧版 e 和末尾时间桩', () => {
    const input = photo({ a: 1, k: [{ t: 20, s: [ 100 ], e: [ 0 ] }, { t: 32.25 }] });
    Object.assign(input.layers[0], { st: 11, ip: 12 });
    assert(advice(input)[0].message.includes('[32.25, 75)'));
  });

  it('保持帧直到下一帧才改变，普通缓动从前一关键帧开始变化', () => {
    const input = photo(animated([ 0, 0, true ], [ 11.25, 100 ]));
    assert(advice(input)[0].message.includes('[0, 11.25)'));
    Object.assign(input.layers[0].ks.o.k[0], { h: 0, i: { x: 0.9, y: 1.2 }, o: { x: 0.5, y: 0 } });
    assert.deepStrictEqual(advice(input), []);
  });

  it('淡出后再现、仅瞬时缩至零、单轴为零都不提示截断', () => {
    const input = photo(animated([ 0, 100 ], [ 12, 0 ], [ 50, 0 ], [ 68, 100 ]));
    input.layers[0].ks.s = animated([ 0, [ 100, 100 ]], [ 10, [ 0, 0 ]], [ 25, [ 100, 100 ]]);
    assert.deepStrictEqual(advice(input), []);
    input.layers[0].ks.s = prop([ 0, 100 ]);
    assert.deepStrictEqual(advice(input), []);
  });

  it('多次引用只裁共同允许的首尾，局部空档不计入主合成收益', () => {
    const { layers, assets } = photo(animated([ 0, 0, true ], [ 10, 100, true ], [ 23, 0, true ], [ 45, 100, true ], [ 52, 0 ]));
    assets.push({ id: 'clip', layers });
    const input = animation([ precomp('clip', { op: 30 }), precomp('clip', { ind: 8, ip: 40, op: 60 }) ], assets);
    const hits = advice(input);
    assert.strictEqual(hits.length, 1);
    assert.deepStrictEqual(hits[0].element, { asset: 1, layer: 0 });
    assert(hits[0].message.includes('[52, 60)') && hits[0].message.includes('18 帧'));
    input.layers.reverse();
    assert.deepStrictEqual(advice(input), hits);
    input.layers[0].tm = prop(1);
    assert.deepStrictEqual(advice(input), []);
  });

  it('重叠引用和伸缩换算回主合成后按并集计帧', () => {
    const { layers, assets } = photo(prop(0));
    layers[0].op = 200;
    assets.push({ id: 'clip', layers });
    const input = animation([ precomp('clip', { sr: 0.5 }), precomp('clip', { ind: 8, sr: 2, ip: 10 }) ], assets);
    assert(advice(input)[0].message.includes('75 帧'));
    layers[0].ks.o = animated([ 0, 0, true ], [ 20, 100 ]);
    // 两个实例的前缀分别对应 [0,10) 与 [10,40)。
    assert(advice(input)[0].message.includes('40 帧'));
  });

  it('父层、遮罩、表达式、空对象、无效图层及时间映射不重复建议', () => {
    for (const extra of [{ parent: 7 }, { tt: 1 }, { tt: 1, tp: 7 }, { ks: { o: { x: 'value' } } }]) {
      const input = photo(prop(0));
      input.layers.push(layer({ ind: 8, ...extra }));
      assert.deepStrictEqual(advice(input), []);
    }
    for (const options of [{ td: 1 }, { ty: 3 }, { ip: 75 }, { tm: prop(1) }, { ddd: 1 }]) {
      const input = photo(prop(0));
      Object.assign(input.layers[0], options);
      assert.deepStrictEqual(advice(input), []);
    }
  });
});

function rules(input) {
  return linter(input).reports.map(r => r.rule);
}

describe('变换关键帧和导出数据', () => {
  it('恒值和平台中间帧按图层合并，不删除平台两端', () => {
    const input = photo(animated([ 0, 80 ], [ 10, 80 ], [ 20, 80 ]));
    input.layers[0].ks.r = animated([ 0, 5 ], [ 8, 20 ], [ 10, 20 ], [ 12, 20 ], [ 30, 3 ]);
    const { reports } = linter(input);
    assert.deepStrictEqual(rules(input), [ 'redundant_keyframes' ]);
    assert(reports[0].message.includes('ks.o') && reports[0].message.includes('ks.r'));
    assert(reports[0].message.includes('1 个中间帧'));
  });

  it('两个相等端点仍可有空间轨迹，保留保持帧和不一致的旧版终点', () => {
    const input = imageFile();
    input.layers[0].ks.p = animated([ 0, [ 0, 0 ]], [ 10, [ 0, 0 ]]);
    Object.assign(input.layers[0].ks.p.k[0], { to: [ 2, 3 ], ti: [ 0, 0 ] });
    input.layers[0].ks.r = animated([ 0, 1, true ], [ 10, 1 ]);
    input.layers[0].ks.o = { a: 1, k: [{ t: 0, s: [ 0 ], e: [ 80 ] }, { t: 25, s: [ 0 ] }] };
    assert.deepStrictEqual(rules(input), []);
  });

  it('只统计播放区间外且不参与两端插值的帧，保留左右相邻点', () => {
    const input = imageFile();
    input.layers[0].ks.r = animated([ -20, 0 ], [ -10, 10 ], [ 35, 80 ], [ 85, 120 ], [ 100, 125 ]);
    const { reports } = linter(input);
    assert.deepStrictEqual(rules(input), [ 'redundant_keyframes' ]);
    assert(reports[0].message.includes('区间外 2 个'));
    input.layers[0].ks.r.k = input.layers[0].ks.r.k.slice(1, 4);
    assert.deepStrictEqual(rules(input), []);
  });

  it('高密度采样单独提示，不推断每帧都可删除', () => {
    const input = imageFile();
    const frames = Array.from({ length: 31 }, (_, i) => [ i, i * 2 ]);
    input.layers[0].ks.r = animated(...frames);
    input.layers[0].ks.p = { s: true, x: animated(...frames), y: prop(1) };
    assert.deepStrictEqual(rules(input), [ 'dense_keyframes' ]);
    assert(linter(input).reports[0].message.includes('ks.p.x'));
    input.layers[0].ks.r.k.pop();
    input.layers[0].ks.p.x.k[12].h = 1;
    assert.deepStrictEqual(rules(input), []);
  });

  it('不对乱序、不完整、表达式、动态插槽和维数不匹配的属性给出删除建议', () => {
    for (const k of [
      [{ t: 0, s: [ 0 ] }, { t: 0, s: [ 0 ] }],
      [{ t: 0, s: [ 0 ] }, { t: 10 }],
      [{ t: 0, s: [ 0, 1 ] }, { t: 10, s: [ 0, 1 ] }],
      [{ t: 0, s: [ 0 ] }, null ],
    ]) assert.deepStrictEqual(rules(photo({ a: 1, k })), []);
    for (const extras of [{ sid: 'opacity' }, { x: 'value' }]) {
      assert.deepStrictEqual(rules(photo({ ...animated([ 0, 0 ], [ 3, 0 ]), ...extras })), []);
    }
  });

  it('只统计压缩器能处理的导出标记和数值，高精度帧时间和业务名不计入', () => {
    const input = imageFile();
    const data = animated(...Array.from({ length: 20 }, (_, i) => [ i * 3 + 0.00001, i + 0.123456 ]));
    input.layers[0].ks.r = data;
    data.k.forEach(key => { key.n = [ '0p8_0p8_0p1_0p1' ]; });
    const result = linter(input);
    assert.deepStrictEqual(rules(input), [ 'export_attributes' ]);
    assert.deepStrictEqual(result.reports[0].element, { asset: -1 });
    assert(result.reports[0].message.includes('20 个数值') && result.reports[0].message.includes('20 个导出标记'));
    data.k.forEach(key => { delete key.n; key.s[0] = Math.round(key.s[0]); });
    input.layers[0].nm = 'n'.repeat(1000);
    assert.deepStrictEqual(rules(input), []);
  });
});

describe('提示阈值和边界保留', () => {
  it('忽略短于 3 帧的透明尾段，全透明图层不设最短时长', () => {
    const input = photo(animated([ 0, 100 ], [ 72.25, 0 ]));
    assert.deepStrictEqual(advice(input), []);
    input.layers[0].ks.o.k[1].t = 72;
    assert(advice(input)[0].message.includes('3 帧'));
    input.layers[0].ip = 74;
    assert.strictEqual(advice(input)[0].rule, 'invisible_layer');
  });

  it('旧版动画仅最后一段决定播放值时，末尾时间桩和它的前一帧都必须保留', () => {
    const input = photo({ a: 1, k: [
      { t: -8, s: [ 1 ], e: [ 2 ] }, { t: -7, s: [ 2 ], e: [ 3 ] },
      { t: -6, s: [ 3 ], e: [ 4 ] }, { t: -5 },
    ] });
    assert(linter(input).reports[0].message.includes('区间外 2 个'));
    input.layers[0].ks.o.k.shift();
    assert.deepStrictEqual(rules(input), []);
  });
});

describe('复用预合成的提示边界', () => {
  it('每个实例只多留一帧，重复三次也不刷屏', () => {
    const { layers, assets } = photo(animated([ 0, 100 ], [ 9, 0 ]));
    assets.push({ id: 'clip', layers });
    const refs = [ 0, 10, 20 ].map(st => precomp('clip', { st, ip: st, op: st + 10, ind: st }));
    assert.deepStrictEqual(advice(animation(refs, assets)), []);
  });

  it('预合成局部 4 帧对应主合成 2 帧，不达到阈值', () => {
    const { layers, assets } = photo(animated([ 0, 0, true ], [ 4, 100 ]));
    assets.push({ id: 'clip', layers });
    assert.deepStrictEqual(advice(animation([ precomp('clip', { sr: 0.5 }) ], assets)), []);
  });

  it('密集重复引用超过反向计算预算时，保留局部区间，不虚构总帧数', () => {
    const { layers, assets } = photo(animated([ 0, 100 ], [ 55, 0 ]));
    assets.push({ id: 'clip0', layers });
    for (let i = 1; i <= 15; i++) {
      const id = 'clip' + (i - 1);
      assets.push({ id: 'clip' + i, layers: [ precomp(id), precomp(id, { ind: 8 }) ] });
    }
    const hits = advice(animation([ precomp('clip15') ], assets));
    assert.strictEqual(hits.length, 1);
    assert(hits[0].message.includes('[55, 75)') && !hits[0].message.includes('主合成约'));
  });
});

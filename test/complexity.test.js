import assert from 'assert';
import linter from '../src';
import { animation, layer, mask, precomp, prop } from './helpers/lottie';

function outline(n, offset = 0) {
  const v = Array.from({ length: n }, (_, i) => {
    const t = i * Math.PI * 2 / n;
    return [ Math.cos(t) * 50 + offset, Math.sin(t) * 50 ];
  });
  return { v, i: v.map(() => [ 0, 0 ]), o: v.map(() => [ 0, 0 ]), c: true };
}

const path = n => ({ ty: 'sh', ks: prop(outline(n)) });
const rect = () => ({ ty: 'rc', p: prop([ 0, 0 ]), s: prop([ 40, 30 ]), r: prop(2) });
const repeat = n => ({ ty: 'rp', c: prop(n), o: prop(0), tr: { p: prop([ 50, 0 ]) } });
const group = (...it) => ({ ty: 'gr', it });
function shapeFile(...items) {
  return animation([ layer({ ty: 4, shapes: [ ...items, { ty: 'fl', c: prop([ 1, 0, 0, 1 ]), o: prop(100) }] }) ]);
}
const shapes = input => linter(input).reports.filter(r => r.rule === 'info_layertype_shape');
const composition = input => linter(input).reports.find(r => r.rule === 'composition_complexity');

describe('形状复杂度', () => {
  it('基本图形、少量路径和隐藏组不再统一推荐转图片', () => {
    const input = shapeFile(rect(), path(8), { ...group(path(500)), hd: true });
    assert.deepStrictEqual(shapes(input), []);
    assert.deepStrictEqual(shapes(shapeFile(path(149))), []);
    assert.deepStrictEqual(shapes(shapeFile(...Array.from({ length: 19 }, rect))), []);
  });

  it('复杂形状按图层一次提示，保留规则、等级、坐标、节点及报告顺序', () => {
    const input = shapeFile(...Array.from({ length: 200 }, () => path(4)), { ty: 'rd', r: prop(8) });
    const before = JSON.stringify(input);
    const { json, reports } = linter(input);
    assert.strictEqual(JSON.stringify(input), before);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'info_layertype_shape', 'incompatible_rounded_corners' ]);
    const r = reports[0];
    assert.strictEqual(r.type, 'info');
    assert.deepStrictEqual(r.element, { asset: -1, layer: 0 });
    assert.strictEqual(r, json.layers[0].reports[0]);
    assert(r.message.includes('200 个图形') && r.message.includes('800 个顶点'));
    assert(!r.message.includes('图片'));
    assert.strictEqual(shapes(shapeFile(path(150))).length, 1);
    assert.strictEqual(shapes(shapeFile(...Array.from({ length: 20 }, rect))).length, 1);
  });

  it('形变按单条路径的最大顶点数统计，避免累计各帧顶点或重复计算 e 和 s', () => {
    const keys = Array.from({ length: 20 }, (_, t) => ({ t, s: [ outline(10, t) ] }));
    for (let i = 0; i < 19; i++) keys[i].e = keys[i + 1].s;
    const input = shapeFile({ ty: 'sh', ks: { a: 1, k: keys } });
    const [ result ] = shapes(input);
    assert(result.message.includes('形变') && result.message.includes('20 个关键帧'));
    assert(!result.message.includes('200 个顶点'));
    keys.pop();
    assert.deepStrictEqual(shapes(input), []);
  });

  it('重复器只影响同组前序图形，嵌套倍数有上限', () => {
    const input = shapeFile(group(rect(), repeat(10)), rect(), rect());
    assert.deepStrictEqual(shapes(input), []);
    const [ result ] = shapes(shapeFile(group(rect(), repeat(10)), repeat(3)));
    assert(result.message.includes('重复器') && result.message.includes('30 个图形'));
    const big = shapeFile(path(4), repeat(1e100), repeat(1e100));
    const [ capped ] = shapes(big);
    assert(capped.message.includes('上限') && !capped.message.includes('Infinity'));
    assert.deepStrictEqual(linter(big), linter(big));
  });

  it('渐变色标只统计颜色点，透明度数组与兼容性报告单独处理', () => {
    const gradient = { ty: 'gs', g: { p: 2, k: prop([ 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1 ]) } };
    const input = shapeFile(rect(), gradient);
    assert.deepStrictEqual(linter(input).reports.map(r => r.rule), [ 'incompatible_gradient_strokes' ]);
    gradient.g.p = 12;
    gradient.g.k = prop(Array.from({ length: 12 }, (_, i) => [ i / 11, 1, 0, 0 ]).reduce((a, b) => a.concat(b), []));
    assert(shapes(input)[0].message.includes('12 个色标'));
  });

  it('深层编组、多个裁剪路径和有效蒙版分别给出依据，关闭的蒙版不计', () => {
    let nested = rect();
    for (let i = 0; i < 5; i++) nested = group(nested);
    assert(shapes(shapeFile(nested))[0].message.includes('5 层'));
    const groups = Array.from({ length: 4 }, () => group(path(3), { ty: 'tm', s: prop(10), e: prop(75), o: prop(0) }));
    assert(shapes(shapeFile(...groups))[0].message.includes('4 个裁剪路径'));
    const input = shapeFile(rect());
    input.layers[0].masksProperties = [ mask('a'), mask('a'), mask('s'), mask('n') ];
    assert.deepStrictEqual(shapes(input), []);
    input.layers[0].masksProperties.push(mask('a'));
    assert(shapes(input)[0].message.includes('4 个蒙版'));
  });

  it('不对隐藏和无效图层给出绘制建议，保留描边兼容性报告', () => {
    const input = shapeFile(path(300), { ty: 'gs' });
    for (const options of [{ hd: true }, { hd: false, ip: 75, op: 100 }]) {
      Object.assign(input.layers[0], options);
      assert.deepStrictEqual(shapes(input), []);
      assert(linter(input).reports.some(r => r.rule === 'incompatible_gradient_strokes'));
    }
  });
});

describe('预合成引用和图层时间重叠', () => {
  function repeated(overlap) {
    const children = Array.from({ length: 24 }, (_, ind) => layer({ ind, ty: 4, shapes: [ rect() ] }));
    const refs = Array.from({ length: 4 }, (_, ind) => {
      const ip = overlap ? 0 : ind * 15;
      return precomp('clip', { ind, ip, op: ip + 15, st: ip });
    });
    return animation(refs, [{ id: 'clip', layers: children }]);
  }

  it('同一预合成错峰与并发的定义和展开数量相同，峰值分别为 25 和 100', () => {
    for (const overlap of [ false, true ]) {
      const input = repeated(overlap);
      const report = composition(input);
      assert.deepStrictEqual(report.element, { asset: -1 });
      assert.strictEqual(report.type, 'info');
      assert(report.message.includes('28 个图层定义') && report.message.includes('展开 100 个图层实例'));
      assert(report.message.includes(overlap ? '同时有效 100 个' : '同时有效 25 个'));
      input.layers.reverse();
      assert.deepStrictEqual(composition(input), report);
    }
  });

  it('嵌套缩放、偏移、素材入出点和子帧都参与峰值计算，不能使用副本中补齐的名义 op', () => {
    const input = repeated(true);
    input.assets[0].ip = 2.25;
    input.assets[0].op = 6;
    input.layers.forEach((ref, i) => Object.assign(ref, { ip: 0, op: 60, st: i * 7.5, sr: 2 }));
    // 子层区间 [4.5,12)、[12,19.5) 等紧邻，4 个容器同时有效。
    assert(composition(input).message.includes('同时有效 28 个'));
    input.layers[1].st = 7.25;
    assert(composition(input).message.includes('同时有效 52 个'));
  });

  it('时间映射时仅报告确定的结构规模，循环引用不展开', () => {
    const input = repeated(true);
    input.layers[0].tm = prop(0.5);
    assert(!composition(input).message.includes('同时有效'));
    input.assets[0].layers.push(precomp('clip', { ind: 40 }));
    assert.strictEqual(composition(input), undefined);
  });

  it('深度和复用规模独立识别，不枚举指数级引用', () => {
    const assets = [{ id: 'c0', layers: [ layer() ] }];
    for (let i = 1; i < 8; i++) assets.push({ id: 'c' + i, layers: [ precomp('c' + (i - 1)) ] });
    const input = animation([ precomp('c7') ], assets);
    assert(composition(input).message.includes('8 层'));
    for (let i = 1; i < 60; i++) {
      if (i >= 8) assets.push({ id: 'c' + i, layers: [ precomp('c' + (i - 1)) ] });
      assets[i].layers.push(precomp('c' + (i - 1), { ind: 8 }));
    }
    input.layers[0].refId = 'c59';
    const r = composition(input);
    assert(r.message.includes('上限') && !r.message.includes('同时有效'));
    assert.deepStrictEqual(composition(input), r);
  });
});

describe('复杂度检测的边界', () => {
  it('闲置合成和未进场的遮罩源不提示复杂度，形状兼容性继续检测', () => {
    const input = shapeFile(path(250), { ty: 'gs' });
    const orphan = animation([], [{ id: 'unused', layers: input.layers }]);
    assert.deepStrictEqual(shapes(orphan), []);
    assert(linter(orphan).reports.some(r => r.rule === 'incompatible_gradient_strokes'));
    Object.assign(input.layers[0], { td: 1, ip: 80, op: 100 });
    assert.deepStrictEqual(shapes(input), []);
    input.layers[0].ip = 0;
    assert(shapes(input)[0].message.includes('遮罩'));
  });

  it('重复器动画按关键帧采样估算，未知表达式不猜倍数', () => {
    const repeater = repeat(1);
    repeater.c = { a: 1, k: [{ t: 0, s: [ 1 ], e: [ 7.5 ] }, { t: 30 }] };
    const input = shapeFile(path(20), repeater);
    assert(shapes(input)[0].message.includes('160 个顶点'));
    repeater.c.x = 'value';
    assert.deepStrictEqual(shapes(input), []);
  });

  it('形状数据残缺时仍检查后续兼容性，恒值路径不会当成逐帧形变', () => {
    const k = Array.from({ length: 50 }, (_, t) => ({ t, s: [ outline(5) ] }));
    const input = shapeFile({ ty: 'gr' }, null, { ty: 'sh' }, { ty: 'sh', ks: { a: 1, k } }, { ty: 'gs' });
    assert.deepStrictEqual(linter(input).reports.map(r => r.rule), [ 'incompatible_gradient_strokes' ]);
  });

  it('只有 50 个图层同时有效时，独立触发时间集中建议', () => {
    const input = animation(Array.from({ length: 50 }, (_, ind) => layer({ ind, ty: 4, shapes: [ rect() ] })));
    assert(composition(input).message.includes('同时有效 50 个'));
    input.layers[0].hd = true;
    assert.strictEqual(composition(input), undefined);
    delete input.layers[0].hd;
    input.layers[0].op = 20;
    input.layers[1].ip = 20;
    assert.strictEqual(composition(input), undefined);
  });

  it('小型预合成重复 16 次也能单独识别，缺失时间或断链不虚构峰值', () => {
    const refs = Array.from({ length: 16 }, (_, ind) => precomp('clip', { ind }));
    const input = animation(refs, [{ id: 'clip', layers: [ layer() ] }]);
    assert(composition(input).message.includes('预合成「clip」（assets[0]）展开实例数为 16'));
    delete input.op;
    assert(!composition(input).message.includes('同时有效'));
    input.layers[0].refId = 'absent';
    assert.strictEqual(composition(input), undefined);
  });
});

describe('合成计数的保守处理', () => {
  it('闲置定义只计入文件总数，表达式与未知边界只影响并发估算', () => {
    const input = animation(Array.from({ length: 100 }, (_, ind) => layer({ ind })), [
      { id: 'unused', layers: [ layer() ] },
    ]);
    const summary = composition(input);
    assert(summary.message.includes('101 个图层定义') && summary.message.includes('展开 100 个图层实例'));
    input.layers[0].ks.o.x = 'value';
    assert(!composition(input).message.includes('同时有效'));
    delete input.layers[0].ks.o.x;
    delete input.layers[0].op;
    assert(!composition(input).message.includes('同时有效'));
  });

  it('重叠窗口的峰值不受名义 op 截断，交换长短引用顺序结果相同', () => {
    const clip = { id: 'part', layers: Array.from({ length: 50 }, (_, ind) => layer({ ind, ip: 30 })) };
    const input = animation([ precomp('part'), precomp('part', { ind: 8, op: 20 }) ], [ clip ]);
    const report = composition(input);
    assert(report.message.includes('同时有效 51 个') && report.message.includes('第 30 帧'));
    input.layers.reverse();
    assert.deepStrictEqual(composition(input), report);
  });
});

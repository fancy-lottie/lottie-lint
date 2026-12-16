import assert from 'assert';
import linter from '../src';
import { animation, imageFile, layer, precomp, prop } from './helpers/lottie';

const clip = (id, ...layers) => ({ id, layers });
const invalid = input => linter(input).reports.filter(r => r.rule === 'error_invalid_layer').map(r => r.name);

describe('使用主合成时间区间检查预合成', () => {
  it('合并根与嵌套引用，保留时间空档，按祖先裁剪并映射到局部时间', () => {
    const child = clip('inner', ...[ 9.5, 10, 24, 25, 29.5, 30, 39, 40 ].map((ip, i) =>
      layer({ ind: i, nm: String(ip), ip, op: ip + 0.5 })));
    // 主合成 [20, 70)，直接引用 [20, 50) / 2 => [10, 25)。
    // 外层 [50, 70) - 10 => [40, 60)，再映射为 [30, 40)。
    const outer = clip('outer', precomp('inner', { st: -20, sr: 2, op: 100 }));
    const input = animation([ precomp('inner', { op: 50, sr: 2 }),
      precomp('outer', { ind: 8, ip: 50, st: 10, op: 100 }) ], [ child, outer ]);
    input.ip = 20;
    input.op = 70;
    assert.deepStrictEqual(invalid(input), [ '9.5', '25', '29.5', '40' ]);
    input.assets.reverse();
    input.layers.reverse();
    assert.deepStrictEqual(invalid(input), [ '9.5', '25', '29.5', '40' ]);
  });

  it('允许负帧，结束帧等于起始边界时没有交集', () => {
    const input = animation([ layer({ ip: -20, op: -10, nm: 'before' }),
      layer({ ind: 8, ip: -10, op: -5, nm: 'inside' }) ]);
    input.ip = -10;
    assert.deepStrictEqual(invalid(input), [ 'before' ]);
  });

  it('父层、遮罩源和表达式引用不提供删除建议', () => {
    const input = animation([
      layer({ ind: 0, ip: 80, op: 100 }), layer({ ind: 1, parent: 0 }),
      layer({ ind: 2, ip: 80, op: 100 }), layer({ ind: 3, tt: 1 }),
      layer({ ind: 4, ip: 80, op: 100 }), layer({ ind: 5, tt: 2, tp: 4 }),
    ]);
    assert.deepStrictEqual(invalid(input), []);
    input.layers.push(layer({ nm: 'expression target', ip: 75, op: 80 }));
    input.layers[1].ks.o.x = 'thisComp.layer("expression target").opacity';
    assert.deepStrictEqual(invalid(input), []);
  });

  it('时间无法确定的实例阻止子孙误报，不受同一资源其他短引用影响', () => {
    for (const options of [{ tm: prop(2) }, { sr: -1 }, { sr: 0 }, { st: 'unknown' }]) {
      const input = animation([ precomp('a', { op: 10 }), precomp('a', { ...options, op: 20, ind: 8 }) ],
        [ clip('a', precomp('b', { op: 70 })), clip('b', layer({ ip: 40, op: 60 })) ]);
      assert.deepStrictEqual(invalid(input), []);
    }
  });

  it('前后两端都被裁掉的引用只提示本层，不级联报错', () => {
    const input = animation([ precomp('off', { ip: 75, op: 90 }) ], [ clip('off', layer({ ip: 120, op: 130 })) ]);
    assert.deepStrictEqual(invalid(input), [ 'off' ]);
  });

  it('省略 st、sr 时使用默认值，素材自带时间范围也限制子层', () => {
    const ref = precomp('a');
    delete ref.st;
    delete ref.sr;
    const child = clip('a', layer({ nm: 'end', ip: 30, op: 32 }));
    child.op = 30;
    assert.deepStrictEqual(invalid(animation([ ref ], [ child ])), [ 'end' ]);
  });
});

describe('资源引用与合成内父子关系', () => {
  it('重复资源、缺少引用、错误类型与失效引用都定位到原数组下标', () => {
    const input = imageFile();
    input.assets.push({ ...input.assets[0] });
    input.layers.push(precomp('missing', { ind: 9 }), layer({ ty: 2, ind: 10 }));
    const { reports, json } = linter(input);
    assert.deepStrictEqual(reports.map(r => [ r.rule, r.element ]), [
      [ 'error_duplicate_asset_id', { asset: 1 }],
      [ 'error_invalid_ref_id', { asset: -1, layer: 1 }],
      [ 'error_invalid_ref_id', { asset: -1, layer: 2 }],
    ]);
    assert.deepStrictEqual(json.layers[1].reports, [ reports[1] ]);
    const badType = imageFile();
    badType.layers[0].ty = 0;
    assert.strictEqual(linter(badType).reports[0].rule, 'error_invalid_ref_id');
  });

  it('ind 作用域限于当前合成，允许 0，报告重复、断链和父级环', () => {
    const input = animation([ precomp('a', { ind: 0 }) ], [ clip('a',
      layer({ ind: 0 }), layer({ ind: 1, parent: 0 }), layer({ ind: 1 }),
      layer({ ind: 2, parent: 9 }), layer({ ind: 3, parent: 4 }), layer({ ind: 4, parent: 3 })) ]);
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'error_duplicate_layer_ind', 'error_invalid_parent', 'error_parent_cycle' ]);
    assert.deepStrictEqual(reports.map(r => r.element), [{ asset: 0, layer: 2 }, { asset: 0, layer: 3 }, { asset: 0, layer: 5 }]);
  });

  it('跨合成的循环引用能终止并定位，避免误报无效时间', () => {
    const input = animation([ precomp('a') ], [ clip('a', precomp('b')), clip('b', precomp('a'), layer({ ind: 8, ip: 80, op: 90 })) ]);
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'error_precomp_cycle' ]);
    assert.deepStrictEqual(reports[0].element, { asset: 1, layer: 0 });
  });

  it('区分未引用与仅被孤立合成引用的资源，避免对子层重复建议', () => {
    const { assets, layers } = imageFile();
    const input = animation([], [ clip('orphan', ...layers), ...assets ]);
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => [ r.rule, r.element.asset ]), [[ 'unused_asset', 0 ], [ 'unreachable_asset', 1 ]]);
    assert(reports.every(r => r.type === 'info'));
  });
});

describe('输出兼容和保守判断', () => {
  it('保留旧版输出的名义结束帧，内部仍使用所有引用判断可见性', () => {
    const input = animation([ precomp('clip'), precomp('clip', { ind: 8, op: 20 }) ],
      [ clip('clip', layer({ ip: 40, op: 60 })) ]);
    const { json, reports } = linter(input);
    assert.strictEqual(json.assets[0].op, 20);
    assert.deepStrictEqual(reports, []);
    assert.deepStrictEqual(Object.keys(json.assets[0]).sort(), [ 'id', 'ip', 'layers', 'op' ]);
    assert.strictEqual(input.assets[0].op, undefined);
  });

  it('数字 0 也是合法的资源 id，字形和额外合成中的素材有实际引用', () => {
    const { assets, layers } = imageFile();
    const input = animation([ precomp(0) ], [ clip(0, layer()), clip('glyph', ...layers), ...assets,
      { id: 'external', xt: 1, layers: [ layer() ] }]);
    input.chars = [{ ch: 'A', data: { refId: 'glyph' } }];
    assert.deepStrictEqual(linter(input).reports, []);
  });

  it('兼容多层复用，深链路不按引用次数递归展开', () => {
    const assets = [];
    for (let i = 0; i < 100; i++) {
      assets.push(clip('c' + i, precomp('c' + (i + 1)), precomp('c' + (i + 1), { ind: 8 })));
    }
    assets.push(clip('c100', layer({ ip: 75, op: 80, nm: 'end' })));
    const input = animation([ precomp('c0') ], assets);
    assert.deepStrictEqual(invalid(input), [ 'end' ]);
  });

  it('区间过度碎片化时只放弃这一支的时间提示，不误删图层', () => {
    // 13 层复用产生 8192 段不相交的局部时间，超过单个合成的 4096 段上限。
    const assets = [];
    for (let i = 0; i < 13; i++) {
      const st = -(2 ** (i + 1));
      assets.push(clip('c' + i, precomp('c' + (i + 1), { op: 20000 }),
        precomp('c' + (i + 1), { ind: 8, st, op: 20000 })));
    }
    assets.push(clip('c13', layer({ ip: 1, op: 2, nm: 'uncertain' })));
    const input = animation([ precomp('c0', { op: 1 }), layer({ ind: 8, ip: 75, op: 90, nm: 'outside' }) ], assets);
    assert.deepStrictEqual(invalid(input), [ 'outside' ]);
  });

  it('极小的时间伸缩值导致结果溢出时不根据无穷值报错', () => {
    const input = animation([ precomp('a', { sr: Number.MIN_VALUE }) ],
      [ clip('a', layer({ ip: -3, op: -2 })) ]);
    assert.deepStrictEqual(invalid(input), []);
  });

  it('循环自引用只报告对应的引用问题', () => {
    const input = animation([ precomp('loop') ], [ clip('loop', precomp('loop')) ]);
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'error_precomp_cycle' ]);
  });

  it('重复或重叠的时间区间合并，缺少时间信息时不猜测', () => {
    const input = animation([ precomp('clip', { op: 40 }), precomp('clip', { ind: 8, ip: 30 }) ],
      [ clip('clip', layer({ ip: 40, op: 55 }), layer({ ind: 8, ip: 60, op: 60, nm: 'zero' })) ]);
    assert.deepStrictEqual(invalid(input), [ 'zero' ]);
    delete input.op;
    assert.deepStrictEqual(invalid(input), []);
  });
});

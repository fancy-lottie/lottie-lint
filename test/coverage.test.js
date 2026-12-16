import assert from 'assert';
import linter from '../src';
import { animation, imageFile, layer, precomp, prop, mask } from './helpers/lottie';

function stack(count = 3, size = 200) {
  const input = imageFile(size, size);
  const base = input.layers[0];
  input.layers = Array.from({ length: count }, (_, ind) => ({ ...JSON.parse(JSON.stringify(base)), ind }));
  return input;
}

function coverage(input) {
  return linter(input).reports.filter(r => r.rule === 'image_coverage');
}

describe('图片在主画布内的累计面积', () => {
  it('引用同一张图片的三个实例只汇总一次，首尾相接不算重叠', () => {
    const input = stack();
    const before = JSON.stringify(input);
    const reports = coverage(input);
    assert.strictEqual(JSON.stringify(input), before);
    assert.strictEqual(reports.length, 1);
    assert.deepStrictEqual(reports[0].element, { asset: -1 });
    assert.strictEqual(reports[0].type, 'info');
    assert(reports[0].message.includes('3.00 倍') && reports[0].message.includes('[0, 75)'));
    const [ english ] = linter(input, 'en').reports;
    assert.strictEqual(english.name, 'Image coverage');
    assert(english.message.includes('[0, 75)') && english.message.includes('3.00 times'));
    input.layers[0].op = 30;
    input.layers[1].ip = 30;
    assert.deepStrictEqual(coverage(input), []);
    input.layers[0].op = 30.5;
    assert(coverage(input)[0].message.includes('[30, 30.5)'));
  });

  it('只累计画布内面积，超出画布的部分、镜像和旋转不会被外接矩形放大', () => {
    const input = stack(4);
    input.layers[0].ks.p = prop([ 300, 100 ]);
    input.layers[1].ks.s = prop([ -100, 100 ]);
    assert(coverage(input)[0].message.includes('3.00 倍'));
    input.layers[2].ks.r = prop(45);
    assert.deepStrictEqual(coverage(input), []);
    input.layers[0].ks.p = prop([ 100, 100 ]);
    assert(coverage(input)[0].message.includes('3.83 倍'));
    assert.deepStrictEqual(coverage(stack(2, 800)), []);
  });

  it('先组合父层缩放和锚点，再裁到预合成及主画布，复用时分别映射时间', () => {
    const { layers, assets } = stack(3, 100);
    const parent = layer({ ind: 9 });
    parent.ks.a = prop([ 100, 100 ]);
    parent.ks.s = prop([ 200, 200 ]);
    layers.forEach(l => { l.parent = 9; l.ip = 2; l.op = 10; });
    assets.push({ id: 'clip', layers: [ parent, ...layers ] });
    const ref = precomp('clip', { st: 3, sr: 2 });
    ref.ks.p = prop([ 0, 0 ]);
    const input = animation([ ref ], assets);
    assert(coverage(input)[0].message.includes('[7, 23)'));
    ref.w = 100;
    assert.deepStrictEqual(coverage(input), []);
    input.layers.push({ ...ref, ind: 8, st: 9 });
    assert(coverage(input)[0].message.includes('[13, 23)'));
  });

  it('未知变换、蒙版、遮罩、透明、隐藏、三维和循环父级不虚构面积', () => {
    for (const extra of [{ hasMask: true, masksProperties: [ mask('a') ] }, { td: 1 }, { tt: 1 },
      { hd: true }, { ddd: 1 }, { parent: 0 }, { parent: 4 }, { ef: [{ ty: 5 }] }]) {
      const input = stack();
      Object.assign(input.layers[0], extra);
      assert.deepStrictEqual(coverage(input), []);
    }
    for (const transform of [{ o: prop(0) }, { a: undefined }, { p: { a: 1, k: [{ t: 3, s: [ 1, 0 ] }] } },
      { s: prop([ 0, 0 ]) }, { sk: prop(30) }, { r: { k: 0, sid: 'rotation' } }]) {
      const input = stack();
      Object.assign(input.layers[0].ks, transform);
      assert.deepStrictEqual(coverage(input), []);
    }
  });

  it('多段峰值保留最早一段，不与普通合成峰值混淆', () => {
    const input = stack(4);
    input.layers[0].op = 10;
    input.layers[1].ip = 25;
    assert(coverage(input)[0].message.includes('[0, 10)'));
    input.layers.reverse();
    assert(coverage(input)[0].message.includes('[0, 10)'));
    input.layers[0].ks.p.x = 'value';
    assert.deepStrictEqual(coverage(input), []);
  });
});

describe('兼容性证据与去重', () => {
  it('静态文件没有关键帧时不提示缺少结束值，普通文本和资源 e 不干扰判定', () => {
    const input = imageFile();
    input.v = '5.5.1';
    input.layers[0].nm = 'e';
    assert.deepStrictEqual(linter(input).reports, []);
    input.layers[0].ks.o = { a: 1, k: [{ t: 0, s: [ 5 ] }, { t: 10, s: [ 100 ] }] };
    assert.deepStrictEqual(linter(input).reports.map(r => r.rule), [ 'warn_old_json_format' ]);
    input.layers[0].ks.o.k[0].e = [ 100 ];
    assert.deepStrictEqual(linter(input).reports, []);
  });

  it('空效果数组和停用蒙版不产生建议，两个独立蒙版仍按下标分别报告', () => {
    const input = imageFile();
    Object.assign(input.layers[0], { ef: [], hasMask: true, masksProperties: [ mask('n') ] });
    assert.deepStrictEqual(linter(input).reports, []);
    input.layers[0].masksProperties.push(mask('i'), mask('i'));
    const result = linter(input);
    assert.deepStrictEqual(result.reports.map(r => r.element.mask), [ undefined, 1, 2 ]);
    assert.deepStrictEqual(result.json.layers[0].reports, result.reports);
  });

  it('未知混合模式保留原值，平台数组不跨调用共享', () => {
    const file = imageFile();
    file.layers[0].bm = 99;
    const { reports } = linter(file);
    assert(reports[0].message.includes('99') && !reports[0].message.includes('undefined'));
    reports[0].incompatible.push('other');
    assert.deepStrictEqual(linter(file).reports[0].incompatible, [ 'Android' ]);
  });
});

describe('同一节点的建议优先级', () => {
  it('不可见图层优先提示生命周期，蒙版兼容性仍保留', () => {
    const input = imageFile();
    Object.assign(input.layers[0], { hasMask: true, masksProperties: [ mask('i') ] });
    input.layers[0].ks.o = prop(0);
    const { json, reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'incompatible_mask_mode', 'invisible_layer' ]);
    assert.deepStrictEqual(json.layers[0].reports, reports);
    input.layers[0].ip = 80;
    assert.deepStrictEqual(linter(input).reports.map(r => r.rule), [ 'error_invalid_layer', 'incompatible_mask_mode' ]);
  });

  it('同样的图片文件位于不同坐标时，不删除任一实例的独立时序建议', () => {
    const input = stack(2);
    input.layers.forEach(l => { l.ks.o = prop(0); });
    const result = linter(input);
    assert.deepStrictEqual(result.reports.map(r => r.element.layer), [ 0, 1 ]);
    assert(result.reports.every(r => r.rule === 'invisible_layer'));
  });
});

import assert from 'assert';
import linter from '../src';
import utils from '../src/utils';
import { animation, gradientFile, imageFile, layer, mask, precomp } from './helpers/lottie';

describe('引用及节点定位回归', () => {
  it('同一预合成在两个时间区间使用时，交换引用顺序不影响判断', () => {
    const check = ends => {
      const refs = ends.map((op, i) => precomp('clip', { op, ind: i + 1 }));
      const clip = { id: 'clip', layers: [ layer({ ip: 40, op: 60 }) ] };
      return linter(animation(refs, [ clip ])).reports.map(r => r.rule);
    };
    // 子层在 75 帧的实例内可见，两种顺序都应返回 []。
    assert.deepStrictEqual(check([ 75, 25 ]), []);
    assert.deepStrictEqual(check([ 25, 75 ]), []);
  });

  it('蒙版各有独立坐标，不污染同层的其他报告', () => {
    const input = imageFile();
    Object.assign(input.layers[0], { hasMask: true, masksProperties: [ mask('i'), mask('d') ] });
    const { reports } = linter(input);
    assert(!Object.prototype.hasOwnProperty.call(reports[0].element, 'mask'));
    // 目标为图层提示不带 mask，两个不兼容提示分别指向 0 和 1。
    assert.deepStrictEqual(reports.map(r => [ r.rule, r.element.mask ]), [
      [ 'info_mask_mode', undefined ], [ 'incompatible_mask_mode', 0 ], [ 'incompatible_mask_mode', 1 ],
    ]);
  });

  it('单层编组能按报告坐标回查描边', () => {
    const { json, reports } = linter(gradientFile());
    const stroke = reports.find(r => r.rule === 'incompatible_gradient_strokes');
    const { layer, shape, groupIt } = stroke.element;
    const node = json.layers[layer].shapes[shape].it[groupIt];
    assert.strictEqual(node.nm, stroke.name);
    assert.strictEqual(utils.getNode(json, stroke.element), node);
  });

  it('并列子组保留原坐标格式，并在消息中指出完整路径', () => {
    const input = gradientFile();
    const left = input.layers[0].shapes[0];
    const right = JSON.parse(JSON.stringify(left));
    left.it[2].nm = '左描边';
    right.it[2].nm = '右描边';
    right.it[3].p.k = [ 100, 0 ];
    const transform = JSON.parse(JSON.stringify(left.it[3]));
    input.layers[0].shapes = [{ ty: 'gr', nm: '外组', it: [ left, right, transform ] }];
    const { json, reports } = linter(input);
    const strokes = reports.filter(r => r.rule === 'incompatible_gradient_strokes');
    assert.deepStrictEqual(strokes.map(r => r.name), [ '左描边', '右描边' ]);
    // 兼容序列化后的坐标，完整路径仅在消息和内部索引中保留。
    assert.deepStrictEqual(strokes[0].element, strokes[1].element);
    const groups = json.layers[0].shapes[0].it;
    strokes.forEach((r, i) => {
      assert.deepStrictEqual(r.element, { asset: -1, layer: 0, shape: 0, groupIt: 2 });
      assert(r.message.includes('shapes[0].it[' + i + '].it[2]'));
      assert.strictEqual(utils.getNode(json, r.element), groups[i].it[2]);
      assert(groups[i].it[2].reports.includes(r));
    });
  });
});

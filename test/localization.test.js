import assert from 'assert';
import linter from '../src';
import zh from '../src/locales/zh';
import en from '../src/locales/en';
import { animation, layer, mask, precomp, prop } from './helpers/lottie';

describe('报告语言', () => {
  it('两种语言的文案键与格式化函数保持同步', () => {
    function signature(value) {
      if (typeof value !== 'object') return typeof value;
      return Object.keys(value).sort().map(key => [ key, signature(value[key]) ]);
    }
    assert.deepStrictEqual(signature(en), signature(zh));
  });

  it('省略语言和未知语言沿用原中文结果，每次调用独立选择语言', () => {
    const input = animation([ layer({ bm: 1, nm: '前景' }) ]);
    const original = JSON.stringify(input);
    const chinese = linter(input);
    assert.strictEqual(chinese.reports[0].message, '请在目标 Android 版本核对图层混合模式的合成效果（相乘）。');
    const english = linter(input, 'en');
    const report = english.reports[0];
    assert.strictEqual(report.message, 'Check the Multiply blend mode on the target Android version.');
    assert.strictEqual(report.name, '前景');
    assert.strictEqual(english.json.layers[0].reports[0], report);
    assert.deepStrictEqual({ ...report, message: chinese.reports[0].message }, chinese.reports[0]);
    for (const lang of [ undefined, 'zh', 'zh-CN', '', 'fr', null ]) {
      assert.deepStrictEqual(linter(input, lang), chinese);
    }
    assert.deepStrictEqual(linter(input, 'en-US'), english);
    assert.deepStrictEqual(new linter.LottieLint(input, 'en').getResult(), english);
    assert.deepStrictEqual(new linter.LottieLint(input).getResult(), chinese);
    assert.strictEqual(JSON.stringify(input), original);
  });

  it('类实例后续调用保持各自语言，文件标注与报告共用同一对象', () => {
    const input = { ...animation(), v: '4.3.9' };
    const enLint = new linter.LottieLint(input, 'en-GB');
    const zhLint = new linter.LottieLint(input);
    for (const instance of [ enLint, zhLint ]) {
      instance.checkVersion();
      const { json, reports } = instance.getResult();
      assert.strictEqual(json.reports[0], reports[1]);
      assert.strictEqual(reports[1].message, reports[0].message);
      assert.strictEqual(reports[1].name, instance === enLint ? 'Risk' : '风险');
    }
  });

  it('蒙版、混合模式、深层路径和形状统计使用英文，保留源文件名称', () => {
    const nested = { ty: 'gr', it: [{ ty: 'gr', it: [{ ty: 'rd', nm: '圆角', r: prop(5) }] }] };
    const input = animation([ layer({
      ty: 4, bm: 99, hasMask: true, masksProperties: [ 'i', 'l', 'd', 'f' ].map(mask),
      shapes: [ nested, { ty: 'rc', s: prop([ 10, 10 ]) }, { ty: 'rp', c: prop(25) }],
    }) ]);
    const { reports } = linter(input, 'en');
    const messages = reports.map(r => r.message).join(' ');
    for (const term of [ 'Intersect', 'Darken', 'Lighten', 'Difference', 'bm=99', '25 shapes', '4 masks' ]) {
      assert(messages.includes(term), messages);
    }
    assert(!/[\u4e00-\u9fff]/.test(messages));
    const rounded = reports.find(r => r.rule === 'incompatible_rounded_corners');
    assert.strictEqual(rounded.name, '圆角');
    assert(rounded.message.endsWith(' (shapes[0].it[0].it[0])'));
  });

  it('保留资源标识，翻译缺失名称与引用错误', () => {
    const input = animation([
      precomp('循环'), layer({ ind: 8, parent: 8 }), layer({ ind: 9, ty: 2, nm: '', refId: '插图' }),
    ], [
      { id: '循环', layers: [ precomp('循环') ] },
      { id: 'a', layers: [] }, { id: 'a', layers: [] },
      { id: 'b', layers: [ precomp('c') ] }, { id: 'c', layers: [] },
    ]);
    const { reports } = linter(input, 'en');
    const get = rule => reports.find(r => r.rule === rule);
    assert(get('error_duplicate_asset_id').message.includes('Duplicate asset id “a”'));
    assert(get('error_parent_cycle').message.includes('parent links form a cycle'));
    assert(get('error_precomp_cycle').message.includes('Precomposition “循环”'));
    assert(get('unreachable_asset').message.includes('unreachable'));
    assert(get('error_invalid_ref_id').message.includes('No image matches refId “插图”'));
    assert.strictEqual(get('error_invalid_ref_id').name, 'Layer 3');
  });

  it('英文可见区间与关键帧建议保留帧范围、属性和数值', () => {
    const item = layer({ ty: 4, shapes: [] });
    item.ks.o = { a: 1, k: [{ t: 0, s: [ 0 ] }, { t: 10, s: [ 0 ] }, { t: 30, s: [ 100 ] }] };
    item.ks.r = { a: 1, k: [{ t: 0, s: [ 0 ] }, { t: 60, s: [ 0 ] }] };
    const { reports } = linter(animation([ item ]), 'en');
    assert(reports.find(r => r.rule === 'trim_layer').message.includes('[0, 10)'));
    assert(reports.find(r => r.rule === 'redundant_keyframes').message.includes('ks.r stays constant'));
  });
});

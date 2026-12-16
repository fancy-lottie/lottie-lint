import assert from 'assert';
import linter from '../src';
import { animation, gradientFile, layer, prop } from './helpers/lottie';

function file(overrides) {
  return animation([ layer(overrides) ]);
}

describe('静态检测兼容性', () => {
  it('简单路径只保留渐变描边兼容性提示，完整核对副本和嵌套坐标', () => {
    const input = gradientFile();
    input.v = '5.12.0';
    const items = input.layers[0].shapes[0].it;
    items.splice(1, 1); // 仅保留路径、渐变描边和变换
    items[1].g.k.k = [ 0, 1, 0, 0, 1, 0, 0, 1 ];
    const strokeReport = {
      message: '图层使用渐变描边，请核对目标 iOS 播放器和渲染引擎的描边效果。',
      type: 'incompatible',
      incompatible: [ 'iOS' ],
      rule: 'incompatible_gradient_strokes',
      name: '渐变描边 1',
      element: { asset: -1, layer: 0, shape: 0, groupIt: 1 },
    };
    const json = JSON.parse(JSON.stringify(input));
    json.layers[0].reports = [];
    json.layers[0].shapes[0].reports = [];
    const annotated = json.layers[0].shapes[0].it;
    annotated[0].reports = [];
    annotated[1].reports = [ strokeReport ];
    annotated[2].reports = [];
    const expected = { json, reports: [ strokeReport ] };
    assert.deepStrictEqual(linter(input), expected);
    assert.deepStrictEqual(new linter.LottieLint(input).getResult(), expected);
  });

  it('同步返回报告和带标注的副本，重复调用不会改写源文件', () => {
    const input = file({ bm: 5 });
    const snapshot = JSON.stringify(input);
    const result = linter(input);
    assert.deepStrictEqual(Object.keys(result).sort(), [ 'json', 'reports' ]);
    assert.strictEqual(result.reports[0].rule, 'incompatible_bm');
    assert.deepStrictEqual(result.json.layers[0].reports, result.reports);
    assert.deepStrictEqual(linter(input), result);
    assert.strictEqual(JSON.stringify(input), snapshot);
  });

  it('缺少版本或版本格式未知时，跳过版本判断并继续检测其他规则', () => {
    for (const v of [ undefined, 'unknown', 5 ]) {
      const result = linter({ ...file({ bm: 5 }), v });
      assert.deepStrictEqual(result.reports.map(r => r.rule), [ 'incompatible_bm' ]);
    }
  });

  it('没有 assets 的文件也能执行旧版格式检查', () => {
    const input = file();
    input.v = '5.5.0';
    input.layers[0].ks.o = { a: 1, k: [{ t: 0, s: [ 0 ], h: 1 }, { t: 20, s: [ 100 ] }] };
    delete input.assets;
    const result = linter(input);
    assert.deepStrictEqual(result.reports.map(r => r.rule), [ 'warn_old_json_format' ]);
    assert.strictEqual(result.json.assets, undefined);
  });

  it('省略混合模式与显式正常模式一致', () => {
    assert.deepStrictEqual(linter(file({ bm: undefined })).reports, []);
    assert.deepStrictEqual(linter(file()).reports, []);
  });

  it('缺少变换时不中断后续图层的 3D 检测', () => {
    const input = file({ ks: undefined });
    const second = layer({ ind: 2, ddd: 1 });
    second.ks.ry = prop(30);
    input.layers.push(second);
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => r.rule), [ 'incompatible_3d_attr' ]);
    assert.strictEqual(reports[0].element.layer, 1);
  });

  it('渐变值缺失时仍报告渐变描边兼容性', () => {
    const input = gradientFile();
    input.v = '5.12.0';
    const items = input.layers[0].shapes[0].it;
    items.splice(1, 1);
    delete items[1].g.k;
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => r.rule),
      [ 'incompatible_gradient_strokes' ]);
  });
});

import assert from 'assert';
import linter from '../src';
import { animation, gradientFile, imageFile, layer, precomp, prop } from './helpers/lottie';

describe('版本边界和关键帧格式', () => {
  for (const [ v, expected ] of [
    [ '4.3.9', [ 'bodymovin_version' ]],
    [ '4.4.0', []],
    [ '5.4.9', []],
    [ '5.5.0', [ 'warn_old_json_format' ]],
    [ '5.6.8', [ 'warn_old_json_format' ]],
    [ '5.6.9', []],
  ]) {
    it(v + ' 仅改变版本，使用同一份不含关键帧结束值的动画', () => {
      const input = { ...require('./case_data/wftnew.json'), v };
      const { json, reports } = linter(input);
      assert.deepStrictEqual(reports.map(r => r.rule), expected);
      if (expected.length) assert.deepStrictEqual(json.reports, reports);
      if (v === '4.3.9') {
        assert.deepStrictEqual(reports[0], {
          rule: 'bodymovin_version', type: 'warn', name: '风险',
          message: '导出版本早于 4.4.0，建议用较新的导出插件重新导出并核对效果。',
          element: { asset: -1 }, parentElement: { asset: -1 },
        });
      }
    });
  }

  it('图片、渐变和裁剪路径的 e 与关键帧的 e 分开处理', () => {
    const input = gradientFile();
    const photo = imageFile();
    input.assets = photo.assets;
    input.layers.push(photo.layers[0]);
    input.layers[0].shapes[0].it.splice(3, 0, {
      ty: 'tm', nm: '裁剪路径', s: prop(0), e: prop(100), o: prop(0), m: 1,
    });
    const start = { t: 0, s: [ 0 ], i: { x: [ 0.7 ], y: [ 1 ] }, o: { x: [ 0.3 ], y: [ 0 ] } };
    photo.layers[0].ks.o = { a: 1, k: [ start, { t: 25, s: [ 100 ] }] };
    const rules = () => linter(input).reports.map(r => r.rule);
    const shapes = [ 'warn_gradient_warn', 'warn_gradient_warn', 'incompatible_gradient_strokes' ];
    assert.deepStrictEqual(rules(), [ 'warn_old_json_format', ...shapes ]);
    start.e = [ 100 ];
    assert.deepStrictEqual(rules(), shapes);
  });
});

describe('图层索引', () => {
  for (const missing of [ '根合成', '预合成', '两处' ]) {
    it(missing + ' 缺失 ind，整个文件只报一次', () => {
      const child = layer();
      const ref = precomp('child');
      if (missing !== '根合成') delete child.ind;
      if (missing !== '预合成') delete ref.ind;
      const { reports, json } = linter(animation([ ref ], [{ id: 'child', layers: [ child ] }]));
      assert.deepStrictEqual(reports, [{
        rule: 'error_attr_ind_isUndefined', type: 'error', incompatible: [ 'iOS' ],
        message: '图层缺少 ind，请补齐合成内唯一的编号，并核对父子引用及旧版 iOS 播放器的解析结果。',
        name: '风险', element: { asset: -1 },
      }]);
      assert.deepStrictEqual(json.reports, reports);
    });
  }
  it('ind 为 0 时不能判为缺失', () => {
    assert.deepStrictEqual(linter(animation([ layer({ ind: 0 }) ])).reports, []);
  });
});

describe('图片像素总量', () => {
  for (const [ w, h, type, threshold ] of [
    [ 1024, 1023 ], [ 1024, 1024, 'info', 1024 ], [ 2048, 512, 'info', 1024 ],
    [ 1536, 1535, 'info', 1024 ], [ 1536, 1536, 'warn', 1536 ],
    [ 2048, 2047, 'warn', 1536 ], [ 2048, 2048, 'error', 2048 ],
  ]) {
    it(w + ' × ' + h + ' 对应 ' + (type || '无提示'), () => {
      const { reports } = linter(imageFile(w, h));
      assert.deepStrictEqual(reports, type ? [{
        message: '资产中存在占用内存大的图片，其尺寸超过' + threshold + 'x' + threshold,
        rule: 'large_image_oom', type, name: 'photo.png', element: { asset: -1 },
      }] : []);
    });
  }

  it('预合成复用同一图片时只计一个资源，保留实际图层名', () => {
    const { layers, assets } = imageFile(2048, 2048);
    assets.push({ id: 'card', layers });
    const input = animation([ precomp('card'), precomp('card', { ind: 8 }) ], assets);
    const { reports } = linter(input);
    assert.deepStrictEqual(reports.map(r => [ r.name, r.rule, r.type ]), [[ 'photo.png', 'large_image_oom', 'error' ]]);
  });
});


const assert = require('assert');

import linter from '../src';

describe('linter', function() {
  it('嵌套合成中的遮罩源与被遮罩图层分别定位', () => {
    const matteJSON = require('./case_data/matte.json');
    const reports = linter(matteJSON).reports;

    // 简单遮罩源不再提示转图片。合成 6 中的位置动画连续采样，合成 7 的透明度起止值均为 100。
    assert.deepStrictEqual(reports.slice(1).map(r => [ r.rule, r.element ]), [
      [ 'dense_keyframes', { asset: 6, layer: 0 }],
      [ 'redundant_keyframes', { asset: 7, layer: 3 }],
      [ 'export_attributes', { asset: -1 }],
    ]);
    assert(reports[1].message.includes('ks.p') && reports[2].message.includes('ks.o'));
    assert.deepStrictEqual(reports.slice(0, 1), [
      {
        message: '图层使用遮罩，请核对遮罩范围和关联时段，保留必要的遮罩关系。',
        type: 'error',
        rule: 'warn_matte_not_suggested',
        name: '发射条.png',
        element: {
          asset: 7,
          layer: 2,
        },
      },
    ]);
  });

  it('同一图片图层的混合模式与滤镜报告保持顺序', () => {
    const effectsJSON = require('./case_data/layerEffects.json');
    const reports = linter(effectsJSON).reports;

    // 3、4 在淡出后仍保持图层，5–9 同时存在首尾零缩放。
    assert.deepStrictEqual(reports.slice(4).map(r => [ r.rule, r.element ]), [
      ...[ 3, 4, 5, 6, 7, 8, 9 ].map(layer => [ 'trim_layer', { asset: -1, layer }]),
      [ 'export_attributes', { asset: -1 }],
    ]);
    assert(reports[4].message.includes('不透明度') && reports[6].message.includes('双轴缩放'));
    assert.deepStrictEqual(reports.slice(0, 4), [
      {
        message: '28 个图形、230 个顶点。建议合并同样式图形或精简路径。',
        type: 'info',
        rule: 'info_layertype_shape',
        name: 'girlcryfont',
        element: {
          asset: -1,
          layer: 4,
        },
      },
      {
        message: '17 个图形、215 个顶点。建议合并同样式图形或精简路径。',
        type: 'info',
        rule: 'info_layertype_shape',
        name: 'okay',
        element: {
          asset: -1,
          layer: 10,
        },
      },
      {
        message: '请在目标 Android 版本核对图层混合模式的合成效果（变暗）。',
        incompatible: [
          'Android',
        ],
        type: 'incompatible',
        rule: 'incompatible_bm',
        name: 'shadow',
        element: {
          asset: -1,
          layer: 11,
        },
      },
      {
        message: '图层包含效果滤镜，请逐项核对目标 iOS 和 Android 播放器的效果支持。',
        incompatible: [
          'Android',
          'iOS',
        ],
        type: 'incompatible',
        rule: 'incompatible_layer_effects',
        name: 'shadow',
        element: {
          asset: -1,
          layer: 11,
        },
      },
    ]);
  });
});

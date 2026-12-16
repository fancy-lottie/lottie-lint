const assert = require('assert');

import linter from '../src';

describe('version linter', function() {
  it('未导出兼容版本', () => {
    const lottieData = require('./case_data/wftnew.json');
    const reports = linter(lottieData).reports;
    assert.deepStrictEqual(reports, [
      {
        message: '5.5.0–5.6.8 导出文件的关键帧未写入结束值 e，请核对旧版播放器能否从下一帧读取结束值。',
        rule: 'warn_old_json_format',
        element: { asset: -1 },
        type: 'incompatible',
        name: '风险',
        incompatible: [ 'iOS', 'Web', 'Android' ],
      },
    ]);
  });
  it('5.6.10 跳过旧格式检查，保留子合成的时间伸缩提示', () => {
    const lottieData = require('./case_data/wftnew5.6.10.json');
    const reports = linter(lottieData).reports;
    assert.deepStrictEqual(reports, [{
      element: {
        asset: 3,
        layer: 0,
      },
      incompatible: [
        'iOS',
        'Android',
        'Web',
      ],
      message: '时间伸缩的拉伸因子不为100%，客户端可能展示异常',
      name: '惠.png 2',
      rule: 'incompatible_sr_not_100',
      type: 'incompatible',
    }]);
  });
  it('纯静态渐变不提示关键帧格式，渐变描边和填充仍独立报告', () => {
    const lottieData = require('./case_data/gradient.json');
    const reports = linter(lottieData).reports;
    assert.deepStrictEqual(reports, [
      {
        message: '渐变仅含白色和黑色两个色标，请确认是否符合设计。',
        type: 'warn',
        rule: 'warn_gradient_warn',
        name: '渐变填充 1',
        element: {
          asset: -1,
          layer: 0,
          shape: 0,
          groupIt: 1,
        },
      },
      {
        message: '渐变仅含白色和黑色两个色标，请确认是否符合设计。',
        type: 'warn',
        rule: 'warn_gradient_warn',
        name: '渐变描边 1',
        element: {
          asset: -1,
          layer: 0,
          shape: 0,
          groupIt: 2,
        },
      },
      {
        message: '图层使用渐变描边，请核对目标 iOS 播放器和渲染引擎的描边效果。',
        type: 'incompatible',
        incompatible: [
          'iOS',
        ],
        rule: 'incompatible_gradient_strokes',
        name: '渐变描边 1',
        element: {
          asset: -1,
          layer: 0,
          shape: 0,
          groupIt: 2,
        },
      },
    ]);
  });
  it('兼容版本仅报告嵌套图片缺少缩放属性', () => {
    const lottieData = require('./case_data/compatibility.json');
    const reports = linter(lottieData).reports;
    assert.deepStrictEqual(reports, [
      {
        element: {
          asset: 4,
          layer: 1,
        },
        incompatible: [ 'iOS' ],
        message: '图片图层缺少缩放属性 ks.s，请核对目标 iOS 播放器能否使用默认缩放。',
        name: 'LINE Copy备份 2.png',
        rule: 'incompatible_keyframes_size_undefined',
        type: 'incompatible',
      },
    ]);
  });
});

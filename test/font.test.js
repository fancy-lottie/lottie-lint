
const assert = require('assert');

import linter from '../src';
import { imageFile } from './helpers/lottie';

describe('fonts linter', function() {
  it('不含 fonts 的图片动画无字体提示', () => {
    assert.deepStrictEqual(linter(imageFile()).reports, []);
  });

  it('空字体列表无字体提示', () => {
    const input = imageFile();
    input.fonts = { list: [] };
    assert.deepStrictEqual(linter(input).reports, []);
  });

  it('包含字体', () => {
    const lottieData = require('./case_data/image-text.json');
    const reports = linter(lottieData).reports;
    assert.deepStrictEqual(reports, [
      {
        message: '文件含字体列表，请核对 Android 端的字体资源、字形和缺字回退。',
        rule: 'warn_fonts_json',
        element: { asset: -1 },
        type: 'warn',
        name: '风险',
        incompatible: [ 'Android' ],
      },
    ]);
  });
});

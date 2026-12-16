import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import linter from '../src';
import utils from '../src/utils';
import sources from './real/sources.json';

function load(name) {
  return zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'real', name + '.gz')));
}

function hits(name, rule) {
  const result = linter(JSON.parse(load(name + '.json')));
  return result.reports.filter(r => r.rule === rule).map(r => r.element);
}

// 对所有原始文件检查接口和定位不变量，不把当前输出批量写成期望值。
for (const platform of Object.keys(sources)) {
  describe('真实文件回归 ' + platform, () => {
    for (const sample of sources[platform].files) {
      const name = platform + '/' + path.posix.basename(sample.path);
      it(name, () => {
        const bytes = load(name);
        assert.strictEqual(crypto.createHash('sha256').update(bytes).digest('hex'), sample.sha256);
        const file = JSON.parse(bytes);
        const original = JSON.stringify(file);
        const result = linter(file);
        assert.strictEqual(JSON.stringify(file), original);
        assert.deepStrictEqual(Object.keys(result).sort(), [ 'json', 'reports' ]);
        const { json, reports } = result;
        assert(Array.isArray(reports));
        const english = linter(file, 'en').reports;
        assert.strictEqual(english.length, reports.length);
        english.forEach((translated, i) => {
          const { message } = translated;
          const original = reports[i];
          assert(typeof message === 'string' && message && message !== original.message, original.rule);
          assert.deepStrictEqual({ ...translated, message: original.message, name: original.name }, original);
        });
        for (const report of reports) {
          const { element, rule } = report;
          const node = utils.getNode(json, element);
          assert(node, rule);
          if (element.layer === undefined) continue;
          if (element.mask !== undefined) {
            assert.strictEqual(rule, 'incompatible_mask_mode');
            assert([ 'i', 'l', 'd', 'f' ].includes(node.mode));
            const parent = utils.getNode(json, { asset: element.asset, layer: element.layer });
            assert(parent.reports.includes(report));
          } else {
            assert(node.reports.includes(report), rule);
          }
        }
      });
    }
  });
}

describe('按上游实际时间轴及引用关系核对检测结果', () => {
  it('Android 时间偏移使两个子合成均只播放局部 [739, 889) 附近的区间', () => {
    // 两组引用分别每 75 和 150 帧重复一次，只有 3 个和 2 个实例与该区间相交。
    const windows = hits('android/TimeRemapAndStartOffset', 'error_invalid_layer');
    const expected = [];
    for (let i = 0; i < 24; i++) {
      if (i < 9 || i > 11) expected.push({ asset: 0, layer: i });
    }
    for (let i = 0; i < 12; i++) {
      if (i < 4 || i > 5) expected.push({ asset: 2, layer: i });
    }
    assert.deepStrictEqual(windows, expected);
  });

  it('iOS issue 1744 根区间 [0,43) 映射为 [425,468)，第 468 帧入场的图层不可见', () => {
    assert.deepStrictEqual(hits('ios/issue_1744', 'error_invalid_layer'), [{ asset: 0, layer: 1 }]);
  });

  it('iOS issue 1725 的 1/3 时间伸缩和 Web ripple 的共享合成都不误报', () => {
    assert.deepStrictEqual(hits('ios/issue_1725', 'error_invalid_layer'), []);
    assert.deepStrictEqual(hits('web/ripple', 'error_invalid_layer'), []);
  });

  it('混合时间重映射和普通引用时，不推断被引用的子层无效', () => {
    assert.deepStrictEqual(hits('ios/timeremap', 'incompatible_time_remap'), [
      { asset: -1, layer: 0 }, { asset: -1, layer: 1 },
    ]);
    assert.deepStrictEqual(hits('ios/timeremap', 'error_invalid_layer'), []);
    assert.deepStrictEqual(hits('web/starfish', 'incompatible_time_remap'), [{ asset: -1, layer: 2 }]);
  });

  it('iOS issue 2150 的差值蒙版只附加到对应的蒙版提示', () => {
    assert.deepStrictEqual(hits('ios/issue_2150', 'incompatible_mask_mode'), [
      { asset: 0, layer: 1, mask: 0 }, { asset: 0, layer: 3, mask: 0 },
    ]);
    // 根合成还有一个普通相加蒙版，只有图层级提示。
    assert.deepStrictEqual(hits('ios/issue_2150', 'info_mask_mode'), [
      { asset: -1, layer: 0 }, { asset: 0, layer: 1 }, { asset: 0, layer: 3 },
    ]);
  });

  it('缺失的父图层、失效的资源引用和未引用资源分别定位', () => {
    assert.deepStrictEqual(hits('android/OpacityStops', 'error_invalid_parent'), [{ asset: -1, layer: 0 }]);
    assert.deepStrictEqual(hits('ios/issue_1169_four_shadows', 'error_invalid_ref_id'),
      [ 2, 3, 4, 5 ].map(asset => ({ asset, layer: 1 })));
    assert.deepStrictEqual(hits('ios/pr_1964', 'unused_asset'), [{ asset: 1 }]);
  });
});

describe('按真实图片的像素和引用关系核对优化建议', () => {
  it('Android Heart 的 400×400 原图按非透明边界可裁至 358×328', () => {
    const file = JSON.parse(load('android/Heart.json'));
    const crop = linter(file).reports.find(r => r.rule === 'info_image_has_blank');
    assert.deepStrictEqual(crop.element, { asset: 0 });
    assert(crop.message.includes('358×328') && crop.message.includes('42576'));
  });

  it('iOS issue 1800 的首图有蒙版，其他四张可独立提示裁边', () => {
    assert.deepStrictEqual(hits('ios/issue_1800', 'warn_image_has_blank_width_mask'), [{ asset: 0 }]);
    assert.deepStrictEqual(hits('ios/issue_1800', 'info_image_has_blank'),
      [ 1, 2, 3, 4 ].map(asset => ({ asset })));
  });

  it('iOS issue 1855 的两份 WebP 内容相同，按内嵌数据识别，无需解码', () => {
    const { assets } = JSON.parse(load('ios/issue_1855.json'));
    assert.strictEqual(assets[5].p, assets[8].p);
    assert.deepStrictEqual(hits('ios/issue_1855', 'duplicate_image'), [{ asset: 8 }]);
  });

  it('iOS blend_mode_test 共用图片按最大比例 10% 提示，Web 外部图只估算预算', () => {
    const file = JSON.parse(load('ios/blend_mode_test.json'));
    const resize = linter(file).reports.find(r => r.rule === 'info_image_oversize');
    assert.deepStrictEqual(resize.element, { asset: 6 });
    assert(resize.message.includes('10%') && !resize.message.includes('imageResize'));
    const web = JSON.parse(load('web/data.json'));
    const memory = linter(web).reports.find(r => r.rule === 'total_image_memory');
    assert(memory.message.includes('10.06 MiB') && memory.message.includes('0 字节'));
  });
});

it('iOS issue 1932 优先提示三张未引用图片，避免再建议给它们裁边', () => {
  assert.deepStrictEqual(hits('ios/issue_1932', 'unused_asset'), [ 2, 3, 4 ].map(asset => ({ asset })));
  assert.deepStrictEqual(hits('ios/issue_1932', 'warn_image_has_blank_width_mask'), [{ asset: 0 }]);
  assert.deepStrictEqual(hits('ios/issue_1932', 'info_image_has_blank'), [{ asset: 1 }]);
});

describe('按上游变换关键帧核对图层生命周期', () => {
  it('Android GradientWithVaryingOpacityStops 从第 11 帧才开始淡入，跨过出点的过渡要保留', () => {
    const file = JSON.parse(load('android/GradientWithVaryingOpacityStops.json'));
    const hits = linter(file).reports.filter(r => r.rule === 'trim_layer');
    assert.deepStrictEqual(hits.map(r => r.element), [{ asset: -1, layer: 0 }]);
    assert(hits[0].message.includes('[0, 11)') && hits[0].message.includes('11 帧'));
  });

  it('Android NullEndShape 的两层在有效区间内完全透明，Scale0 仅有瞬时或单轴零缩放', () => {
    assert.deepStrictEqual(hits('android/NullEndShape', 'invisible_layer'), [
      { asset: 0, layer: 7 }, { asset: 0, layer: 9 },
    ]);
    assert.deepStrictEqual(hits('android/Scale0', 'trim_layer'), []);
    assert.deepStrictEqual(hits('android/Scale0', 'invisible_layer'), []);
  });

  it('Android SplitDimensions 第 24、73 帧位于两个恒值段内部', () => {
    const file = JSON.parse(load('android/SplitDimensions.json'));
    const result = linter(file).json.layers[2].reports.find(r => r.rule === 'redundant_keyframes');
    assert(result.message.includes('ks.s 恒值段有 2 个中间帧'));
  });

  it('Android OpacityStops 保留 -104 和 214 两个插值端点，淡出后仍有第二次显示', () => {
    const file = JSON.parse(load('android/OpacityStops.json'));
    const result = linter(file).json.layers[0].reports;
    assert(result.some(r => r.rule === 'redundant_keyframes' && r.message.includes('区间外 2 个')));
    assert(!result.some(r => r.rule === 'trim_layer'));
  });
});

describe('按真实图形及合成引用校准复杂度', () => {
  it('Android 基本形状与两次二重复制不提示，提升至 20 个图形后才提示重复器', () => {
    assert.deepStrictEqual(hits('android/Shapes', 'info_layertype_shape'), []);
    const file = JSON.parse(load('android/Repeater.json'));
    assert.deepStrictEqual(hits('android/Repeater', 'info_layertype_shape'), []);
    const repeaters = file.layers[0].shapes.filter(item => item.ty === 'rp');
    assert.deepStrictEqual(repeaters.map(r => r.c.k), [ 2, 2 ]);
    repeaters[1].c.k = 10;
    const r = linter(file).reports.find(r => r.rule === 'info_layertype_shape');
    assert(r.message.includes('20 个图形'));
  });

  it('Android 跨组裁剪路径合并报告，iOS issue 1636 按路径而非样式统计顶点', () => {
    const trim = JSON.parse(load('android/TrimPathsInsideAndOutsideGroup.json'));
    const result = linter(trim).reports.filter(r => r.rule === 'info_layertype_shape');
    assert.strictEqual(result.length, 1);
    assert(result[0].message.includes('5 个裁剪路径'));
    const file = JSON.parse(load('ios/issue_1636.json'));
    const icon = linter(file).json.assets[0].layers[1].reports.find(r => r.rule === 'info_layertype_shape');
    assert(icon.message.includes('50 个图形') && icon.message.includes('1732 个顶点'));
  });

  it('Web bodymovin 中两条形变路径合计 43 个关键帧，按路径合并建议', () => {
    const file = JSON.parse(load('web/bodymovin.json'));
    const layer = linter(file).json.assets[1].layers[0];
    const morph = layer.reports.filter(r => r.rule === 'info_layertype_shape');
    assert.strictEqual(morph.length, 1);
    assert(morph[0].message.includes('2 条形变路径共 43 个关键帧'));
  });

  it('iOS issue 1717 中 65 个定义展开 498 个实例，峰值只有 35 个', () => {
    const file = JSON.parse(load('ios/issue_1717.json'));
    const { reports } = linter(file);
    const summary = reports.find(r => r.rule === 'composition_complexity');
    assert(summary.message.includes('65 个图层定义') && summary.message.includes('展开 498 个图层实例'));
    assert(summary.message.includes('同时有效 35 个') && summary.message.includes('第 497 帧'));
    assert(reports.some(r => r.rule === 'info_layertype_shape' && r.message.includes('12 个色标')));
  });
});

describe('实际图片的画布裁剪与时间重叠', () => {
  it('Android Heart 原始文件只有一个图片层，复制后按三个 400×400 实例的交叠区间提示', () => {
    const file = JSON.parse(load('android/Heart.json'));
    assert.deepStrictEqual(hits('android/Heart', 'image_coverage'), []);
    const heart = file.layers[0];
    file.layers.push({ ...heart, ind: 3, ip: 20.5 }, { ...heart, ind: 4, op: 35 });
    const { reports } = linter(file);
    const images = reports.filter(r => r.rule === 'image_coverage');
    assert.strictEqual(images.length, 1);
    assert(images[0].message.includes('[20.5, 35)') && images[0].message.includes('3.00 倍'));
    assert.strictEqual(reports.filter(r => r.rule === 'info_image_has_blank').length, 1);
  });
});

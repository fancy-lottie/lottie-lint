import assert from 'assert';
import linter from '../src';
import { animation, gradientFile, imageFile, layer, mask, precomp, prop } from './helpers/lottie';

describe('图层时间区间', () => {
  for (const [ ip, op, reason ] of [
    [ 0, 9.5, '出场' ], [ 0, 10.5 ], [ 74.5, 85 ], [ 75, 85, '进场' ], [ 80, 90, '进场' ],
  ]) {
    it('主合成从第 10 帧开始，检查图层 [' + ip + ', ' + op + ')', () => {
      const input = imageFile();
      input.ip = 10;
      Object.assign(input.layers[0], { ip, op });
      const { reports, json } = linter(input);
      assert.deepStrictEqual(reports, reason ? [{
        rule: 'error_invalid_layer', type: 'error', name: 'photo.png', element: { asset: -1, layer: 0 },
        message: reason === '进场' ? '无效图层，进场时间大于动画结束时间，建议删除图层' :
          '无效图层，出场的时间小于动画开始时间，建议删除图层',
      }] : []);
      assert.deepStrictEqual(json.layers[0].reports, reports);
    });
  }

  it('嵌套预合成的局部结束帧由开始时间和伸缩共同决定', () => {
    const outer = precomp('outer');
    const inner = precomp('inner', { ip: 10, st: 10, sr: 2, op: 60 });
    const children = [ layer({ ip: 24.5, op: 30 }), layer({ ind: 9, ip: 25, op: 30 }) ];
    const input = animation([ outer ], [{ id: 'outer', layers: [ inner ] }, { id: 'inner', layers: children }]);
    const { json, reports } = linter(input);
    assert.strictEqual(json.assets[1].op, 25);
    assert.strictEqual(input.assets[1].op, undefined);
    assert.deepStrictEqual(reports.map(r => [ r.rule, r.element ]), [
      [ 'incompatible_sr_not_100', { asset: 0, layer: 0 }],
      [ 'error_invalid_layer', { asset: 1, layer: 1 }],
    ]);
    assert.deepStrictEqual(json.assets[1].layers[0].reports, []);
    assert.deepStrictEqual(json.assets[1].layers[1].reports, [ reports[1] ]);
  });

  it('时间重映射仅在预合成引用设置 tm 后命中', () => {
    const input = animation([ precomp('clip') ], [{ id: 'clip', layers: [ layer() ] }]);
    assert.deepStrictEqual(linter(input).reports, []);
    input.layers[0].tm = prop(0.5);
    assert.deepStrictEqual(linter(input).reports, [{
      rule: 'incompatible_time_remap', type: 'incompatible', incompatible: [ 'iOS' ],
      name: 'clip', element: { asset: -1, layer: 0 },
      message: '预合成使用时间重映射，请核对目标 iOS 播放器及渲染引擎中的关键帧时序。',
    }]);
  });
});

describe('图层属性', () => {
  it('纯色图层保留独立的警告级别和节点标注', () => {
    const solid = layer({ ty: 1, sw: 200, sh: 200, sc: '#112233', nm: '背景' });
    const { reports, json } = linter(animation([ layer({ ind: 1 }), solid ]));
    assert.deepStrictEqual(reports, [{
      type: 'warn', rule: 'warn_layertype_solid', name: '背景', element: { asset: -1, layer: 1 },
      message: '图层使用纯色填充，请核对尺寸和可见时段，避免多余的背景叠加。',
    }]);
    assert.deepStrictEqual(json.layers[1].reports, reports);
  });

  it('只有图片省略缩放属性时才提示', () => {
    const input = imageFile();
    input.layers.push(layer({ ind: 8 }));
    delete input.layers[1].ks.s;
    assert.deepStrictEqual(linter(input).reports, []);
    delete input.layers[0].ks.s;
    assert.deepStrictEqual(linter(input).reports.map(r => [ r.rule, r.element.layer ]),
      [[ 'incompatible_keyframes_size_undefined', 0 ]]);
  });

  for (const axis of [ 'rx', 'ry', 'rz', 'or' ]) {
    it('三维变换 ' + axis + ' 单独触发兼容性提示', () => {
      const input = imageFile();
      input.ddd = input.layers[0].ddd = 1;
      const ks = input.layers[0].ks;
      delete ks.r;
      ks[axis] = prop(axis === 'or' ? [ 0, 30, 0 ] : 30);
      assert.deepStrictEqual(linter(input).reports, [{
        rule: 'incompatible_3d_attr', type: 'incompatible', incompatible: [ 'iOS', 'Android' ],
        name: 'photo.png', element: { asset: -1, layer: 0 },
        message: '图层包含三维变换，请在目标 iOS 和 Android 版本核对旋转方向与投影。',
      }]);
    });
  }

  it('沿路径自动定向与普通位置动画分开判断', () => {
    const input = imageFile();
    input.layers[0].ks.p = { a: 1, k: [
      { t: 0, s: [ 50, 50, 0 ], i: { x: 0.67, y: 1 }, o: { x: 0.33, y: 0 },
        to: [ 30, 0, 0 ], ti: [ 0, -30, 0 ] },
      { t: 50, s: [ 150, 150, 0 ] },
    ] };
    assert.deepStrictEqual(linter(input).reports, []);
    input.layers[0].ao = 1;
    assert.deepStrictEqual(linter(input).reports, [{
      rule: 'incompatible_auto_orient', type: 'incompatible', incompatible: [ 'Web', 'Android' ],
      name: 'photo.png', element: { asset: -1, layer: 0 },
      message: '图层启用了自动定向，请在 Web 和 Android 端核对沿运动路径的朝向。',
    }]);
  });

  it('相同的图片图层关闭混合模式与滤镜后，不再命中对应规则', () => {
    const input = JSON.parse(JSON.stringify(require('./case_data/layerEffects.json')));
    const shadow = input.layers.find(l => l.nm === 'shadow' && l.ef);
    const rules = () => linter(input).reports.filter(r => r.name === 'shadow').map(r => r.rule);
    assert.deepStrictEqual(rules(), [ 'incompatible_bm', 'incompatible_layer_effects' ]);
    shadow.bm = 0;
    assert.deepStrictEqual(rules(), [ 'incompatible_layer_effects' ]);
    delete shadow.ef;
    // 关闭滤镜后可检查变换，10、23、39.001 三帧的透明度都是 0。
    assert.deepStrictEqual(rules(), [ 'redundant_keyframes' ]);
    shadow.ks.o.k.splice(2, 1);
    assert.deepStrictEqual(rules(), []);
  });
});

describe('蒙版和遮罩', () => {
  for (const [ mode, platforms, label ] of [
    [ 'n' ], [ 'a' ], [ 's' ],
    [ 'i', [ 'Web' ], '相交' ],
    [ 'l', [ 'Web', 'Android', 'iOS' ], '变亮' ],
    [ 'd', [ 'Web', 'Android', 'iOS' ], 'Darken' ],
    [ 'f', [ 'Web', 'iOS' ], '差值' ],
  ]) {
    it('蒙版模式 ' + mode + ' 的等级、平台和索引', () => {
      const input = imageFile();
      Object.assign(input.layers[0], { hasMask: true, masksProperties: [ mask('a'), mask(mode) ] });
      const { json, reports } = linter(input);
      assert.deepStrictEqual(json.layers[0].reports, reports);
      assert.strictEqual(reports.length, platforms ? 2 : 1);
      assert.strictEqual(reports[0].rule, 'info_mask_mode');
      assert.strictEqual(reports[0].type, 'info');
      if (platforms) {
        const report = reports[1];
        assert.strictEqual(report.rule, 'incompatible_mask_mode');
        assert.strictEqual(report.type, 'incompatible');
        assert.strictEqual(report.name, 'photo.png');
        assert(report.message.includes(label));
        assert.deepStrictEqual(report.incompatible, platforms);
        assert.deepStrictEqual(report.element, { asset: -1, layer: 0, mask: 1 });
      }
    });
  }

  it('遮罩源 td 和使用遮罩的 tt 图层分开识别', () => {
    const input = imageFile();
    const source = gradientFile().layers[0];
    source.td = 1;
    input.layers.unshift(source);
    input.layers[1].tt = 2;
    const { reports } = linter(input);
    const mattes = reports.filter(r => r.rule === 'warn_matte_not_suggested');
    assert.strictEqual(mattes.length, 1);
    assert.deepStrictEqual(mattes[0].element, { asset: -1, layer: 1 });
    delete source.td;
    delete input.layers[1].tt;
    assert(!linter(input).reports.some(r => r.rule === 'warn_matte_not_suggested'));
  });
});

describe('形状修饰符', () => {
  it('区分普通矩形圆角和独立的圆角修饰符，半径为零时不提示', () => {
    const rectangle = { ty: 'rc', nm: '矩形', p: prop([ 0, 0 ]), s: prop([ 80, 80 ]), r: prop(8) };
    const corners = { ty: 'rd', nm: '圆角', r: prop(0) };
    const fill = { ty: 'fl', nm: '填充', c: prop([ 1, 0, 0, 1 ]), o: prop(100), r: 1 };
    const input = animation([ layer({ ty: 4, shapes: [ rectangle, corners, fill ] }) ]);
    assert.deepStrictEqual(linter(input).reports, []);
    corners.r = prop(6);
    const { reports, json } = linter(input);
    assert.strictEqual(reports.length, 1);
    assert.deepStrictEqual(reports[0], {
      rule: 'incompatible_rounded_corners', name: '圆角', type: 'incompatible',
      incompatible: [ 'iOS', 'Android' ], element: { asset: -1, layer: 0, shape: 1 },
      message: '图层使用圆角修饰符，请在目标 iOS 和 Android 版本核对路径拐角。',
    });
    assert.deepStrictEqual(json.layers[0].shapes[1].reports, [ reports[0] ]);
  });
});

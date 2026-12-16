export default {
  bodymovin_version: '导出版本早于 4.4.0，建议用较新的导出插件重新导出并核对效果。',
  warn_old_json_format: '5.5.0–5.6.8 导出文件的关键帧未写入结束值 e，请核对旧版播放器能否从下一帧读取结束值。',
  error_attr_ind_isUndefined: '图层缺少 ind，请补齐合成内唯一的编号，并核对父子引用及旧版 iOS 播放器的解析结果。',
  warn_fonts_json: '文件含字体列表，请核对 Android 端的字体资源、字形和缺字回退。',
  incompatible_keyframes_size_undefined: '图片图层缺少缩放属性 ks.s，请核对目标 iOS 播放器能否使用默认缩放。',
  incompatible_sr_not_100: '时间伸缩的拉伸因子不为100%，客户端可能展示异常',
  incompatible_time_remap: '预合成使用时间重映射，请核对目标 iOS 播放器及渲染引擎中的关键帧时序。',
  incompatible_3d_attr: '图层包含三维变换，请在目标 iOS 和 Android 版本核对旋转方向与投影。',
  incompatible_auto_orient: '图层启用了自动定向，请在 Web 和 Android 端核对沿运动路径的朝向。',
  incompatible_layer_effects: '图层包含效果滤镜，请逐项核对目标 iOS 和 Android 播放器的效果支持。',
  incompatible_gradient_strokes: '图层使用渐变描边，请核对目标 iOS 播放器和渲染引擎的描边效果。',
  incompatible_rounded_corners: '图层使用圆角修饰符，请在目标 iOS 和 Android 版本核对路径拐角。',
  warn_gradient_warn: '渐变仅含白色和黑色两个色标，请确认是否符合设计。',
  warn_layertype_solid: '图层使用纯色填充，请核对尺寸和可见时段，避免多余的背景叠加。',
  warn_matte_not_suggested: '图层使用遮罩，请核对遮罩范围和关联时段，保留必要的遮罩关系。',
  info_mask_mode: '图层包含蒙版，请检查能否精简轮廓或合并重复蒙版。',
  risk: '风险',
  layer: n => `图层 ${n}`,
  location: path => `（${path}）`,
  blendModes: [ '正常', '相乘', '屏幕', '覆盖', '变暗', '变亮', '颜色减淡', '颜色加深', '强光', '柔光', '差值', '经典差值', '色相', '饱和度', '颜色', '光度' ],
  incompatible_bm: mode => `请在目标 Android 版本核对图层混合模式的合成效果（${mode}）。`,
  mask(mode) {
    const labels = { i: '相交', l: '变亮', d: '变暗（Darken）', f: '差值' };
    return `蒙版采用${labels[mode]}模式，请核对目标播放器及渲染引擎中的合成结果。`;
  },
  invalidLayer: {
    late: '无效图层，进场时间大于动画结束时间，建议删除图层',
    early: '无效图层，出场的时间小于动画开始时间，建议删除图层',
    gap: '图层与此合成的所有有效播放区间均无交集，请检查图层时间范围。',
    empty: '图层结束时间不晚于开始时间，请检查图层时间范围。',
  },

  error_duplicate_asset_id: id => `资源 id「${id}」重复，请为不同资源设置唯一标识并核对引用。`,
  error_duplicate_layer_ind: ind => `当前合成内图层 ind「${ind}」重复，请检查父子关联。`,
  error_invalid_ref_id(refId, precomp) {
    const message = refId === undefined ? '缺少 refId' : `refId「${refId}」找不到匹配的${precomp ? '预合成' : '图片'}`;
    return `图层${message}，请核对资源引用。`;
  },
  error_invalid_parent: parent => `当前合成中找不到 ind 为 ${parent} 的父层，请核对 parent。`,
  error_parent_cycle: '父子图层形成循环，请检查 parent 引用。',
  error_precomp_cycle: id => `预合成「${id}」形成循环引用，请检查 refId。`,
  unused_asset: id => `资源「${id}」未被引用，请确认是否需要保留。`,
  unreachable_asset: id => `资源「${id}」仅在主合成无法访问的位置被引用，请确认是否需要保留。`,

  images: '图片资源',
  imageName: name => '图片资源-' + name,
  coverage: '图片覆盖范围',
  large_image_oom: size => `资产中存在占用内存大的图片，其尺寸超过${size}x${size}`,
  transparent_image: '图片所有像素完全透明，请核对父子关联、遮罩及占位用途后清理。',
  solid_color_image: opacity => `图片为单一颜色，不透明度为 ${opacity}%，可评估用同尺寸矩形替代。`,
  crop: (width, height, saved, percent) => `透明边缘可裁至 ${width}×${height}，减少 ${saved} 像素（${percent}%）。`,
  masked: '图片关联蒙版，请手动核对蒙版坐标。',
  cropAuto: '可评估 lottie-compress 的 imageBlank。',
  cropManual: '请手动核对锚点和关联图层。',
  sparse_image: (visible, percent) => `仅 ${visible} 个像素可见（${percent}%），裁边收益有限，建议检查素材布局。`,
  duplicate_image(id, bytes, sameSize) {
    const note = sameSize ? '可核对引用后复用同一资源。' : '声明尺寸不同，请先核对布局。';
    return `内嵌内容与资源「${id}」相同，重复数据约 ${bytes} 字节。` + note;
  },
  info_image_oversize(ratio, width, height, resizable) {
    const suggestion = resizable ? '可评估 lottie-compress 的 imageResize。' : '请手动核对导出尺寸和清晰度。';
    return `按合成尺寸估算，最大使用比例不超过 ${ratio}%，可评估 ${width}×${height}。` + suggestion;
  },
  total_image_memory: (count, mib, bytes) =>
    `${count} 个图片资源按 RGBA8 全部解码估算约 ${mib} MiB，内嵌图片数据 ${bytes} 字节。建议优先检查大图和重复素材。`,
  image_coverage: (start, end, peak) =>
    `主合成 [${start}, ${end}) 帧内，可估算的图片在画布内累计面积约为画布的 ${peak} 倍（重叠重复计入）。请检查大图叠加和可缩短的图层区间。`,

  visibility({ ranges, duration, hidden, opacity, scale, partial, precomp }) {
    const count = duration ? `，对应主合成约 ${duration} 帧` : '';
    const reasons = [];
    if (opacity) reasons.push('不透明度');
    if (scale) reasons.push('双轴缩放');
    const reason = hidden ? '图层已隐藏' : reasons.join('或') + '为零';
    const suggestion = partial ? '可评估缩短图层首尾，保留过渡和中间时段。' : '有效区间内始终不可见，请核对图层用途。';
    return `局部区间 ${ranges.join('、')} 的有效时段内${reason}${count}。` + suggestion + (precomp ? '请同时核对预合成中的音频。' : '');
  },
  constant: path => path + ' 全程恒值，可改为静态属性',
  outside: (path, n) => `${path} 区间外 ${n} 个关键帧`,
  repeated: (path, n) => `${path} 恒值段有 ${n} 个中间帧`,
  redundant_keyframes: parts => parts.join('，') + '。请保留边界插值并核对动画效果。',
  dense_keyframes: paths => paths.join('、') + ' 存在连续 30 段以上间隔不超过 1 帧的采样，建议核对曲线后评估降采样。',
  exportData: '导出数据',
  precision: n => n + ' 个数值超过三位小数',
  markers: n => n + ' 个导出标记（n / mn）',
  export_attributes: parts => parts.join('，') + '。可参考 lottie-compress 的 getMiniAttr，核对精度和标记依赖后再压缩。',

  advice: (facts, actions) => facts.join('，') + '。建议' + actions.join('、') + '。',
  shapes: (n, vertices) => n + ' 个图形' + (vertices ? '、' + vertices + ' 个顶点' : ''),
  simplifyPath: '精简路径顶点',
  mergeShapes: '合并同样式图形或精简路径',
  morphs: (n, samples) => `${n} 条形变路径共 ${samples} 个关键帧`,
  checkSamples: '检查形变采样密度',
  mergeMorphs: '检查能否合并同步形变的路径',
  repeater: (n, capped, vertices) => '按重复器采样值展开' + (capped ? '达到估算上限 ' : '约 ') + n + (vertices ? ' 个顶点' : ' 个图形'),
  reduceCopies: '减少重复次数',
  stops: n => `渐变共 ${n} 个色标`,
  mergeStops: '合并相近色标',
  trims: n => n + ' 个裁剪路径',
  shareTrims: '检查能否共用裁剪',
  groups: n => `编组嵌套 ${n} 层`,
  mergeGroups: '合并无独立变换的编组',
  masks: (n, vertices) => `${n} 个蒙版共 ${vertices} 个顶点`,
  simplifyMasks: '精简蒙版轮廓',
  preserveMattes: '保留遮罩关系',

  composition: '合成结构',
  definitions: n => n + ' 个图层定义',
  expanded: (n, capped) => (capped ? '展开数量达到估算上限 ' + n : `从主合成展开 ${n} 个图层实例`),
  depth: n => `预合成嵌套 ${n} 层`,
  mergeComps: '合并没有独立动画的中间合成',
  shared: (id, asset, n, capped) => `预合成「${id}」（assets[${asset}]）` + (capped ? '实例数达到上限 ' : '展开实例数为 ') + n,
  reviewCopies: '检查重复实例的必要性',
  peak: (n, frame) => `按时间区间最多同时有效 ${n} 个` + (n ? `（首次在主合成第 ${frame} 帧）` : ''),
  reviewOverlap: '检查集中入场或长时间重叠的图层',
  simplifyLayers: '检查能否精简图层结构',
};

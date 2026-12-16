
const isImage = asset => {
  if (!asset) throw new Error('invel asset');

  if (asset.h && asset.w && asset.p && asset.u) return true;

  return false;
};

const isPrecomp = asset => {
  if (!asset) throw new Error('invalid asset');

  // 判断是否是元件
  if (Array.isArray(asset.layers) && asset.layers.length) return true;

  return false;
};

const hasMatte = layer => {
  if (layer && layer.tt) return true;
  return false;
};

const layerMapping = {
  LayerType: {
    Precomp: 0, // 合成
    Solid: 1, // 纯色 (默认包含蒙版)
    Image: 2, // 图片
    Null: 3, // 空
    Shape: 4, // 形状
    Text: 5, // 文本
    Unknown: 6, // 空
  },

  MatteType: {
    None: 0, // 空
    Add: 1, // 叠加
    Invert: 2,
    Unknown: 3,
  },

  maskMode: {
    None: 'n',
    Additive: 'a',
    Subtract: 's',
    Intersect: 'i',
    Lighten: 'l',
    Darken: 'd',
    Difference: 'f',
  },

  blendModeType: {
    normal: 0,
    multiply: 1,
    screen: 2,
    overlay: 3,
    darken: 4,
    lighten: 5,
    colorDodge: 6,
    colorBurn: 7,
    hardLight: 8,
    softLight: 9,
    difference: 10,
    exclusion: 11,
    hue: 12,
    saturation: 13,
    color: 14,
    luminosity: 15,
  },
};

// 完整分组路径不进入公开的 element。序列化后的深层路径保留在提示文本中。
const shapePaths = new WeakMap();
const trackShape = (element, parent, isGroup) => {
  const path = isGroup ? (shapePaths.get(parent) || []).concat(element.groupIt) : [];
  shapePaths.set(element, path);
  return path;
};

const getNode = (json, element) => {
  const { asset = -1, layer, shape, groupIt, mask } = element;
  let node = asset === -1 ? json : json.assets[asset];
  if (layer !== undefined && layer !== -1) node = node.layers[layer];
  if (shape !== undefined && shape !== -1) node = node.shapes[shape];
  if (groupIt !== undefined && groupIt !== -1) {
    for (const index of shapePaths.get(element) || [ groupIt ]) node = node.it[index];
  }
  if (mask !== undefined && mask !== -1) node = node.masksProperties[mask];
  return node;
};

// 静态图层总数统计 (静态图层是指名义上的layers总数，性能相关的运行状态另外计算)
const layersCount = lottieFile => {
  let count = 0;
  lottieFile.layers.forEach(() => {
    count += 1;
  });
  lottieFile.assets.forEach(asset => {
    if (asset.layers) {
      asset.layers.forEach(() => {
        count += 1;
      });
    }
  });
  return count;
};

// TODO: 统计绘制面积
const areaStatistics = lottieFile => {
  lottieFile.layers.forEach(item => {
    return item;
  });
};

// 独立调用工具函数时仍支持未建立索引的文件。主检测流程直接复用引用索引。
function references(json, id, uses) {
  if (uses) return uses.get(id) || [];
  const result = [];
  function collect(item, asset) {
    for (const layer of item.layers || []) {
      if (layer.refId === id) result.push({ asset, layer });
    }
  }
  collect(json, -1);
  (json.assets || []).forEach(collect);
  return result;
}

// 仅用于兼容 1.2.0 的返回副本。有效播放区间在 timeline 中独立计算。
const getAssetItemOp = (json, id, uses) => {
  let rootEnd = 0;
  let nestedEnd = 0;
  for (const { asset, layer } of references(json, id, uses)) {
    const { op, st = 0, sr = 1 } = layer;
    const end = (op - st) / sr;
    if (!Number.isFinite(end)) continue;
    if (asset === -1) rootEnd = end;
    else nestedEnd = end;
  }
  return rootEnd || nestedEnd;
};

const getAssetItemName = (json, id, uses) => {
  const refs = references(json, id, uses);
  return refs.length ? refs[refs.length - 1].layer.nm : undefined;
};

export default {
  getAssetItemOp,
  trackShape,
  getNode,
  isImage,
  isPrecomp,
  hasMatte,
  layerMapping,
  layersCount, // 图层统计
  areaStatistics, // 绘制面积统计
  getAssetItemName,
};

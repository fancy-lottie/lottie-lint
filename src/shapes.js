// 图形数包含基本图元和自定义路径。顶点数只统计 JSON 中实际存储的路径点。
const LIMIT = 100000;
const MANY_SHAPES = 20;
const MANY_VERTICES = 150;

function pathData(prop) {
  const k = prop && prop.k;
  if (!Array.isArray(k)) return { vertices: k && Array.isArray(k.v) ? k.v.length : 0, samples: 0 };
  let vertices = 0;
  let samples = 0;
  let first;
  let changed = false;
  // 新版使用下一帧的 s，旧版最后一帧可能只提供时间，对应的形状位于上一个 e。
  for (let i = 0; i < k.length; i++) {
    const key = k[i];
    if (!key || !Number.isFinite(key.t)) continue;
    const value = key.s || (i && k[i - 1] && k[i - 1].e);
    const path = Array.isArray(value) ? value[0] : value;
    if (!path || !Array.isArray(path.v)) continue;
    vertices = Math.max(vertices, path.v.length);
    samples++;
    if (!changed) {
      const geometry = JSON.stringify([ path.v, path.i, path.o, path.c ]);
      if (first === undefined) first = geometry;
      else changed = first !== geometry;
    }
  }
  return { vertices, samples: changed ? samples : 0 };
}

// 重复器仅复制本组前面的内容。动画取关键帧采样最大值，不推断缓动中的真实峰值。
function copies(prop) {
  if (!prop || prop.x || prop.sid !== undefined) return 1;
  let value = prop.k;
  if (Array.isArray(value)) {
    let max = 0;
    for (const key of value) {
      if (!key) continue;
      for (const v of [ key.s, key.e ]) {
        if (Array.isArray(v) && Number.isFinite(v[0])) max = Math.max(max, v[0]);
      }
    }
    value = max;
  }
  return Number.isFinite(value) ? Math.min(LIMIT, Math.max(0, Math.ceil(value))) : 1;
}

function group(items) {
  return { items, index: 0, count: 0, vertices: 0 };
}

function measure(items) {
  const stack = [ group(items) ];
  const stats = { count: 0, vertices: 0, morphs: 0, samples: 0, stops: 0, trims: 0, depth: 0 };
  while (stack.length) {
    const current = stack[stack.length - 1];
    if (current.index === current.items.length) {
      stack.pop();
      const parent = stack[stack.length - 1];
      if (!parent) {
        stats.expanded = current.count;
        stats.points = current.vertices;
      } else {
        parent.count = Math.min(LIMIT, parent.count + current.count);
        parent.vertices = Math.min(LIMIT, parent.vertices + current.vertices);
      }
      continue;
    }
    const item = current.items[current.index++];
    if (!item || item.hd) continue;
    const { ty } = item;
    if (ty === 'gr' && Array.isArray(item.it)) {
      stack.push(group(item.it));
    } else if ([ 'rc', 'el', 'sr', 'sh' ].includes(ty)) {
      const { vertices, samples } = ty === 'sh' ? pathData(item.ks) : { vertices: 0, samples: 0 };
      if (ty === 'sh' && !vertices) continue;
      stats.depth = Math.max(stats.depth, stack.length - 1);
      stats.count++;
      stats.vertices += vertices;
      if (samples) stats.morphs++;
      stats.samples += samples;
      current.count = Math.min(LIMIT, current.count + 1);
      current.vertices = Math.min(LIMIT, current.vertices + vertices);
    } else if (ty === 'rp') {
      const times = copies(item.c);
      current.count = Math.min(LIMIT, current.count * times);
      current.vertices = Math.min(LIMIT, current.vertices * times);
    } else if (ty === 'tm' && !(item.s && item.s.k === 0 && item.e && item.e.k === 100)) {
      stats.trims++;
    } else if ((ty === 'gf' || ty === 'gs') && item.g && Number.isSafeInteger(item.g.p) && item.g.p > 0) {
      stats.stops += item.g.p;
    }
  }
  return stats;
}

export default function shapeAdvice(layer, locale) {
  if (!Array.isArray(layer.shapes) || layer.hd) return;
  const s = measure(layer.shapes);
  if (!s.expanded) return;
  const reasons = [];
  const actions = [];
  if (s.count >= MANY_SHAPES || s.vertices >= MANY_VERTICES) {
    reasons.push(locale.shapes(s.count, s.vertices));
    actions.push(s.count === 1 ? locale.simplifyPath : locale.mergeShapes);
  }
  if (s.morphs >= 4 || s.samples >= 20) {
    reasons.push(locale.morphs(s.morphs, s.samples));
    actions.push(s.samples > s.morphs * 3 ? locale.checkSamples : locale.mergeMorphs);
  }
  if (s.expanded > s.count && s.expanded >= MANY_SHAPES) {
    reasons.push(locale.repeater(s.expanded, s.expanded >= LIMIT, false));
    actions.push(locale.reduceCopies);
  } else if (s.points > s.vertices && s.points >= MANY_VERTICES) {
    reasons.push(locale.repeater(s.points, s.points >= LIMIT, true));
    actions.push(locale.reduceCopies);
  }
  if (s.stops >= 12) {
    reasons.push(locale.stops(s.stops));
    actions.push(locale.mergeStops);
  }
  if (s.trims >= 4) {
    reasons.push(locale.trims(s.trims));
    actions.push(locale.shareTrims);
  }
  if (s.depth >= 5) {
    reasons.push(locale.groups(s.depth));
    actions.push(locale.mergeGroups);
  }
  const masks = Array.isArray(layer.masksProperties) ?
    layer.masksProperties.filter(m => m && !m.hd && m.mode !== 'n') : [];
  const vertices = masks.reduce((sum, m) => sum + pathData(m.pt).vertices, 0);
  if (masks.length >= 4 || vertices >= MANY_VERTICES) {
    reasons.push(locale.masks(masks.length, vertices));
    actions.push(locale.simplifyMasks);
  }
  if (!reasons.length) return;
  if (layer.tt || layer.td) actions.push(locale.preserveMattes);
  return locale.advice(reasons, actions);
}

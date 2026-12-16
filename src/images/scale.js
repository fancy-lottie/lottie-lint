import { invalidReason } from '../timeline';

// 每级取两轴绝对值的上界，相乘后仍是包含旋转和镜像的保守上界。
function axes(values) {
  if (!Array.isArray(values) || !Number.isFinite(values[0]) || !Number.isFinite(values[1])) return NaN;
  return Math.max(Math.abs(values[0]), Math.abs(values[1])) / 100;
}

function bounded(handle) {
  if (!handle) return true;
  const values = Array.isArray(handle.y) ? handle.y : [ handle.y ];
  return values.length > 0 && values.every(y => Number.isFinite(y) && y >= 0 && y <= 1);
}

function localScale(layer) {
  const { ks } = layer;
  if (layer.ddd || !ks || ks.rx || ks.ry || ks.or || ks.sk || !ks.s) return NaN;
  const values = ks.s.k;
  if (!Array.isArray(values) || !values.length) return NaN;
  if (typeof values[0] === 'number') return axes(values);
  let maximum = 0;
  for (let i = 0; i < values.length; i++) {
    const frame = values[i];
    if (!frame || !bounded(frame.i) || !bounded(frame.o) || frame.to || frame.ti) return NaN;
    if (frame.s) maximum = Math.max(maximum, axes(frame.s));
    else if (i !== values.length - 1 || !i || !values[i - 1].e) return NaN;
    if (frame.e) maximum = Math.max(maximum, axes(frame.e));
  }
  return maximum;
}

// 迭代解析父层并缓存，循环、断链和重复 ind 均不产生确定缩放结论。
function scaleWithParents(layer, comp, cache) {
  const chain = [];
  let current = layer;
  while (!cache.has(current)) {
    cache.set(current, NaN);
    chain.push(current);
    if (current.parent === undefined) {
      current = null;
      break;
    }
    const parent = comp.indices.get(current.parent);
    if (!parent) return NaN;
    current = parent.layer;
  }
  let value = current ? cache.get(current) : 1;
  while (chain.length) {
    const child = chain.pop();
    value *= localScale(child);
    cache.set(child, value);
  }
  return value;
}

export function hasMask(layer) {
  return !!(layer.hasMask || (layer.masksProperties && layer.masksProperties.length));
}

// 复用合成拓扑序。任何一个有效实例不能确定上界，就不建议缩图。
export default function imageUsage(analysis) {
  const scales = new Map();
  const usage = new Map();
  for (const comp of analysis.ordered) {
    if (comp.windows && !comp.windows.length) continue;
    const outer = comp.asset === -1 ? 1 : scales.get(comp);
    const cache = new Map();
    for (const { layer, target } of comp.links) {
      if (invalidReason(comp.windows, layer)) continue;
      const size = outer * scaleWithParents(layer, comp, cache);
      const linked = comp.protected.has(layer.ind) || !!layer.tt || !!layer.td;
      const safe = comp.windows && target.windows && Number.isFinite(layer.ip) && Number.isFinite(layer.op) &&
        !linked && !hasMask(layer) && !layer.tm && !(layer.ef && layer.ef.length);
      const previous = scales.has(target) ? scales.get(target) : 0;
      scales.set(target, Math.max(previous, safe ? size : NaN));
      if (layer.ty !== 2) continue;
      const scale = analysis.expressions ? NaN : scales.get(target);
      // 只有唯一引用时，单层属性才能代表压缩器将处理的全部实例。
      const simple = Number.isFinite(scale) && !!layer.refId && comp.asset === -1 &&
        layer.parent === undefined && analysis.uses.get(layer.refId).length === 1 &&
        !!comp.indices.get(layer.ind) && !!layer.ks.a && !!layer.ks.p &&
        typeof layer.ks.s.k[0] === 'number' && !layer.ks.s.a;
      usage.set(target.asset, { scale, simple });
    }
  }
  return usage;
}

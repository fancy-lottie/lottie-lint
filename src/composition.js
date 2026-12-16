import { imageView, fraction } from './images/coverage';

// 文件中的定义只统计一次。引用展开按拓扑顺序累加，不构建实例树。
const LIMIT = 100000;
const PEAK_BUDGET = 10000;
const BUSY = 50;

function structure(ordered) {
  const counts = new Map();
  const depths = new Map();
  const children = new Map();
  const images = new Map();
  let definitions = 0;
  let expanded = 0;
  let depth = 0;
  let reuse = 0;
  let shared;
  let root;
  for (const comp of ordered) {
    if (!Array.isArray(comp.data.layers)) continue;
    definitions += comp.data.layers.length;
    if (comp.asset === -1) {
      root = comp;
      counts.set(comp, 1);
      depths.set(comp, 0);
    }
    const instances = counts.get(comp);
    if (!instances) continue;
    const level = depths.get(comp);
    depth = Math.max(depth, level);
    if (comp !== root && (instances > reuse || (instances === reuse && comp.asset < shared.asset))) {
      reuse = instances;
      shared = comp;
    }
    expanded = Math.min(LIMIT, expanded + comp.data.layers.length * instances);
    for (const { layer, target } of comp.links) {
      if (layer.ty === 2) {
        images.set(layer, target.data);
        continue;
      }
      children.set(layer, target);
      counts.set(target, Math.min(LIMIT, (counts.get(target) || 0) + instances));
      depths.set(target, Math.max(depths.get(target) || 0, level + 1));
    }
    // 断链或 id 存在歧义时无法知道引用规模。
    if (comp.data.layers.some(l => l.ty === 0 && !children.has(l))) return;
  }
  return { root, definitions, expanded, reuse, shared, depth, children, images };
}

// 映射到主时间轴后扫描入点和出点，同一时刻的变化合并以保持 [ip, op) 语义。
// 只统计图层时间区间，包括容器和空图层，不推断像素可见性。
function activePeak({ root, children, images }, areas) {
  if (!root.windows) return;
  const [[ start, end ]] = root.windows;
  const { w, h } = root.data;
  const view = images.size && Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ?
    { w, h, depth: 0 } : null;
  const stack = [{ comp: root, start, end, offset: 0, scale: 1, view }];
  const events = new Map();
  while (stack.length) {
    const parent = stack.pop();
    for (const layer of parent.comp.data.layers) {
      if (layer.hd) continue;
      const { ip, op, st = 0, sr = 1 } = layer;
      if (!Number.isFinite(ip) || !Number.isFinite(op)) return;
      const from = Math.max(parent.start, parent.offset + ip * parent.scale);
      const to = Math.min(parent.end, parent.offset + op * parent.scale);
      if (from >= to) continue;
      events.set(from, (events.get(from) || 0) + 1);
      events.set(to, (events.get(to) || 0) - 1);
      if (layer.ty === 2 && parent.view) {
        const image = images.get(layer);
        const ratio = fraction(imageView(parent, layer, image));
        if (ratio) areas.push({ from, to, ratio, image });
      }
      if (layer.ty !== 0) continue;
      const comp = children.get(layer);
      const scale = parent.scale * sr;
      const offset = parent.offset + st * parent.scale;
      if (layer.tm || ![ st, sr, scale, offset ].every(Number.isFinite) || scale <= 0) return;
      const { ip: left = -Infinity, op: right = Infinity } = comp.data;
      if ((left !== -Infinity && !Number.isFinite(left)) || (right !== Infinity && !Number.isFinite(right))) return;
      const childStart = Math.max(from, offset + left * scale);
      const childEnd = Math.min(to, offset + right * scale);
      if (childStart < childEnd) {
        stack.push({ comp, start: childStart, end: childEnd, scale, offset, view: imageView(parent, layer, layer) });
      }
    }
  }
  let count = 0;
  let peak = 0;
  let frame;
  for (const t of Array.from(events.keys()).sort((a, b) => a - b)) {
    count += events.get(t);
    if (count > peak) {
      peak = count;
      frame = t;
    }
  }
  return { peak, frame };
}

export default function compositionAdvice(analysis, areas) {
  if (analysis.reports.some(r => r.rule === 'error_precomp_cycle')) return;
  const stats = structure(analysis.ordered);
  if (!stats) return;
  const { definitions, expanded, depth, reuse } = stats;
  if (expanded < BUSY && depth < 8 && reuse < 16 && (!stats.images.size || expanded < 3)) return;
  const active = !analysis.expressions && expanded <= PEAK_BUDGET && activePeak(stats, areas);
  if (!active) areas.length = 0;
  if (expanded < 100 && depth < 8 && reuse < 16 && (!active || active.peak < BUSY)) return;
  const { locale } = analysis;
  const facts = [ locale.definitions(definitions), locale.expanded(expanded, expanded >= LIMIT) ];
  const actions = [];
  if (depth >= 8) {
    facts.push(locale.depth(depth));
    actions.push(locale.mergeComps);
  }
  if (reuse > 1) {
    facts.push(locale.shared(stats.shared.data.id, stats.shared.asset, reuse, reuse >= LIMIT));
    if (reuse >= 16) actions.push(locale.reviewCopies);
  }
  if (active) {
    facts.push(locale.peak(active.peak, active.peak && Number(active.frame.toFixed(6))));
    if (active.peak >= BUSY) actions.push(locale.reviewOverlap);
  }
  if (!actions.length) actions.push(locale.simplifyLayers);
  return {
    rule: 'composition_complexity', type: 'info', name: locale.composition, element: { asset: -1 },
    message: locale.advice(facts, actions),
  };
}

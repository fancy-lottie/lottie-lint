import { hasMask } from './scale';

// 面积仅采用可以确认的静态二维几何，不能把各级的独立缩放上界当作实际绘制尺寸。
function fixed(prop) {
  if (prop && !prop.a && !prop.x && prop.sid === undefined) return prop.k;
}

function transform(layer) {
  const { ks } = layer;
  if (!ks || layer.ddd || layer.ao || ks.rx || ks.ry || ks.rz || ks.or || (ks.sk && fixed(ks.sk) !== 0)) return;
  const p = fixed(ks.p);
  const a = fixed(ks.a);
  const s = fixed(ks.s);
  const angle = ks.r ? fixed(ks.r) : 0;
  if (!Number.isFinite(angle) || ![ a, p, s ].every(v => Array.isArray(v) &&
    Number.isFinite(v[0]) && Number.isFinite(v[1]))) return;
  const cos = Math.cos(angle * Math.PI / 180);
  const sin = Math.sin(angle * Math.PI / 180);
  return point => {
    const x = (point[0] - a[0]) * s[0] / 100;
    const y = (point[1] - a[1]) * s[1] / 100;
    return [ p[0] + cos * x - sin * y, p[1] + sin * x + cos * y ];
  };
}

// 父子图层只继承几何变换。每跨越一个预合成，先裁剪到其内部画布再变换。
export function imageView(parent, layer, size) {
  if (!parent.view || !size || !Number.isFinite(size.w) || !Number.isFinite(size.h) ||
    size.w <= 0 || size.h <= 0 || layer.tm || layer.tt || layer.td || layer.sid !== undefined ||
    hasMask(layer) || (layer.ef && layer.ef.length) || parent.comp.mattes.has(layer.ind)) return;
  const opacity = fixed(layer.ks && layer.ks.o);
  if (!Number.isFinite(opacity) || opacity <= 0) return;
  const transforms = [];
  let current = layer;
  while (current) {
    if (transforms.length + parent.view.depth >= 32) return;
    const apply = transform(current);
    if (!apply) return;
    transforms.push(apply);
    if (current.parent === undefined) break;
    const node = parent.comp.indices.get(current.parent);
    if (!node) return;
    current = node.layer;
  }
  return { w: size.w, h: size.h, transforms, outer: parent.view, depth: parent.view.depth + transforms.length };
}

// Sutherland–Hodgman 裁剪，旋转图片按实际多边形求交，不能用外接矩形代替。
function clip(points, axis, edge, sign) {
  if (!points.length) return points;
  const out = [];
  let a = points[points.length - 1];
  for (const b of points) {
    const inside = (b[axis] - edge) * sign >= 0;
    if (inside !== ((a[axis] - edge) * sign >= 0)) {
      const t = (edge - a[axis]) / (b[axis] - a[axis]);
      out.push([ a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t ]);
    }
    if (inside) out.push(b);
    a = b;
  }
  return out;
}

export function fraction(view) {
  if (!view) return 0;
  let points = [[ 0, 0 ], [ view.w, 0 ], [ view.w, view.h ], [ 0, view.h ]];
  while (view.outer) {
    for (const apply of view.transforms) points = points.map(apply);
    view = view.outer;
    points = clip(clip(points, 0, 0, 1), 0, view.w, -1);
    points = clip(clip(points, 1, 0, 1), 1, view.h, -1);
    if (points.length < 3) return 0;
  }
  let doubleArea = 0;
  let a = points[points.length - 1];
  for (const b of points) {
    doubleArea += a[0] * b[1] - a[1] * b[0];
    a = b;
  }
  const ratio = Math.abs(doubleArea) / (2 * view.w * view.h);
  return Number.isFinite(ratio) ? Math.min(1, ratio) : 0;
}

export default function coverageAdvice(areas, transparent, locale) {
  if (areas.length < 3) return;
  const events = new Map();
  for (const { from, to, ratio, image } of areas) {
    if (transparent.has(image.p)) continue;
    events.set(from, (events.get(from) || 0) + ratio);
    events.set(to, (events.get(to) || 0) - ratio);
  }
  const times = Array.from(events.keys()).sort((a, b) => a - b);
  let sum = 0;
  let peak = 0;
  let start;
  let end;
  for (let i = 0; i + 1 < times.length; i++) {
    sum += events.get(times[i]);
    const value = Number(sum.toFixed(9));
    if (value > peak) {
      peak = value;
      start = times[i];
      end = times[i + 1];
    } else if (value === peak && end === times[i]) {
      end = times[i + 1];
    }
  }
  if (peak < 3) return;
  return {
    rule: 'image_coverage', type: 'info', name: locale.coverage, element: { asset: -1 },
    message: locale.image_coverage(start, end, peak.toFixed(2)),
  };
}

import { attach } from './rules';
import { intersect, merge, rootDuration } from './timeline';
import { checkKeys, transforms, zeroRanges } from './keyframes';

function visibleRanges(opacity, scale, active) {
  const visible = [];
  let cursor = -Infinity;
  for (const [ from, to ] of merge(opacity.concat(scale))) {
    if (cursor < from) visible.push([ cursor, from ]);
    cursor = to;
  }
  if (cursor < Infinity) visible.push([ cursor, Infinity ]);
  return intersect(active, visible);
}

function frame(value) {
  return Number(value.toFixed(6));
}

function checkVisibility(comp, layer, tracks, active, add, locale) {
  const opacity = zeroRanges(layer.ks.o, tracks.o, false);
  const scale = zeroRanges(layer.ks.s, tracks.s, true);
  if (!layer.hd && !opacity.length && !scale.length) return false;
  const visible = layer.hd ? [] : visibleRanges(opacity, scale, active);
  const start = active[0][0];
  const end = active[active.length - 1][1];
  const edges = [];
  if (!visible.length) {
    edges.push([ start, end ]);
  } else {
    const first = visible[0][0];
    const last = visible[visible.length - 1][1];
    if (frame(first - start) > 0) edges.push([ start, first ]);
    if (frame(end - last) > 0) edges.push([ last, end ]);
  }
  if (!edges.length) return false;
  const ranges = edges.map(([ a, b ]) => '[' + frame(a) + ', ' + frame(b) + ')');
  const trimmed = intersect(active, edges);
  const local = trimmed.reduce((sum, pair) => sum + (pair[1] - pair[0]), 0);
  if (visible.length && frame(local) < 3) return false;
  const duration = rootDuration(comp, trimmed);
  // 很短的透明尾帧常见于正常导出。完全不可见的图层不设最短时长。
  if (visible.length && duration !== undefined && frame(duration) < 3) return false;
  add(visible.length ? 'trim_layer' : 'invisible_layer', locale.visibility({
    ranges, duration: duration && frame(duration), hidden: layer.hd, precomp: layer.ty === 0,
    opacity: intersect(trimmed, opacity).length, scale: intersect(trimmed, scale).length,
    partial: visible.length > 0,
  }));
  return !visible.length;
}

// 与 lottie-compress.getMiniAttr 的 n、mn 清理和三位小数精度对齐。
// 只统计变换数据与导出标记，不把时间、缓动控制点或图层名当成可安全删除的内容。
function collectExportData(layer, stats) {
  const countMarker = node => {
    if (typeof node.mn === 'string' && node.mn) stats.markers++;
  };
  countMarker(layer);
  const shapes = Array.isArray(layer.shapes) ? layer.shapes.slice() : [];
  while (shapes.length) {
    const shape = shapes.pop();
    if (!shape) continue;
    countMarker(shape);
    if (Array.isArray(shape.it)) for (const child of shape.it) shapes.push(child);
  }
  for (const prop of Object.values(layer.ks || {})) {
    if (!prop || !Array.isArray(prop.k)) continue;
    for (const key of prop.k) {
      if (!key || !Number.isFinite(key.t)) continue;
      if (typeof key.n === 'string' || (Array.isArray(key.n) && key.n.length && key.n.every(n => typeof n === 'string'))) {
        stats.markers++;
      }
      for (const values of [ key.s, key.e, key.to, key.ti ]) {
        if (!Array.isArray(values) || values.length > 3) continue;
        for (const n of values) {
          if (Number.isFinite(n) && Number(n.toFixed(3)) !== n) stats.precision++;
        }
      }
    }
  }
}

export default function checkLifetime(analysis, reports) {
  if (analysis.expressions) return;
  const { locale } = analysis;
  const stats = { markers: 0, precision: 0 };
  const superseded = new Set();
  for (const comp of analysis.ordered) {
    if (!Array.isArray(comp.data.layers)) continue;
    comp.data.layers.forEach((layer, index) => {
      collectExportData(layer, stats);
      const { ind, ip, op, ks, ty } = layer;
      if (!comp.windows || !comp.windows.length || ![ 0, 1, 2, 4, 5 ].includes(ty) ||
        !ks || layer.tm || layer.ddd || ks.rx || ks.ry || ks.rz || ks.or || layer.ao ||
        layer.sid !== undefined || (layer.sr !== undefined && !(Number.isFinite(layer.sr) && layer.sr > 0)) ||
        (layer.ef && layer.ef.length) || comp.protected.has(ind) || !comp.indices.get(ind) ||
        !Number.isFinite(ip) || !Number.isFinite(op) || op <= ip) return;
      const active = intersect(comp.windows, [[ ip, op ]]);
      if (!active.length) return;
      const add = (rule, message) => {
        const report = {
          rule, message, type: 'info', name: layer.nm || locale.layer(index + 1),
          element: { asset: comp.asset, layer: index },
        };
        if (rule === 'invisible_layer') {
          // 完全不可见时优先核对用途，仅收起本层的一般绘制建议，兼容性和其他节点仍单独保留。
          for (const old of layer.reports) {
            if ([ 'info_mask_mode', 'warn_layertype_solid', 'info_layertype_shape' ].includes(old.rule)) {
              superseded.add(old);
            }
          }
          layer.reports = layer.reports.filter(r => !superseded.has(r));
        }
        attach(reports, layer, report);
      };
      const tracks = transforms(ks);
      if (!checkVisibility(comp, layer, tracks, active, add, locale)) checkKeys(tracks, active, add, locale);
    });
  }
  if (superseded.size) {
    let write = 0;
    for (const report of reports) if (!superseded.has(report)) reports[write++] = report;
    reports.length = write;
  }
  const parts = [];
  if (stats.precision >= 20) parts.push(locale.precision(stats.precision));
  if (stats.markers >= 20) parts.push(locale.markers(stats.markers));
  if (parts.length) {
    reports.push({
      rule: 'export_attributes', type: 'info', name: locale.exportData, element: { asset: -1 },
      message: locale.export_attributes(parts),
    });
  }
}

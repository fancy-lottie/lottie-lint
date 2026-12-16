import { assignWindows, invalidReason } from './timeline';

// 非递归深度优先遍历，同时用于父级链和预合成图。回边交给调用方处理。
function orderGraph(nodes, onCycle) {
  const visited = new Set();
  const active = new Set();
  const order = [];
  for (const node of nodes) {
    if (visited.has(node)) continue;
    const stack = [{ node, next: 0 }];
    active.add(node);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const link = top.node.links[top.next++];
      if (!link) {
        stack.pop();
        active.delete(top.node);
        visited.add(top.node);
        order.push(top.node);
      } else if (active.has(link.target)) {
        onCycle(link);
      } else if (!visited.has(link.target)) {
        active.add(link.target);
        stack.push({ node: link.target, next: 0 });
      }
    }
  }
  return order.reverse();
}

// 与引用索引共用一次图层扫描。只认属性 k 中带 t 和 s 的关键帧，排除资源、渐变、裁剪路径的 e。
function inspectProperties(value, flags) {
  if (!value || typeof value !== 'object' || (flags.expressions && (!flags.checkFormat || flags.hasEnd))) return;
  if (typeof value.x === 'string' && value.x.trim()) flags.expressions = true;
  if (flags.checkFormat && !flags.hasEnd && Array.isArray(value.k) && value.k.length > 1) {
    const first = value.k[0];
    if (first && Number.isFinite(first.t) && Array.isArray(first.s)) {
      flags.animated = true;
      flags.hasEnd = value.k.some(k => k && Number.isFinite(k.t) && Array.isArray(k.e));
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) inspectProperties(item, flags);
  } else {
    for (const key of Object.keys(value)) inspectProperties(value[key], flags);
  }
}

function entry(data, asset) {
  return { data, asset, links: [], incoming: [], windows: [], indices: new Map(), mattes: new Set(), protected: new Set() };
}

export default function analyzeReferences(json, checkFormat, locale) {
  const root = entry(json, -1);
  const assets = (json.assets || []).map(entry);
  const all = [ root, ...assets ];
  const byId = new Map();
  const reports = [];
  const uses = new Map();
  const flags = { checkFormat, animated: false, hasEnd: false, expressions: false, missingIndex: false };

  function report(rule, message, asset, index, type = 'error') {
    const item = asset === -1 ? json : assets[asset].data;
    const element = { asset };
    if (index !== undefined) element.layer = index;
    const name = index === undefined ? item.nm || String(item.id) : item.layers[index].nm || locale.layer(index + 1);
    reports.push({ rule, type, message, name, element });
  }

  for (const item of assets) {
    const { id } = item.data;
    if (id === undefined) continue;
    if (byId.has(id)) {
      report('error_duplicate_asset_id', locale.error_duplicate_asset_id(id), item.asset);
      byId.set(id, null);
    } else {
      byId.set(id, item);
    }
  }

  function indexLayers(comp) {
    const { asset, indices, data } = comp;
    if (!Array.isArray(data.layers)) return;
    const nodes = data.layers.map((layer, index) => {
      const node = { layer, index, links: [] };
      const { ind, parent, refId, ty, tt, td, tp } = layer;
      if (ind !== undefined) {
        if (indices.has(ind)) {
          report('error_duplicate_layer_ind', locale.error_duplicate_layer_ind(ind), asset, index);
          indices.set(ind, null);
        } else {
          indices.set(ind, node);
        }
      }
      if (parent !== undefined) comp.protected.add(parent);
      if (td || tt) comp.protected.add(ind);
      if (tt && (tp !== undefined || index)) {
        const matte = tp !== undefined ? tp : data.layers[index - 1].ind;
        comp.mattes.add(matte);
        comp.protected.add(matte);
      }
      if (ind === undefined) flags.missingIndex = true;
      inspectProperties(layer, flags);

      if (refId !== undefined) {
        if (!uses.has(refId)) uses.set(refId, []);
        uses.get(refId).push({ asset, layer, index });
      }
      const target = byId.get(refId);
      if (ty !== 0 && ty !== 2) return node;
      if (target === null) return node; // 重复 id 的错误已定位到资源，不能任意选一个。
      if (!target || (ty === 0 ? !Array.isArray(target.data.layers) : !target.data.p)) {
        report('error_invalid_ref_id', locale.error_invalid_ref_id(refId, ty === 0), asset, index);
      } else {
        comp.links.push({ target, layer, asset, index });
        if (ty === 0) target.incoming.push({ source: comp, layer });
      }
      return node;
    });

    for (const node of nodes) {
      const { parent } = node.layer;
      if (parent === undefined) continue;
      const target = indices.get(parent);
      if (target === undefined) {
        report('error_invalid_parent', locale.error_invalid_parent(parent), asset, node.index);
      } else if (target) {
        node.links.push({ target, index: node.index });
      }
    }
    orderGraph(nodes, link => {
      report('error_parent_cycle', locale.error_parent_cycle, asset, link.index);
    });
  }

  all.forEach(indexLayers);
  const { expressions } = flags;

  // 字形预合成、外部合成及有歧义的引用不能单靠主时间轴判断。
  const extraRoots = new Set();
  for (const char of Array.isArray(json.chars) ? json.chars : []) {
    const item = char.data && byId.get(char.data.refId);
    if (item) extraRoots.add(item);
  }
  for (const item of assets) {
    if (item.data.xt || !byId.get(item.data.id)) extraRoots.add(item);
  }
  for (const [ id, refs ] of uses) {
    const item = byId.get(id);
    if (item && refs.some(({ layer }) => layer.ty !== (item.data.layers ? 0 : 2))) extraRoots.add(item);
  }
  for (const item of extraRoots) item.windows = null;

  const ordered = orderGraph(all, link => {
    link.target.windows = null;
    report('error_precomp_cycle', locale.error_precomp_cycle(link.target.data.id), link.asset, link.index);
  });
  assignWindows(root, ordered);

  // 可达性与时间相互独立。即使引用在播放区间外，也不能把资源当作未引用。
  const reachable = new Set([ root, ...extraRoots ]);
  for (const source of reachable) {
    for (const { target } of source.links) reachable.add(target);
  }
  for (const item of assets) {
    const { id, layers, p } = item.data;
    if (expressions || reachable.has(item) || (!layers && !(p && item.data.w && item.data.h))) continue;
    const indirect = uses.has(id);
    const rule = indirect ? 'unreachable_asset' : 'unused_asset';
    report(rule, locale[rule](id), item.asset, undefined, 'info');
  }

  return {
    locale,
    reports,
    uses,
    ordered,
    ...flags,
    active(asset, layer) {
      const comp = asset === -1 ? root : assets[asset];
      if (expressions || !comp.windows) return true;
      return comp.windows.length > 0 && !invalidReason(comp.windows, layer);
    },
    invalid(asset, layer) {
      const comp = asset === -1 ? root : assets[asset];
      if (expressions || comp.protected.has(layer.ind)) return;
      return invalidReason(comp.windows, layer);
    },
  };
}

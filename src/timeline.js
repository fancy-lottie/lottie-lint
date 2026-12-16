// 采用左闭右开的局部帧区间。null 表示时间不确定，[] 表示没有实例可见。
// 同一素材先合并所有来源再向下传播，避免按完整的实例路径展开。
const MAX_WINDOWS = 4096;

export function merge(windows) {
  if (!windows) return null;
  const merged = [];
  windows.sort((a, b) => a[0] - b[0]);
  for (const pair of windows) {
    const last = merged[merged.length - 1];
    if (last && pair[0] <= last[1]) last[1] = Math.max(last[1], pair[1]);
    else merged.push(pair);
  }
  return merged;
}

function project(source, target, layer) {
  if (!target.windows || (source.windows && !source.windows.length)) return;
  const { ip, op, st = 0, sr = 1, tm } = layer;
  if (!source.windows || tm || sr <= 0 || ![ ip, op, st, sr ].every(Number.isFinite)) {
    target.windows = null;
    return;
  }
  const { ip: start = -Infinity, op: end = Infinity } = target.data;
  for (const [ from, to ] of source.windows) {
    const left = Math.max(start, (Math.max(from, ip) - st) / sr);
    const right = Math.min(end, (Math.min(to, op) - st) / sr);
    if (left >= right) continue;
    if (!Number.isFinite(left) || !Number.isFinite(right)) {
      target.windows = null;
      return;
    }
    target.windows.push([ left, right ]);
    if (target.windows.length > MAX_WINDOWS) {
      target.windows = merge(target.windows);
      if (target.windows.length > MAX_WINDOWS) {
        // 区间碎片过多时放弃此分支的删除建议。
        target.windows = null;
        return;
      }
    }
  }
}

export function assignWindows(root, ordered) {
  const { ip = 0, op } = root.data;
  root.windows = Number.isFinite(ip) && Number.isFinite(op) && ip < op ? [[ ip, op ]] : null;
  for (const source of ordered) {
    source.windows = merge(source.windows);
    for (const { target, layer } of source.links) {
      project(source, target, layer);
    }
  }
}

export function invalidReason(windows, layer) {
  const { ip, op } = layer;
  if (!windows || !windows.length || !Number.isFinite(ip) || !Number.isFinite(op)) return;
  if (op <= ip) return 'empty';
  if (ip >= windows[windows.length - 1][1]) return 'late';
  if (op <= windows[0][0]) return 'early';
  // 找到第一个结束时间晚于 ip 的区间。
  let lo = 0;
  let hi = windows.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (windows[mid][1] <= ip) lo = mid + 1;
    else hi = mid;
  }
  if (windows[lo][0] >= op) return 'gap';
}

// 两组已合并区间求交集，复用局部有效时间窗，保留多次引用间的空档。
export function intersect(a, b) {
  const result = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const from = Math.max(a[i][0], b[j][0]);
    const to = Math.min(a[i][1], b[j][1]);
    if (from < to) result.push([ from, to ]);
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return result;
}

// 仅对候选区间反向映射。多个实例同时播放时，主时间轴上的同一时段只计一次。
// 复用链过于复杂时只给局部区间，不给无法核实的帧数。
export function rootDuration(comp, ranges) {
  const stack = [{ comp, ranges }];
  const root = [];
  let budget = MAX_WINDOWS;
  while (stack.length) {
    const current = stack.pop();
    if (current.comp.asset === -1) {
      for (const range of current.ranges) root.push(range.slice());
      continue;
    }
    for (const { source, layer } of current.comp.incoming) {
      budget -= current.ranges.length;
      if (budget < 0 || !source.windows) return;
      if (!source.windows.length) continue;
      const { ip, op, sr = 1, st = 0 } = layer;
      const projected = [];
      for (const [ from, to ] of current.ranges) {
        const left = Math.max(ip, from * sr + st);
        const right = Math.min(op, to * sr + st);
        if (left < right) projected.push([ left, right ]);
      }
      if (!projected.length) continue;
      budget -= source.windows.length;
      if (budget < 0) return;
      const active = intersect(source.windows, projected);
      if (active.length) stack.push({ comp: source, ranges: active });
    }
  }
  return merge(root).reduce((total, pair) => total + (pair[1] - pair[0]), 0);
}

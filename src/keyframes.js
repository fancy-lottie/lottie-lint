// 图层变换的 t 已是所在合成的局部帧号。st 和 sr 只在跨合成时换算。
const DENSE_STEPS = 30;

function equal(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function vector(value, scalar) {
  return Array.isArray(value) && (scalar ? value.length === 1 : value.length === 2 || value.length === 3) &&
    value.every(Number.isFinite);
}

// 同时支持旧版 e + 末尾时间桩、新版下一帧 s。两种表示冲突时放弃这一条轨道。
function track(prop, scalar) {
  if (!prop || prop.sid !== undefined || prop.x || prop.a === 0) return;
  const keys = prop.k;
  if (!Array.isArray(keys) || keys.length < 2) return;
  const values = [];
  let held = false;
  let spatial = false;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const prev = keys[i - 1];
    if (!key || !Number.isFinite(key.t) || (prev && prev.t >= key.t)) return;
    let value = key.s;
    if (value === undefined && i === keys.length - 1) value = prev.h === 1 ? prev.s : prev.e;
    if (!vector(value, scalar) || (i && value.length !== values[0].length)) return;
    if (prev && prev.e !== undefined && prev.h !== 1 && (!vector(prev.e, scalar) || !equal(prev.e, value))) return;
    if (key.h !== undefined && key.h !== 0 && key.h !== 1) return;
    if (key.h === 1) held = true;
    if (key.to || key.ti) spatial = true;
    values.push(value);
  }
  return { keys, values, held, spatial };
}

export function transforms(ks) {
  const result = {};
  for (const name of [ 'o', 's', 'r', 'p', 'a', 'sk', 'sa' ]) {
    const prop = ks[name];
    if (!prop) continue;
    if (name === 'p' && prop.s && prop.sid === undefined) {
      for (const axis of [ 'x', 'y' ]) {
        const split = track(prop[axis], true);
        if (split) result['p.' + axis] = split;
      }
    } else {
      const parsed = track(prop, ![ 's', 'p', 'a' ].includes(name));
      if (parsed) result[name] = parsed;
    }
  }
  return result;
}

// 只有两端均为零或保持帧维持零值时，整段才可判为不可见。
export function zeroRanges(prop, parsed, scale) {
  const zero = v => v[0] === 0 && (!scale || v[1] === 0);
  if (!prop || prop.sid !== undefined || prop.x) return [];
  if (!parsed) {
    const value = scale ? prop.k : [ prop.k ];
    return !prop.a && vector(value, !scale) && zero(value) ? [[ -Infinity, Infinity ]] : [];
  }
  const { keys, values, spatial } = parsed;
  if (spatial) return [];
  const ranges = [];
  if (zero(values[0])) ranges.push([ -Infinity, keys[0].t ]);
  for (let i = 0; i < keys.length; i++) {
    if (!zero(values[i])) continue;
    const next = keys[i + 1];
    if (!next || keys[i].h === 1 || zero(values[i + 1])) {
      ranges.push([ keys[i].t, next ? next.t : Infinity ]);
    }
  }
  return ranges;
}

function dense(keys, windows) {
  let window = 0;
  let steps = 0;
  for (let i = 1; i < keys.length; i++) {
    const prev = keys[i - 1];
    while (window < windows.length && prev.t >= windows[window][1]) window++;
    if (window === windows.length) break;
    const [ start, end ] = windows[window];
    if (prev.t < start || keys[i].t > end || prev.h || keys[i].t - prev.t > 1) steps = 0;
    else if (++steps >= DENSE_STEPS) return true;
  }
  return false;
}

export function checkKeys(tracks, windows, add, locale) {
  const start = windows[0][0];
  const end = windows[windows.length - 1][1];
  const redundant = [];
  const sampled = [];
  for (const name of Object.keys(tracks)) {
    const { keys, values, held, spatial } = tracks[name];
    const path = 'ks.' + name;
    if (!held && !spatial) {
      if (values.every(value => equal(value, values[0]))) {
        redundant.push(locale.constant(path));
        continue;
      }
      let outside = 0;
      let repeated = 0;
      for (let i = 0; i < keys.length; i++) {
        const prev = keys[i - 1];
        const next = keys[i + 1];
        // 区间两侧各保留一个插值端点，平台也保留两端，不简化变化中的曲线。
        // 即便所有关键帧都在同一侧，也保留完整的首段或末段（末帧可能只有 t）。
        if ((i < keys.length - 2 && next.t < start) || (i >= 2 && prev.t > end)) outside++;
        else if (prev && next && keys[i].t > start && keys[i].t < end &&
          equal(values[i], values[i - 1]) && equal(values[i], values[i + 1])) repeated++;
      }
      if (outside >= 2) redundant.push(locale.outside(path, outside));
      if (repeated) redundant.push(locale.repeated(path, repeated));
      if (repeated) continue;
    }
    if (dense(keys, windows)) sampled.push(path);
  }
  if (redundant.length) add('redundant_keyframes', locale.redundant_keyframes(redundant));
  if (sampled.length) add('dense_keyframes', locale.dense_keyframes(sampled));
}

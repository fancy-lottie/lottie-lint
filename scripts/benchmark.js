// 固定样本先解压、解析、预热，再计时。只测 lint，不涉及播放。
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const sources = require('../test/real/sources.json');
const lint = require('..').default;
const inputs = [];
for (const [ platform, source ] of Object.entries(sources)) {
  for (const file of source.files) {
    const name = path.posix.basename(file.path) + '.gz';
    const data = fs.readFileSync(path.join(__dirname, '../test/real', platform, name));
    inputs.push(JSON.parse(zlib.gunzipSync(data)));
  }
}

function synthetic() {
  const images = [];
  for (let ind = 0; ind < 32; ind++) {
    const prop = k => ({ a: 0, k });
    images.push({
      ind, ty: 2, refId: 'photo', ip: ind, op: 100, st: 0, sr: 1,
      ks: { p: prop([ 100, 100 ]), a: prop([ 100, 100 ]), s: prop([ 100, 100 ]), o: prop(100), r: prop(0) },
    });
  }
  return { v: '5.12.0', ip: 0, op: 100, w: 200, h: 200, fr: 30, layers: images,
    assets: [{ id: 'photo', w: 200, h: 200, p: 'photo.png', u: 'images/' }] };
}

function measure(files, rounds) {
  const elapsed = [];
  for (const file of files) lint(file);
  if (global.gc) global.gc();
  const initial = process.memoryUsage();
  let high = initial.heapUsed;
  let reports = 0;
  for (let i = 0; i < rounds; i++) {
    for (const file of files) {
      const start = process.hrtime();
      const result = lint(file);
      const [ seconds, nanos ] = process.hrtime(start);
      elapsed.push(seconds * 1000 + nanos / 1e6);
      if (i === 0) reports += result.reports.length;
      high = Math.max(high, process.memoryUsage().heapUsed);
    }
  }
  if (global.gc) global.gc();
  const after = process.memoryUsage();
  elapsed.sort((a, b) => a - b);
  const percentile = p => Number(elapsed[Math.ceil(elapsed.length * p) - 1].toFixed(3));
  return {
    files: files.length, rounds, reports, medianMs: percentile(0.5), p95Ms: percentile(0.95),
    retainedHeapDeltaMiB: Number(((after.heapUsed - initial.heapUsed) / 1048576).toFixed(2)),
    sampledHeapGrowthMiB: Number(((high - initial.heapUsed) / 1048576).toFixed(2)),
  };
}

console.log(JSON.stringify({ node: process.version, real: measure(inputs, 5), synthetic: measure([ synthetic() ], 100) }));

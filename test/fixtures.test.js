import assert from 'assert';
import fs from 'fs';
import path from 'path';

describe('导出样本的一致性', () => {
  const directory = path.join(__dirname, 'case_data');
  for (const file of fs.readdirSync(directory).filter(name => name.endsWith('.json'))) {
    it(file + ' 的版本、引用及内嵌 PNG 尺寸与声明一致', () => {
      const input = JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
      const version = file.match(/(\d+\.\d+\.\d+)\.json$/);
      if (version) assert.strictEqual(input.v, version[1]);
      const assets = new Map(input.assets.map(asset => [ asset.id, asset ]));
      assert.strictEqual(assets.size, input.assets.length);
      for (const item of [ input, ...input.assets ]) {
        if (item.p && item.p.startsWith('data:image/png;base64,')) {
          const bytes = Buffer.from(item.p.split(',')[1], 'base64');
          assert.strictEqual(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
          assert.strictEqual(bytes.toString('ascii', 12, 16), 'IHDR');
          assert.deepStrictEqual([ item.w, item.h ], [ bytes.readUInt32BE(16), bytes.readUInt32BE(20) ], item.id);
        }
        if (!item.layers) continue;
        const indices = new Set(item.layers.map(l => l.ind));
        assert.strictEqual(indices.size, item.layers.length);
        for (const l of item.layers) {
          if (l.parent !== undefined) assert(indices.has(l.parent), l.nm);
          if (l.ty === 0 || l.ty === 2) {
            const target = assets.get(l.refId);
            assert(target, l.nm);
            if (l.ty === 0) assert(Array.isArray(target.layers), l.nm);
            if (l.ty === 2) assert(target.p, l.nm);
          }
        }
      }
    });
  }
});

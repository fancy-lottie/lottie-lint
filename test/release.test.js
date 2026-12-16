import assert from 'assert';
import releasePlan from '../scripts/release-plan';

describe('Release plan', () => {
  const integrity = 'sha512-' + 'a'.repeat(86) + '==';
  const archive = version => ({ name: 'lottie-lint', version, integrity, filename: `lottie-lint-${version}.tgz` });
  const pack = archive('1.2.1');

  it('skips unchanged versions on normal commits', () => {
    assert.strictEqual(releasePlan('1.2.1', pack, 'older', 'current'), '');
  });

  it('accepts stable increments and retries for the same commit', () => {
    const expected = `version=1.2.1\nintegrity=${integrity}\n`;
    assert.strictEqual(releasePlan('1.2.0', pack, '', 'current'), expected);
    assert.strictEqual(releasePlan('1.2.0', pack, 'current', 'current'), expected);
  });

  it('rejects conflicting tags, rollbacks and non-stable releases', () => {
    assert.throws(() => releasePlan('1.2.0', pack, 'other', 'current'), /another commit/);
    assert.throws(() => releasePlan('1.3.0', pack), /increase/);
    for (const version of [ '1.3.0-rc.1', 'v1.3.0', '1.3.0+build' ]) {
      assert.throws(() => releasePlan('1.2.1', archive(version)), /stable/);
    }
  });

  it('rejects unexpected package names, filenames and digests', () => {
    for (const change of [{ name: 'other' }, { filename: 'other.tgz' }, { integrity: '' }]) {
      assert.throws(() => releasePlan('1.2.0', { ...pack, ...change }));
    }
  });
});

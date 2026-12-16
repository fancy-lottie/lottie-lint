const assert = require('assert');
const fs = require('fs');
const { execFileSync } = require('child_process');
const semver = require('semver');

function releasePlan(previous, pack, tagCommit, commit) {
  const { name, version, filename, integrity } = pack;
  assert.strictEqual(name, 'lottie-lint');
  assert.strictEqual(filename, `lottie-lint-${version}.tgz`);
  assert(/^sha512-[a-zA-Z0-9+/]{86}==$/.test(integrity), 'Missing package integrity');
  assert(semver.valid(version) === version && !semver.prerelease(version), 'Expected a stable X.Y.Z version');
  if (previous === version) return '';
  assert(semver.gt(version, previous), 'A release must increase the package version');
  assert(!tagCommit || tagCommit === commit, `v${version} already points to another commit`);
  return `version=${version}\nintegrity=${integrity}\n`;
}

if (require.main === module) {
  const { BASE_SHA, GITHUB_OUTPUT, GITHUB_SHA } = process.env;
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  assert(/^[a-f0-9]{40}$/.test(BASE_SHA), 'Missing base commit');
  const previous = JSON.parse(git('show', BASE_SHA + ':package.json')).version;
  const [ pack ] = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const tag = 'refs/tags/v' + pack.version;
  const existing = git('for-each-ref', '--format=%(objectname)', tag);
  const plan = releasePlan(previous, pack, existing, GITHUB_SHA);
  console.log(plan ? 'Release candidate v' + pack.version : 'Version unchanged. Skipping release.');
  fs.appendFileSync(GITHUB_OUTPUT, plan);
}

module.exports = releasePlan;

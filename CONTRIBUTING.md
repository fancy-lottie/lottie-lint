# Contributing to lottie-lint

**English** · [简体中文](CONTRIBUTING.zh.md) · [Project overview](README.md)

lottie-lint analyzes the animation data supplied by the caller and points to specific improvements. Keep the API synchronous, preserve the result structure and leave the input untouched. The host application handles playback validation and compression.

## Run the checks locally

Run these commands from the repository root. The npm package contains compiled code, type declarations and documentation included by npm. Both the entry point check and the benchmark read `lib`, so rebuild after changing `src`.

```sh
npm ci
npm run lint
npm test
npm run cov
npm run build
npm run verify:entry
npm run benchmark
npm pack --dry-run --ignore-scripts
```

Review tooling upgrades separately from rule changes. The project uses Babel 7, ESLint 7, Mocha 8, nyc 15 and the built-in Node.js `assert` module. The original test matrix includes Node.js 10 and 12. Some development dependencies are no longer maintained. When raising the minimum Node.js version for tooling, check CI, downstream consumers and the packaged build separately. The library contains no player or image compressor.

`scripts/verify-entry.js` checks the CommonJS default export, class entry point, English and Chinese reports, synchronous return value and input immutability.

`scripts/benchmark.js` unpacks and warms up 120 real animations, times five passes and then runs a synthetic case with 32 overlapping image layers 100 times. It reports the median and P95 lint time, findings per pass, maximum sampled heap growth after calls and retained heap change after garbage collection. Process activity and garbage collection affect these samples, so they cannot isolate allocations for one file. Use the same machine, Node.js version, inputs and warm-up procedure for comparisons.

## Find the implementation and tests

| Area | Implementation | Tests |
| --- | --- | --- |
| Public API, legacy severity and compatibility | [Entry point](src/index.js), [check order](src/LottieLint.js), [legacy rules](src/rules.js) | [Full results](test/baseline.test.js), [versions](test/document.test.js), [compatibility](test/incompatible.test.js), [fonts](test/font.test.js), [layers](test/layers.test.js) |
| Report languages | [Language selection](src/locales/index.js), [Simplified Chinese](src/locales/zh.js), [English](src/locales/en.js) | [Language isolation](test/localization.test.js), [real files](test/real.test.js) |
| References and timing | [Reference graph](src/references.js), [intervals](src/timeline.js) | [References](test/references.test.js), [locations](test/locations.test.js) |
| Images | [Image advice](src/images/index.js), [PNG decoding](src/images/png.js), [scale bounds](src/images/scale.js), [area estimates](src/images/coverage.js) | [Pixels and references](test/images.test.js), [clipping and overlaps](test/coverage.test.js) |
| Visibility and keyframes | [Layer lifetime](src/lifetime.js), [transforms](src/keyframes.js) | [Time mapping and boundaries](test/lifetime.test.js) |
| Shapes and compositions | [Shape statistics](src/shapes.js), [instances and peaks](src/composition.js) | [Complexity](test/complexity.test.js), [regression tests](test/real.test.js) |

## Add or change a rule

1. Document the identifier, severity, trigger, exclusions, location and suggested action in the [rule reference](RULES.md) (Chinese). For estimates, include units, thresholds and sources of uncertainty. Update both language files. Preserve source names and IDs. Keep threshold checks and location calculations in the rule code.
2. Use the [fixture builders](test/helpers/lottie.js) to test a minimal positive case, a negative case and exact threshold values. Match declared PNG dimensions to the actual file. Add independently justified assertions using the [upstream fixture manifest](test/real/README.md) (Chinese). Keep provenance, licenses and hashes. Keep private business files out of the repository.
3. Preserve the meaning of existing fields. For layers, shapes and masks, check that node annotations match the flat report list. Group related reasons on one layer. Keep findings at distinct locations separate even when names match. If a layer is always invisible, prioritize the visibility finding and keep independent compatibility checks.
4. Compare the entire default result against the previous build. Explain each added, removed or reworded finding. Verify that inputs stay unchanged, repeated calls agree and reference order does not affect the decision. Derive expected values independently of the code under test.
5. Bound the work for shared compositions, fractional frames, reference cycles and untrusted dimensions. Use `npm run benchmark` to measure lint time. Measure animation playback separately on the target devices.

## Release a stable version

Run `npm version patch --no-git-tag-version` (or choose the intended minor or major increment). Include both `package.json` and `package-lock.json` in a PR targeting `main`. Leave the version unchanged for ordinary changes. GitHub Actions creates the tag after publication.

The [release workflow](.github/workflows/release.yml) scans for secrets, runs lint and tests, builds the package and installs the tarball in a clean consumer. PRs cannot publish. When a push to `main` increases the stable version, the `npm` environment publishes that exact archive with OIDC and provenance. The last job creates `vX.Y.Z` at the published commit and generates a GitHub Release.

If publication or tagging fails, fix the cause and rerun the original workflow. An existing npm version must match the archive's SHA-512 digest. Conflicting tags and version rollbacks stop the release. Keep the npm trusted publisher bound to `fancy-lottie/lottie-lint`, `release.yml` and the `npm` environment, which only accepts deployments from `main`.

## Maintain both documentation languages

GitHub uses the English [README](README.md) and this guide by default. Keep the [Chinese README](README.zh.md) and [Chinese contributor guide](CONTRIBUTING.zh.md) in sync. Check the language links, example output and thresholds in both versions. Report language is independent of documentation language. Omitting the language argument still selects Simplified Chinese.

## Check compatibility claims

The links below use the same upstream commits as the real animation fixtures. Check field parsing, rendering behavior and the target version for each engine independently.

- On iOS, the [layer model](https://github.com/airbnb/lottie-ios/blob/501004ddd2b12f4c85c1c5590fe46dc2a39e10e6/Sources/Private/Model/Layers/LayerModel.swift) handles missing indices and the [precomposition renderer](https://github.com/airbnb/lottie-ios/blob/501004ddd2b12f4c85c1c5590fe46dc2a39e10e6/Sources/Private/CoreAnimation/Layers/PreCompLayer.swift) covers time remapping.
- On Android, the [layer parser](https://github.com/airbnb/lottie-android/blob/05ea92e90381eb8a8ae06855ea2b74f322bebbec/lottie/src/main/java/com/airbnb/lottie/parser/LayerParser.java) distinguishes blend modes, auto-orient and specific effect types.
- On the web, [keyframe evaluation](https://github.com/airbnb/lottie-web/blob/bede03d25d232826e0c9dca1733d542d8a7754fb/player/js/utils/PropertyFactory.js) shows how the current keyframe's `e` relates to the next keyframe's `s`. The [repeater](https://github.com/airbnb/lottie-web/blob/bede03d25d232826e0c9dca1733d542d8a7754fb/player/js/utils/shapes/RepeaterModifier.js) uses preceding shapes and rounds the number of copies up.

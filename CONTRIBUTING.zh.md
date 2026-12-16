# 贡献与验证

[English](CONTRIBUTING.md) · **简体中文** · [项目说明](README.zh.md)

lottie-lint 只分析传入的动画数据，提供可定位的优化建议。修改规则时，请保留同步调用方式、返回结构和原始输入。播放器验证和文件压缩由调用方负责。

## 本地检查

在仓库根目录执行下列命令。发布包仅包含编译产物、声明及 npm 自动包含的说明文件。基准测量和入口验证读取 lib，修改 src 后先重新构建。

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

开发工具与规则分开评审。当前使用 Babel 7、ESLint 7、Mocha 8、nyc 15 和 Node 自带的 assert。兼顾原项目的 Node 10、12 测试目标，部分开发依赖已停止维护。升级开发工具的最低 Node 版本时单独核对 CI、消费者与打包结果。本仓库不包含运行时播放器或图片压缩器。

`scripts/verify-entry.js` 核对 CommonJS 默认导出、类入口、中英文报告、同步返回和输入不变性。

`scripts/benchmark.js` 先解压并预热 120 个真实样本，测 5 轮，再测 100 次 32 层叠图。输出中位数、P95、单轮报告数量、每次调用后采样的堆增长高值及回收后的堆变化。采样会受到 Node 进程和垃圾回收波动影响，无法代表单文件分配量。比较时固定机器、Node 版本、样本和预热方式。

## 实现与样例索引

| 范围 | 实现 | 断言 |
| --- | --- | --- |
| 入口、历史等级、兼容性 | [入口](src/index.js)、[检测顺序](src/LottieLint.js)、[历史规则](src/rules.js) | [完整返回值](test/baseline.test.js)、[版本](test/document.test.js)、[兼容性](test/incompatible.test.js)、[字体](test/font.test.js)、[图层](test/layers.test.js) |
| 报告语言 | [语言选择](src/locales/index.js)、[简体中文](src/locales/zh.js)、[英文](src/locales/en.js) | [语言与调用隔离](test/localization.test.js)、[真实样本](test/real.test.js) |
| 引用与时间 | [引用图](src/references.js)、[区间运算](src/timeline.js) | [引用](test/references.test.js)、[定位](test/locations.test.js) |
| 图片 | [图片建议](src/images/index.js)、[PNG](src/images/png.js)、[缩放上界](src/images/scale.js)、[面积](src/images/coverage.js) | [像素与引用](test/images.test.js)、[裁剪与去重](test/coverage.test.js) |
| 透明区间与关键帧 | [生命周期](src/lifetime.js)、[变换](src/keyframes.js) | [时间映射与边界](test/lifetime.test.js) |
| 形状与合成 | [形状统计](src/shapes.js)、[实例和峰值](src/composition.js) | [复杂度](test/complexity.test.js)、[回归](test/real.test.js) |

## 新增或调整规则

1. 在 [规则说明](RULES.md) 记录标识、等级、适用条件、跳过条件、定位以及消息建议。新增静态估计注明单位、阈值和不确定因素。在两份语言文件里同步补充文案，保留素材名称和标识。规则层计算阈值与定位，语言文件只负责展示。
2. 在 [测试构造器](test/helpers/lottie.js) 上建立最小正例、反例及相等边界。使用真实 PNG 时，声明尺寸需与文件一致。对照[上游样本清单](test/real/README.md)添加可独立解释的断言，保留来源、许可及哈希，不提交业务文件。
3. 新增报告保留已有字段语义。图层、形状和蒙版检查核对全局报告和节点标注的一致性。相同原因在同一层合并，不能按名称合并不同坐标、多个蒙版或同名编组。完全不可见时优先提示图层用途，保留独立兼容性问题。
4. 与变更前的默认入口比较完整结果，列出每项新增、删除或文本变化的依据。检查输入未变、同文件重复调用一致、交换引用顺序不改变判断。避免直接将检测输出写成预期结果。
5. 对共享合成、子帧、循环引用和不可信尺寸设置上限。运行 `npm run benchmark` 时把检测成本和动画自身的播放表现分开记录。

## 发布正式版本

执行 `npm version patch --no-git-tag-version`，也可以按计划升级次版本或主版本。把 `package.json` 和 `package-lock.json` 一起提交到以 `main` 为目标的 PR。日常改动保留版本号即可，GitHub Actions 会在发布后创建标签。

[发布工作流](.github/workflows/release.yml) 会扫描密钥、检查代码、运行测试、构建并在独立目录中安装压缩包。PR 只做验证。推送到 `main` 且正式版本号升高时，`npm` 环境会通过 OIDC 发布同一份压缩包并生成来源证明。最后一步在发布对应的提交上创建 `vX.Y.Z` 标签和 GitHub Release。

发布或打标签失败时，解决原因后重新运行原工作流。若 npm 已存在该版本，压缩包的 SHA-512 必须一致。标签冲突或版本回退会中止发布。npm 受信任发布者绑定 `fancy-lottie/lottie-lint`、`release.yml` 和 `npm` 环境，部署来源仅限 `main`。

## 维护双语文档

GitHub 默认展示英文的 [README](README.md) 和[贡献指南](CONTRIBUTING.md)。更新时同步维护[中文项目说明](README.zh.md)和本文件，并检查顶部语言链接、示例输出和阈值。文档语言与运行时报告语言独立，省略语言参数时仍返回简体中文。

## 兼容性证据

下列链接指向真实样本相同的上游提交。核对特性时同时看字段解析、实际渲染路径和目标版本。某个引擎已有实现不能推导其他引擎的行为。

- iOS [图层模型](https://github.com/airbnb/lottie-ios/blob/501004ddd2b12f4c85c1c5590fe46dc2a39e10e6/Sources/Private/Model/Layers/LayerModel.swift) 处理缺省编号，[预合成渲染](https://github.com/airbnb/lottie-ios/blob/501004ddd2b12f4c85c1c5590fe46dc2a39e10e6/Sources/Private/CoreAnimation/Layers/PreCompLayer.swift) 包含时间重映射。
- Android [图层解析](https://github.com/airbnb/lottie-android/blob/05ea92e90381eb8a8ae06855ea2b74f322bebbec/lottie/src/main/java/com/airbnb/lottie/parser/LayerParser.java) 区分混合模式、自动定向和具体效果类型。
- Web [关键帧求值](https://github.com/airbnb/lottie-web/blob/bede03d25d232826e0c9dca1733d542d8a7754fb/player/js/utils/PropertyFactory.js) 体现当前帧 e 和下一帧 s 的关系。[重复器](https://github.com/airbnb/lottie-web/blob/bede03d25d232826e0c9dca1733d542d8a7754fb/player/js/utils/shapes/RepeaterModifier.js) 使用前序图形及向上取整的份数。

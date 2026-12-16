# 上游 Lottie 回归样本

本目录保存 120 个真实文件。每个 `.json.gz` 只对原始 JSON 字节做 gzip 压缩，解压后可以直接用 JSON.parse 读取。未改写时间、标识、形状、表达式或图片数据。测试只解析文件，不运行表达式，也不下载文件中的外部资源。

| 来源 | 数量 | 上游声明 |
| --- | ---: | --- |
| [Airbnb Lottie Android 快照测试](https://github.com/airbnb/lottie-android/tree/05ea92e90381eb8a8ae06855ea2b74f322bebbec/snapshot-tests/src/main/assets/Tests) | 70 | [Apache 2.0](android/LICENSE) |
| [Airbnb Lottie iOS 测试样本](https://github.com/airbnb/lottie-ios/tree/501004ddd2b12f4c85c1c5590fe46dc2a39e10e6/Tests/Samples) | 42 | [Apache 2.0](ios/LICENSE) |
| [Bodymovin / Lottie Web 测试动画](https://github.com/airbnb/lottie-web/tree/bede03d25d232826e0c9dca1733d542d8a7754fb/test/animations) | 8 | [MIT](web/LICENSE.md) |

[sources.json](sources.json) 按来源记录固定提交、原始文件路径和未压缩内容的 SHA-256。原文件地址由 repository、/blob/、commit 和 /path 拼接而成。目录内文件名取原始路径的末段，加上 .gz 后缀。版权和许可声明随上游仓库附带。样本只用于开发测试，npm 包的 files 白名单不包含本目录。

## 选择与断言

从三个固定提交的 JSON 中筛选有画布、时间轴和图层列表的文件，按解析后内容去重。优先保留共享预合成、嵌套、偏移、时间伸缩与重映射、蒙版和遮罩、文字与字形、内嵌图、渐变、三维、混合模式及异常引用。某些上游问题复现文件本来就存在断链或重复索引，不能以零报告作为通过条件。

运行 `npm test` 即可离线执行。每份文件校验来源哈希、输入不变性、同步返回结构及报告与节点的对应关系。[真实文件测试](../real.test.js) 还对代表性文件逐项核对预期帧区间、引用、蒙版模式和坐标。新增样本需要补充原始路径、校验值和针对新情形的断言。

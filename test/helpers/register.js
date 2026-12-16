// 旧测试加载器曾将 assert 改写成 power-assert，避免复用旧版转换结果。
require('@babel/register')({ cache: false });

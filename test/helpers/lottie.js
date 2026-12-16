// 每次构造新对象。时间以帧为单位，图层 ind 与报告中的数组下标有意不同。
export function prop(k) {
  return { a: 0, k };
}

export function layer(overrides = {}) {
  return {
    ddd: 0, ind: 7, ty: 3, nm: 'layer', sr: 1, st: 0, ip: 0, op: 75, bm: 0, ao: 0,
    ks: {
      o: prop(100), r: prop(0), p: prop([ 100, 100, 0 ]),
      a: prop([ 0, 0, 0 ]), s: prop([ 100, 100, 100 ]),
    },
    ...overrides,
  };
}

export function animation(layers = [ layer() ], assets = []) {
  return { v: '5.12.0', fr: 25, ip: 0, op: 75, w: 200, h: 200, ddd: 0, layers, assets };
}

// 外部图片只声明资源元数据，不伪造内嵌 PNG 的像素尺寸。
export function imageFile(w = 200, h = 200) {
  const image = { id: 'img', w, h, e: 0, u: 'images/', p: 'photo.png' };
  const photo = layer({ ty: 2, refId: image.id, nm: image.p });
  photo.ks.a = prop([ w / 2, h / 2, 0 ]);
  return animation([ photo ], [ image ]);
}

export function precomp(id, overrides = {}) {
  return layer({ ty: 0, refId: id, w: 200, h: 200, nm: id, ...overrides });
}

export function mask(mode) {
  const vertices = [[ 0, 0 ], [ 100, 0 ], [ 100, 100 ], [ 0, 100 ]];
  return {
    nm: 'mask', mode, inv: false, o: prop(100), x: prop(0),
    pt: prop({ c: true, v: vertices, i: vertices.map(() => [ 0, 0 ]), o: vertices.map(() => [ 0, 0 ]) }),
  };
}

// 保留真实导出的路径、渐变参数及编组变换，避免测试间共享 require 缓存中的对象。
export function gradientFile() {
  return JSON.parse(JSON.stringify(require('../case_data/gradient.json')));
}

import assert from 'assert';
import utils from '../src/utils';
import { animation, gradientFile, imageFile, layer, mask, precomp } from './helpers/lottie';

describe('静态资源与节点工具', () => {
  it('区分外部图片、预合成和空合成', () => {
    const image = imageFile().assets[0];
    const clip = { id: 'clip', layers: [ layer() ] };
    assert.strictEqual(utils.isImage(image), true);
    assert.strictEqual(utils.isImage(clip), false);
    assert.strictEqual(utils.isPrecomp(image), false);
    assert.strictEqual(utils.isPrecomp(clip), true);
    assert.strictEqual(utils.isPrecomp({ id: 'empty', layers: [] }), false);
    assert.throws(() => utils.isImage(null), Error);
    assert.throws(() => utils.isPrecomp(null), Error);
  });

  it('图层统计只计算定义，共用预合成不重复展开', () => {
    const { assets, layers } = imageFile();
    assets.push({ id: 'clip', layers });
    const input = animation([ precomp('clip'), precomp('clip', { ind: 8 }) ], assets);
    assert.strictEqual(utils.layersCount(input), 3);
    assert.strictEqual(utils.getAssetItemName(input, 'img'), 'photo.png');
    assert.strictEqual(utils.getAssetItemName(input, 'missing'), undefined);
  });

  it('根、预合成、图层、形状和蒙版使用各自数组的下标', () => {
    const shape = gradientFile().layers[0];
    const photo = imageFile().layers[0];
    photo.hasMask = true;
    photo.masksProperties = [ mask('a'), mask('f') ];
    const clip = { id: 'clip', layers: [ shape, photo ] };
    const input = animation([ precomp('clip') ], [ ...imageFile().assets, clip ]);
    assert.strictEqual(utils.getNode(input, { asset: -1 }), input);
    assert.strictEqual(utils.getNode(input, { asset: 1 }), clip);
    assert.strictEqual(utils.getNode(input, { asset: 1, layer: 1 }), photo);
    assert.strictEqual(utils.getNode(input, { asset: 1, layer: 0, shape: 0 }), shape.shapes[0]);
    assert.strictEqual(utils.getNode(input, { asset: 1, layer: 1, mask: 1 }), photo.masksProperties[1]);
  });
});

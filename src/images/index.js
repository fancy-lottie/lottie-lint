import inspectPng from './png';
import imageUsage, { hasMask } from './scale';

// lottie-compress 1.3.0 的 imageBlank 和 imageResize 默认边界。
const MIN_PIXELS = 30 * 30;
const MAX_REMAINING_AREA = 0.95;
const MAX_SCALE = 0.95;
const MIN_SAVED = 100;
const MIB = 1024 * 1024;

function embedded(p) {
  const match = /^data:image\/([\w.+-]+);base64,/i.exec(p);
  if (!match) return null;
  const data = p.slice(match[0].length).replace(/\s/g, '');
  if (!data || data.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  const payload = data.replace(/=+$/, '');
  if (payload.length % 4 === 1 || (data !== payload && data.length % 4)) return null;
  return { format: match[1].toLowerCase(), data, payload, bytes: Math.floor(payload.length * 3 / 4) };
}

function pixelAdvice(pixels, area, usage, add, locale) {
  const { visible, opacity, width, height } = pixels;
  if (!visible) {
    add('transparent_image', locale.transparent_image);
  } else if (opacity !== null) {
    add('solid_color_image', locale.solid_color_image((opacity * 100 / 255).toFixed(1)));
  } else {
    const saved = area - width * height;
    if (saved > MIN_SAVED && width * height / area < MAX_REMAINING_AREA) {
      const message = locale.crop(width, height, saved, (saved * 100 / area).toFixed(1));
      if (usage.masked) {
        add('warn_image_has_blank_width_mask', message + locale.masked, 'warn');
      } else {
        const suggestion = usage.simple ? locale.cropAuto : locale.cropManual;
        add('info_image_has_blank', message + suggestion);
      }
    } else if (area >= MIN_PIXELS && visible / area <= 0.05) {
      add('sparse_image', locale.sparse_image(visible, (visible * 100 / area).toFixed(2)));
    }
  }
}

export default function checkImages(json, analysis, reports, transparent) {
  const { locale } = analysis;
  const assets = json.assets || [];
  if (!assets.some(asset => asset.p)) return;
  const usage = imageUsage(analysis);
  const seen = new Map();
  let count = 0;
  let totalPixels = 0;
  let totalBytes = 0;
  let imageBudget = 256;
  let pixelBudget = 12 * MIB;
  let byteBudget = 8 * MIB;

  assets.forEach(({ id, w, h, p, layers }, asset) => {
    const item = usage.get(asset);
    const area = w * h;
    if (layers || typeof p !== 'string' || !p || !Number.isSafeInteger(w) || !Number.isSafeInteger(h) ||
      w <= 0 || h <= 0 || !Number.isSafeInteger(area)) return;
    const refs = analysis.uses.get(id) || [];
    if (item) item.masked = refs.some(ref => hasMask(ref.layer));
    const name = locale.imageName(refs.length === 1 && refs[0].layer.nm || id);
    const add = (rule, message, type = 'info') => reports.push({ rule, type, name, message, element: { asset } });
    count++;
    totalPixels += area;
    const image = embedded(p);
    let pixels;
    if (image) {
      totalBytes += image.bytes;
      const first = seen.get(image.payload);
      if (first) {
        add('duplicate_image', locale.duplicate_image(first.id, image.bytes, first.w === w && first.h === h));
        // 首份未参与播放时，仍需检查当前实际使用的图片。
        if (first.used || !item) return;
        first.used = true;
      } else {
        seen.set(image.payload, { id, w, h, used: !!item });
      }
      if (item && image.format === 'png' && imageBudget > 0 && area <= 4 * MIB &&
        area <= pixelBudget && image.bytes <= byteBudget) {
        imageBudget--;
        pixelBudget -= area;
        byteBudget -= image.bytes;
        pixels = inspectPng(image.data, w, h);
        if (pixels) {
          if (!pixels.visible) transparent.add(p);
          pixelAdvice(pixels, area, item, add, locale);
          if (!pixels.visible || pixels.opacity !== null) return;
        }
      }
    }

    if (item && area >= MIN_PIXELS && item.scale > 0 && item.scale < MAX_SCALE && !item.masked) {
      const width = Math.ceil(w * item.scale);
      const height = Math.ceil(h * item.scale);
      if (width === w && height === h) return;
      const ratio = Math.ceil(item.scale * 10000) / 100;
      const resizable = pixels && item.simple && Math.round(w * item.scale) && Math.round(h * item.scale);
      add('info_image_oversize', locale.info_image_oversize(ratio, width, height, resizable));
    }
  });

  // 全部图片定义各统计一次，包括未使用的图片，不随图层实例数增加。
  if (count > 1 && totalPixels * 4 >= 8 * MIB) {
    reports.push({
      rule: 'total_image_memory', type: 'info', name: locale.images, element: { asset: -1 },
      message: locale.total_image_memory(count, (totalPixels * 4 / MIB).toFixed(2), totalBytes),
    });
  }
}


import semver from 'semver';
import getLocale from './locales';
import utils from './utils';
import { makeReport, attach, maskReport } from './rules';
import analyzeReferences from './references';
import checkImages from './images';
import checkLifetime from './lifetime';
import shapeAdvice from './shapes';
import compositionAdvice from './composition';
import coverageAdvice from './images/coverage';

const { layerMapping } = utils;
const RootElement = { asset: -1 };
const analyses = new WeakMap();

export default class LottieLint {
  constructor(jsonData, language = 'zh') {
    this.json = JSON.parse(JSON.stringify(jsonData));
    this.reports = [];
    this.init(getLocale(language));
  }

  init(locale = analyses.get(this).locale) {
    const version = semver.valid(this.json.v);
    const checkFormat = version && semver.gte(version, '5.5.0') && semver.lte(version, '5.6.8');
    const analysis = analyzeReferences(this.json, checkFormat, locale);
    analyses.set(this, analysis);
    if (version) {
      this.checkVersion();
      this.checkOldFormat();
    }
    this.checkAttrIndIsUndefined();
    this.checkFonts();
    // 在旧版返回副本补齐名义 op 之前读取素材本身的时间边界。
    const areas = [];
    const composition = compositionAdvice(analysis, areas);
    this.checkLayers(this.json.layers, { asset: -1 });
    this.checkAssets();
    this.checkImageRAM();
    for (const report of analysis.reports) {
      if (report.element.layer !== undefined) {
        utils.getNode(this.json, report.element).reports.push(report);
      }
      this.reports.push(report);
    }
    const transparent = new Set();
    checkImages(this.json, analysis, this.reports, transparent);
    checkLifetime(analysis, this.reports);
    if (composition) this.reports.push(composition);
    const coverage = coverageAdvice(areas, transparent, locale);
    if (coverage) this.reports.push(coverage);
  }

  checkVersion() {
    const { locale } = analyses.get(this);
    if (!semver.gte(this.json.v, '4.4.0')) {
      const report = makeReport(locale, 'bodymovin_version', locale.risk, RootElement);
      report.parentElement = RootElement;
      this.reports.push(report);
      this.json.reports = [ report ];
    }
  }

  checkOldFormat() {
    const { locale, checkFormat, animated, hasEnd } = analyses.get(this);
    if (checkFormat && animated && !hasEnd) {
      const report = makeReport(locale, 'warn_old_json_format', locale.risk, RootElement);
      this.reports.push(report);
      this.json.reports = [ report ];
    }
  }

  checkAttrIndIsUndefined() {
    const { locale, missingIndex } = analyses.get(this);
    if (missingIndex) {
      const report = makeReport(locale, 'error_attr_ind_isUndefined', locale.risk, RootElement);
      this.reports.push(report);
      this.json.reports = [ report ];
    }
  }

  checkFonts() {
    const { locale } = analyses.get(this);
    const fonts = this.json.fonts || {};
    if (Array.isArray(fonts.list) && fonts.list.length) {
      this.reports.push(makeReport(locale, 'warn_fonts_json', locale.risk, RootElement));
    }
  }

  // 排查超大图层
  checkImageRAM() {
    const { locale, uses } = analyses.get(this);
    (this.json.assets || []).forEach(asset => {
      const { p, w, h, id } = asset;
      if (p) {
        const ram = w * h;
        if (ram >= 1024 * 1024) {
          const report = {
            message: locale.large_image_oom(1024),
            type: 'info',
            rule: 'large_image_oom',
            name: utils.getAssetItemName(this.json, id, uses),
            element: RootElement,
          };
          if (ram >= 1536 * 1536) {
            report.message = locale.large_image_oom(1536);
            report.type = 'warn';
          }
          if (ram >= 2048 * 2048) {
            report.message = locale.large_image_oom(2048);
            report.type = 'error';
          }
          this.reports.push(report);
        }
      }
    });
  }

  // 层的分解
  checkLayers(layers, parentElement) {

    // 对assets里面对对象的ip op 进行校正
    const analysis = analyses.get(this);
    const { locale } = analysis;
    const parentNode = utils.getNode(this.json, parentElement);
    if (parentElement.asset !== -1 && parentNode.op === undefined) {
      parentNode.ip = 0;
      parentNode.op = utils.getAssetItemOp(this.json, parentNode.id, analysis.uses);
    }

    layers.forEach((layer, index) => {
      layer.reports = [];
      const element = {
        ...parentElement,
        layer: index,
      };

      const add = (rule, detail) => {
        attach(this.reports, layer, makeReport(locale, rule, layer.nm, element, detail));
      };
      // 保留旧版报告顺序，提前出场和延迟进场在原位置分别处理。
      const reason = analysis.invalid(parentElement.asset, layer);
      if (reason && reason !== 'early') {
        add('error_invalid_layer', locale.invalidLayer[reason]);
      }
      const { ks, ty, bm } = layer;
      if (ks && ty === 2 && !ks.s) add('incompatible_keyframes_size_undefined');
      if (layer.sr && layer.sr !== 1) add('incompatible_sr_not_100');
      if (bm !== undefined && bm !== layerMapping.blendModeType.normal) {
        const label = locale.blendModes[bm];
        add('incompatible_bm', locale.incompatible_bm(typeof label === 'string' ? label : 'bm=' + bm));
      }
      if (reason === 'early') add('error_invalid_layer', locale.invalidLayer.early);
      if (!reason && ty === layerMapping.LayerType.Solid) add('warn_layertype_solid');
      if (ty === layerMapping.LayerType.Shape && analysis.active(parentElement.asset, layer)) {
        const advice = shapeAdvice(layer, locale);
        if (advice) add('info_layertype_shape', advice);
      }
      if (ty === layerMapping.LayerType.Precomp && layer.tm) add('incompatible_time_remap');
      if (utils.hasMatte(layer)) add('warn_matte_not_suggested');
      if (ks && (ks.rx || ks.ry || ks.rz || ks.or)) add('incompatible_3d_attr');
      if (layer.ao) add('incompatible_auto_orient');
      const masks = layer.masksProperties;
      if (!reason && layer.hasMask && (!Array.isArray(masks) || masks.some(m => m && m.mode !== 'n' && !m.hd))) {
        add('info_mask_mode');
      }
      if (Array.isArray(masks)) {
        masks.forEach((mask, j) => {
          const report = mask && maskReport(locale, mask.mode, layer.nm, { ...element, mask: j });
          if (report) attach(this.reports, layer, report);
        });
      }
      if (layer.ef && layer.ef.length) add('incompatible_layer_effects');

      // 兼容性检查独立于复杂度阈值。
      if (layer.shapes) {
        this.checkShapes(layer.shapes, element);
      }
    });
  }

  checkAssets() {
    const assets = this.json.assets || [];
    assets.forEach((asset, index) => {
      if (!utils.isPrecomp(asset)) return;
      this.checkLayers(asset.layers, { asset: index });
    });
  }

  /**
   * 对形状类型的遍历
   * @param {*} shapes 形状对象
   * @param {*} parentElement 父节点
   * @param {*} isGroup 是否是“编组”
   */
  checkShapes(shapes, parentElement, isGroup) {
    if (!Array.isArray(shapes)) return;
    const { locale } = analyses.get(this);
    const stack = [{ items: shapes, parent: parentElement, nested: isGroup, index: 0 }];
    while (stack.length) {
      const frame = stack[stack.length - 1];
      if (frame.index === frame.items.length) {
        stack.pop();
        continue;
      }
      const i = frame.index++;
      const shape = frame.items[i];
      if (!shape || typeof shape !== 'object') continue;
      shape.reports = [];
      if (![ 'gr', 'gf', 'gs', 'rd' ].includes(shape.ty)) continue;
      const element = frame.nested ? { ...frame.parent, groupIt: i } : { ...frame.parent, shape: i };
      const path = utils.trackShape(element, frame.parent, frame.nested);
      if (shape.ty === 'gr') {
        if (Array.isArray(shape.it)) stack.push({ items: shape.it, parent: element, nested: true, index: 0 });
        continue;
      }
      const location = path.length > 1 ? locale.location('shapes[' + element.shape + ']' + path.map(n => '.it[' + n + ']').join('')) : '';
      const add = rule => attach(this.reports, shape, makeReport(locale, rule, shape.nm, element, undefined, location));
      if (shape.ty === 'gf' || shape.ty === 'gs') {
        const gradient = shape.g && shape.g.k && shape.g.k.k;
        if (Array.isArray(gradient) && gradient.length === 8 && gradient.join(',') === '0,1,1,1,1,0,0,0') {
          add('warn_gradient_warn');
        }
      }
      if (shape.ty === 'gs') add('incompatible_gradient_strokes');
      if (shape.ty === 'rd' && shape.r && shape.r.k !== 0) add('incompatible_rounded_corners');
    }
  }

  getResult() {
    return {
      json: this.json,
      reports: this.reports,
    };
  }
}

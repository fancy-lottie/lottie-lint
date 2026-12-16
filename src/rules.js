// 保留 1.2.0 报告等级和平台字段。平台是需要复核的目标，JSON 不能确定客户端版本。
const definitions = {
  bodymovin_version: [ 'warn' ],
  warn_old_json_format: [ 'incompatible', [ 'iOS', 'Web', 'Android' ]],
  error_attr_ind_isUndefined: [ 'error', [ 'iOS' ]],
  warn_fonts_json: [ 'warn', [ 'Android' ]],
  incompatible_keyframes_size_undefined: [ 'incompatible', [ 'iOS' ]],
  incompatible_sr_not_100: [ 'incompatible', [ 'iOS', 'Android', 'Web' ]],
  incompatible_bm: [ 'incompatible', [ 'Android' ]],
  incompatible_time_remap: [ 'incompatible', [ 'iOS' ]],
  incompatible_3d_attr: [ 'incompatible', [ 'iOS', 'Android' ]],
  incompatible_auto_orient: [ 'incompatible', [ 'Web', 'Android' ]],
  incompatible_layer_effects: [ 'incompatible', [ 'Android', 'iOS' ]],
  incompatible_gradient_strokes: [ 'incompatible', [ 'iOS' ]],
  incompatible_rounded_corners: [ 'incompatible', [ 'iOS', 'Android' ]],
  warn_gradient_warn: [ 'warn' ],
  warn_layertype_solid: [ 'warn' ],
  warn_matte_not_suggested: [ 'error' ],
  info_mask_mode: [ 'info' ],
  error_invalid_layer: [ 'error' ],
  info_layertype_shape: [ 'info' ],
};

const masks = {
  i: [ 'Web' ],
  l: [ 'Web', 'Android', 'iOS' ],
  d: [ 'Web', 'Android', 'iOS' ],
  f: [ 'Web', 'iOS' ],
};

export function maskReport(locale, mode, name, element) {
  if (!Object.prototype.hasOwnProperty.call(masks, mode)) return;
  const platforms = masks[mode];
  return {
    message: locale.mask(mode),
    type: 'incompatible', incompatible: platforms.slice(), rule: 'incompatible_mask_mode', name, element,
  };
}

export function makeReport(locale, rule, name, element, detail, suffix = '') {
  const [ type, platforms ] = definitions[rule];
  const report = { message: (detail || locale[rule]) + suffix, type, rule, name, element };
  if (platforms) report.incompatible = platforms.slice();
  return report;
}

export function attach(reports, node, report) {
  node.reports.push(report);
  reports.push(report);
}

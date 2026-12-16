export default {
  bodymovin_version: 'This file predates Bodymovin 4.4.0. Export it with a newer plugin and compare the result.',
  warn_old_json_format: 'This 5.5.0–5.6.8 export omits keyframe end values (e). Check whether older players can infer them from the next keyframe.',
  error_attr_ind_isUndefined: 'A layer is missing ind. Assign a unique index within the composition, verify parent links and test parsing on older iOS players.',
  warn_fonts_json: 'The file lists fonts. Check font availability, glyph coverage and fallback fonts on Android.',
  incompatible_keyframes_size_undefined: 'This image layer has no scale property (ks.s). Check whether the target iOS player applies the default scale.',
  incompatible_sr_not_100: 'Time stretch differs from 100%. Verify playback timing on the target players.',
  incompatible_time_remap: 'This precomposition uses time remapping. Verify keyframe timing in the target iOS player and renderer.',
  incompatible_3d_attr: 'This layer uses 3D transforms. Check rotation and projection on iOS and Android.',
  incompatible_auto_orient: 'Auto-orient is enabled. Check the orientation along the motion path on Web and Android.',
  incompatible_layer_effects: 'Check support for each layer effect in the target iOS and Android players.',
  incompatible_gradient_strokes: 'This layer uses a gradient stroke. Check the stroke in the target iOS player and renderer.',
  incompatible_rounded_corners: 'This layer uses a rounded corners modifier. Check the path corners on iOS and Android.',
  warn_gradient_warn: 'This gradient has just two stops, white and black. Confirm the colors match the design.',
  warn_layertype_solid: 'Check the size and active range of this solid layer for redundant background overlap.',
  warn_matte_not_suggested: 'This layer uses a track matte. Check its bounds and timing, and preserve required matte links.',
  info_mask_mode: 'Consider simplifying mask outlines or merging duplicate masks on this layer.',
  risk: 'Risk',
  layer: n => `Layer ${n}`,
  location: path => ` (${path})`,
  blendModes: [ 'Normal', 'Multiply', 'Screen', 'Overlay', 'Darken', 'Lighten', 'Color Dodge', 'Color Burn',
    'Hard Light', 'Soft Light', 'Difference', 'Exclusion', 'Hue', 'Saturation', 'Color', 'Luminosity' ],
  incompatible_bm: mode => `Check the ${mode} blend mode on the target Android version.`,
  mask(mode) {
    const labels = { i: 'Intersect', l: 'Lighten', d: 'Darken', f: 'Difference' };
    return `Check the ${labels[mode]} mask mode in the target player and renderer.`;
  },
  invalidLayer: {
    late: 'This layer starts at or after the end of playback. Consider removing it.',
    early: 'This layer ends at or before the start of playback. Consider removing it.',
    gap: 'This layer falls outside all active intervals of this composition. Check its timing.',
    empty: 'This layer ends at or before its start. Check its in and out points.',
  },

  error_duplicate_asset_id: id => `Duplicate asset id “${id}”. Assign unique IDs and check references.`,
  error_duplicate_layer_ind: ind => `Duplicate layer ind “${ind}” in this composition. Check parent links.`,
  error_invalid_ref_id(refId, precomp) {
    if (refId === undefined) return 'This layer is missing refId. Check its asset reference.';
    return `No ${precomp ? 'precomposition' : 'image'} matches refId “${refId}”. Check the asset reference.`;
  },
  error_invalid_parent: parent => `No parent layer has ind ${parent} in this composition. Check the parent field.`,
  error_parent_cycle: 'The parent links form a cycle. Check the parent fields.',
  error_precomp_cycle: id => `Precomposition “${id}” is part of a reference cycle. Check refId links.`,
  unused_asset: id => `No layer references asset “${id}”. Check whether it can be removed.`,
  unreachable_asset: id => `Only layers unreachable from the main composition reference asset “${id}”. Check whether it can be removed.`,

  images: 'Image assets',
  imageName: name => 'Image asset - ' + name,
  coverage: 'Image coverage',
  large_image_oom: size => `The image has at least ${size}×${size} pixels in total. Check its decoded memory cost.`,
  transparent_image: 'Every pixel is transparent. Check parent links, track mattes and placeholder use before removing this image.',
  solid_color_image: opacity => `This image has a single color at ${opacity}% opacity. Consider a rectangle of the same size and opacity.`,
  crop: (width, height, saved, percent) => `Cropping transparent borders to ${width}×${height} would remove ${saved} pixels (${percent}%). `,
  masked: 'This image has a mask. Check the mask coordinates manually.',
  cropAuto: 'Consider imageBlank in lottie-compress.',
  cropManual: 'Check the anchor point and related layers manually.',
  sparse_image: (visible, percent) => `Visible pixels total ${visible} (${percent}%). Cropping would save little space. Review the image layout.`,
  duplicate_image(id, bytes, sameSize) {
    const note = sameSize ? 'Check references and consider sharing one asset.' : 'The declared dimensions differ. Check the layout first.';
    return `The embedded data matches asset “${id}”, duplicating about ${bytes} bytes. ` + note;
  },
  info_image_oversize(ratio, width, height, resizable) {
    const suggestion = resizable ? 'Consider imageResize in lottie-compress.' : 'Check export dimensions and sharpness manually.';
    return `Estimated maximum scale is at most ${ratio}% at composition size. Consider ${width}×${height}. ` + suggestion;
  },
  total_image_memory: (count, mib, bytes) =>
    `Decoding all ${count} images as RGBA8 would take about ${mib} MiB. Embedded images contain ${bytes} bytes. Review large images and duplicates first.`,
  image_coverage: (start, end, peak) =>
    `During main composition frames [${start}, ${end}), estimated image area totals ${peak} times the canvas area, counting overlaps. Check large overlapping images and layer timing.`,

  visibility({ ranges, duration, hidden, opacity, scale, partial, precomp }) {
    const count = duration ? ` (about ${duration} frames in the main composition)` : '';
    const reasons = [];
    if (opacity) reasons.push('opacity is zero');
    if (scale) reasons.push('scale is zero on both axes');
    const reason = hidden ? 'the layer is hidden' : reasons.join(' or ');
    const suggestion = partial ? 'Consider trimming the ends while preserving transitions and the middle section.' :
      'The layer is invisible throughout playback. Check whether it is needed.';
    return `During active portions of local frames ${ranges.join(', ')}${count}, ${reason}. ` + suggestion +
      (precomp ? ' Also check for audio in the precomposition.' : '');
  },
  constant: path => path + ' stays constant and could be static',
  outside: (path, n) => `${path} has ${n} keyframes outside the active range`,
  repeated: (path, n) => `${path} has ${n} intermediate keyframe${n === 1 ? '' : 's'} in constant segments`,
  redundant_keyframes: parts => parts.join('. ') + '. Preserve interpolation at the boundaries and verify the animation.',
  dense_keyframes: paths => `Dense sampling on ${paths.join(', ')} spans at least 30 consecutive intervals of one frame or less. Check the curves before downsampling.`,
  exportData: 'Export data',
  precision: n => n + ' values with more than three decimal places',
  markers: n => n + ' export markers (n / mn)',
  export_attributes: parts => parts.join(' and ') + '. Check precision and marker dependencies before using getMiniAttr in lottie-compress.',

  advice: (facts, actions) => facts.join(', ') + '. Consider ' + actions.join(', ') + '.',
  shapes: (n, vertices) => `${n} shape${n === 1 ? '' : 's'}` + (vertices ? ` with ${vertices} vertices` : ''),
  simplifyPath: 'simplifying the path',
  mergeShapes: 'merging shapes with the same style or simplifying paths',
  morphs: (n, samples) => `${n} morphing path${n === 1 ? '' : 's'} with ${samples} keyframes`,
  checkSamples: 'reviewing the morph sampling rate',
  mergeMorphs: 'merging paths that morph together',
  repeater: (n, capped, vertices) => (capped ? 'repeater estimate capped at ' : 'repeaters expand to about ') + n + (vertices ? ' vertices' : ' shapes'),
  reduceCopies: 'reducing repeater copies',
  stops: n => n + ' gradient stops',
  mergeStops: 'combining similar stops',
  trims: n => n + ' Trim Paths operators',
  shareTrims: 'sharing Trim Paths operators',
  groups: n => n + ' levels of nested groups',
  mergeGroups: 'merging groups without independent transforms',
  masks: (n, vertices) => `${n} mask${n === 1 ? '' : 's'} with ${vertices} vertices`,
  simplifyMasks: 'simplifying mask outlines',
  preserveMattes: 'preserving track matte links',

  composition: 'Composition structure',
  definitions: n => `${n} layer definition${n === 1 ? '' : 's'}`,
  expanded: (n, capped) => (capped ? 'layer instance estimate capped at ' + n : n + ' layer instances in the main composition after expansion'),
  depth: n => n + ' levels of nested precompositions',
  mergeComps: 'merging intermediate compositions without independent animation',
  shared: (id, asset, n, capped) => `precomposition “${id}” (assets[${asset}]) ` + (capped ? `reaches the limit of ${n} instances` : `has ${n} instances`),
  reviewCopies: 'reviewing the need for repeated instances',
  peak: (n, frame) => `peak of ${n} simultaneously active layer instance${n === 1 ? '' : 's'}` + (n ? ` (first at main composition frame ${frame})` : ''),
  reviewOverlap: 'checking layers that start together or overlap for long periods',
  simplifyLayers: 'simplifying the layer structure',
};

/** Expo's Babel preset drives both the native bundles and the web target. */
module.exports = function babelConfig(api) {
  api.cache(true);
  return { presets: ['babel-preset-expo'] };
};

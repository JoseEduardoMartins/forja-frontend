const { withAndroidManifest } = require('expo/config-plugins');

/** Libera http no Android, só na build das jornadas (veja app.config.js). */
module.exports = function withE2eCleartext(config) {
  return withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (!application) throw new Error('AndroidManifest sem <application>');
    application.$['android:usesCleartextTraffic'] = 'true';
    return mod;
  });
};

// Signs release builds with the permanent upload key when CI provides it
// (env SETTLE_KEYSTORE_PATH / SETTLE_KEYSTORE_PASSWORD / SETTLE_KEY_ALIAS).
// Without those, release builds fall back to the debug key (test builds only).
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes('SETTLE_KEYSTORE_PATH')) return cfg;
    g = g.replace(
      /signingConfigs \{\n(\s+)debug \{/,
      (m, indent) =>
        `signingConfigs {\n${indent}release {\n` +
        `${indent}    if (System.getenv('SETTLE_KEYSTORE_PATH')) {\n` +
        `${indent}        storeFile file(System.getenv('SETTLE_KEYSTORE_PATH'))\n` +
        `${indent}        storePassword System.getenv('SETTLE_KEYSTORE_PASSWORD')\n` +
        `${indent}        keyAlias System.getenv('SETTLE_KEY_ALIAS') ?: 'settle-upload'\n` +
        `${indent}        keyPassword System.getenv('SETTLE_KEYSTORE_PASSWORD')\n` +
        `${indent}        storeType 'pkcs12'\n` +
        `${indent}    }\n` +
        `${indent}}\n${indent}debug {`
    );
    g = g.replace(
      /(release \{\n(?:\s*\/\/.*\n)*\s*)signingConfig signingConfigs\.debug/,
      `$1signingConfig System.getenv('SETTLE_KEYSTORE_PATH') ? signingConfigs.release : signingConfigs.debug`
    );
    cfg.modResults.contents = g;
    return cfg;
  });
};

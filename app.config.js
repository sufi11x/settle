// Extends app.json: version code comes from the CI run number so every build can be
// uploaded to Google Play (each upload needs a higher versionCode).
// SETTLE_PRO_UNLOCKED=1 makes a test build with every Pro feature switched on.
module.exports = ({ config }) => {
  const run = parseInt(process.env.VERSION_CODE || '0', 10);
  return {
    ...config,
    version: process.env.APP_VERSION || config.version,
    android: { ...config.android, versionCode: run > 0 ? run : config.android.versionCode },
    plugins: [...(config.plugins || []), './plugins/withReleaseSigning'],
    extra: { ...(config.extra || {}), proUnlocked: process.env.SETTLE_PRO_UNLOCKED === '1' },
  };
};

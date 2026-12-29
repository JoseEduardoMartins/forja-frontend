const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);
// Migrações do Drizzle (src/data/local/migrations) importam os arquivos .sql.
config.resolver.sourceExts.push('sql');

module.exports = withNativeWind(config, { input: './global.css' });

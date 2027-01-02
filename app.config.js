// A configuração fica no app.json. Aqui só entram duas regras:
// - numa build do EAS (EAS_BUILD_PROFILE definido), as variáveis precisam servir para um app
//   publicado (plugins/release-env.js, decisão 169);
// - a build das jornadas do Maestro (FORJA_E2E=1) fala com o Supabase local do emulador por http
//   (decisão 161), o que o Android bloqueia sem liberar o tráfego sem TLS.
const { releaseEnvProblems } = require('./plugins/release-env');

module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE) {
    const problems = releaseEnvProblems(process.env);
    if (problems.length > 0) {
      throw new Error(
        `Build ${process.env.EAS_BUILD_PROFILE} recusada:\n- ${problems.join('\n- ')}`,
      );
    }
  }
  if (process.env.FORJA_E2E !== '1') return config;
  return { ...config, plugins: [...(config.plugins ?? []), './plugins/with-e2e-cleartext'] };
};

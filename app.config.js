// A configuração fica no app.json. Só a build das jornadas do Maestro (FORJA_E2E=1) muda: ela
// fala com o Supabase local do emulador por http (decisão 156), o que o Android bloqueia sem
// liberar o tráfego sem TLS. As builds de preview e produção nunca ligam isso.
module.exports = ({ config }) => {
  if (process.env.FORJA_E2E !== '1') return config;
  return { ...config, plugins: [...(config.plugins ?? []), './plugins/with-e2e-cleartext'] };
};

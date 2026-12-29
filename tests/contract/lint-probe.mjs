// Roda o ESLint do projeto sobre trechos de código e devolve as regras violadas.
// Uso: echo '[{"filePath":"src/domain/x.ts","code":"..."}]' | node tests/contract/lint-probe.mjs
import { ESLint } from 'eslint';

const input = await new Promise((resolve) => {
  let data = '';
  process.stdin.on('data', (chunk) => (data += chunk));
  process.stdin.on('end', () => resolve(data));
});

const cases = JSON.parse(input);
const eslint = new ESLint({ cwd: process.cwd() });
const results = [];
for (const { filePath, code } of cases) {
  const [result] = await eslint.lintText(code, { filePath });
  results.push(
    (result?.messages ?? []).map((m) => ({
      ruleId: m.ruleId,
      message: m.message,
      fatal: m.fatal ?? false,
    })),
  );
}
process.stdout.write(JSON.stringify(results));

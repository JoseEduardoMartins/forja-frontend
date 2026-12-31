// Lê o relatório do Stryker e avisa quando a nota de mutação do domínio fica abaixo da meta
// (MUT-01: 80%, por enquanto só como alerta; o script não falha).
import { readFileSync } from 'node:fs';

const TARGET = 80;
const file = process.argv[2] ?? 'reports/mutation/mutation.json';
const report = JSON.parse(readFileSync(file, 'utf8'));

const count = { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0 };
const byFile = [];
for (const [name, { mutants }] of Object.entries(report.files)) {
  const local = { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0 };
  for (const m of mutants) if (m.status in local) local[m.status] += 1;
  for (const k of Object.keys(count)) count[k] += local[k];
  const valid = local.Killed + local.Timeout + local.Survived + local.NoCoverage;
  if (valid > 0) byFile.push([name, ((local.Killed + local.Timeout) / valid) * 100]);
}
const valid = count.Killed + count.Timeout + count.Survived + count.NoCoverage;
const score = valid === 0 ? 0 : ((count.Killed + count.Timeout) / valid) * 100;

console.log(`Nota de mutação do domínio: ${score.toFixed(1)}% (meta ${TARGET}%)`);
console.log(JSON.stringify(count));
for (const [name, s] of byFile.sort((a, b) => a[1] - b[1]))
  console.log(`${s.toFixed(1).padStart(6)}%  ${name}`);
if (score < TARGET) {
  console.log(
    `::warning title=Mutação abaixo da meta::${score.toFixed(1)}% em src/domain (meta ${TARGET}%)`,
  );
}

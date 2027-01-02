// Confere no Postgres local o que as jornadas deixaram (E2E-01 e E2E-03 / SIN-23).
//   node scripts/e2e-check.mjs <RUN_ID> [01] [03]
// Lê DB_URL de `supabase status` no forja-backend e recusa qualquer banco que não seja desta
// máquina: dados fictícios, nunca produção. Sem jornada informada, confere as duas.
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const [runId, ...wanted] = process.argv.slice(2);
if (!runId) {
  console.error('Uso: node scripts/e2e-check.mjs <RUN_ID> [01] [03]');
  process.exit(1);
}
const journeys = wanted.length > 0 ? wanted : ['01', '03'];

const backend = resolve(
  process.env.FORJA_BACKEND_DIR ?? join(import.meta.dirname, '..', '..', 'forja-backend'),
);
const status = JSON.parse(
  execFileSync('npx', ['supabase', 'status', '-o', 'json'], { cwd: backend, encoding: 'utf8' }),
);
const dbUrl = status.DB_URL;
if (!dbUrl || !['127.0.0.1', 'localhost'].includes(new URL(dbUrl).hostname)) {
  console.error('Recusado: o banco não é o Supabase local.');
  process.exit(1);
}

/** Uma linha do resultado, com o e-mail passado como variável do psql (nunca no texto do SQL). */
function query(sql, email) {
  return execFileSync(
    'psql',
    [dbUrl, '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-v', `email=${email}`],
    {
      input: sql,
      encoding: 'utf8',
    },
  ).trim();
}

const USER = `(select id from auth.users where email = :'email')`;

const CHECKS = {
  '01': [
    [
      'E2E-01: a conta e o treino concluído chegaram ao servidor',
      `select count(*) from public.workout_sessions
        where user_id = ${USER} and status = 'completed' and deleted_at is null;`,
      (v) => Number(v) === 1,
    ],
    [
      'E2E-01: há um aumento aceito',
      `select count(*) from public.progression_suggestions
        where user_id = ${USER} and action = 'increase' and status = 'accepted';`,
      (v) => Number(v) >= 1,
    ],
    [
      'E2E-01: o próximo treino traz o valor aceito',
      `select count(*) from public.progression_suggestions s
         join public.workout_exercises we on we.id = s.workout_exercise_id
        where s.user_id = ${USER} and s.action = 'increase' and s.status = 'accepted'
          and case s.variable
                when 'load' then we.target_load_kg = s.suggested_value
                when 'reps' then we.reps_max = s.suggested_value
                when 'time' then we.duration_max_s = s.suggested_value
              end is not true;`,
      (v) => Number(v) === 0,
    ],
  ],
  '03': [
    [
      'E2E-03: o treino feito no modo avião chegou uma vez só',
      `select count(*) from public.workout_sessions
        where user_id = ${USER} and status = 'completed' and deleted_at is null;`,
      (v) => Number(v) === 1,
    ],
    [
      'E2E-03: nenhuma sessão ficou em andamento no servidor',
      `select count(*) from public.workout_sessions
        where user_id = ${USER} and status = 'in_progress';`,
      (v) => Number(v) === 0,
    ],
    [
      'E2E-03: o exercício tirado do plano no modo avião chegou como removido',
      `select count(*) from public.workout_exercises
        where user_id = ${USER} and deleted_at is not null;`,
      (v) => Number(v) >= 1,
    ],
    [
      'SIN-23: as séries da sessão chegaram',
      `select count(*) from public.session_sets ss
         join public.session_exercises se on se.id = ss.session_exercise_id
         join public.workout_sessions ws on ws.id = se.session_id
        where ws.user_id = ${USER} and ss.deleted_at is null;`,
      (v) => Number(v) >= 1,
    ],
  ],
};

let failed = 0;
for (const journey of journeys) {
  const email = `e2e-${journey}-${runId}@exemplo.test`;
  const checks = CHECKS[journey];
  if (!checks) {
    console.error(`Jornada sem conferência: ${journey}`);
    process.exit(1);
  }
  for (const [name, sql, ok] of checks) {
    const value = query(sql, email);
    const passed = ok(value);
    if (!passed) failed += 1;
    console.warn(`${passed ? 'ok ' : 'FALHOU'} ${name} (${value})`);
  }
}
process.exit(failed === 0 ? 0 : 1);

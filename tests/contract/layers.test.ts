/**
 * @jest-environment node
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * As fronteiras entre camadas vivem na configuração do ESLint. Estes testes rodam o ESLint real
 * sobre trechos proibidos e permitidos: se alguém afrouxar a regra, eles falham.
 */
type LintCase = { filePath: string; code: string };
type LintMessage = { ruleId: string | null; message: string; fatal: boolean };

const projectRoot = join(__dirname, '..', '..');

function lint(cases: LintCase[]): LintMessage[][] {
  const output = execFileSync(process.execPath, [join(__dirname, 'lint-probe.mjs')], {
    cwd: projectRoot,
    input: JSON.stringify(cases),
    encoding: 'utf8',
  });
  return JSON.parse(output) as LintMessage[][];
}

const layerRules = ['import/no-restricted-paths', 'no-restricted-imports'];
const clockRules = ['no-restricted-properties', 'no-restricted-syntax'];

function violations(messages: LintMessage[], rules: string[]): string[] {
  return messages
    .filter((m) => m.ruleId !== null && rules.includes(m.ruleId))
    .map((m) => m.ruleId!);
}

const forbiddenInDomain: [string, string][] = [
  ['dados (alias)', "import { createQueryClient } from '@/data/query-client';"],
  ['ui (relativo)', "import { cn } from '../../ui/cn';"],
  ['features', "import { TodayScreen } from '@/features/today/TodayScreen';"],
  ['rotas', "import Layout from '../../../app/_layout';"],
  ['React', "import { useState } from 'react';"],
  ['React Native', "import { View } from 'react-native';"],
  ['Expo', "import * as SQLite from 'expo-sqlite';"],
  ['Supabase', "import { createClient } from '@supabase/supabase-js';"],
  ['Drizzle', "import { sqliteTable } from 'drizzle-orm/sqlite-core';"],
  ['TanStack Query', "import { QueryClient } from '@tanstack/react-query';"],
];

const forbiddenClock: [string, string][] = [
  ['Math.random()', 'export const r = Math.random();'],
  ['Date.now()', 'export const t = Date.now();'],
  ['new Date() sem argumento', 'export const d = new Date();'],
];

const forbiddenElsewhere: [string, string, string][] = [
  [
    'ARQ-03',
    'src/data/remote/probe.ts',
    "import { TodayScreen } from '@/features/today/TodayScreen';",
  ],
  ['ARQ-03', 'src/data/remote/probe.ts', "import { Button } from '@/ui/components/Button';"],
  [
    'ARQ-03',
    'src/ui/components/probe.ts',
    "import { createQueryClient } from '@/data/query-client';",
  ],
  [
    'ARQ-03',
    'src/ui/components/probe.ts',
    "import { TodayScreen } from '../../features/today/TodayScreen';",
  ],
  ['ARQ-03', 'src/features/today/probe.ts', "import Layout from '../../../app/_layout';"],
];

const allowed: [string, string, string][] = [
  [
    'ARQ-01',
    'src/domain/generator/probe.ts',
    "import { x } from '../tracking/probe';\nexport const y = x;",
  ],
  ['ARQ-02', 'src/domain/generator/probe.ts', 'export const d = (ms: number) => new Date(ms);'],
  [
    'ARQ-03',
    'src/data/remote/probe.ts',
    "import { x } from '@/domain/tracking/probe';\nexport const y = x;",
  ],
  [
    'ARQ-03',
    'src/features/today/probe.ts',
    "import { cn } from '@/ui/cn';\nimport { getEnv } from '@/data/remote/env';\nexport const y = [cn, getEnv];",
  ],
];

const cases: LintCase[] = [
  ...forbiddenInDomain.map(([, code]) => ({ filePath: 'src/domain/generator/probe.ts', code })),
  ...forbiddenClock.map(([, code]) => ({ filePath: 'src/domain/generator/probe.ts', code })),
  ...forbiddenElsewhere.map(([, filePath, code]) => ({ filePath, code })),
  ...allowed.map(([, filePath, code]) => ({ filePath, code })),
];

let results: LintMessage[][];

beforeAll(() => {
  results = lint(cases);
}, 120_000);

function resultAt(index: number): LintMessage[] {
  const messages = results[index];
  if (!messages) throw new Error(`Sem resultado para o caso ${index}`);
  expect(messages.filter((m) => m.fatal)).toEqual([]);
  return messages;
}

describe('fronteiras entre camadas (ESLint)', () => {
  it.each(forbiddenInDomain.map(([name], i) => [name, i] as const))(
    'ARQ-01: src/domain não pode importar %s',
    (_name, index) => {
      expect(violations(resultAt(index), layerRules).length).toBeGreaterThan(0);
    },
  );

  it.each(forbiddenClock.map(([name], i) => [name, forbiddenInDomain.length + i] as const))(
    'ARQ-02: src/domain não pode usar %s',
    (_name, index) => {
      expect(violations(resultAt(index), clockRules).length).toBeGreaterThan(0);
    },
  );

  it.each(
    forbiddenElsewhere.map(
      ([, filePath, code], i) =>
        [filePath, code, forbiddenInDomain.length + forbiddenClock.length + i] as const,
    ),
  )('ARQ-03: %s não pode ter "%s"', (_file, _code, index) => {
    expect(violations(resultAt(index), layerRules).length).toBeGreaterThan(0);
  });

  it.each(
    allowed.map(
      ([code, filePath, source], i) =>
        [
          code,
          filePath,
          source,
          forbiddenInDomain.length + forbiddenClock.length + forbiddenElsewhere.length + i,
        ] as const,
    ),
  )('%s: em %s é permitido "%s"', (_code, _file, _source, index) => {
    expect(violations(resultAt(index), [...layerRules, ...clockRules])).toEqual([]);
  });
});

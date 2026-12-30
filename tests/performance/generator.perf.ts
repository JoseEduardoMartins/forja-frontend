/**
 * @jest-environment node
 */
import { performance } from 'node:perf_hooks';

import { domainCatalog, templateEnvironment } from '../builders/domain';
import { buildGeneratorInput, inEnvironment } from '../builders/generator';
import { generateWorkoutPlan } from '../../src/domain/generator/generate';
import type { Catalog } from '../../src/domain/types';

// PERF-01: meta inicial de 500 ms para gerar um plano com 500 exercícios no catálogo.
const TARGET_MS = 500;
const SIZE = 500;

function bigCatalog(): Catalog {
  const base = domainCatalog.exercises;
  const exercises = Array.from({ length: SIZE }, (_, i) => {
    const e = base[i % base.length]!;
    const copy = Math.floor(i / base.length);
    const suffix = i.toString(16).padStart(12, '0');
    return copy === 0
      ? e
      : { ...e, id: `c0000000-0000-4000-8000-${suffix}`, slug: `${e.slug}-${copy}` };
  });
  return { ...domainCatalog, exercises };
}

it('PERF-01: gera um plano de 6 dias com 500 exercícios em até 500 ms', () => {
  const catalog = bigCatalog();
  const input = buildGeneratorInput({
    daysPerWeek: 6,
    sessionMinutes: 90,
    dayEnvironments: inEnvironment(templateEnvironment('full-gym')),
  });
  generateWorkoutPlan(input, catalog, 'aquecimento');
  const times = ['a', 'b', 'c', 'd', 'e'].map((seed) => {
    const start = performance.now();
    const result = generateWorkoutPlan(input, catalog, seed);
    const elapsed = performance.now() - start;
    expect(result.ok).toBe(true);
    return elapsed;
  });
  const worst = Math.max(...times);
  process.stdout.write(
    `PERF-01: ${catalog.exercises.length} exercícios, pior de 5: ${worst.toFixed(1)} ms\n`,
  );
  expect(worst).toBeLessThanOrEqual(TARGET_MS);
});

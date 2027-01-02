import * as fc from 'fast-check';

import type { MetricPoint } from '@/domain/tracking/metrics';

import { propertyRuns } from '../../../tests/support/property-runs';
import { bestValue, CHART_BOX, chartDescription, chartDots } from './chart';

const point = (value: number, day: number): MetricPoint => ({
  sessionId: `s${day}`,
  finishedAt: `2027-03-${String(day).padStart(2, '0')}T21:00:00.000Z`,
  value,
});

describe('gráfico do exercício', () => {
  it('EXE-26: um ponto por sessão, da esquerda para a direita, maior valor mais alto', () => {
    const dots = chartDots([40, 45, 42.5]);
    const { width, height, padding } = CHART_BOX;
    expect(dots.map((d) => d.x)).toEqual([padding, width / 2, width - padding]);
    expect(dots[0]!.y).toBe(height - padding);
    expect(dots[1]!.y).toBe(padding);
    expect(dots[2]!.y).toBe(height / 2);
  });

  it('EXE-26: um ponto só, ou todos iguais, ficam no meio', () => {
    const { width, height } = CHART_BOX;
    expect(chartDots([10])).toEqual([{ x: width / 2, y: height / 2 }]);
    expect(chartDots([10, 10]).map((d) => d.y)).toEqual([height / 2, height / 2]);
    expect(chartDots([])).toEqual([]);
  });

  it('EXE-26: os pontos ficam dentro do desenho e na ordem (propriedade)', () => {
    return fc.assert(
      fc.property(
        // Valores como o app grava: cargas em quartos de quilo, repetições e segundos inteiros.
        fc.array(
          fc.integer({ min: 0, max: 2000 }).map((n) => n / 4),
          { minLength: 1, maxLength: 60 },
        ),
        (values) => {
          const dots = chartDots(values);
          const { width, height, padding } = CHART_BOX;
          expect(dots).toHaveLength(values.length);
          dots.forEach((d, i) => {
            expect(Number.isFinite(d.x) && Number.isFinite(d.y)).toBe(true);
            expect(d.x).toBeGreaterThanOrEqual(padding);
            expect(d.x).toBeLessThanOrEqual(width - padding);
            expect(d.y).toBeGreaterThanOrEqual(padding);
            expect(d.y).toBeLessThanOrEqual(height - padding);
            if (i > 0) expect(d.x).toBeGreaterThan(dots[i - 1]!.x);
          });
          values.forEach((v, i) =>
            values.forEach((w, j) => {
              if (v > w) expect(dots[i]!.y).toBeLessThan(dots[j]!.y);
            }),
          );
        },
      ),
      { numRuns: propertyRuns() },
    );
  });

  it('EXE-18: o melhor valor é o maior; na carga assistida, a menor ajuda', () => {
    const points = [point(20, 1), point(12.5, 3), point(15, 5)];
    expect(bestValue('load', points)).toBe(20);
    expect(bestValue('assistance', points)).toBe(12.5);
    expect(bestValue('reps', [])).toBeNull();
  });

  it('EXE-26: o leitor de tela ouve a métrica, a primeira, a última e a melhor sessão', () => {
    expect(chartDescription('load', [point(40, 1), point(45, 5), point(42.5, 9)])).toBe(
      'Maior carga em 3 sessões: primeira, 40 kg em 01/03/2027; última, 42,5 kg em 09/03/2027; melhor, 45 kg',
    );
    expect(chartDescription('time', [point(45, 2)])).toBe(
      'Maior tempo: 1 sessão, 45 s em 02/03/2027',
    );
    expect(chartDescription('reps', [])).toBe('Melhor série: sem sessões');
  });
});

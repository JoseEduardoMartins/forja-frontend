import * as fc from 'fast-check';

import { propertyRuns } from '../../../tests/support/property-runs';

import {
  dayLabel,
  daysInMonth,
  monthGrid,
  monthLabel,
  monthOf,
  shiftMonth,
  weekday,
} from './calendar';

describe('calendário do histórico', () => {
  it.each([
    ['2027-01-01', 5],
    ['2027-01-03', 0],
    ['2027-03-09', 2],
    ['2028-02-29', 2],
    ['2000-01-01', 6],
    ['1900-03-01', 4],
    ['2001-03-01', 4],
    ['2024-01-01', 1],
  ])('EXE-25: %s cai no dia %s da semana (0 = domingo)', (date, day) => {
    expect(weekday(date)).toBe(day);
  });

  it.each([
    ['2027-02', 28],
    ['2028-02', 29],
    ['1900-02', 28],
    ['2000-02', 29],
    ['2027-04', 30],
    ['2027-12', 31],
  ])('DAT-02: %s tem %s dias', (month, days) => {
    expect(daysInMonth(month)).toBe(days);
  });

  it.each([
    ['2027-01', -1, '2026-12'],
    ['2026-12', 1, '2027-01'],
    ['2027-03', 0, '2027-03'],
    ['2027-03', -15, '2025-12'],
    ['2027-03', 22, '2029-01'],
  ])('EXE-25: %s mais %s meses é %s', (month, delta, expected) => {
    expect(shiftMonth(month, delta)).toBe(expected);
  });

  it('EXE-25: nomes em português', () => {
    expect(monthLabel('2027-03')).toBe('março de 2027');
    expect(dayLabel('2027-03-09')).toBe('9 de março, terça-feira');
    expect(monthOf('2027-03-09')).toBe('2027-03');
  });

  it('EXE-25: a grade de janeiro de 2027 começa na sexta e tem semanas de 7 posições', () => {
    const grid = monthGrid('2027-01');
    expect(grid).toHaveLength(6);
    expect(grid[0]).toEqual([null, null, null, null, null, '2027-01-01', '2027-01-02']);
    expect(grid.at(-1)).toEqual(['2027-01-31', null, null, null, null, null, null]);
  });

  it('EXE-25: fevereiro de 2026, começando no domingo, cabe em 4 semanas', () => {
    expect(monthGrid('2026-02')).toHaveLength(4);
    expect(monthGrid('2026-02')[0]![0]).toBe('2026-02-01');
  });

  it('EXE-25: meses fora do formato são recusados', () => {
    expect(() => daysInMonth('2027-13')).toThrow('mês inválido');
    expect(() => monthLabel('2027-3')).toThrow('mês inválido');
  });

  it('EXE-25: toda grade traz cada dia do mês uma vez, em ordem e no dia da semana certo (propriedade)', () => {
    return fc.assert(
      fc.property(fc.integer({ min: 1900, max: 2200 }), fc.integer({ min: 1, max: 12 }), (y, m) => {
        const month = `${y}-${String(m).padStart(2, '0')}`;
        const grid = monthGrid(month);
        expect(grid.every((week) => week.length === 7)).toBe(true);
        const days = grid.flat().filter((d): d is string => d !== null);
        expect(days).toHaveLength(daysInMonth(month));
        days.forEach((d, i) => {
          expect(d).toBe(`${month}-${String(i + 1).padStart(2, '0')}`);
        });
        grid.forEach((week) =>
          week.forEach((d, col) => {
            if (d) expect(weekday(d)).toBe(col);
          }),
        );
        // A semana seguinte ao último dia do mês começa no dia da semana certo.
        const next = `${shiftMonth(month, 1)}-01`;
        expect(weekday(next)).toBe((weekday(`${month}-01`) + daysInMonth(month)) % 7);
      }),
      { numRuns: propertyRuns() },
    );
  });

  it('EXE-25: o dia da semana bate com o calendário do sistema em qualquer data (propriedade)', () => {
    return fc.assert(
      fc.property(
        fc.date({ min: new Date('1900-01-01'), max: new Date('2200-12-31'), noInvalidDate: true }),
        (d) => {
          const date = d.toISOString().slice(0, 10);
          expect(weekday(date)).toBe(d.getUTCDay());
        },
      ),
      { numRuns: propertyRuns() },
    );
  });
});

import { ageOn, isOldEnough } from './age';

describe('idade', () => {
  it.each([
    ['véspera do aniversário de 18', '2009-03-10', '2027-03-09', false],
    ['no dia do aniversário de 18', '2009-03-10', '2027-03-10', true],
    ['depois do aniversário', '2009-03-10', '2027-12-31', true],
    ['17 anos', '2010-01-01', '2027-12-31', false],
  ])('USR-01: %s → %s', (_case, birth, today, ok) => {
    expect(isOldEnough(birth, today)).toBe(ok);
  });

  it.each([
    ['ano comum, 28/02: ainda não fez', '2008-02-29', '2027-02-28', 18],
    ['ano comum, 1º/03: fez', '2008-02-29', '2027-03-01', 19],
    ['ano bissexto, 28/02: ainda não fez', '2008-02-29', '2028-02-28', 19],
    ['ano bissexto, 29/02: fez', '2008-02-29', '2028-02-29', 20],
  ])('DAT-02: nascido em 29/02, %s', (_case, birth, today, age) => {
    expect(ageOn(birth, today)).toBe(age);
  });

  it('DAT-02, USR-01: nascido em 29/02 de 2008 só tem 18 em 1º/03/2026 (ano comum)', () => {
    expect(isOldEnough('2008-02-29', '2026-02-28')).toBe(false);
    expect(isOldEnough('2008-02-29', '2026-03-01')).toBe(true);
  });

  it.each([
    ['59 anos na véspera', '1967-03-10', '2027-03-09', 59],
    ['60 anos completos no dia', '1967-03-10', '2027-03-10', 60],
  ])('GER-08: %s', (_case, birth, today, age) => {
    expect(ageOn(birth, today)).toBe(age);
  });
});

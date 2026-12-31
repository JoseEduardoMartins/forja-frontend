import { formatDate, isLeapYear, localDate, parseDate } from './dates';

describe('datas no fuso do usuário', () => {
  it.each([
    ['23:59 em São Paulo ainda é o mesmo dia', '2027-03-11T02:59:59Z', '2027-03-10'],
    ['00:00 em São Paulo vira o dia', '2027-03-11T03:00:00Z', '2027-03-11'],
    ['meio-dia UTC', '2027-03-10T12:00:00Z', '2027-03-10'],
    ['virada do ano', '2028-01-01T02:30:00Z', '2027-12-31'],
    ['29/02 em ano bissexto', '2028-02-29T15:00:00Z', '2028-02-29'],
    ['noite de 29/02 já é 1º/03 em UTC', '2028-03-01T01:00:00Z', '2028-02-29'],
  ])('DAT-01: %s', (_case, instant, date) => {
    expect(localDate(instant)).toBe(date);
  });

  it('DAT-01: outro fuso dá outra data local para o mesmo instante', () => {
    expect(localDate('2027-03-11T02:00:00Z', 'UTC')).toBe('2027-03-11');
    expect(localDate('2027-03-11T02:00:00Z', 'America/Sao_Paulo')).toBe('2027-03-10');
  });

  it.each([
    [2024, true],
    [2027, false],
    [2028, true],
    [1900, false],
    [2000, true],
  ])('DAT-02: %s bissexto → %s', (year, leap) => {
    expect(isLeapYear(year)).toBe(leap);
  });

  it('DAT-01: datas fora do formato AAAA-MM-DD são recusadas', () => {
    expect(() => parseDate('10/03/2027')).toThrow('data inválida');
    expect(parseDate('2027-03-10')).toEqual({ year: 2027, month: 3, day: 10 });
  });

  it('DAT-01: mostra a data como DD/MM/AAAA, sem passar por fuso', () => {
    expect(formatDate('2027-03-01')).toBe('01/03/2027');
    expect(formatDate('2024-02-29')).toBe('29/02/2024');
  });
});

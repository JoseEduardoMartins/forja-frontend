import { nextWorkoutId } from './next';

const days = [
  { id: 'c', position: 2 },
  { id: 'a', position: 0 },
  { id: 'b', position: 1 },
];

describe('próximo treino (decisão 109)', () => {
  it('EXE-17: sem sessão concluída, é o primeiro dia', () => {
    expect(nextWorkoutId(days, null)).toBe('a');
  });

  it('EXE-17: é o dia seguinte ao último concluído e, depois do último, volta ao primeiro', () => {
    expect(nextWorkoutId(days, 'a')).toBe('b');
    expect(nextWorkoutId(days, 'b')).toBe('c');
    expect(nextWorkoutId(days, 'c')).toBe('a');
  });

  it('EXE-17: último concluído fora do plano atual (plano antigo) começa pelo primeiro', () => {
    expect(nextWorkoutId(days, 'de-outro-plano')).toBe('a');
  });

  it('EXE-17: sem dias, não há próximo', () => {
    expect(nextWorkoutId([], null)).toBeNull();
  });
});

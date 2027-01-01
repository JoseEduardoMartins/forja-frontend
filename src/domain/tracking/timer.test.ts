import * as fc from 'fast-check';

import { propertyRuns } from '../../../tests/support/property-runs';
import {
  addTime,
  countdown,
  elapsedMs,
  isFinished,
  pause,
  remainingMs,
  repsCounted,
  resume,
  rest,
  skip,
  stopwatch,
} from './timer';

const T0 = 1_000_000;
const s = (seconds: number) => seconds * 1000;

describe('cronômetro pelo horário de término', () => {
  it('EXE-04: correndo, o tempo vem do relógio, sem depender de contagem em memória', () => {
    const watch = resume(stopwatch(), T0);
    // Nenhuma chamada entre o início e a leitura: o app pode ter ido para segundo plano.
    expect(elapsedMs(watch, T0 + s(95))).toBe(s(95));
  });

  it('EXE-04: pausar congela o tempo; retomar continua de onde parou', () => {
    let watch = resume(stopwatch(), T0);
    watch = pause(watch, T0 + s(10));
    expect(elapsedMs(watch, T0 + s(500))).toBe(s(10));
    watch = resume(watch, T0 + s(500));
    expect(elapsedMs(watch, T0 + s(520))).toBe(s(30));
  });

  it('EXE-04: pausar ou retomar duas vezes não muda nada', () => {
    let watch = resume(stopwatch(), T0);
    watch = resume(watch, T0 + s(5));
    expect(elapsedMs(watch, T0 + s(10))).toBe(s(10));
    watch = pause(pause(watch, T0 + s(10)), T0 + s(40));
    expect(elapsedMs(watch, T0 + s(60))).toBe(s(10));
  });

  it('EXE-04: relógio que volta para trás não dá tempo negativo', () => {
    const watch = resume(stopwatch(), T0);
    expect(elapsedMs(watch, T0 - s(30))).toBe(0);
    expect(remainingMs(resume(countdown(60), T0), T0 - s(30))).toBe(s(60));
  });

  it('EXE-04: em qualquer sequência de pausas, o tempo é a soma dos trechos correndo', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 600_000 }), { minLength: 1, maxLength: 12 }),
        (gaps) => {
          let watch = stopwatch();
          let now = T0;
          let running = 0;
          gaps.forEach((gap, i) => {
            watch = i % 2 === 0 ? resume(watch, now) : pause(watch, now);
            now += gap;
            if (i % 2 === 0) running += gap;
          });
          return elapsedMs(watch, now) === running;
        },
      ),
      { numRuns: propertyRuns() },
    );
  });

  it('EXE-04: contagem regressiva termina no horário certo, mesmo lida só depois', () => {
    const timer = resume(countdown(45), T0);
    expect(remainingMs(timer, T0 + s(20))).toBe(s(25));
    expect(isFinished(timer, T0 + s(44))).toBe(false);
    expect(isFinished(timer, T0 + s(45))).toBe(true);
    expect(remainingMs(timer, T0 + s(300))).toBe(0);
  });

  it('EXE-04: contador por repetição sobe uma a cada intervalo da meta', () => {
    const watch = resume(stopwatch(), T0);
    expect(repsCounted(watch, 4, T0 + s(3.9))).toBe(0);
    expect(repsCounted(watch, 4, T0 + s(4))).toBe(1);
    expect(repsCounted(watch, 4, T0 + s(41))).toBe(10);
    expect(repsCounted(pause(watch, T0 + s(9)), 4, T0 + s(100))).toBe(2);
  });
});

describe('descanso', () => {
  it('EXE-12: concluir a série começa o descanso, já correndo', () => {
    const timer = rest(90, T0);
    expect(remainingMs(timer, T0)).toBe(s(90));
    expect(remainingMs(timer, T0 + s(30))).toBe(s(60));
  });

  it('EXE-12: +15 s soma ao que falta, também depois de zerar', () => {
    let timer = rest(60, T0);
    timer = addTime(timer, 15, T0);
    expect(remainingMs(timer, T0 + s(30))).toBe(s(45));
    const late = addTime(rest(60, T0), 15, T0 + s(100));
    expect(remainingMs(late, T0 + s(100))).toBe(s(15));
  });

  it('EXE-12: pular encerra na hora', () => {
    const timer = skip(rest(90, T0), T0 + s(10));
    expect(isFinished(timer, T0 + s(10))).toBe(true);
    expect(remainingMs(timer, T0 + s(10))).toBe(0);
  });

  it('EXE-12: descanso zero já começa encerrado', () => {
    expect(isFinished(rest(0, T0), T0)).toBe(true);
  });
});

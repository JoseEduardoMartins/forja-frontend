import type { LoadSource } from '../environment/loads';
import { progressionConfig as config } from './config';

const { epsilon } = config;
const round = (kg: number) => Math.round(kg * config.loadPrecision) / config.loadPrecision;

/** Pesos da lista que cabem no máximo, em ordem crescente. */
const listed = (source: LoadSource) =>
  source.availableLoadsKg?.filter((kg) => source.maxKg === null || kg <= source.maxKg + epsilon) ??
  null;

/**
 * Próxima carga para evoluir (continuação, 5): o próximo peso da lista; sem lista, o menor aumento.
 * Nunca passa do máximo. Na carga assistida, evoluir é reduzir a ajuda, sem ficar abaixo de zero
 * (PRO-22, PRO-39). `null`: não há para onde evoluir a carga.
 */
export function nextLoad(currentKg: number, source: LoadSource, assisted: boolean): number | null {
  const list = listed(source);
  if (assisted) {
    if (currentKg <= epsilon) return null;
    if (list) return list.filter((kg) => kg < currentKg - epsilon).at(-1) ?? null;
    if (source.stepKg === null) return null;
    const less = Math.max(currentKg - source.stepKg, 0);
    return round(source.maxKg === null ? less : Math.min(less, source.maxKg));
  }
  if (list) return list.find((kg) => kg > currentKg + epsilon) ?? null;
  if (source.stepKg === null) return null;
  const next = round(currentKg + source.stepKg);
  return source.maxKg !== null && next > source.maxKg + epsilon ? null : next;
}

/**
 * Carga mais leve (seção 7, PRO-34): de 5% a 10% abaixo, no passo disponível. Na assistida, mais
 * ajuda, sem passar do máximo. `null`: nenhum passo cabe entre 5% e 10%; aí se reduz a meta
 * (decisão 19).
 */
export function lighterLoad(
  currentKg: number,
  source: LoadSource,
  assisted: boolean,
): number | null {
  if (currentKg <= epsilon) return null;
  const { decreaseMinRatio: lo, decreaseMaxRatio: hi } = config.load;
  const list = listed(source);
  // Carga acima do que o ambiente tem: o máximo dele, nunca acima (GER-32).
  if (!assisted && source.maxKg !== null && currentKg > source.maxKg + epsilon) {
    return list ? (list.at(-1) ?? null) : round(source.maxKg);
  }
  if (list) {
    const fits = assisted
      ? list.filter(
          (kg) => kg >= currentKg * (1 + lo) - epsilon && kg <= currentKg * (1 + hi) + epsilon,
        )
      : list.filter(
          (kg) => kg >= currentKg * (1 - hi) - epsilon && kg <= currentKg * (1 - lo) + epsilon,
        );
    return (assisted ? fits[0] : fits.at(-1)) ?? null;
  }
  if (source.stepKg === null) return null;
  // O menor número de passos que reduz pelo menos 5%.
  const steps = Math.max(Math.ceil((currentKg * lo) / source.stepKg - epsilon), 1);
  const delta = steps * source.stepKg;
  if (delta / currentKg > hi + epsilon) return null;
  const lighter = round(assisted ? currentKg + delta : currentKg - delta);
  return assisted && source.maxKg !== null && lighter > source.maxKg + epsilon ? null : lighter;
}

/** O passo passa de 10% da carga atual? Então pede antes 2 repetições ou 5 s acima (PRO-19 a 21). */
export function isBigJump(currentKg: number, nextKg: number): boolean {
  if (currentKg <= epsilon) return true;
  return Math.abs(nextKg - currentKg) / currentKg > config.load.maxJumpRatio + epsilon;
}

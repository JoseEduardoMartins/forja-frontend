/** Casos por propriedade: 100 no PR; a rodada noturna sobe com FORJA_PROPERTY_RUNS (ex.: 500). */
export function propertyRuns(fallback = 100): number {
  const value = Number(process.env.FORJA_PROPERTY_RUNS);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

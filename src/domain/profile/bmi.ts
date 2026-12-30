const CM_PER_M = 100;

/** IMC = peso ÷ altura²; `null` sem peso ou altura. Serve só ao filtro de impacto (6.3). */
export function bodyMassIndex(weightKg: number | null, heightCm: number | null): number | null {
  if (weightKg === null || heightCm === null || heightCm <= 0) return null;
  const meters = heightCm / CM_PER_M;
  return weightKg / (meters * meters);
}

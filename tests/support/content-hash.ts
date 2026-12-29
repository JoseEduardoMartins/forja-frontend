import { createHash } from 'node:crypto';

/** Hash gravado pelo forja-backend nos contratos: sha256 do JSON sem o próprio campo hash. */
export function contentHash(file: { hash: string }): string {
  const { hash: _ignored, ...body } = file;
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

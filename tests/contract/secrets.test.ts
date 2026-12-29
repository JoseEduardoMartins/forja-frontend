/**
 * @jest-environment node
 */
import { join } from 'node:path';

import { findSecrets, repositoryFiles, scanRepository } from './secret-scan';

const projectRoot = join(__dirname, '..', '..');

// Os exemplos são montados em tempo de execução para que este arquivo não contenha uma chave.
function fakeJwt(role: string): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ iss: 'supabase', role, exp: 1 })}.${'a'.repeat(43)}`;
}

describe('chave de serviço', () => {
  it('SEG-07: o detector reconhece um JWT com role service_role', () => {
    expect(findSecrets(`const key = '${fakeJwt('service_role')}';`)).toHaveLength(1);
  });

  it('SEG-07: o detector aceita a chave pública (anon)', () => {
    expect(findSecrets(`EXPO_PUBLIC_SUPABASE_ANON_KEY=${fakeJwt('anon')}`)).toEqual([]);
  });

  it('SEG-07: o detector reconhece chave secreta no formato novo', () => {
    expect(findSecrets(`key: ${'sb_'}${'secret_'}${'x'.repeat(24)}`)).toHaveLength(1);
  });

  it('SEG-07: o detector aceita a chave publicável no formato novo', () => {
    expect(findSecrets(`EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_${'x'.repeat(24)}`)).toEqual(
      [],
    );
  });

  it('SEG-07: o detector reconhece valor atribuído a variável de serviço', () => {
    expect(findSecrets(`SUPABASE_${'SERVICE_ROLE'}_KEY=${'k'.repeat(32)}`)).toHaveLength(1);
  });

  it('SEG-07: o detector recusa variável pública com nome de segredo', () => {
    expect(findSecrets(`process.env.EXPO_PUBLIC_SUPABASE_${'SERVICE'}_KEY`)).toHaveLength(1);
  });

  it('SEG-07: a varredura inclui o código, a configuração e os .env locais', () => {
    expect(repositoryFiles(projectRoot)).toEqual(
      expect.arrayContaining(['app.json', 'src/data/remote/env.ts', '.env.example']),
    );
  });

  it('SEG-07: nenhum arquivo do app contém chave de serviço', () => {
    expect(scanRepository(projectRoot)).toEqual([]);
  });
});

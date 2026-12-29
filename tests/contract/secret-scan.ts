import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type SecretFinding = { file: string; line: number; kind: string };

const JWT = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;
const SUPABASE_SECRET_KEY = /\bsb_secret_[A-Za-z0-9_-]{10,}/g;
const SERVICE_ASSIGNMENT =
  /\b[A-Z0-9_]*(SERVICE_ROLE|SERVICE_KEY|SUPABASE_SECRET)[A-Z0-9_]*\s*[=:]\s*['"]?[A-Za-z0-9._-]{20,}/g;
const PUBLIC_SECRET_NAME = /\bEXPO_PUBLIC_[A-Z0-9_]*(SERVICE|SECRET)[A-Z0-9_]*/g;

function jwtRole(payloadSegment: string): string | undefined {
  try {
    const json = Buffer.from(payloadSegment, 'base64url').toString('utf8');
    const payload = JSON.parse(json) as { role?: unknown };
    return typeof payload.role === 'string' ? payload.role : undefined;
  } catch {
    return undefined;
  }
}

/** Procura chaves de serviço do Supabase num texto. */
export function findSecrets(text: string, file = '<texto>'): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lineOf = (index: number) => text.slice(0, index).split('\n').length;

  for (const match of text.matchAll(JWT)) {
    if (jwtRole(match[1] ?? '') === 'service_role') {
      findings.push({ file, line: lineOf(match.index), kind: 'JWT com role service_role' });
    }
  }
  for (const match of text.matchAll(SUPABASE_SECRET_KEY)) {
    findings.push({ file, line: lineOf(match.index), kind: 'chave secreta sb_secret_' });
  }
  for (const match of text.matchAll(SERVICE_ASSIGNMENT)) {
    findings.push({ file, line: lineOf(match.index), kind: `valor atribuído a ${match[1]}` });
  }
  for (const match of text.matchAll(PUBLIC_SECRET_NAME)) {
    findings.push({ file, line: lineOf(match.index), kind: `variável pública ${match[0]}` });
  }
  return findings;
}

function isBinary(buffer: Buffer): boolean {
  return buffer.subarray(0, 8000).includes(0);
}

/**
 * Lista os arquivos do repositório (versionados e novos não ignorados) mais os `.env*` locais,
 * que vão para o bundle do app mesmo fora do git.
 */
export function repositoryFiles(root: string): string[] {
  const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);
  const envFiles = readdirSync(root).filter((name: string) => name.startsWith('.env'));
  return [...new Set([...listed, ...envFiles])].filter((file) => existsSync(join(root, file)));
}

export function scanRepository(root: string): SecretFinding[] {
  return repositoryFiles(root).flatMap((file) => {
    const buffer = readFileSync(join(root, file));
    return isBinary(buffer) ? [] : findSecrets(buffer.toString('utf8'), file);
  });
}

import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createProfileRepository } from '../../src/data/repositories/profile';
import { createSyncEngine } from '../../src/data/sync/engine';
import { SyncTransportError } from '../../src/data/sync/transport';
import { buildLocalContext } from '../builders/local-context';
import { scriptedTransport } from '../support/scripted-transport';

const NAME = 'Ana Souza Lima';
const MESSAGE = 'new row for relation "profiles" violates check constraint: Ana Souza Lima';

describe('registros da sincronização', () => {
  it('SEG-08: item recusado e falha do servidor registram só tabela, código e tipo', async () => {
    const lines: string[] = [];
    const capture = (...args: unknown[]) => lines.push(args.map(String).join(' '));
    const warn = jest.spyOn(console, 'warn').mockImplementation(capture);
    const error = jest.spyOn(console, 'error').mockImplementation(capture);
    try {
      const local = buildLocalContext();
      let fail = false;
      const server = scriptedTransport({
        push: (mutations) => {
          if (fail) throw new SyncTransportError('server', `500: ${MESSAGE}`);
          return mutations.map((m) => ({
            mutation_id: m.mutation_id,
            status: 'rejected',
            code: '23514',
            message: MESSAGE,
          }));
        },
      });
      const engine = createSyncEngine({
        db: local.db,
        transport: server.transport,
        clock: () => Date.UTC(2027, 2, 10, 12),
      });
      createProfileRepository(local.ctx).save({ name: NAME, birthDate: '1990-05-20' });
      await engine.sync();
      // O perfil ficou bloqueado; outra linha segue para o envio e encontra o servidor fora do ar.
      createEnvironmentsRepository(local.ctx).create({ name: `Casa da ${NAME}`, type: 'home' });
      fail = true;
      await engine.sync({ force: true });

      expect(lines).toEqual([
        '[forja] sync.item_blocked {"code":"23514","table":"profiles"}',
        '[forja] sync.failed {"kind":"server","attempt":1}',
      ]);
      const all = lines.join('\n');
      for (const secret of ['Ana', '1990-05-20', 'violates', local.ctx.userId]) {
        expect(all).not.toContain(secret);
      }
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });
});

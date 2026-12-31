import { outboxCount } from '../../src/data/sync/outbox';
import type { CustomExerciseDraft } from '../../src/domain/catalog/custom';
import { muscleId } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { localSupabase } from '../support/supabase-local';
import { createAccount, openSyncDevice, type SyncDevice } from '../support/sync-device';

const supabase = localSupabase();

const draft = (overrides: Partial<CustomExerciseDraft> = {}): CustomExerciseDraft => ({
  name: 'Remada na porta',
  instructions: '',
  movementPattern: 'horizontal_pull',
  difficulty: 1,
  impact: 'low',
  tracksReps: true,
  tracksTime: false,
  tracksLoad: false,
  loadMode: 'total',
  muscles: [
    { muscleGroupId: muscleId('back'), role: 'primary' },
    { muscleGroupId: muscleId('biceps'), role: 'secondary' },
  ],
  equipmentIds: [equipmentId('towel')],
  contraindications: ['shoulder'],
  ...overrides,
});

/** O exercício próprio no aparelho, com os músculos em ordem fixa: a ordem não tem significado. */
const own = (device: SyncDevice, id: string) => {
  const found = device.catalog
    .domainCatalog({ ownerId: device.ctx.userId, includeInactive: true })
    .exercises.find((e) => e.id === id);
  return (
    found && {
      ...found,
      muscles: [...found.muscles].sort((a, b) => a.muscleGroupId.localeCompare(b.muscleGroupId)),
    }
  );
};

describe('exercícios próprios no Supabase local', () => {
  it('CAT-19: criar, editar e excluir num aparelho chega igual no outro; outra conta não vê', async () => {
    const account = await createAccount(supabase);
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const id = phone.customExercises.create(draft());
    expect(await phone.sync()).toEqual({ status: 'synced' });
    expect(outboxCount(phone.db)).toBe(0);
    await tablet.sync();
    expect(own(tablet, id)).toEqual(own(phone, id));

    phone.customExercises.update(
      id,
      draft({
        name: 'Remada na porta com toalha',
        muscles: [{ muscleGroupId: muscleId('back'), role: 'primary' }],
        contraindications: [],
      }),
    );
    expect(await phone.sync()).toEqual({ status: 'synced' });
    await tablet.sync();
    expect(own(tablet, id)).toMatchObject({
      name: 'Remada na porta com toalha',
      muscles: [{ muscleGroupId: muscleId('back'), role: 'primary' }],
      contraindications: [],
    });

    phone.customExercises.remove(id);
    expect(await phone.sync()).toEqual({ status: 'synced' });
    await tablet.sync();
    expect(tablet.customExercises.get(id)).toBeNull();
    expect(own(tablet, id)?.name).toBe('Remada na porta com toalha');

    const stranger = await openSyncDevice(supabase, await createAccount(supabase, 'outra'));
    await stranger.sync();
    expect(
      stranger.catalog
        .domainCatalog({ ownerId: account.userId, includeInactive: true })
        .exercises.map((e) => e.id),
    ).not.toContain(id);
  });
});

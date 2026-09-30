import { afterEach, describe, expect, it } from 'vitest';
import {
  createInMemoryGroupStore,
  createSupabaseGroupStore,
  type GroupStore,
} from '../src/group-store.js';
import { makeTestToken, startFakePostgrest, type FakePostgrest } from './helpers/fake-postgrest.js';

let fake: FakePostgrest | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

const ana = {
  name: 'Ana',
  email: 'ana@example.com',
  role: 'student',
  attributes: { cohort: '3B' },
};
const ivo = { name: 'Ivo', email: null, role: 'teacher', attributes: {} };

// One behaviour, two stores: the in-memory one serves dev mode, the Supabase one production.
const stores: [string, () => Promise<GroupStore>][] = [
  ['in-memory', async () => createInMemoryGroupStore()],
  [
    'supabase',
    async () => {
      fake = await startFakePostgrest([], []);
      return createSupabaseGroupStore(fake.url, 'anon-key', makeTestToken('user-a'));
    },
  ],
];

describe.each(stores)('%s group store (#360)', (_name, make) => {
  it('creates groups and lists them oldest first', async () => {
    const store = await make();
    const school = await store.createGroup('Gimnazija');
    const club = await store.createGroup('Chess club');
    expect(school).toMatchObject({ name: 'Gimnazija' });
    expect((await store.listGroups()).map((group) => group.id)).toEqual([school.id, club.id]);
    expect(await store.getGroup(club.id)).toEqual(club);
  });

  it('adds a roster and reads it back in order, each person with an id and no account', async () => {
    const store = await make();
    const group = await store.createGroup('Gimnazija');
    const added = await store.addMembers(group.id, [ana, ivo]);
    expect(added).toEqual([
      { id: expect.any(String), user_id: null, ...ana },
      { id: expect.any(String), user_id: null, ...ivo },
    ]);
    expect(await store.listMembers(group.id)).toEqual(added);
    expect(await store.addMembers(group.id, [])).toEqual([]);
  });

  it('creates a resource and lists it with its group only', async () => {
    const store = await make();
    const group = await store.createGroup('Gimnazija');
    const other = await store.createGroup('Chess club');
    const hall = await store.createResource(group.id, {
      name: 'Hall A',
      class: 'exam_hall',
      capacity: 60,
    });
    expect(hall).toEqual({
      id: expect.any(String),
      name: 'Hall A',
      class: 'exam_hall',
      capacity: 60,
    });
    expect(await store.listResources(group.id)).toEqual([hall]);
    expect(await store.listResources(other.id)).toEqual([]);
  });
});

describe('createSupabaseGroupStore — RLS, not a client-side filter', () => {
  it("never shows or writes into someone else's group", async () => {
    fake = await startFakePostgrest([], []);
    const mine = createSupabaseGroupStore(fake.url, 'anon-key', makeTestToken('user-a'));
    const theirs = createSupabaseGroupStore(fake.url, 'anon-key', makeTestToken('user-b'));
    const group = await mine.createGroup('Gimnazija');
    await mine.addMembers(group.id, [ana]);

    expect(await theirs.listGroups()).toEqual([]);
    expect(await theirs.getGroup(group.id)).toBeUndefined();
    expect(await theirs.listMembers(group.id)).toEqual([]);
    await expect(theirs.addMembers(group.id, [ivo])).rejects.toThrow();
    await expect(
      theirs.createResource(group.id, { name: 'Hall A', class: 'exam_hall', capacity: 60 }),
    ).rejects.toThrow();
    expect(fake.groups[0]?.created_by).toBe('user-a');
  });
});

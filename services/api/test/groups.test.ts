import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

// #360: a group, its roster and its rooms, which a schedule job's people and rooms come from.
// Dev mode (no Supabase): one in-memory store per app. RLS scoping is tested in packages/db.
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
});

afterEach(async () => {
  await app.close();
});

async function createGroup(name = 'Gimnazija'): Promise<string> {
  const response = await app.inject({ method: 'POST', url: '/v1/groups', payload: { name } });
  return response.json().data.id;
}

describe('/v1/groups (#360)', () => {
  it('creates a group and lists it', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/groups',
      payload: { name: '  Gimnazija ' },
    });
    expect(response.statusCode).toBe(201);
    const group = response.json().data;
    expect(group).toMatchObject({ name: 'Gimnazija' });
    const list = await app.inject({ method: 'GET', url: '/v1/groups' });
    expect(list.json().data).toEqual([group]);
  });

  it('refuses a group with no name', async () => {
    for (const payload of [{}, { name: '  ' }, { name: 3 }]) {
      const response = await app.inject({ method: 'POST', url: '/v1/groups', payload });
      expect(response.statusCode).toBe(400);
      expect(response.json().code).toBe('validation_error');
    }
  });

  it('answers 404 for a group that is not there, and for an id that is not one', async () => {
    for (const id of ['00000000-0000-4000-8000-000000000000', 'nope']) {
      for (const path of ['members', 'resources']) {
        const response = await app.inject({ method: 'GET', url: `/v1/groups/${id}/${path}` });
        expect(response.statusCode, `${id}/${path}`).toBe(404);
      }
      const roster = await app.inject({
        method: 'POST',
        url: `/v1/groups/${id}/roster`,
        payload: { csv: 'name\nAna\n' },
      });
      expect(roster.statusCode).toBe(404);
    }
  });

  it('needs a bearer token once Supabase is configured', async () => {
    const supabaseApp = buildApp({
      solverUrl: 'http://127.0.0.1:1',
      supabaseUrl: 'http://127.0.0.1:1',
      supabaseAnonKey: 'anon',
    });
    try {
      const id = '00000000-0000-4000-8000-000000000000';
      for (const [method, url] of [
        ['GET', '/v1/groups'],
        ['POST', '/v1/groups'],
        ['GET', `/v1/groups/${id}/members`],
        ['POST', `/v1/groups/${id}/roster`],
        ['GET', `/v1/groups/${id}/resources`],
        ['POST', `/v1/groups/${id}/resources`],
      ] as const) {
        const response = await supabaseApp.inject({
          method,
          url,
          payload: method === 'POST' ? {} : undefined,
        });
        expect(response.statusCode, `${method} ${url}`).toBe(401);
      }
    } finally {
      await supabaseApp.close();
    }
  });
});

describe('POST /v1/groups/{id}/roster (#360)', () => {
  it('adds the roster and says which rows it skipped and why', async () => {
    const id = await createGroup();
    const response = await app.inject({
      method: 'POST',
      url: `/v1/groups/${id}/roster`,
      payload: {
        csv:
          'name,email,role,subjects\n' +
          'Ana,ana@example.com,student,maths;physics\n' +
          ',ghost@example.com,,\n' +
          'Ana again,ANA@example.com,student,\n' +
          'Ivo,,teacher,\n',
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data).toEqual({
      imported: [
        {
          id: expect.any(String),
          user_id: null,
          name: 'Ana',
          email: 'ana@example.com',
          role: 'student',
          attributes: { subjects: 'maths;physics' },
        },
        {
          id: expect.any(String),
          user_id: null,
          name: 'Ivo',
          email: null,
          role: 'teacher',
          attributes: {},
        },
      ],
      skipped: [
        { line: 3, reason: 'No name' },
        { line: 4, reason: 'Already on the roster' },
      ],
    });
    const members = await app.inject({ method: 'GET', url: `/v1/groups/${id}/members` });
    expect(members.json().data).toEqual(response.json().data.imported);
  });

  it('skips on a second import whoever is already on the roster by email', async () => {
    const id = await createGroup();
    const csv = 'name,email\nAna,ana@example.com\nIvo,\n';
    await app.inject({ method: 'POST', url: `/v1/groups/${id}/roster`, payload: { csv } });
    const again = await app.inject({
      method: 'POST',
      url: `/v1/groups/${id}/roster`,
      payload: { csv },
    });
    expect(again.json().data.skipped).toEqual([{ line: 2, reason: 'Already on the roster' }]);
    // No email, nothing to match: the second Ivo is added, as the contract says.
    expect(again.json().data.imported.map((member: { name: string }) => member.name)).toEqual([
      'Ivo',
    ]);
  });

  it('refuses a file that is not a roster, writing nothing', async () => {
    const id = await createGroup();
    const response = await app.inject({
      method: 'POST',
      url: `/v1/groups/${id}/roster`,
      payload: { csv: 'email\nana@example.com\n' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('invalid_roster');
    const members = await app.inject({ method: 'GET', url: `/v1/groups/${id}/members` });
    expect(members.json().data).toEqual([]);
  });

  it('refuses a body with no csv', async () => {
    const id = await createGroup();
    const response = await app.inject({
      method: 'POST',
      url: `/v1/groups/${id}/roster`,
      payload: {},
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });
});

describe('/v1/groups/{id}/resources (#360)', () => {
  it('creates a room and lists it under its group', async () => {
    const id = await createGroup();
    const response = await app.inject({
      method: 'POST',
      url: `/v1/groups/${id}/resources`,
      payload: { name: 'Hall A', class: 'exam_hall', capacity: 60 },
    });
    expect(response.statusCode).toBe(201);
    const hall = response.json().data;
    expect(hall).toEqual({
      id: expect.any(String),
      name: 'Hall A',
      class: 'exam_hall',
      capacity: 60,
    });
    const list = await app.inject({ method: 'GET', url: `/v1/groups/${id}/resources` });
    expect(list.json().data).toEqual([hall]);
  });

  it('refuses a room without a name, a class, or at least one whole seat', async () => {
    const id = await createGroup();
    for (const payload of [
      { class: 'exam_hall', capacity: 60 },
      { name: 'Hall A', capacity: 60 },
      { name: 'Hall A', class: 'exam_hall', capacity: 0 },
      { name: 'Hall A', class: 'exam_hall', capacity: 2.5 },
    ]) {
      const response = await app.inject({
        method: 'POST',
        url: `/v1/groups/${id}/resources`,
        payload,
      });
      expect(response.statusCode, JSON.stringify(payload)).toBe(400);
    }
  });
});

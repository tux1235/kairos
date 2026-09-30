import { describe, expect, it } from 'vitest';
import { parseRosterCsv } from '../src/roster-csv.js';

// #360: a roster is a spreadsheet exported as CSV (RFC 4180), one person per row. `name` is the
// one column it must have; `email` and `role` are read when present; every other column is kept
// on the person as an attribute (a subject, a cohort, a qualification).
describe('parseRosterCsv (#360)', () => {
  it('reads name, email and role, and keeps every other column as an attribute', () => {
    const result = parseRosterCsv(
      'name,email,role,cohort,subjects\n' +
        'Ana Horvat,ana@example.com,student,3B,maths;physics\n' +
        'Ivo Kovač,,teacher,,\n',
    );
    expect(result).toEqual({
      ok: true,
      people: [
        {
          line: 2,
          name: 'Ana Horvat',
          email: 'ana@example.com',
          role: 'student',
          attributes: { cohort: '3B', subjects: 'maths;physics' },
        },
        { line: 3, name: 'Ivo Kovač', email: null, role: 'teacher', attributes: {} },
      ],
      skipped: [],
    });
  });

  it('matches headers regardless of case and spacing, and defaults role to member', () => {
    const result = parseRosterCsv(' Name , EMAIL \nAna,ANA@Example.com\n');
    expect(result).toMatchObject({
      ok: true,
      people: [{ name: 'Ana', email: 'ana@example.com', role: 'member', attributes: {} }],
    });
  });

  it('reads quoted fields, with commas, doubled quotes and line breaks inside', () => {
    const result = parseRosterCsv(
      String.fromCharCode(0xfeff) + 'name,note\r\n"Horvat, Ana","said ""hi""\r\ntwice"\r\n',
    );
    expect(result).toMatchObject({
      ok: true,
      people: [{ name: 'Horvat, Ana', attributes: { note: 'said "hi"\r\ntwice' } }],
    });
  });

  it('skips a row with no name, and ignores blank lines', () => {
    const result = parseRosterCsv('name,email\n\n,nobody@example.com\nAna,\n\n');
    expect(result).toEqual({
      ok: true,
      people: [{ line: 4, name: 'Ana', email: null, role: 'member', attributes: {} }],
      skipped: [{ line: 3, reason: 'No name' }],
    });
  });

  it('skips a row whose email is not an address', () => {
    const result = parseRosterCsv('name,email\nAna,not-an-address\n');
    expect(result).toMatchObject({
      ok: true,
      people: [],
      skipped: [{ line: 2, reason: 'Email is not an address' }],
    });
  });

  it('refuses a file with no name column, or a column named twice', () => {
    expect(parseRosterCsv('email\na@example.com\n')).toEqual({
      ok: false,
      error: 'The first row needs a "name" column.',
    });
    expect(parseRosterCsv('name,Name\nA,B\n')).toEqual({
      ok: false,
      error: 'The column "name" appears twice in the first row.',
    });
  });

  it('refuses an empty file and an unclosed quote', () => {
    expect(parseRosterCsv('')).toEqual({
      ok: false,
      error: 'The first row needs a "name" column.',
    });
    expect(parseRosterCsv('name\n"Ana\n')).toEqual({
      ok: false,
      error: 'A quoted field is never closed.',
    });
  });
});

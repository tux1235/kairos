/**
 * #360's roster import: a spreadsheet exported as CSV (RFC 4180), one person per row. The first
 * row names the columns. `name` is required; `email` and `role` are read when present; every other
 * non-empty cell is kept on the person as an attribute, under its column's name, as the text it
 * was — the roster's own words (a subject list, a cohort), not something this file interprets.
 */

export interface RosterPerson {
  /** 1-based, counting the header, as a spreadsheet numbers its rows. */
  line: number;
  name: string;
  email: string | null;
  role: string;
  attributes: Record<string, string>;
}

export interface SkippedRosterRow {
  /** 1-based, counting the header, as a spreadsheet numbers its rows. */
  line: number;
  reason: string;
}

export type RosterParseResult =
  { ok: true; people: RosterPerson[]; skipped: SkippedRosterRow[] } | { ok: false; error: string };

/** A spreadsheet's byte-order mark, which Excel writes at the start of a UTF-8 CSV. */
const BOM = String.fromCharCode(0xfeff);

/** Loose on purpose: a typo'd address is caught, a valid unusual one is not refused. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Splits RFC 4180 text into rows of fields, each with the line it starts on. */
function readRows(text: string): { line: number; fields: string[] }[] | undefined {
  const rows: { line: number; fields: string[] }[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        if (char === '\n') line += 1;
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      fields.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      fields.push(field);
      rows.push({ line: rowLine, fields });
      fields = [];
      field = '';
      line += 1;
      rowLine = line;
    } else {
      field += char;
    }
  }
  if (quoted) return undefined;
  if (field !== '' || fields.length > 0) {
    fields.push(field);
    rows.push({ line: rowLine, fields });
  }
  return rows;
}

export function parseRosterCsv(csv: string): RosterParseResult {
  const rows = readRows(csv.startsWith(BOM) ? csv.slice(1) : csv);
  if (rows === undefined) return { ok: false, error: 'A quoted field is never closed.' };

  const blank = (row: { fields: string[] }) => row.fields.every((cell) => cell.trim() === '');
  const [header, ...body] = rows.filter((row) => !blank(row));
  const columns = (header?.fields ?? []).map((cell) => cell.trim());
  const keys = columns.map((column) => column.toLowerCase());
  const repeated = keys.find((key, index) => key !== '' && keys.indexOf(key) !== index);
  if (repeated !== undefined) {
    return { ok: false, error: `The column "${repeated}" appears twice in the first row.` };
  }
  if (!keys.includes('name')) {
    return { ok: false, error: 'The first row needs a "name" column.' };
  }

  const people: RosterPerson[] = [];
  const skipped: SkippedRosterRow[] = [];
  for (const row of body) {
    const person: RosterPerson = {
      line: row.line,
      name: '',
      email: null,
      role: 'member',
      attributes: {},
    };
    keys.forEach((key, index) => {
      const value = (row.fields[index] ?? '').trim();
      if (value === '' || key === '') return;
      if (key === 'name') person.name = value;
      else if (key === 'email') person.email = value.toLowerCase();
      else if (key === 'role') person.role = value;
      else person.attributes[columns[index]!] = value;
    });
    if (person.name === '') skipped.push({ line: row.line, reason: 'No name' });
    else if (person.email !== null && !EMAIL.test(person.email)) {
      skipped.push({ line: row.line, reason: 'Email is not an address' });
    } else people.push(person);
  }
  return { ok: true, people, skipped };
}

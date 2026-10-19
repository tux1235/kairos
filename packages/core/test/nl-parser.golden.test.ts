import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseEventText,
  parseNaiveLocal,
  zonedToInstant,
  type ParseEventTextOptions,
  type ParsedEventDraft,
} from '../src/index.js';

type LocaleOptions = Omit<ParseEventTextOptions, 'now' | 'timeZone'>;

interface GoldenCase {
  id: string;
  input: string;
  tz?: string;
  now?: string;
  options?: LocaleOptions;
  unparsed?: true;
  expect?: {
    title: string;
    start?: string;
    end?: string;
    start_utc?: string;
    end_utc?: string;
    location?: string;
  };
}

const golden = JSON.parse(
  readFileSync(join(import.meta.dirname, 'golden', 'nl-parser-cases.json'), 'utf8'),
) as { defaults: { tz: string; now: string; options: LocaleOptions }; cases: GoldenCase[] };

const { defaults } = golden;

function wallClock(local: string, timeZone: string): number {
  return zonedToInstant(parseNaiveLocal(local), timeZone, { disambiguation: 'reject' });
}

function expected(testCase: GoldenCase, timeZone: string): ParsedEventDraft {
  if (testCase.unparsed) return { title: testCase.input };
  const want = testCase.expect!;
  const draft: ParsedEventDraft = { title: want.title };
  if (want.start_utc) draft.startMs = Date.parse(want.start_utc);
  if (want.start) draft.startMs = wallClock(want.start, timeZone);
  if (want.end_utc) draft.endMs = Date.parse(want.end_utc);
  if (want.end) draft.endMs = wallClock(want.end, timeZone);
  if (want.location !== undefined) draft.location = want.location;
  return draft;
}

describe('golden file: sentence → event draft (FR-12)', () => {
  it.each(golden.cases)('$id: $input', (testCase) => {
    const timeZone = testCase.tz ?? defaults.tz;
    const draft = parseEventText(testCase.input, {
      now: wallClock(testCase.now ?? defaults.now, timeZone),
      timeZone,
      ...defaults.options,
      ...testCase.options,
    });
    expect(draft).toEqual(expected(testCase, timeZone));
  });

  it('holds at least 150 phrases, and every id is unique', () => {
    const ids = golden.cases.map((c) => c.id);
    expect(ids.length).toBeGreaterThanOrEqual(150);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('refuses some phrases — a suite that parses everything proves nothing about guessing', () => {
    expect(golden.cases.filter((c) => c.unparsed).length).toBeGreaterThanOrEqual(30);
  });
});

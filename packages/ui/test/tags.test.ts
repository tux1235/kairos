/**
 * An event's tags (FR-13, ADR-010): the names a person files an event under.
 *
 * ADR-010 leaves the server refusing only a null or empty tag and gives the client the rest —
 * trimmed, non-empty, unique ignoring case — so two spellings of one tag never reach a provider
 * as two categories.
 */
import { describe, expect, it } from 'vitest';
import { normaliseTags, tagsIn } from '../src/calendar/tags';

describe('the tags an event keeps', () => {
  it('trims each one and drops what is left empty', () => {
    expect(normaliseTags(['  Exam ', '', '   ', 'Maths'])).toEqual(['Exam', 'Maths']);
  });

  it('keeps one of each, ignoring case, in the spelling first given', () => {
    expect(normaliseTags(['Exam', 'exam', 'EXAM ', 'Maths'])).toEqual(['Exam', 'Maths']);
  });

  it('keeps the order they were given in', () => {
    expect(normaliseTags(['Maths', 'Exam'])).toEqual(['Maths', 'Exam']);
  });
});

describe('the tags a calendar already uses', () => {
  it('lists each once, ignoring case, in alphabetical order', () => {
    const events = [{ tags: ['Maths', 'Exam'] }, {}, { tags: ['exam', 'Art'] }];

    expect(tagsIn(events)).toEqual(['Art', 'Exam', 'Maths']);
  });

  it('is empty for a calendar with none', () => {
    expect(tagsIn([{}, { tags: [] }])).toEqual([]);
  });
});

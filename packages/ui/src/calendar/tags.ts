/**
 * An event's tags (FR-13, ADR-010): the names a person files an event under.
 *
 * A tag is only a name — it has no colour and no record of its own — so the one rule is about the
 * names: ADR-010 has the server refuse only a null or empty tag and leaves the client to keep them
 * trimmed, non-empty and unique ignoring case, so "Exam" and "exam " never reach a provider as two
 * categories.
 */

/** The tags as an event keeps them: trimmed, none empty, one of each ignoring case, in order. */
export function normaliseTags(tags: readonly string[]): string[] {
  const kept: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const name = tag.trim();
    const key = name.toLowerCase();
    if (name === '' || seen.has(key)) continue;
    seen.add(key);
    kept.push(name);
  }
  return kept;
}

/** Every tag the events carry, once each ignoring case, in alphabetical order — what to offer. */
export function tagsIn(events: readonly { tags?: readonly string[] }[]): string[] {
  return normaliseTags(events.flatMap((event) => event.tags ?? [])).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' }),
  );
}

/**
 * An event's tags as a clause of its spoken label (FR-13), or nothing. "Tagged" goes first so the
 * names are not heard as more of the place before them.
 */
export function tagged(tags: readonly string[] | undefined): string | null {
  return tags === undefined || tags.length === 0 ? null : 'tagged ' + tags.join(', ');
}

import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { clockFormat } from './clock';
import { EventRow } from './EventRow';
import { hasEnded } from './search';
import type { SearchableEvent } from './search';

export interface SearchViewProps {
  query: string;
  onQueryChange: (query: string) => void;
  /** Already matched and ordered by `searchEvents`. This view groups them; it does not sort. */
  results: readonly SearchableEvent[];
  /** The instant the two groups are split at, and the same one the results were ordered by. */
  now: number;
  /** The viewer's IANA zone. Every reading on this screen is rendered in it. */
  timeZone: string;
  locale?: string;
  onSelect: (event: SearchableEvent) => void;
  /** The way back to the board. */
  onDismiss: () => void;
  topInset?: number;
}

/**
 * Searching the calendar (FR-7).
 *
 * **A destination of the calendar tab, not a tab of its own and not a sheet.** It is opened by
 * the word `Search` in the board's title row — the row that holds `New` and had the room, as
 * against the control row, where a fifth member genuinely does not fit at 390dp. A sheet was the
 * other candidate and is wrong for the reason the editor is right to be one: a sheet is a
 * self-contained sub-task laid over the thing it edits, and search is somewhere you go.
 *
 * **The control is the word, not a magnifying glass.** A destination in Kairos is never carried
 * by a glyph — the two pager chevrons are direction, and `Icon`'s marks say what a control does
 * to the thing it sits in; neither is a destination.
 *
 * **The header is the board header's own construction**, so arriving here is not arriving in a
 * different product: a tracked-caps name with the way out at the far end, the value beneath it,
 * and the 2dp `borderStrong` rod closing the whole band. The query is that band's value, which
 * is why it is set as text on the row rather than in a box — the same thing every other text
 * entry in the product does.
 *
 * **Results are grouped under UPCOMING and EARLIER**, which is the one piece of design work the
 * ordering asked for. `searchEvents` puts what is still to come first because "when is the
 * dentist" is a question about the next one — but a list that silently reverses direction
 * halfway down is a list that looks broken. Naming the two groups makes the rule legible
 * instead, and costs two rows of caption type.
 *
 * There is no relevance score and no snippet of the matched text. A calendar search returns tens
 * of rows, not thousands; the row already shows every field that can match except notes, and a
 * highlighted fragment would be a fourth reading on a row whose whole job is to be scanned.
 */
export function SearchView({
  query,
  onQueryChange,
  results,
  now,
  timeZone,
  locale,
  onSelect,
  onDismiss,
  topInset = 0,
}: SearchViewProps) {
  const colour = useColour();
  const clock = useMemo(() => clockFormat(locale, timeZone), [locale, timeZone]);
  const dayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone,
      }),
    [locale, timeZone],
  );

  const upcoming = results.filter((event) => !hasEnded(event, now));
  const earlier = results.filter((event) => hasEnded(event, now));
  const searching = query.trim() !== '';

  return (
    <View style={[styles.screen, { backgroundColor: colour.background }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: colour.background,
            borderBottomColor: colour.borderStrong,
            paddingTop: topInset + spacing.sm,
          },
        ]}
      >
        <View style={styles.nameRow}>
          {/* A page one level down: its name at the editor's heading size, the way out beside it. */}
          <Text variant="title" accessibilityRole="header" numberOfLines={1} style={styles.title}>
            Search
          </Text>
          <Button label="Close" variant="plain" onPress={onDismiss} />
        </View>
        <TextField
          label="Search"
          value={query}
          onChange={onQueryChange}
          placeholder="Title, place, note or tag"
        />
      </View>

      {!searching ? (
        // Attendees are named in FR-7 and are not here to be searched: the client holds no
        // participants yet. Naming the three fields that do work is the honest version of that,
        // and it is a sentence the screen can stop saying when the fourth arrives.
        <Empty
          line="Search titles, places, notes and tags."
          hint="Every event on this device, however far back."
        />
      ) : results.length === 0 ? (
        <Empty
          line={'Nothing matches “' + query.trim() + '”.'}
          hint="Try one word, or part of one."
        />
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          <Group
            name="Upcoming"
            events={upcoming}
            clock={clock}
            dayLabel={dayLabel}
            onSelect={onSelect}
          />
          <Group
            name="Earlier"
            events={earlier}
            clock={clock}
            dayLabel={dayLabel}
            onSelect={onSelect}
          />
        </ScrollView>
      )}
    </View>
  );
}

interface GroupProps {
  name: string;
  events: readonly SearchableEvent[];
  clock: Intl.DateTimeFormat;
  dayLabel: Intl.DateTimeFormat;
  onSelect: (event: SearchableEvent) => void;
}

/**
 * One half of the results, named.
 *
 * The head carries its own count at the far end, in tabular figures — the same treatment every
 * other number in the product gets, and the answer to "is it worth scrolling" without scrolling.
 * An empty half draws nothing at all rather than a head with a zero under it: a heading over
 * nothing is a row that says only that it has nothing to say.
 */
function Group({ name, events, clock, dayLabel, onSelect }: GroupProps) {
  if (events.length === 0) return null;

  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        {/* The Tasks comp's group head: heavy, with its count faint beside it (#507). */}
        <Text variant="title" numberOfLines={1} style={styles.groupName}>
          {name}
        </Text>
        <Text variant="label" tone="faint" numeric style={styles.count}>
          {String(events.length)}
        </Text>
      </View>
      {events.map((event) => (
        <EventRow
          key={event.id}
          event={event}
          // A search result carries its day: the two groups run across weeks, and nothing else
          // on the row says which one this is.
          day={dayLabel.format(new Date(event.startMs))}
          time={event.allDay ? 'All-day' : clock.format(new Date(event.startMs))}
          onPress={() => onSelect(event)}
        />
      ))}
    </View>
  );
}

/**
 * What the screen says when it has no rows to show — before a query, and after one that found
 * nothing. Two lines: what is true, and what to do about it. It is set in the reading type
 * rather than centred in a large one, because this is a state the screen passes through on the
 * way to its job, not an occasion.
 */
function Empty({ line, hint }: { line: string; hint: string }) {
  return (
    <View style={styles.empty}>
      <Text variant="body" tone="muted">
        {line}
      </Text>
      <Text variant="caption" tone="muted">
        {hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { flex: 1, fontSize: 34, lineHeight: 40, letterSpacing: -1.4 },
  groupName: { flexShrink: 1, fontSize: 21, letterSpacing: -0.6 },
  count: { fontWeight: '800' },
  screen: { flex: 1 },
  // The band closes with the board header's own rod, so the two headers are the same object.
  header: { borderBottomWidth: 2, paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  // The name yields to the button rather than pushing it off: OS font scaling grows both.
  name: { flexShrink: 1 },
  list: { paddingBottom: spacing.lg },
  group: { paddingHorizontal: spacing.md },
  // More space above a head than below it, so a head belongs to what follows it.
  groupHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-start',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  empty: { padding: spacing.md, paddingTop: spacing.xl, gap: spacing.xs },
});

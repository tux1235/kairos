import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import { MIN_TARGET, blend, inkFor, radius, spacing } from '../tokens';
import { OverlayMark } from './OverlayMark';
import { TaskCount, tasksSpoken } from './TaskChip';
import type { SearchableEvent } from './search';
import { tagged } from './tags';

export interface EventRowProps {
  event: SearchableEvent;
  /**
   * The caption above the reading: which day it falls on.
   *
   * Search needs it — its two groups run across weeks and a row has nothing else to date it by.
   * The agenda omits it, because the row already sits under a day head.
   */
  day?: string;
  /** The reading, in tabular figures: a clock time, or `All-day`. */
  time: string;
  /** When it ends, set small under the start: the comp's `15:00` over `16:00`. */
  until?: string;
  /** The calendar it is in, by name, on the detail line: `Family`. */
  calendar?: string;
  /** The title of another of the person's events it overlaps, said as `overlaps Dentist`. */
  overlaps?: string;
  onPress: () => void;
}

/**
 * One event, as a row: the Month comp's agenda row (#507). **Search, the agenda and the month's
 * day list are the same row**, the same component, so an event reads the same on screens one tap
 * apart.
 *
 * The time leads, in a column of its own: the start heavy, the end small under it. Then the
 * event's ink: a bar printed down the title's edge on paper, a round swatch on the black stock,
 * as each comp prints it. Then the title, with what calendar it is in, where, and what it is filed
 * under on the line below. One that overlaps another of the person's events says so twice: a
 * `clash` badge on its title and `overlaps …` in words (NFR-6). Its own tasks (#467) are the
 * week block's count at the title's end, the square and how many are still open.
 */
/**
 * The time column's width at 100% Text Size, from Bricolage's own widths (measured in the web
 * build): `All-day` at 15/800 is 52.6dp, a clock reading 41.7. A search result's day caption
 * above it, `Wed 28 Oct` at 12/600, is 66.4. The old 48 cut `All-day`, and every reading past
 * 100%, to `…` (#628). The column grows with Text Size, as its words do.
 */
const WHEN_WIDTH = 54;
const WHEN_WIDTH_WITH_DAY = 68;

export function EventRow({ event, day, time, until, calendar, overlaps, onPress }: EventRowProps) {
  const { fontScale } = useWindowDimensions();
  const { colour, scheme } = useTheme();
  const place = event.location?.trim() ?? '';
  const tags = event.tags ?? [];
  // An overlay's event names the overlay first (#470): whose schedule it is, in words (NFR-6).
  const overlay = event.overlay?.name ?? '';
  const detail = [
    overlay,
    calendar ?? '',
    place,
    tags.join(', '),
    overlaps === undefined ? '' : `overlaps ${overlaps}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const ink = inkFor(event.colour, scheme);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        overlay === '' ? event.title : `${overlay}: ${event.title}`,
        day,
        until === undefined ? time : `${time} – ${until}`,
        calendar,
        place,
        tagged(tags),
        overlaps === undefined ? null : `clashes with ${overlaps}`,
        tasksSpoken(event.tasks),
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderTopColor: colour.border },
        pressed && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      <View
        style={[
          styles.when,
          { width: Math.ceil((day === undefined ? WHEN_WIDTH : WHEN_WIDTH_WITH_DAY) * fontScale) },
        ]}
      >
        {day === undefined ? null : (
          <Text variant="caption" tone="faint" numeric numberOfLines={1}>
            {day}
          </Text>
        )}
        <Text variant="body" numeric numberOfLines={1} style={styles.time}>
          {time}
        </Text>
        {until === undefined ? null : (
          <Text variant="caption" tone="faint" numeric numberOfLines={1}>
            {until}
          </Text>
        )}
      </View>
      {/* An overlay's event leads with the overlay's rod, the person's own with its ink: two
          shapes, so mine and theirs part before their colours do (#470). */}
      {event.overlay !== undefined ? (
        <View style={styles.markColumn}>
          <OverlayMark colour={ink} />
        </View>
      ) : scheme === 'dark' ? (
        <View style={styles.markColumn}>
          <View style={[styles.swatch, { backgroundColor: ink }]} />
        </View>
      ) : null}
      <View
        style={[styles.body, scheme === 'light' && event.overlay === undefined && styles.barred]}
      >
        {scheme === 'light' && event.overlay === undefined ? (
          <View style={[styles.bar, { backgroundColor: ink, mixBlendMode: blend[scheme] }]} />
        ) : null}
        <View style={styles.titleLine}>
          <Text variant="body" numberOfLines={1} style={styles.title}>
            {event.title}
          </Text>
          {overlaps === undefined ? null : (
            <View
              style={[
                styles.badge,
                { backgroundColor: scheme === 'dark' ? colour.accent : colour.danger },
              ]}
            >
              <Text
                variant="caption"
                numberOfLines={1}
                style={[
                  styles.badgeText,
                  { color: scheme === 'dark' ? colour.onAccent : colour.textInverse },
                ]}
              >
                clash
              </Text>
            </View>
          )}
          {event.tasks === undefined || event.tasks.length === 0 ? null : (
            <TaskCount tasks={event.tasks} />
          )}
        </View>
        {detail === '' ? null : (
          <Text variant="caption" tone="muted" numberOfLines={1} style={styles.detail}>
            {detail}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 2,
    borderTopWidth: 1,
    paddingVertical: 6,
    // No fixed height — Dynamic Type grows it — but it clears the target floor at every scale.
    minHeight: MIN_TARGET,
  },
  // The reading never yields to the title: a row whose time is cut is no longer a timetable.
  when: { flexShrink: 0, paddingTop: 3 },
  time: { fontSize: 15, fontWeight: '800' },
  markColumn: { width: 14, alignItems: 'center', paddingTop: 6 },
  swatch: { width: 14, height: 14, borderRadius: radius.pill },
  body: { flex: 1, minWidth: 0, paddingVertical: 3 },
  barred: { paddingLeft: spacing.sm + 2 },
  bar: { position: 'absolute', left: 0, top: 2, bottom: 2, width: 5 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flexShrink: 1, fontSize: 15.5, lineHeight: 19, fontWeight: '700' },
  detail: { fontSize: 12, lineHeight: 16 },
  badge: { borderRadius: radius.md, paddingHorizontal: 6, flexShrink: 0 },
  badgeText: { fontSize: 10.5, lineHeight: 15, fontWeight: '800' },
});

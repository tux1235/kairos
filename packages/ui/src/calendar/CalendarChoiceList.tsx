import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { radius, spacing, wash } from '../tokens';
import { repeatedNames } from './calendar-names';

export interface CalendarChoiceListProps {
  /** The accessible name prefixed onto every choice: `Calendar, Work`. */
  label: string;
  /**
   * The calendars to offer, already filtered to the writable ones by the caller.
   *
   * `account` is where the calendar came from, in words — the address of the connected account it
   * mirrors, or what the caller calls its own (#250). It is read **only** where two calendars
   * share a name; a calendar whose name is its own is named by it and nothing else.
   */
  calendars: readonly { id: string; name: string; colour: string; account?: string | null }[];
  /** The calendar chosen, or the one the store would choose if nothing has been (#248). */
  value: string | null;
  onChange: (calendarId: string) => void;
}

/**
 * Which calendar an event is in (#236, FR-2), on the editor's docked plane.
 *
 * **A calendar is drawn the way `CalendarList` and `TransferSheet` draw one** — its name beside a
 * 3dp mark in its own colour, never a filled row. The Borrowed Colour Rule is the reason: these
 * hues arrive from user data and from providers, cannot promise 4.5:1 behind a label, and a
 * column of ten filled rows would put ten competing hues beside the one blue that means
 * something here.
 *
 * **A chosen row is a loaded member**, the same `field` wash every chosen row on this plane
 * takes, so selection is carried by ground and weight rather than by the calendar's own colour —
 * which is already spoken for as identity.
 *
 * **There is no zero, and no unhighlighted state either** (#248). `Colour` has a zero because
 * "the calendar's" is a real answer distinct from any colour; here the equivalent would be
 * "whichever the store picks", which is not a choice a reader can hold. So the caller resolves it
 * instead: a new event opens on the calendar the store *would* choose, highlighted exactly as an
 * existing event's is. The row used to read `Default` and highlight nothing, which meant nothing
 * on screen said where the event was about to go.
 *
 * **A name two calendars share is not a name** (#250). Two accounts each with a `Work`, or two
 * accounts whose primary calendar is named by its own address, drew as two identical rows with
 * two identical accessible names — the mark is a colour, and a colour is not a name (NFR-6). Such
 * a row gains a second line saying which account it belongs to, in muted ink beneath the name,
 * the way `AccountList` and `LinkList` put a reading under the thing it is about. **Only the
 * colliding names get it**: `Google` under all ten of an account's calendars says nothing nine
 * times to answer a question about two, and this plane is somewhere a person chooses quickly.
 */
export function CalendarChoiceList({ label, calendars, value, onChange }: CalendarChoiceListProps) {
  const colour = useColour();
  const repeated = repeatedNames(calendars);

  return (
    <ScrollView
      accessibilityRole="radiogroup"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.group, { backgroundColor: colour.surface, borderColor: colour.border }]}>
        {calendars.map((calendar, index) => {
          const chosen = calendar.id === value;
          const account = repeated.has(calendar.name) ? (calendar.account ?? null) : null;
          return (
            <Pressable
              key={calendar.id}
              accessibilityRole="radio"
              aria-checked={chosen}
              accessibilityLabel={
                account === null
                  ? `${label}, ${calendar.name}`
                  : `${label}, ${calendar.name}, ${account}`
              }
              onPress={() => {
                if (!chosen) onChange(calendar.id);
              }}
              style={({ pressed }) => [
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
                chosen && {
                  backgroundColor: colour.field,
                  ...wash(colour.field, colour.fieldLift),
                },
                pressed && !chosen && { backgroundColor: colour.surfaceMuted },
                pressed && chosen && { backgroundColor: colour.fieldPressed },
              ]}
            >
              <View style={[styles.mark, { backgroundColor: calendar.colour }]} />
              {/* The name and what tells it apart read as one block, so the mark stays beside the
                  pair rather than centring itself against a row that is sometimes two lines. */}
              <View style={styles.identity}>
                <Text
                  variant="body"
                  tone={chosen ? 'onField' : 'default'}
                  numberOfLines={1}
                  style={chosen ? styles.chosen : null}
                >
                  {calendar.name}
                </Text>
                {account === null ? null : (
                  <Text variant="body" tone={chosen ? 'onFieldMuted' : 'muted'} numberOfLines={1}>
                    {account}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // `RepeatList`'s group: hairlines divide the rows, one rule closes the set.
  group: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
  row: {
    // A minimum rather than a height: a qualified row is two lines, and Dynamic Type grows both.
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  // `CalendarList`'s mark: 3dp, one body line tall, never a ground.
  mark: { width: 3, height: 20 },
  identity: { flex: 1 },
  chosen: { fontWeight: '700' },
});

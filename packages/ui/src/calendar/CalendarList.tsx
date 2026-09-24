import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Switch } from '../components/Switch';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { calendarColourName, spacing } from '../tokens';
import { repeatedNames } from './calendar-names';

export interface CalendarListItem {
  id: string;
  name: string;
  colour: string;
  visible: boolean;
  /**
   * Where it came from, in words — the address of the connected account it mirrors, or what the
   * caller calls its own (#250). Read **only** where two calendars share a name.
   */
  account?: string | null;
  /**
   * What is wrong with it, in words — a subscribed feed that did not refresh (#160). Stated under
   * the name in `danger` ink, never the ink alone (NFR-6). Absent or `null` when nothing is.
   */
  failure?: string | null;
}

export interface CalendarListProps {
  calendars: readonly CalendarListItem[];
  /** The calendar whose colour button was pressed. The caller opens `CalendarColourSheet`. */
  onOpenColour: (id: string) => void;
  onVisibleChange: (id: string, visible: boolean) => void;
}

/**
 * An account's calendars (FR-13): what each is drawn in, and whether it is drawn at all.
 *
 * **A calendar's name is somebody's own words**, so a row cannot be a `Field`: that names itself
 * in tracked caps, and caps are for labels that name a thing, never for content the user wrote.
 * The name is body text, read as written, and wraps rather than truncating.
 *
 * **The colour is a mark, the way a month chip states its calendar**: 3dp at the leading side,
 * as tall as the name's first line, never a ground. The colour is also **named**, so the choice is
 * never the colour alone (NFR-6), and a colour a provider chose off the palette reads `Custom`.
 *
 * **The name of the colour is a quiet button, drawn as one** (owner, 2026-09-16, from the Android
 * dev build). It was a reading in the cord, the way a working-hours value is, and beside a switch
 * on a row of body text it did not look like something to press. An outlined member is what every
 * other control on Settings is — `Sign in`, `Clear calendar` — so the row now holds two controls
 * that both look like controls, and the name is only read.
 *
 * **Hidden is two channels**: the switch's position and `aria-checked`, and the name going to
 * muted ink, the slack a member takes when it is carrying nothing. The mark keeps its colour —
 * a hidden calendar still has one, and it comes back in it.
 *
 * **A name two calendars share is not a name** (#250). Two connected accounts each with a `Work`
 * drew as two identical rows — and, worse here than in the editor's picker, as two identical
 * `Show Work` switches and two identical colour buttons. That is `Disconnect Google` twice, the
 * defect #211 fixed on `AccountList`, one screen over. Such a row says which account it belongs
 * to under its name, and **every control on it carries that too**, because a row whose reading
 * is unambiguous and whose controls are not has only moved the problem. Only a repeated name
 * earns it: a line under all ten of an account's calendars answers nothing.
 */
export function CalendarList({ calendars, onOpenColour, onVisibleChange }: CalendarListProps) {
  const colour = useColour();
  const repeated = repeatedNames(calendars);

  return (
    <View>
      {calendars.map((calendar, index) => {
        const colourName = calendarColourName(calendar.colour) ?? 'Custom';
        const account = repeated.has(calendar.name) ? (calendar.account ?? null) : null;
        // What every control on this row calls the calendar it acts on.
        const named = account === null ? calendar.name : `${calendar.name}, ${account}`;
        return (
          <View
            key={calendar.id}
            style={[
              styles.row,
              index < calendars.length - 1 && {
                borderBottomWidth: 1,
                borderBottomColor: colour.border,
              },
            ]}
          >
            <View style={styles.identity}>
              <View style={[styles.mark, { backgroundColor: calendar.colour }]} />
              <View style={styles.name}>
                <Text variant="body" tone={calendar.visible ? 'default' : 'muted'}>
                  {calendar.name}
                </Text>
                {account === null ? null : (
                  <Text variant="body" tone="muted">
                    {account}
                  </Text>
                )}
                {calendar.failure == null ? null : (
                  <Text variant="body" tone="danger">
                    {calendar.failure}
                  </Text>
                )}
              </View>
            </View>
            <Button
              label={colourName}
              variant="quiet"
              accessibilityLabel={`${named}, colour ${colourName}`}
              onPress={() => onOpenColour(calendar.id)}
            />
            <Switch
              label={`Show ${named}`}
              value={calendar.visible}
              onChange={(visible) => onVisibleChange(calendar.id, visible)}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  // The mark and the name take the room and wrap; the two controls keep their size at the end.
  identity: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  // One body line tall, so it stands beside the name the way a chip's edge stands beside its title.
  mark: { width: 3, height: 20, alignSelf: 'center' },
  name: { flex: 1 },
});

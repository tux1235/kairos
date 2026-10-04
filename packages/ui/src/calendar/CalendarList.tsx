import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Switch } from '../components/Switch';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { calendarColourName, MIN_TARGET, spacing } from '../tokens';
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
   * The provider it mirrors, in words — `Google`, `Outlook`, `Apple` — drawn after the name in
   * brackets (owner, 2026-09-30, #385). Absent or `null` for one Kairos holds itself or a feed.
   */
  provider?: string | null;
  /**
   * What is wrong with it, in words — a subscribed feed that did not refresh (#160). Stated under
   * the name in `danger` ink, never the ink alone (NFR-6). Absent or `null` when nothing is.
   */
  failure?: string | null;
}

export interface CalendarListProps {
  calendars: readonly CalendarListItem[];
  /** The calendar whose pencil was pressed. The caller opens `CalendarEditSheet`. */
  onEdit: (id: string) => void;
  onVisibleChange: (id: string, visible: boolean) => void;
  /**
   * The calendars with an X (#385): the ones somebody made (`deletableCalendars`). Absent, or
   * without an id, a row has none. The caller confirms before anything is deleted.
   */
  deletable?: ReadonlySet<string>;
  onDelete?: (id: string) => void;
}

/**
 * An account's calendars (FR-13): what each is drawn in, and whether it is drawn at all.
 *
 * **A calendar's name is somebody's own words**, so a row cannot be a `Field`: that names itself
 * in tracked caps, and caps are for labels that name a thing, never for content the user wrote.
 * The name is body text, read as written, and wraps rather than truncating.
 *
 * **The colour is a mark, the way a month chip states its calendar**: 3dp at the leading side,
 * as tall as the name's first line, never a ground. The colour is also **named** — on the pencil,
 * to a reader, and in words on the sheet it opens — so the choice is never the colour alone
 * (NFR-6), and a colour a provider chose off the palette reads `Custom`.
 *
 * **A mirrored calendar says its provider after its name** — `Work (Google)` — in muted ink,
 * because the brackets are the app's words and the name is the person's (owner, 2026-09-30, #385:
 * the providers' own marks are not ours to draw). Words, not a logo, on every mirrored row.
 *
 * **A pencil edits the calendar** (the icons pass, owner, 2026-09-30, #385). It replaced the
 * colour's name drawn as a quiet button (2026-09-16), because the sheet it opens now holds the
 * name as well as the colour, for a calendar made in the app, and a button reading `Blue` does not
 * say "rename". Every calendar has one: every calendar has a colour to change.
 *
 * **A calendar somebody made carries an X at the row's end** (#385), in `danger` ink on a ruled
 * member, which asks before anything goes (`DeleteCalendarSheet`). It replaced `Delete a calendar`
 * under the list and its choose-then-confirm sheet: the calendar is chosen on itself now. The rows
 * without one are explained under the list (`keptCalendarsNote`), by the caller.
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
export function CalendarList({
  calendars,
  onEdit,
  onVisibleChange,
  deletable,
  onDelete,
}: CalendarListProps) {
  const colour = useColour();
  const repeated = repeatedNames(calendars);
  const anyDeletable =
    onDelete !== undefined && calendars.some((it) => deletable?.has(it.id) === true);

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
                  {calendar.provider == null ? null : (
                    <Text variant="body" tone="muted">{` (${calendar.provider})`}</Text>
                  )}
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
              label={`Edit ${named}, colour ${colourName}`}
              icon="pencil"
              variant="quiet"
              onPress={() => onEdit(calendar.id)}
            />
            <Switch
              label={`Show ${named}`}
              value={calendar.visible}
              onChange={(visible) => onVisibleChange(calendar.id, visible)}
            />
            {onDelete !== undefined && deletable?.has(calendar.id) === true ? (
              <Button
                label={`Delete ${named}`}
                icon="close"
                variant="danger"
                onPress={() => onDelete(calendar.id)}
              />
            ) : anyDeletable ? (
              // The X's place, kept on a row without one, so every pencil and switch in the list
              // stands in one column (the emulator pass, 2026-09-30: they jumped 54dp row to row).
              <View style={styles.noDelete} />
            ) : null}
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
  // An icon member's width (`Button`'s `iconOnly`).
  noDelete: { width: MIN_TARGET },
  identity: {
    flex: 1,
    minHeight: MIN_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  // One body line tall, so it stands beside the name the way a chip's edge stands beside its title.
  mark: { width: 3, height: 20, alignSelf: 'center' },
  name: { flex: 1 },
});

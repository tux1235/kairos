import { Pressable, StyleSheet, View } from 'react-native';
import { Switch } from '../components/Switch';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { calendarColourName, spacing } from '../tokens';

export interface CalendarListItem {
  id: string;
  name: string;
  colour: string;
  visible: boolean;
}

export interface CalendarListProps {
  calendars: readonly CalendarListItem[];
  /** The calendar whose colour row was pressed. The caller opens `CalendarColourSheet`. */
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
 * as tall as the name's first line, never a ground. Beside it the colour is **named** in the cord
 * — the reading is the control, as a working-hours value is — so the choice is never the colour
 * alone (NFR-6). A colour a provider chose off the palette reads `Custom`.
 *
 * **Hidden is two channels**: the switch's position and `aria-checked`, and the name going to
 * muted ink, the slack a member takes when it is carrying nothing. The mark keeps its colour —
 * a hidden calendar still has one, and it comes back in it.
 */
export function CalendarList({ calendars, onOpenColour, onVisibleChange }: CalendarListProps) {
  const colour = useColour();

  return (
    <View>
      {calendars.map((calendar, index) => {
        const colourName = calendarColourName(calendar.colour) ?? 'Custom';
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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${calendar.name}, colour ${colourName}`}
              onPress={() => onOpenColour(calendar.id)}
              style={styles.disclosure}
            >
              <View style={[styles.mark, { backgroundColor: calendar.colour }]} />
              <Text
                variant="body"
                tone={calendar.visible ? 'default' : 'muted'}
                style={styles.name}
              >
                {calendar.name}
              </Text>
              <Text variant="body" tone="accent" numberOfLines={1}>
                {colourName}
              </Text>
            </Pressable>
            <Switch
              label={`Show ${calendar.name}`}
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
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  // The whole run from the mark to the colour's name is one target, clearing 44dp on its own.
  disclosure: {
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

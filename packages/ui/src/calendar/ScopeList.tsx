import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { spacing } from '../tokens';

/**
 * Which occurrences of a repeating event a save or a delete applies to (FR-5, #116).
 *
 * `this`: the one that was opened. `following`: it and every one after it. `all`: the series.
 */
export type OccurrenceScope = 'this' | 'following' | 'all';

/** What each scope is called, on its row and to a screen reader. */
export const SCOPE_NAME: Record<OccurrenceScope, string> = {
  this: 'This event',
  following: 'This and following',
  all: 'All events',
};

export interface ScopeListProps {
  /** The accessible name prefixed onto every row: `Delete, This event`. */
  label: string;
  /** The scopes on offer, in the order they are drawn. */
  scopes: readonly OccurrenceScope[];
  onChoose: (scope: OccurrenceScope) => void;
  /** A delete draws its rows in `danger` ink: every one of them takes something away. */
  destructive?: boolean;
  /**
   * A row's own words, in place of the scope's name and the label before it: the one-answer
   * delete of an event with tasks (#467) says `Delete event`, since there is no "which" to ask.
   */
  names?: Partial<Record<OccurrenceScope, string>>;
}

/**
 * The answer to "which of them?" — asked on a pop-up over the editor (#657) when Save or Delete is
 * pressed on one occurrence of a repeating event.
 *
 * **`RepeatList`'s rows, but every one is the action rather than a choice held for later.** The
 * press has already been made — Save or Delete — so a radio followed by a confirm would be a
 * second press for a decision the reader has just made. Nothing is chosen until a row is pressed,
 * so no row is loaded, and the way out is the plane's own `Cancel`.
 *
 * Delete is stated, not amplified: the same ruled rows with `danger` ink, never a red plate.
 */
export function ScopeList({ label, scopes, onChoose, destructive = false, names }: ScopeListProps) {
  const colour = useColour();

  return (
    <View style={[styles.group, { borderColor: colour.border }]}>
      {scopes.map((scope, index) => (
        <Pressable
          key={scope}
          accessibilityRole="button"
          accessibilityLabel={names?.[scope] ?? label + ', ' + SCOPE_NAME[scope]}
          onPress={() => onChoose(scope)}
          style={({ pressed }) => [
            styles.row,
            index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
            pressed && { backgroundColor: colour.surfaceMuted },
          ]}
        >
          <Text variant="body" tone={destructive ? 'danger' : 'default'} numberOfLines={1}>
            {names?.[scope] ?? SCOPE_NAME[scope]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Hairline rows straight on the paper, a rule above and below the set (#507): no plate.
  group: { borderTopWidth: 1, borderBottomWidth: 1 },
  row: { minHeight: WHEEL_ITEM_HEIGHT, justifyContent: 'center', paddingHorizontal: spacing.md },
});

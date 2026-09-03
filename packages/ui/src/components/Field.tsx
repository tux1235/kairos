import { StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import { Text } from './Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';

export interface FieldProps {
  /** Tracked caps, naming the row: `STARTS`, `LOCATION`. Never content the user wrote. */
  label: string;
  children: ReactNode;
  /**
   * Shown under the value, inside the same row: the picker a value discloses when it is pressed.
   *
   * Inside the row rather than after it, so the rule that closes the row still closes the whole
   * of it. A picker that opened *below* the rule would read as belonging to the field beneath.
   */
  expanded?: ReactNode;
  /** The last row in a group closes without a rule, so the group ends on its own edge. */
  last?: boolean;
}

/**
 * One labelled row of a form.
 *
 * The world divides by rules, not by boxes, so a field is a label and a value separated by a
 * hairline from the row below — the same construction as a timetable's own rows. Boxing each
 * input would put a border around every value on the sheet and turn a short form into a grid of
 * cells competing with the grid behind it.
 *
 * The row has no fixed height: Dynamic Type and OS font scaling are a PRODUCT.md commitment,
 * and a form that pins its rows is the first thing to break under it.
 */
export function Field({ label, children, expanded, last = false }: FieldProps) {
  const colour = useColour();

  return (
    <View style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: colour.border }]}>
      <Text variant="label" tone="muted" caps numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.value}>{children}</View>
      {expanded}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.sm, gap: spacing.xs },
  value: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});

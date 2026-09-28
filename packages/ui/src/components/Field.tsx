import { StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import { Text } from './Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';

export interface FieldProps {
  /** Tracked caps, naming the row: `STARTS`, `LOCATION`. Never content the user wrote. */
  label: string;
  children: ReactNode;
  /** The last row in a group closes without a rule, so the group ends on its own edge. */
  last?: boolean;
  /**
   * What the row opens, set under its value and inside its rule (#350): the editor's choice
   * lists, which belong to the row that asked for them and not to the one below it.
   */
  below?: ReactNode;
}

/**
 * One labelled row of a form.
 *
 * The world divides by rules, not by boxes, so a field is a label and a value separated by a
 * hairline from the row below — the same construction as a timetable's own rows. Boxing every
 * value would turn a short form into a grid of cells competing with the grid behind it; only a
 * `TextField` draws a box, because an unboxed one gave no sign of where to type.
 *
 * The row has no fixed height: Dynamic Type and OS font scaling are a PRODUCT.md commitment,
 * and a form that pins its rows is the first thing to break under it.
 */
export function Field({ label, children, last = false, below }: FieldProps) {
  const colour = useColour();

  return (
    <View style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: colour.border }]}>
      <Text variant="label" tone="muted" caps numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.value}>{children}</View>
      {below === undefined ? null : <View style={styles.below}>{below}</View>}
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
  below: { paddingBottom: spacing.xs },
});

import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useColour } from '../theme';
import { radius, spacing } from '../tokens';

export interface StepperProps {
  /** What is being stepped, for the buttons' accessible names: `Start time`, `Day`. */
  label: string;
  /** The formatted reading. Set in tabular figures — it is a time. */
  value: string;
  /** How one step is described to a screen reader: `15 minutes`, `1 day`. */
  step: string;
  onStep: (direction: -1 | 1) => void;
  canDecrease?: boolean;
  canIncrease?: boolean;
}

/**
 * A value set by stepping, the way a departure board is set.
 *
 * **Why not a date picker.** The platform pickers are native modules, and Kairos ships one
 * component tree to iOS, Android *and* web (ADR-004) — a native picker would either break the
 * web target or fork the editor per platform. Stepping in quarter-hours is also the honest unit
 * here: the grid behind the sheet is cut into quarter-hours, and this editor exists to adjust an
 * event on a day the user is already looking at. Retargeting something three months out is
 * genuinely slow, and that is the trade this makes.
 *
 * A step that would break the interval is **disabled rather than refused after the fact**, so
 * the end can never be dragged below its own start and then reported as an error.
 */
export function Stepper({
  label,
  value,
  step,
  onStep,
  canDecrease = true,
  canIncrease = true,
}: StepperProps) {
  return (
    <View style={styles.row}>
      <Text variant="body" numeric numberOfLines={1} style={styles.value}>
        {value}
      </Text>
      <View style={styles.buttons}>
        <StepButton
          label={`${label} back ${step}`}
          glyph="−"
          disabled={!canDecrease}
          onPress={() => onStep(-1)}
        />
        <StepButton
          label={`${label} forward ${step}`}
          glyph="+"
          disabled={!canIncrease}
          onPress={() => onStep(1)}
        />
      </View>
    </View>
  );
}

interface StepButtonProps {
  label: string;
  glyph: string;
  disabled: boolean;
  onPress: () => void;
}

/**
 * The glyph is a minus or a plus set in the product's own type — not an icon standing in for
 * one. Kairos has no icon set (DESIGN.md), and the direction it steps is carried by the
 * accessible name rather than by the character, so nothing here depends on recognising a shape.
 */
function StepButton({ label, glyph, disabled, onPress }: StepButtonProps) {
  const colour = useColour();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          borderColor: colour.border,
          backgroundColor: disabled
            ? colour.surfaceMuted
            : pressed
              ? colour.surfaceMuted
              : 'transparent',
        },
      ]}
    >
      <Text variant="heading" tone={disabled ? 'muted' : 'default'}>
        {glyph}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  value: { flexShrink: 1 },
  buttons: { flexDirection: 'row', gap: spacing.xs },
  button: {
    minWidth: 44,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { Pressable, StyleSheet } from 'react-native';
import type { PressableProps } from 'react-native';
import { Text } from './Text';
import { useColour } from '../theme';
import { radius, spacing } from '../tokens';

export type ButtonVariant = 'primary' | 'quiet';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
}

/**
 * The only Button in Kairos (SSD §7.4). Other streams open an issue rather than writing one.
 *
 * `primary` is ink on the departure-board yellow — the signage system's own idea of "act here",
 * and the reason `field` exists as a token. `quiet` is a ruled button: a hairline box, the way a
 * timetable divides one cell from the next.
 *
 * State is carried by the label and the pressed/disabled affordances, not by colour alone
 * (NFR-6), and the hit area is 44pt tall so it clears the minimum touch target.
 */
export function Button({ label, variant = 'primary', disabled, ...rest }: ButtonProps) {
  const colour = useColour();
  const primary = variant === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: disabled
            ? colour.surfaceMuted
            : primary
              ? pressed
                ? colour.fieldPressed
                : colour.field
              : pressed
                ? colour.surfaceMuted
                : 'transparent',
          borderColor: primary && !disabled ? 'transparent' : colour.border,
        },
      ]}
      {...rest}
    >
      {/* Disabled drops to the recessed surface rather than dimming the field: the departure
          yellow at 40% over the night board is a muddy olive that reads as a rendering fault. */}
      <Text variant="label" tone={disabled ? 'muted' : primary ? 'onField' : 'default'} caps>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});

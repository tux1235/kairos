import { Pressable, StyleSheet } from 'react-native';
import type { PressableProps } from 'react-native';
import { Text } from './Text';
import { colour, radius, spacing } from '../tokens';

export type ButtonVariant = 'primary' | 'quiet';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
}

/**
 * The only Button in Kairos (SSD §7.4). Other streams open an issue rather than writing one.
 *
 * State is carried by the label and the pressed/disabled affordances, not by colour alone
 * (NFR-6), and the hit area is 44pt tall so it clears the minimum touch target.
 */
export function Button({ label, variant = 'primary', disabled, ...rest }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary' ? styles.primary : styles.quiet,
        pressed && (variant === 'primary' ? styles.primaryPressed : styles.quietPressed),
        disabled === true && styles.disabled,
      ]}
      {...rest}
    >
      <Text variant="label" tone={variant === 'primary' ? 'inverse' : 'accent'}>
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
  primary: { backgroundColor: colour.accent, borderColor: colour.accent },
  primaryPressed: { backgroundColor: colour.accentPressed, borderColor: colour.accentPressed },
  quiet: { backgroundColor: 'transparent', borderColor: colour.border },
  quietPressed: { backgroundColor: colour.surfaceMuted },
  disabled: { opacity: 0.4 },
});

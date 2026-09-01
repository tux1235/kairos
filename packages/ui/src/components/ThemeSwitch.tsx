import { Pressable, StyleSheet } from 'react-native';
import { Text } from './Text';
import { useTheme } from '../theme';
import { radius, spacing } from '../tokens';

/**
 * The day/night switch: which board is lit.
 *
 * It reads as a signage cell rather than an icon, because the whole product's rule is that a
 * destination is never carried by a glyph alone (NFR-6, and the shell's own precedent in
 * `_layout.tsx`). The label names the board you are *on*; the accessibility hint names where
 * pressing takes you, so a screen-reader user is not left guessing which way the switch runs.
 *
 * Pressing it resolves `system` first, so the first press always visibly moves the board.
 */
export function ThemeSwitch() {
  const { colour, scheme, toggle } = useTheme();
  // The label names where pressing takes you, not the board you are already looking at. The
  // board you are on is the whole screen; a control that names it is describing the obvious
  // while its own hint promises the opposite.
  const target = scheme === 'dark' ? 'Day board' : 'Night board';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Switch to the ${target.toLowerCase()}`}
      onPress={toggle}
      style={({ pressed }) => [
        styles.base,
        {
          borderColor: colour.border,
          backgroundColor: pressed ? colour.surfaceMuted : 'transparent',
        },
      ]}
    >
      <Text variant="label" tone="muted" caps numberOfLines={1}>
        {target}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

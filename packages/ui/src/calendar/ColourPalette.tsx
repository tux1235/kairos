import { Pressable, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import { useTheme } from '../theme';
import {
  calendarColourName,
  calendarColours,
  inkFor,
  MIN_TARGET,
  radius,
  spacing,
} from '../tokens';

export interface ColourPaletteProps {
  /** The colour chosen, or `null` when none of the swatches is (an event in its calendar's). */
  value: string | null;
  onChange: (hex: string) => void;
  /**
   * Prefixed onto every swatch's accessible name — `Colour, Green` — where the palette is one
   * picker among several and a swatch met on its own has to say which. A sheet that is nothing
   * but the palette leaves it off.
   */
  label?: string;
  /** Drawn inside the group, before the swatches: the editor's `Calendar colour` zero. */
  leading?: ReactNode;
}

/**
 * The fixed palette (FR-13), as a group of swatches — one component for a calendar's colour and
 * for an event's own, so the two can never offer different colours or draw them differently.
 *
 * **A swatch is filled with the ink its colour prints in** on the stock being shown (#507), so the
 * colour picked is the colour the event is printed in. The stored hex is what is chosen and saved.
 * Each is a 26dp disc in a 44dp target, five to a row.
 *
 * **The chosen swatch wears a collar**: a 2dp ring in the cord around the disc, the same ring that
 * marks today, because selection is tension in this world and a ring is the cord's shape. It is a
 * `radio` with `aria-checked` and the colour's name, so the choice is never the colour alone.
 *
 * A colour chosen off the palette — by a provider, today — leads the grid as `Current colour`
 * until another is chosen, so opening the palette can never quietly lose it.
 */
export function ColourPalette({ value, onChange, label, leading }: ColourPaletteProps) {
  const { colour, scheme } = useTheme();
  const swatches = [
    ...(value !== null && calendarColourName(value) === null
      ? [{ name: 'Current colour', hex: value }]
      : []),
    ...calendarColours,
  ];

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label ?? 'Colour'}>
      {leading}
      <View style={styles.grid}>
        {swatches.map((swatch) => {
          const chosen = value !== null && swatch.hex.toUpperCase() === value.toUpperCase();
          return (
            <Pressable
              key={swatch.name}
              accessibilityRole="radio"
              aria-checked={chosen}
              accessibilityLabel={label === undefined ? swatch.name : label + ', ' + swatch.name}
              onPress={() => onChange(swatch.hex)}
              style={styles.target}
            >
              <View style={[styles.collar, chosen && { borderColor: colour.text }]}>
                <View style={[styles.disc, { backgroundColor: inkFor(swatch.hex, scheme) }]} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Five even columns, so ten colours are two full rows that span the width, and a current colour
  // off the palette starts a third rather than pushing the grid out of line.
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, paddingBottom: spacing.md },
  // A fifth of the row wide and the floor tall: never under the floor, even on a 320dp phone.
  target: { width: '20%', height: MIN_TARGET, alignItems: 'center', justifyContent: 'center' },
  collar: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: { width: 26, height: 26, borderRadius: radius.pill },
});

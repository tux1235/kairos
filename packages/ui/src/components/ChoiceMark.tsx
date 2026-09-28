import { StyleSheet, View } from 'react-native';
import { useColour } from '../theme';
import { radius } from '../tokens';

export interface ChoiceMarkProps {
  /** `one` for a choice that takes the last one away (a radio), `many` for one of a set. */
  kind: 'one' | 'many';
  chosen: boolean;
}

/** The mark's box, and the stroke it is drawn at — the rod weight the chevron is cut at. */
const SIZE = 20;
const STROKE = 2;

/**
 * Whether a row of a choice list is chosen, drawn at its leading edge (#350).
 *
 * **Two shapes, because the two kinds of list behave differently**: a ring for a choice that
 * takes the last one away, a square for one of a set that composes. Which is which is read before
 * the press, by the shape, rather than learnt after it — and neither is carried by colour alone
 * (NFR-6); the row's `radio` or `checkbox` role says the same to the ear.
 *
 * Chosen, the ring takes the cord and holds a `field` dot, and the square is a `field` plate with
 * a drawn tick: selection is a loaded member in this world, now drawn at the size of a mark rather
 * than as the row's whole ground, so a list opened inside the form does not put a column of blue
 * plates between its rows. Unchosen, both are outlined in `textMuted`, which clears 3:1 against
 * the sheet where the hairline `border` does not.
 *
 * Drawn, not a glyph, for the reason the chevron is: `☐` and `✓` are whatever the platform sans
 * decides they are.
 */
export function ChoiceMark({ kind, chosen }: ChoiceMarkProps) {
  const colour = useColour();

  if (kind === 'one') {
    return (
      <View
        aria-hidden
        style={[
          styles.box,
          styles.ring,
          { borderColor: chosen ? colour.accent : colour.textMuted },
        ]}
      >
        {chosen ? <View style={[styles.dot, { backgroundColor: colour.field }]} /> : null}
      </View>
    );
  }

  return (
    <View
      aria-hidden
      style={[
        styles.box,
        styles.square,
        chosen
          ? { backgroundColor: colour.field, borderColor: colour.field }
          : { borderColor: colour.textMuted },
      ]}
    >
      {chosen ? <View style={[styles.tick, { borderColor: colour.onField }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: SIZE,
    height: SIZE,
    borderWidth: STROKE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { borderRadius: radius.pill },
  dot: { width: 10, height: 10, borderRadius: radius.pill },
  square: { borderRadius: 4 },
  // Two borders of a box turned an eighth: the short arm and the long one of a tick, lifted a
  // hair so the turned box sits on the square's optical centre.
  tick: {
    width: 6,
    height: 11,
    borderRightWidth: STROKE,
    borderBottomWidth: STROKE,
    transform: [{ translateY: -1 }, { rotate: '45deg' }],
  },
});

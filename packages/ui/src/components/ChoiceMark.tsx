import { StyleSheet, View } from 'react-native';
import { Icon } from './Icon';
import { useColour } from '../theme';
import { radius } from '../tokens';

export interface ChoiceMarkProps {
  /** `one` for a choice that takes the last one away (a radio), `many` for one of a set. */
  kind: 'one' | 'many';
  chosen: boolean;
  /**
   * The square at the size of a caption line, for a task chip on the board (#467), where the
   * mark sits inside a 24dp chip or a month cell's line rather than at a row's leading edge.
   */
  small?: boolean;
  /** The Tasks comp's 22dp square, a heavier stroke, for a list of tasks to tick. */
  large?: boolean;
  /** The editor comp's 18dp square, for an event's tasks. */
  medium?: boolean;
  /** Overdue: the empty square cut in red (#507). */
  alarm?: boolean;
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
export function ChoiceMark({
  kind,
  chosen,
  small = false,
  large = false,
  medium = false,
  alarm = false,
}: ChoiceMarkProps) {
  const colour = useColour();

  if (kind === 'one') {
    return (
      <View aria-hidden style={[styles.box, styles.ring, { borderColor: colour.text }]}>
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
        small && styles.smallBox,
        large && styles.largeBox,
        medium && styles.mediumBox,
        chosen
          ? { backgroundColor: colour.field, borderColor: colour.field }
          : { borderColor: alarm ? colour.danger : colour.text },
      ]}
    >
      {/* The small square on the board is printed solid when done, as the comps draw it: at 10dp
          a tick would be a smudge. */}
      {chosen && !small ? (
        <Icon
          name="check"
          ink={colour.onField}
          size={large ? 15 : medium ? 13 : 14}
          weight={large ? 3.2 : 3}
        />
      ) : null}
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
  // Square cut, like a rubber stamp's box: the comps' checkboxes have no rounding.
  square: { borderRadius: 0 },
  // The board's square: 10dp with a 1.6dp key-ink stroke, the comps' band and block mark.
  smallBox: { width: 10, height: 10, borderWidth: 1.6 },
  largeBox: { width: 22, height: 22, borderWidth: 2.2 },
  mediumBox: { width: 18, height: 18, borderWidth: 2 },
});

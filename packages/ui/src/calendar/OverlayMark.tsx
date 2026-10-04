import { StyleSheet, View } from 'react-native';
import { radius, typography } from '../tokens';

/** The rod's width, the same one a track's lane draws at its full length. */
export const OVERLAY_ROD = 4;

export interface OverlayMarkProps {
  /** The overlay's colour. */
  colour: string;
  /**
   * Drawn as a ring rather than filled: an overlay that is hidden (#470). A difference in shape,
   * so it holds in greyscale and for a reader who cannot tell the colour (NFR-6).
   */
  hollow?: boolean;
}

/**
 * An overlay's mark (D-3, #470): its rod, one caption line tall, rounded at both ends.
 *
 * Wherever an overlay is named — a month cell's summary, an agenda day, an all-day chip, the
 * board's row of overlays — it leads with the rod its lane draws on the week, so one shape means
 * "somebody else's schedule" on every screen. The person's own events lead with a square 3dp edge
 * instead; the two differ in shape before they differ in colour.
 */
export function OverlayMark({ colour, hollow = false }: OverlayMarkProps) {
  return (
    <View
      aria-hidden
      testID={hollow ? 'overlay-mark-hollow' : 'overlay-mark'}
      style={[
        styles.mark,
        hollow ? [styles.hollow, { borderColor: colour }] : { backgroundColor: colour },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  mark: {
    width: OVERLAY_ROD,
    height: typography.caption.lineHeight - 2,
    borderRadius: radius.pill,
    flexShrink: 0,
  },
  // A 4dp ring would be all border and read as filled, so the ring is 2dp wider and borrows the
  // 1dp either side back from its neighbours: nothing beside it moves when an overlay is hidden.
  hollow: { width: OVERLAY_ROD + 2, marginHorizontal: -1, borderWidth: 1.5 },
});

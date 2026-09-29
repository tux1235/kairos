import { StyleSheet, View } from 'react-native';

/**
 * Kairos's icon set: marks drawn from the same 2dp stroke as the pager's chevron, not a font.
 *
 * **Why a set now** (owner, 2026-09-29, the P2 dogfood find). `Show` beside the password box left
 * it shorter than every other box on its form; an eye fits inside the box, where a phone's own
 * password fields already put it. A destination is still named by a word — an icon here says what
 * a control does to the thing it sits in.
 *
 * Drawn from `View` borders rather than SVG, as the chevron is, so the set needs no native module
 * and no new build to reach a phone.
 */
export type IconName = 'eye' | 'eye-off';

export interface IconProps {
  name: IconName;
  ink: string;
}

/** The stroke every mark is drawn in: the rod weight of the chevron and the board header. */
const STROKE = 2;
/**
 * The side of the square the eye's lens is cut from. Rotated a quarter turn, its two sharp
 * corners become the eye's ends: 14 × √2 is a 20dp eye, the size the chevron's box sits at.
 */
const LENS = 14;
/** The lids' curve. Less than the full side, so the lens opens to an eye rather than a slit. */
const LID = 11;
const PUPIL = 6;
/** The bar across `eye-off`, corner to corner of the 20dp box. */
const SLASH = 24;

/** Decorative: the control a mark sits in carries the name. */
export function Icon({ name, ink }: IconProps) {
  return (
    <View aria-hidden style={styles.box}>
      <View style={[styles.lens, { borderColor: ink }]} />
      <View style={[styles.pupil, { backgroundColor: ink }]} />
      {name === 'eye-off' ? <View style={[styles.slash, { backgroundColor: ink }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  lens: {
    position: 'absolute',
    width: LENS,
    height: LENS,
    borderWidth: STROKE,
    borderTopLeftRadius: LID,
    borderBottomRightRadius: LID,
    transform: [{ rotate: '45deg' }],
  },
  pupil: { position: 'absolute', width: PUPIL, height: PUPIL, borderRadius: PUPIL / 2 },
  slash: {
    position: 'absolute',
    width: SLASH,
    height: STROKE,
    borderRadius: STROKE / 2,
    transform: [{ rotate: '45deg' }],
  },
});

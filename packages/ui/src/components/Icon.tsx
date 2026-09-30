import { StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';

/**
 * Kairos's icon set: marks drawn from the same 2dp stroke as the pager's chevron, not a font.
 *
 * **Why a set** (owner, 2026-09-29, the P2 dogfood find). `Show` beside the password box left it
 * shorter than every other box on its form; an eye fits inside the box, where a phone's own
 * password fields already put it.
 *
 * **The icons pass** (owner, 2026-09-30) gave the set the controls that recur across the app —
 * refresh, close, plus, search, edit, the view menu, import, export, subscribe — and retired the
 * old rule that a destination is never carried by a mark. Every mark still sits in a control that
 * names its action to a reader (`Sync maya@gmail.com now`, `Search`); the mark is what the eye
 * reads, the name is what the ear hears.
 *
 * Drawn from `View` borders rather than SVG, as the chevron is, so the set needs no native module
 * and no new build to reach a phone. Every mark is composed in a 20dp box; `size` scales the box.
 */
export type IconName =
  | 'eye'
  | 'eye-off'
  | 'refresh'
  | 'close'
  | 'plus'
  | 'search'
  | 'pencil'
  | 'view'
  | 'import'
  | 'export'
  | 'feed';

export interface IconProps {
  name: IconName;
  ink: string;
  /** The box's side in dp. Default 20, the size the chevron's box sits at. */
  size?: number;
}

/** The stroke every mark is drawn in: the rod weight of the chevron and the board header. */
const STROKE = 2;
const BOX = 20;
/**
 * The side of the square the eye's lens is cut from. Rotated a quarter turn, its two sharp
 * corners become the eye's ends: 14 × √2 is a 20dp eye.
 */
const LENS = 14;
/** The lids' curve. Less than the full side, so the lens opens to an eye rather than a slit. */
const LID = 11;
const PUPIL = 6;
/** The bar across `eye-off`, corner to corner of the box. */
const SLASH = 24;

/** Decorative: the control a mark sits in carries the name. */
export function Icon({ name, ink, size = BOX }: IconProps) {
  const scale = size / BOX;
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      {/* Drawn at 20 and scaled about its own centre, which is kept on the outer box's centre. */}
      <View
        style={[
          styles.box,
          { left: (size - BOX) / 2, top: (size - BOX) / 2 },
          scale === 1 ? null : { transform: [{ scale }] },
        ]}
      >
        {MARKS[name](ink)}
      </View>
    </View>
  );
}

/** A bar of the stroke's weight, `length` long, turned `angle` about the box's centre. */
function bar(ink: string, length: number, angle: string, key?: string) {
  return (
    <View
      key={key}
      style={[styles.bar, { width: length, backgroundColor: ink, transform: [{ rotate: angle }] }]}
    />
  );
}

/** The arm of the chevron at a smaller size: an arrowhead. */
function head(ink: string, direction: 'up' | 'down', style: object) {
  return (
    <View
      style={[
        styles.head,
        { borderColor: ink, transform: [{ rotate: direction === 'up' ? '-45deg' : '135deg' }] },
        style,
      ]}
    />
  );
}

/** Open at the top, the way a tray is: what import fills and export empties. */
function tray(ink: string) {
  return <View style={[styles.tray, { borderColor: ink }]} />;
}

const MARKS: Record<IconName, (ink: string) => ReactNode> = {
  eye: (ink) => (
    <>
      <View style={[styles.lens, { borderColor: ink }]} />
      <View style={[styles.pupil, { backgroundColor: ink }]} />
    </>
  ),
  'eye-off': (ink) => (
    <>
      <View style={[styles.lens, { borderColor: ink }]} />
      <View style={[styles.pupil, { backgroundColor: ink }]} />
      <View style={[styles.slash, { backgroundColor: ink }]} />
    </>
  ),
  // Three quarters of a ring, open at the top right, with the head where the ring stops: the
  // sweep a pull-to-refresh draws, which every phone has taught.
  refresh: (ink) => (
    <>
      <View style={[styles.ring, { borderColor: ink, borderTopColor: 'transparent' }]} />
      <View style={[styles.refreshHead, { borderColor: ink }]} />
    </>
  ),
  close: (ink) => (
    <>
      {bar(ink, 16, '45deg', 'a')}
      {bar(ink, 16, '-45deg', 'b')}
    </>
  ),
  plus: (ink) => (
    <>
      {bar(ink, 14, '0deg', 'a')}
      {bar(ink, 14, '90deg', 'b')}
    </>
  ),
  // A lens up and to the left, and its handle down to the right, the way the hand holds it.
  search: (ink) => (
    <>
      <View style={[styles.glass, { borderColor: ink }]} />
      <View style={[styles.handle, { backgroundColor: ink }]} />
    </>
  ),
  // A pencil laid on the diagonal, writing toward the bottom left: its barrel, and the nib.
  pencil: (ink) => (
    <View style={styles.pencil}>
      <View style={[styles.barrel, { borderColor: ink }]} />
      <View style={[styles.nib, { borderTopColor: ink }]} />
    </View>
  ),
  // A board in four: the grid every one of the views lays time out on.
  view: (ink) => (
    <View style={[styles.grid, { borderColor: ink }]}>
      <View style={[styles.gridAcross, { backgroundColor: ink }]} />
      <View style={[styles.gridDown, { backgroundColor: ink }]} />
    </View>
  ),
  import: (ink) => (
    <>
      {tray(ink)}
      <View style={[styles.shaft, { backgroundColor: ink }]} />
      {head(ink, 'down', styles.headLow)}
    </>
  ),
  export: (ink) => (
    <>
      {tray(ink)}
      <View style={[styles.shaft, { backgroundColor: ink }]} />
      {head(ink, 'up', styles.headHigh)}
    </>
  ),
  // A source and the two waves it sends out: a feed, which keeps arriving after you subscribe.
  feed: (ink) => (
    <View style={styles.feed}>
      <View style={[styles.waveOuter, { borderColor: ink }]} />
      <View style={[styles.waveInner, { borderColor: ink }]} />
      <View style={[styles.source, { backgroundColor: ink }]} />
    </View>
  ),
};

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    width: BOX,
    height: BOX,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: { position: 'absolute', height: STROKE, borderRadius: STROKE / 2 },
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
  ring: {
    position: 'absolute',
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: STROKE,
    transform: [{ rotate: '45deg' }],
  },
  // A head pointing on round the ring, clockwise, at the end the sweep stops at (twelve o'clock).
  refreshHead: {
    position: 'absolute',
    width: 6,
    height: 6,
    left: 7.5,
    top: 1.5,
    borderTopWidth: STROKE,
    borderRightWidth: STROKE,
    transform: [{ rotate: '45deg' }],
  },
  glass: {
    position: 'absolute',
    top: 2,
    left: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: STROKE,
  },
  handle: {
    position: 'absolute',
    width: 7,
    height: STROKE,
    borderRadius: STROKE / 2,
    left: 11.5,
    top: 14.5,
    transform: [{ rotate: '45deg' }],
  },
  pencil: {
    position: 'absolute',
    alignItems: 'center',
    transform: [{ rotate: '45deg' }],
  },
  barrel: { width: 7, height: 12, borderWidth: STROKE, borderRadius: 1 },
  nib: {
    width: 0,
    height: 0,
    marginTop: 1,
    borderLeftWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopWidth: 4,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  grid: {
    width: 16,
    height: 16,
    borderWidth: STROKE,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridAcross: { position: 'absolute', width: 12, height: STROKE },
  gridDown: { position: 'absolute', width: STROKE, height: 12 },
  tray: {
    position: 'absolute',
    bottom: 2,
    width: 16,
    height: 6,
    borderLeftWidth: STROKE,
    borderRightWidth: STROKE,
    borderBottomWidth: STROKE,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  shaft: { position: 'absolute', top: 2, width: STROKE, height: 11 },
  head: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderTopWidth: STROKE,
    borderRightWidth: STROKE,
  },
  headLow: { top: 6 },
  headHigh: { top: 3 },
  feed: { width: 16, height: 16 },
  waveOuter: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    width: 16,
    height: 16,
    borderTopWidth: STROKE,
    borderRightWidth: STROKE,
    borderTopRightRadius: 16,
  },
  waveInner: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    width: 10,
    height: 10,
    borderTopWidth: STROKE,
    borderRightWidth: STROKE,
    borderTopRightRadius: 10,
  },
  source: { position: 'absolute', left: 0, bottom: 0, width: 4, height: 4, borderRadius: 2 },
});

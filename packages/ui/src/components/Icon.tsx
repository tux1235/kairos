import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { ReactNode } from 'react';

/**
 * Kairos's icon set: thin stroked marks on a 24-unit grid, the set the Overprint comps were drawn
 * with (#507). Round caps and joins, one stroke weight per use, no fills: a riso key plate would
 * print them as one pass of line.
 *
 * Every mark sits in a control that names its action to a reader (`Search`, `New event`); the
 * mark is what the eye reads, the name is what the ear hears. Since the redesign the tab bar's
 * destinations carry a mark above their label too, as the approved comps draw them.
 *
 * Drawn with `react-native-svg`, which is a native module: a build from before #507 does not have
 * it and cannot run this file.
 */
export type IconName =
  | 'calendar'
  | 'tasks'
  | 'schedule'
  | 'settings'
  | 'plus'
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'search'
  | 'check'
  | 'close'
  | 'pin'
  | 'repeat'
  | 'bell'
  | 'clock'
  | 'note'
  | 'tag'
  | 'layers'
  | 'alert'
  | 'refresh'
  | 'trash'
  | 'sparkle'
  | 'eye'
  | 'eye-off'
  | 'pencil'
  | 'view'
  | 'import'
  | 'export'
  | 'feed'
  | 'arrow'
  | 'radar';

export interface IconProps {
  name: IconName;
  ink: string;
  /** The box's side in dp. Default 22, the comps' header and toolbar size. */
  size?: number;
  /** Stroke weight in grid units. Default 1.75; heavier inside small solid controls. */
  weight?: number;
}

const ICON_SIZE = 22;
const ICON_WEIGHT = 1.75;

/** The paths, as drawn in the comps (`kit.js`); the marks the comps never needed match them. */
const MARKS: Record<IconName, ReactNode> = {
  calendar: (
    <>
      <Rect x={3} y={4.5} width={18} height={16.5} rx={2.5} />
      <Path d="M8 2.5v4M16 2.5v4M3 10h18" />
    </>
  ),
  tasks: <Path d="m3.5 7 2 2 3.5-3.5M3.5 16l2 2 3.5-3.5M13 7.5h7.5M13 16.5h7.5" />,
  schedule: (
    <>
      <Rect x={3} y={3} width={7} height={7} rx={1.5} />
      <Rect x={14} y={3} width={7} height={7} rx={1.5} />
      <Rect x={3} y={14} width={7} height={7} rx={1.5} />
      <Path d="M17.5 14v7M14 17.5h7" />
    </>
  ),
  settings: (
    <>
      <Path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <Circle cx={15} cy={6} r={2} />
      <Circle cx={9} cy={12} r={2} />
      <Circle cx={17} cy={18} r={2} />
    </>
  ),
  plus: <Path d="M12 5v14M5 12h14" />,
  left: <Path d="m15 18-6-6 6-6" />,
  right: <Path d="m9 18 6-6-6-6" />,
  arrow: <Path d="M3 12h18m-5.5-5.5L21 12l-5.5 5.5" />,
  up: <Path d="m6 15 6-6 6 6" />,
  down: <Path d="m6 9 6 6 6-6" />,
  search: (
    <>
      <Circle cx={11} cy={11} r={7} />
      <Path d="m20.5 20.5-4.2-4.2" />
    </>
  ),
  check: <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  close: <Path d="M6 6l12 12M18 6 6 18" />,
  pin: (
    <>
      <Path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <Circle cx={12} cy={10} r={2.3} />
    </>
  ),
  repeat: (
    <>
      <Path d="M17 2.5 20.5 6 17 9.5" />
      <Path d="M3.5 11V9.5A3.5 3.5 0 0 1 7 6h13.5M7 21.5 3.5 18 7 14.5" />
      <Path d="M20.5 13v1.5A3.5 3.5 0 0 1 17 18H3.5" />
    </>
  ),
  bell: (
    <>
      <Path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <Path d="M10 21h4" />
    </>
  ),
  clock: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M12 7.5V12l3 2" />
    </>
  ),
  note: (
    <>
      <Path d="M5 4h14v16H5z" />
      <Path d="M8.5 9h7M8.5 13h7M8.5 17h4" />
    </>
  ),
  tag: (
    <>
      <Path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9z" />
      <Circle cx={8} cy={8} r={1.4} />
    </>
  ),
  layers: (
    <>
      <Path d="m12 3 9 5-9 5-9-5z" />
      <Path d="m3 13 9 5 9-5" />
    </>
  ),
  // The conflict radar (#471): a scope with its sweep, and the blip it has found.
  radar: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M12 7.5a4.5 4.5 0 1 0 4.5 4.5M12 12l5.5-5.5" />
      <Circle cx={15.6} cy={15.2} r={1.1} />
    </>
  ),
  alert: (
    <>
      <Path d="M12 3.5 21.5 20h-19z" />
      <Path d="M12 10v4.5M12 17.4v.1" />
    </>
  ),
  refresh: (
    <>
      <Path d="M20 11A8 8 0 0 0 5.5 6.5L3.5 9M4 13a8 8 0 0 0 14.5 4.5l2-2.5" />
      <Path d="M3.5 4v5h5M20.5 20v-5h-5" />
    </>
  ),
  trash: <Path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />,
  sparkle: (
    <Path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
  ),
  eye: (
    <>
      <Path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  'eye-off': (
    <>
      <Path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <Circle cx={12} cy={12} r={3} />
      <Path d="M4 3.5 20 20.5" />
    </>
  ),
  pencil: (
    <>
      <Path d="M15.5 4.5 19.5 8.5 8.5 19.5H4.5v-4z" />
      <Path d="m13 7 4 4" />
    </>
  ),
  view: (
    <>
      <Rect x={3.5} y={3.5} width={17} height={17} rx={2.5} />
      <Path d="M3.5 9.5h17M9.5 9.5v11" />
    </>
  ),
  import: (
    <>
      <Path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5" />
      <Path d="M4 15.5v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </>
  ),
  export: (
    <>
      <Path d="M12 14.5v-11M7.5 8 12 3.5 16.5 8" />
      <Path d="M4 15.5v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </>
  ),
  feed: (
    <>
      <Path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14" />
      <Circle cx={6} cy={18} r={1.5} />
    </>
  ),
};

/** Decorative: the control a mark sits in carries the name. */
export function Icon({ name, ink, size = ICON_SIZE, weight = ICON_WEIGHT }: IconProps) {
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={ink}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {MARKS[name]}
      </Svg>
    </View>
  );
}

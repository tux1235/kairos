import { Platform, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import type { ReactNode } from 'react';
import { headingLevel } from '../components/heading-level';

/**
 * A masthead's name as the page's one heading on the web, whichever day the board is on (#738).
 *
 * Away from today the name is also the way back to it, a button, and a button is no heading: the
 * page lost its `h1` with the first swipe. So the heading stands around the name and the button
 * sits inside it, and a reader's headings list always finds the page by what it prints.
 *
 * Native has no heading levels and reads the name's own role, so it is left as it was.
 */
export function MastheadHeading({
  label,
  style,
  children,
}: {
  /** The heading's name, `Tuesday 6 October`: its print is a numeral, or a button inside it. */
  label?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  if (Platform.OS !== 'web') return children;
  return (
    <View role="heading" aria-label={label} style={style} {...headingLevel(1)}>
      {children}
    </View>
  );
}

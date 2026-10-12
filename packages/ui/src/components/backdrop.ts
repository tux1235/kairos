import type { ComponentType, ReactNode, RefObject } from 'react';
import type { StyleProp, View, ViewStyle } from 'react-native';
import type { ColourScheme } from '../tokens';

/**
 * The real blur behind a sheet's pop-up (#657), handed in by the app.
 *
 * `packages/ui` depends on nothing native, for `Sheet`'s `bottomInset` reason, so the blur is the
 * app's (`expo-blur`) and is registered once, at start, with `setBackdropBlur`. Until it is — in
 * tests, and on a build without the native module — the pop-up stands on the dimmed scrim alone.
 *
 * Two parts, because Android blurs a view it is pointed at rather than whatever is behind it:
 * `Target` wraps what is to be blurred, and `View` draws the blur of the target it is given.
 * Where the platform blurs what is behind anyway (iOS, the web), `Target` is a plain view.
 */
export interface BackdropBlur {
  Target: ComponentType<{
    ref?: RefObject<View | null>;
    style?: StyleProp<ViewStyle>;
    testID?: string;
    onLayout?: View['props']['onLayout'];
    'aria-hidden'?: boolean;
    importantForAccessibility?: 'auto' | 'yes' | 'no' | 'no-hide-descendants';
    children?: ReactNode;
  }>;
  View: ComponentType<{
    target: RefObject<View | null>;
    scheme: ColourScheme;
    style?: StyleProp<ViewStyle>;
  }>;
}

let registered: BackdropBlur | null = null;

/** Register the app's blur, or `null` to fall back to the scrim alone. */
export function setBackdropBlur(blur: BackdropBlur | null): void {
  registered = blur;
}

export function backdropBlur(): BackdropBlur | null {
  return registered;
}

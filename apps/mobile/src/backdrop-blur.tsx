import { Platform } from 'react-native';
import { setBackdropBlur } from '@kairos/ui';

/**
 * The real blur behind a sheet's pop-ups (#657): `expo-blur`, handed to `packages/ui`, which
 * depends on nothing native.
 *
 * **A build made before #657 has no native blur**, and importing `expo-blur` there would ask for
 * a view manager that does not exist. So the module is imported only once the native side is
 * known to be there; until then the pop-ups stand on the dimmed scrim, which is the design's own
 * fallback rather than a broken screen. The web target blurs with CSS and always has it.
 */
export function registerBackdropBlur(): void {
  const expo = (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo;
  if (Platform.OS !== 'web' && expo?.modules?.ExpoBlur === undefined) return;
  void import('expo-blur').then(({ BlurTargetView, BlurView }) =>
    setBackdropBlur({
      Target: BlurTargetView,
      View: ({ target, scheme, style }) => (
        <BlurView
          blurTarget={target}
          tint={scheme}
          intensity={BLUR_INTENSITY}
          // Android blurs the target it is pointed at; before Android 12 that costs too much,
          // and expo-blur falls back to its translucent view there.
          blurMethod="dimezisBlurViewSdk31Plus"
          style={style}
        />
      ),
    }),
  );
}

/** Enough to lose the form's words behind the card, not so much the sheet's shape goes too. */
const BLUR_INTENSITY = 40;

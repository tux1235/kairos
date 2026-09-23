/**
 * Sign in with Apple's button (#163), for `SignInSheet`'s `apple` slot.
 *
 * **Apple's own native control, not one drawn in this world.** Apple's rules fix its logo, its
 * words and its styles, and review a hand-drawn one harder; the one glyph outside Kairos's
 * no-icon-set rule is here because the platform requires it (DESIGN.md, SignInSheet). What is
 * ours is fitting it to the sheet: Google's 44dp height and end caps, and the style Apple allows
 * on each bench — white with an outline on the day bench, where it is the equal of Google's quiet
 * outline, and solid white on the night bench, the only style Apple allows on a dark ground.
 *
 * It lives in the app, not in `packages/ui`, because `packages/ui` depends on nothing native.
 */
import { StyleSheet } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useTheme } from '@kairos/ui';

/** Google's `Button`: 44dp high, so the two providers are the same size, as Apple asks. */
const HEIGHT = 44;

export interface AppleButtonProps {
  /**
   * Another sign-in is working. The native control cannot be drawn disabled, so a press while
   * this is set is ignored instead — the sheet's other routes say the same by standing down.
   */
  busy: boolean;
  onPress: () => void;
}

export function AppleButton({ busy, onPress }: AppleButtonProps) {
  const { scheme } = useTheme();
  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={
        scheme === 'dark'
          ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
          : AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE
      }
      cornerRadius={HEIGHT / 2}
      style={styles.button}
      onPress={() => {
        if (!busy) onPress();
      }}
    />
  );
}

const styles = StyleSheet.create({
  button: { height: HEIGHT },
});

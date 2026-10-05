import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';
import { useColour } from '../theme';
import { useReducedMotion } from '../motion';
import { MIN_TARGET, duration, radius } from '../tokens';

export interface SwitchProps {
  /** The accessible name. The visible label is the `Field` row this sits in. */
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

/**
 * A two-state switch: a member that is loaded or slack.
 *
 * On is `field` — the same ground the primary button uses, because "on" and "act here" are the
 * same idea in this system — and the track and knob take the end-cap radius the rest of the
 * world's pressables do. The knob is ink on that ground, so the control still reads when the
 * blue does not survive a screenshot or a colour-blind viewer: position carries the state as
 * well as colour does, and `role="switch"` carries it for a screen reader (NFR-6).
 *
 * Off is `surfaceMuted` inside a rule, which is the same slack treatment a disabled control
 * takes — deliberately, because an unlit switch and an unavailable control are both "nothing is
 * happening here".
 */
export function Switch({ label, value, onChange }: SwitchProps) {
  const colour = useColour();
  const reducedMotion = useReducedMotion();
  const slide = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    const target = value ? 1 : 0;
    if (reducedMotion) {
      slide.setValue(target);
      return;
    }
    Animated.timing(slide, {
      toValue: target,
      duration: duration.fast,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [value, reducedMotion, slide]);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      // `react-native-web` maps `checked` to `aria-checked`; `accessibilityState.checked` is
      // dropped on web the same way `selected` is, which would leave the state unannounced on
      // the target most likely to be read aloud.
      aria-checked={value}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      // The drawn track is 30dp; the target must be the floor. Growing the track instead would make
      // a switch the tallest thing on the sheet, so the hit area grows and the affordance does not.
      hitSlop={{ top: SLOP, bottom: SLOP, left: 0, right: 0 }}
      style={({ pressed }) => [
        styles.track,
        {
          backgroundColor: value
            ? pressed
              ? colour.fieldPressed
              : colour.field
            : pressed
              ? colour.surfaceMuted
              : 'transparent',
          // A die-cut pill like every other control: key ink outline off, solid key ink on.
          borderColor: value ? 'transparent' : colour.outline,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.knob,
          {
            backgroundColor: value ? colour.onField : colour.text,
            transform: [
              { translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, TRAVEL] }) },
            ],
          },
        ]}
      />
    </Pressable>
  );
}

const TRACK_WIDTH = 52;
const KNOB = 24;
const PADDING = 3;
const TRAVEL = TRACK_WIDTH - KNOB - PADDING * 2;
/** Above and below the track, to bring its 30dp up to the target floor. */
const SLOP = (MIN_TARGET - (KNOB + PADDING * 2)) / 2;

const styles = StyleSheet.create({
  track: {
    width: TRACK_WIDTH,
    height: KNOB + PADDING * 2,
    // The 44dp target is met by the row's own padding plus this; the drawn track is the
    // affordance, not the whole hit area.
    minHeight: 30,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    padding: PADDING - 0.5,
    justifyContent: 'center',
  },
  knob: { width: KNOB, height: KNOB, borderRadius: radius.pill },
});

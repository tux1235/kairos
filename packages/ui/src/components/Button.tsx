import { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import type { PressableProps } from 'react-native';
import { Text } from './Text';
import { useColour } from '../theme';
import { useReducedMotion } from '../motion';
import { PRESS_SCALE, pressSpring, radius, spacing, wash } from '../tokens';

export type ButtonVariant = 'primary' | 'quiet' | 'danger';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
}

/**
 * The one element is the pressable, so the box a screen reader reaches and the box the world is
 * drawn on are the same node. Wrapping the fill in an inner `Animated.View` would move every
 * asserted style off the element that carries the role.
 */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * The only Button in Kairos (SSD §7.4). Other streams open an issue rather than writing one.
 *
 * `primary` is a **loaded member**: a plate with end caps, washed from `field` at the anchored
 * end to `fieldLift` where the load comes off, with `onField` ink on it. `quiet` is an unloaded
 * one — the same shape, drawn as a hairline outline, because a member carrying nothing is still a
 * member. `danger` is that outline in the destructive token, **not a filled red plate**: red here
 * means a *failed* member, and a solid one would shout at the user from beside the action they
 * probably want. Destructive is stated, not amplified.
 *
 * **The press is the world's signature.** A tensegrity column gives under load and rebounds past
 * its rest length; so does this. The scale is a spring rather than a curve — the only spring in
 * the product — and it stops entirely under Reduce Motion, where the ground change carries the
 * feedback on its own.
 *
 * State is carried by the label and the pressed/disabled affordances, not by colour alone
 * (NFR-6), and the hit area is 44pt tall so it clears the minimum touch target.
 */
export function Button({ label, variant = 'primary', disabled, ...rest }: ButtonProps) {
  const colour = useColour();
  const reducedMotion = useReducedMotion();
  const load = useRef(new Animated.Value(0)).current;
  // Pressed is held here rather than read from `Pressable`'s render prop: the style has to be an
  // array for `Animated` to find the value it is driving, and a function style hides it.
  const [pressed, setPressed] = useState(false);
  const primary = variant === 'primary';
  const danger = variant === 'danger';

  const give = (to: number) => {
    if (reducedMotion) return;
    Animated.spring(load, { ...pressSpring, toValue: to, useNativeDriver: true }).start();
  };

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      onPressIn={() => {
        setPressed(true);
        give(1);
      }}
      onPressOut={() => {
        setPressed(false);
        give(0);
      }}
      style={[
        styles.base,
        // The wash is the plate's own material, so it is applied before the pressed and disabled
        // grounds — both of them flat, because a member under load, or carrying none, is not lit
        // along its length.
        primary && !disabled && !pressed ? wash(colour.field, colour.fieldLift) : null,
        {
          backgroundColor: disabled
            ? 'transparent'
            : primary
              ? pressed
                ? colour.fieldPressed
                : colour.field
              : pressed
                ? colour.surfaceMuted
                : 'transparent',
          borderColor: disabled
            ? colour.border
            : primary
              ? 'transparent'
              : danger
                ? colour.danger
                : colour.border,
          transform: [
            { scale: load.interpolate({ inputRange: [0, 1], outputRange: [1, PRESS_SCALE] }) },
          ],
        },
      ]}
      {...rest}
    >
      {/* Disabled is an unloaded member: the plate is gone entirely, leaving the ruled outline
          and slack ink. It is not the plate dimmed — and it is deliberately the *lightest* thing
          in a row of controls, because a filled grey pill among two hairline ones reads as the
          heaviest control on the row, which is a strange thing for the unavailable one to be. */}
      <Text
        variant="label"
        tone={disabled ? 'muted' : primary ? 'onField' : danger ? 'danger' : 'default'}
        caps
      >
        {label}
      </Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});

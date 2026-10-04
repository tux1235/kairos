import { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import type { PressableProps } from 'react-native';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Text } from './Text';
import { useColour } from '../theme';
import { useReducedMotion } from '../motion';
import { MIN_TARGET, PRESS_SCALE, pressSpring, radius, spacing, wash } from '../tokens';

/**
 * `plain` is the way round rather than a member: `Forgot password?` under a sign-in plate. It has
 * the same 44dp target and press, and no outline, so a row of them does not read as more choices
 * of the same weight as the action above.
 */
export type ButtonVariant = 'primary' | 'quiet' | 'danger' | 'plain';

/**
 * The pager's two arms: *direction*, which an arrow says faster than a word does, on a row of
 * three controls where `PREV`/`NEXT` spent the width the view switcher beside them needed.
 */
type Arm = 'previous' | 'next';

/**
 * What a button can carry in place of, or before, its word: a chevron's arm, or a mark from the
 * drawn set (`Icon`). Since the icons pass (owner, 2026-09-30) a mark may stand for a control's
 * whole word — refresh, close, search, new — and the word becomes the name a reader hears.
 */
export type ButtonIcon = Arm | IconName;

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  /** Always required. With an `icon` it is the accessible name rather than the visible one. */
  label: string;
  variant?: ButtonVariant;
  /** Draws a mark in place of the label. The label still names the control to a reader. */
  icon?: ButtonIcon;
  /**
   * Draws a mark **before** the label rather than in place of it: the board's back-up control,
   * where the arm says which way and the word says to what, and `Import` / `Export` /
   * `Subscribe`, where the mark is scanned and the word is read. Ignored when `icon` is set.
   */
  leading?: ButtonIcon;
  /**
   * With `icon`: the mark drawn larger, on a larger round member — the board's `New`, the one
   * loaded control in its header, which should be the first thing a thumb finds.
   */
  large?: boolean;
  /**
   * A down arm **after** the word: the control opens a menu of choices rather than acting (the
   * board's view switcher, #385). Ignored when `icon` or `leading` is set.
   */
  trailing?: 'down';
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
export function Button({
  label,
  variant = 'primary',
  icon,
  leading,
  large = false,
  trailing,
  disabled,
  ...rest
}: ButtonProps) {
  const colour = useColour();
  const reducedMotion = useReducedMotion();
  const load = useRef(new Animated.Value(0)).current;
  // Pressed is held here rather than read from `Pressable`'s render prop: the style has to be an
  // array for `Animated` to find the value it is driving, and a function style hides it.
  const [pressed, setPressed] = useState(false);
  const primary = variant === 'primary';
  const danger = variant === 'danger';
  const plain = variant === 'plain';
  const ink = disabled
    ? colour.textMuted
    : primary
      ? colour.onField
      : danger
        ? colour.danger
        : colour.text;

  const give = (to: number) => {
    if (reducedMotion) return;
    Animated.spring(load, { ...pressSpring, toValue: to, useNativeDriver: true }).start();
  };

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={icon === undefined ? undefined : label}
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
        icon !== undefined && styles.iconOnly,
        icon !== undefined && large && styles.large,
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
          borderColor: plain
            ? 'transparent'
            : disabled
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
          heaviest control on the row, which is a strange thing for the unavailable one to be.

          The label is one line (#343, #344): at 1.3× on Android a label measured a hair narrow
          wrapped its last glyph out of sight, so View read `WEE` and Up lost its date. */}
      {icon === undefined && leading !== undefined ? (
        <View style={styles.leading}>
          <Mark name={leading} ink={ink} />
          <Text
            variant="label"
            tone={disabled ? 'muted' : primary ? 'onField' : danger ? 'danger' : 'default'}
            caps
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      ) : icon === undefined && trailing !== undefined ? (
        <View style={styles.leading}>
          <Text
            variant="label"
            tone={disabled ? 'muted' : primary ? 'onField' : danger ? 'danger' : 'default'}
            caps
            numberOfLines={1}
          >
            {label}
          </Text>
          <Chevron direction={trailing} ink={ink} />
        </View>
      ) : icon === undefined ? (
        <Text
          variant="label"
          tone={disabled ? 'muted' : primary ? 'onField' : danger ? 'danger' : 'default'}
          caps
          numberOfLines={1}
        >
          {label}
        </Text>
      ) : (
        <Mark name={icon} ink={ink} size={large ? LARGE_MARK : undefined} />
      )}
    </AnimatedPressable>
  );
}

/** A mark as large as the large member's plus: big enough to be found, not to shout. */
const LARGE_MARK = 26;

function isArm(name: ButtonIcon): name is Arm {
  return name === 'previous' || name === 'next';
}

function Mark({ name, ink, size }: { name: ButtonIcon; ink: string; size?: number }) {
  return isArm(name) ? (
    <Chevron direction={name} ink={ink} />
  ) : (
    <Icon name={name} ink={ink} size={size} />
  );
}

/**
 * The arm the chevron is cut from, and the weight it is cut at.
 *
 * A **drawn** mark, not a glyph: `‹` and `›` are whatever the platform sans decides they
 * are — three faces, three weights, three optical sizes, none of them this world's. Two borders
 * of a square rotated a quarter turn is one stroke this file controls, and 2dp is the rod weight
 * the board header and the sheet's own top edge are already closed with.
 */
const CHEVRON = 10;
const CHEVRON_STROKE = 2;
/**
 * Half the width the rotated arm actually draws, so the mark sits on the button's centre.
 *
 * A square's top and right borders rotated 45° put their vertex a half-diagonal to one side
 * of the box centre and both open ends on it, so the ink occupies only half the box's width. The
 * box centres; the ink would not, and a 3.5dp list to one side is plain to see on a 44dp control.
 * Rounded to the half-dp: `CHEVRON / 2 * Math.SQRT1_2` is 3.54.
 */
const CHEVRON_NUDGE = 3.5;

export interface ChevronProps {
  /** `down` and `up` are a choice row's closed and open (#350); the two others are the pager's. */
  direction: Arm | 'down' | 'up';
  ink: string;
}

/** Where each direction turns the arm, and which way the turned ink is slid back to centre. */
const TURN = {
  next: { rotate: '45deg', slide: { translateX: -CHEVRON_NUDGE } },
  previous: { rotate: '-135deg', slide: { translateX: CHEVRON_NUDGE } },
  down: { rotate: '135deg', slide: { translateY: -CHEVRON_NUDGE } },
  up: { rotate: '-45deg', slide: { translateY: CHEVRON_NUDGE } },
} as const;

/**
 * The arm itself. Decorative — the control it sits in carries the name. Exported for `LinkList`,
 * whose rows go somewhere, which is direction too, and for the editor's choice rows, whose lists
 * open below them (#350).
 */
export function Chevron({ direction, ink }: ChevronProps) {
  const turn = TURN[direction];
  return (
    <View
      aria-hidden
      style={[
        styles.chevron,
        {
          borderColor: ink,
          // Rotate first, then slide: the transforms compose right to left, as in CSS.
          transform: [turn.slide, { rotate: turn.rotate }],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TARGET,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  // A square target for a square mark, still clearing the floor on its own.
  iconOnly: { minWidth: MIN_TARGET, paddingHorizontal: spacing.sm },
  large: { minWidth: 52, minHeight: 52 },
  // `CHEVRON_NUDGE` slides the arm's ink 3.5dp toward the word, so the smaller step left the two
  // touching on the web target. The full step reads as one mark beside one word.
  leading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chevron: {
    width: CHEVRON,
    height: CHEVRON,
    borderTopWidth: CHEVRON_STROKE,
    borderRightWidth: CHEVRON_STROKE,
  },
});

import { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import type { PressableProps } from 'react-native';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Text } from './Text';
import { useColour } from '../theme';
import { useReducedMotion } from '../motion';
import { MIN_TARGET, PRESS_SCALE, pressSpring, radius, spacing } from '../tokens';

/**
 * `plain` is a word with no outline, the sheet's `Cancel` in the comps: the way out, ranked below
 * the action beside it. It has the same 44dp target and press.
 */
export type ButtonVariant = 'primary' | 'quiet' | 'danger' | 'plain';

/** The pager's two arms: direction, which an arrow says faster than a word does. */
type Arm = 'previous' | 'next';

/**
 * What a button can carry in place of, or before, its word: a chevron's arm, or a mark from the
 * icon set. A mark may stand for a control's whole word (refresh, close, search, new), and the
 * word becomes the name a reader hears.
 */
export type ButtonIcon = Arm | IconName;

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  /** Always required. With an `icon` it is the accessible name rather than the visible one. */
  label: string;
  variant?: ButtonVariant;
  /** Draws a mark in place of the label. The label still names the control to a reader. */
  icon?: ButtonIcon;
  /**
   * Draws a mark **before** the label rather than in place of it: `Import`, `Export`,
   * `Subscribe`, where the mark is scanned and the word is read. Ignored when `icon` is set.
   */
  leading?: ButtonIcon;
  /** With `icon`: the mark on a larger round plate, the Tasks tab's `+`. */
  large?: boolean;
  /**
   * A down arm **after** the word: the control opens a menu of choices rather than acting.
   * Ignored when `icon` or `leading` is set.
   */
  trailing?: 'down';
  /**
   * With `icon`: a figure after the mark, the header's count of radar alerts (#471). Absent or
   * `0` draws the mark alone. The `label` is still the name a reader hears, so it says the count.
   */
  count?: number;
}

/**
 * The one element is the pressable, so the box a screen reader reaches and the box the print is
 * drawn on are the same node.
 */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * The only Button in Kairos (SSD §7.4). Other streams open an issue rather than writing one.
 *
 * Every pressed thing in Overprint is a die-cut pill. `primary` is solid key ink with the paper
 * showing through as its word (the sheet's `Save`). `quiet` is the same pill cut as a 1.5dp key
 * outline (the view pills), and as a bare mark when it carries only an icon, the way the comps'
 * header draws Search. `danger` is the outline in red (`Delete event`): destructive is stated,
 * never a filled red plate shouting beside the action the user probably wants. `plain` is the
 * word alone.
 *
 * Words are set in sentence case at 15dp, heavy, as the comps set `Save` and `Delete event`.
 * The press dips the pill and springs back, and stops under Reduce Motion, where the pressed
 * ground carries the feedback on its own. The hit area clears the platform's touch floor.
 */
export function Button({
  label,
  variant = 'primary',
  icon,
  leading,
  large = false,
  trailing,
  count,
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
  const bare = plain || (variant === 'quiet' && icon !== undefined);
  const ink = disabled
    ? colour.textFaint
    : primary
      ? colour.onField
      : danger
        ? colour.danger
        : plain
          ? colour.textMuted
          : colour.outlineInk;
  const give = (to: number) => {
    if (reducedMotion) return;
    Animated.spring(load, { ...pressSpring, toValue: to, useNativeDriver: true }).start();
  };

  const word = (
    <Text variant="body" numberOfLines={1} style={[styles.word, { color: ink }]}>
      {label}
    </Text>
  );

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
        icon !== undefined && count !== undefined && count > 0 && styles.iconCounted,
        icon !== undefined && large && styles.large,
        {
          backgroundColor:
            primary && !disabled
              ? pressed
                ? colour.fieldPressed
                : colour.field
              : pressed && !disabled
                ? colour.surfaceMuted
                : 'transparent',
          borderColor:
            bare || (primary && !disabled)
              ? 'transparent'
              : disabled
                ? colour.border
                : danger
                  ? colour.danger
                  : colour.outline,
          transform: [
            { scale: load.interpolate({ inputRange: [0, 1], outputRange: [1, PRESS_SCALE] }) },
          ],
        },
      ]}
      {...rest}
    >
      {/* Disabled drops the plate and keeps a hairline outline with faint ink: the lightest thing
          in a row of controls, never a grey pill that reads as the heaviest. The word is one
          line (#343, #344): a label measured a hair narrow must not wrap a glyph out of sight. */}
      {icon === undefined && leading !== undefined ? (
        <View style={styles.leading}>
          <Mark name={leading} ink={ink} />
          {word}
        </View>
      ) : icon === undefined && trailing !== undefined ? (
        <View style={styles.leading}>
          {word}
          <Chevron direction={trailing} ink={ink} />
        </View>
      ) : icon === undefined ? (
        word
      ) : count !== undefined && count > 0 ? (
        <View style={styles.counted}>
          <Mark name={icon} ink={ink} />
          <Text variant="label" numeric numberOfLines={1} style={[styles.count, { color: ink }]}>
            {String(count)}
          </Text>
        </View>
      ) : (
        <Mark name={icon} ink={ink} size={large ? LARGE_MARK : undefined} large={large} />
      )}
    </AnimatedPressable>
  );
}

/** The Tasks tab's `+` on its 48dp plate, drawn heavier as the comps draw it. */
const LARGE_MARK = 24;

function isArm(name: ButtonIcon): name is Arm {
  return name === 'previous' || name === 'next';
}

function Mark({
  name,
  ink,
  size,
  large = false,
}: {
  name: ButtonIcon;
  ink: string;
  size?: number;
  large?: boolean;
}) {
  return isArm(name) ? (
    <Chevron direction={name} ink={ink} />
  ) : (
    <Icon name={name} ink={ink} size={size} weight={large ? 2.4 : undefined} />
  );
}

export interface ChevronProps {
  /** `down` and `up` are a choice row's closed and open (#350); the two others are the pager's. */
  direction: Arm | 'down' | 'up';
  ink: string;
}

const CHEVRON_MARK = { previous: 'left', next: 'right', down: 'down', up: 'up' } as const;

/**
 * The arm itself, from the icon set. Decorative: the control it sits in carries the name.
 * Exported for `LinkList`, whose rows go somewhere, and for the editor's choice rows, whose lists
 * open below them (#350).
 */
export function Chevron({ direction, ink }: ChevronProps) {
  return <Icon name={CHEVRON_MARK[direction]} ink={ink} size={20} weight={2} />;
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TARGET,
    paddingHorizontal: spacing.md + 4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  word: { fontWeight: '800' },
  // A square target for a square mark, still clearing the floor on its own.
  iconOnly: { minWidth: MIN_TARGET, paddingHorizontal: spacing.sm },
  // A mark and its figure in the same square (#471): a count doesn't widen the header's controls.
  iconCounted: { paddingHorizontal: 2 },
  large: { minWidth: 48, minHeight: 48 },
  leading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  // The mark and its figure, set tight: one control, not a mark beside a number.
  counted: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  count: { fontWeight: '800' },
});

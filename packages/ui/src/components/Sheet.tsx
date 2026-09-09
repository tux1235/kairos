import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import { Text } from './Text';
import { useColour } from '../theme';
import { useReducedMotion } from '../motion';
import { SCRIM_OPACITY, duration, radius, spacing } from '../tokens';

export interface SheetProps {
  visible: boolean;
  /** Tracked caps, naming the sheet: `NEW EVENT`, `EDIT EVENT`, `TWO EVENTS HERE`. */
  title: string;
  /** The scrim, the system back button and Escape all route here. */
  onDismiss: () => void;
  children: ReactNode;
  /** Pinned below the scrolling content. Actions live here. */
  footer?: ReactNode;
  /**
   * The device's bottom safe-area inset, in dp.
   *
   * Passed in rather than read here: `packages/ui` depends on nothing native, and adding
   * `react-native-safe-area-context` to the design system to reach one number would put a
   * native module behind every component that imports a Button. The one screen that mounts a
   * sheet already has the provider, so it hands the number over.
   */
  bottomInset?: number;
  /**
   * A picker docked between the scrolling form and the footer, on a plane of its own.
   *
   * A picker that opens *inside* a row makes the form taller than the sheet it is in, and the
   * rows past it fall below an edge the sheet cannot scroll to. Docked here it takes its space
   * from the form instead of adding to it: the form shrinks to what is left and every row of it
   * stays reachable, which is the whole reason this slot exists rather than a taller row.
   *
   * Its top edge is closed with the board header's own 2dp `borderStrong` rod — the same rule
   * that closes the sheet itself — so it reads as a second plane and not as more form.
   */
  plane?: ReactNode;
  /**
   * Closes `plane`. The system Back button and Escape route here while a plane is open, so the
   * first Back leaves the picker rather than the whole sheet — which is what discards work.
   */
  onPlaneClose?: () => void;
  /**
   * A `Notice` pinned directly above the footer, saying what the sheet just did on its own.
   *
   * Fixed rather than scrolling, and below the picker rather than above it, for the same reason
   * the footer is fixed: a strip offering to undo something is worth nothing if the form it is
   * reporting on can scroll it out of sight. It draws its own rod, so this slot adds no rule of
   * its own — two would read as an empty band between them.
   */
  notice?: ReactNode;
}

/**
 * A modal sheet over the board.
 *
 * It rises rather than replacing the screen, because what is being edited sits on a grid the
 * user is still reading: the day behind it is the context for every decision taken inside it,
 * and a full-screen form would take that away to gain room this scope does not need.
 *
 * The world has no elevation shadows — depth here is rule and ground, the way the rest of the
 * board is built. A **2dp `borderStrong` rule closes the sheet's top edge**, the same rod the
 * board header ends with, and the scrim pushes everything behind it back. That is the whole
 * depth system, and it works identically on the night bench, where a drop shadow would be
 * invisible and a lighter surface alone would not be enough.
 *
 * Dismissal is offered three ways because three platforms expect different ones: the scrim for
 * touch, `onRequestClose` for Android's system back and web's Escape, and an explicit control in
 * the footer for anyone who reaches neither. While a `plane` is docked, that middle one closes
 * the plane instead: the first Back on a phone leaves the picker, not the work.
 */
export function Sheet({
  visible,
  title,
  onDismiss,
  children,
  footer,
  bottomInset = 0,
  plane,
  onPlaneClose,
  notice,
}: SheetProps) {
  const colour = useColour();
  const reducedMotion = useReducedMotion();
  const rise = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      rise.setValue(0);
      return;
    }
    if (reducedMotion) {
      rise.setValue(1);
      return;
    }
    Animated.timing(rise, {
      toValue: 1,
      duration: duration.base,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [visible, reducedMotion, rise]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={plane === undefined || onPlaneClose === undefined ? onDismiss : onPlaneClose}
      accessibilityViewIsModal
    >
      <View style={styles.root}>
        {/* The scrim is a dismiss target, and says so. Without the label a screen reader meets
            an unnamed full-screen button sitting over the content it wants to read. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onDismiss}
          style={[styles.scrim, { backgroundColor: colour.scrim, opacity: SCRIM_OPACITY }]}
        />

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colour.surface,
              borderTopColor: colour.borderStrong,
              paddingBottom: bottomInset,
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
              ],
              opacity: rise,
            },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: colour.border }]} />

          <Text variant="label" tone="muted" caps numberOfLines={1} style={styles.title}>
            {title}
          </Text>

          {/* The form scrolls; the footer does not. On a 390dp phone with the keyboard up there
              is not enough sheet left for the action to be somewhere the user has to find. */}
          <ScrollView
            testID="sheet-content"
            // The form is what yields when a plane docks below it. Without this it keeps its
            // content height and pushes the plane and the footer off the bottom of the sheet.
            style={styles.form}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>

          {plane === undefined ? null : (
            <View
              testID="sheet-plane"
              style={[styles.plane, { borderTopColor: colour.borderStrong }]}
            >
              {plane}
            </View>
          )}

          {notice === undefined ? null : <View style={styles.notice}>{notice}</View>}

          {footer === undefined ? null : (
            <View style={[styles.footer, { borderTopColor: colour.border }]}>{footer}</View>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheet: {
    // Never the full height: the board behind has to stay legible, which is the reason this is
    // a sheet rather than a screen.
    maxHeight: '85%',
    borderTopWidth: 2,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: radius.pill,
    alignSelf: 'center',
    marginTop: spacing.sm,
    flexShrink: 0,
  },
  // **`flexShrink: 0` on everything but the form, and it is load-bearing.** The sheet is capped
  // at 85% and its children want more than that, so something has to give; left to itself the
  // column takes it from all of them, which clipped the title's own descenders and would squash
  // a 220dp wheel. The form is the one part with somewhere to put the loss — it scrolls.
  title: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    flexShrink: 0,
  },
  form: { flexShrink: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  // Closed with the 2dp rod, not a hairline: a hairline separates rows *within* a plane, and
  // this is where one plane ends and another begins.
  plane: {
    borderTopWidth: 2,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    flexShrink: 0,
  },
  // No rule and no padding of its own: the Notice inside draws the rod and holds its own air.
  notice: { flexShrink: 0 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    flexShrink: 0,
  },
});

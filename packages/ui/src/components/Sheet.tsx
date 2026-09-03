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
   * A transient decision surface, pinned between the scrolling content and the footer: the
   * picker a row of the form has disclosed.
   *
   * **On its own plane rather than in the flow**, because a picker is a sub-decision about one
   * row and the form is the thing being filled in. Opening one inside the flow made the content
   * ~230dp taller than the sheet can ever be, put three rows below a fold, and stacked a wheel's
   * scroller inside this one — an arbitration the platforms answer differently, which is how the
   * same sheet came to be scrollable on the web and not on Android. Out here it is neither: the
   * form keeps its whole height and its own drag, and the wheel is nobody's child.
   *
   * Closed above by the 2dp `borderStrong` rule this world states a plane change with — the same
   * rod that closes the sheet's top edge and the board header.
   */
  tray?: ReactNode;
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
 * the footer for anyone who reaches neither.
 */
export function Sheet({
  visible,
  title,
  onDismiss,
  children,
  footer,
  bottomInset = 0,
  tray,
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
      onRequestClose={onDismiss}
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

          {/* The form scrolls; the tray and the footer do not. On a 390dp phone with the
              keyboard up there is not enough sheet left for the action to be somewhere the user
              has to find. */}
          <ScrollView
            testID="sheet-content"
            style={styles.form}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>

          {tray === undefined ? null : (
            <View
              testID="sheet-tray"
              style={[styles.tray, { borderTopColor: colour.borderStrong }]}
            >
              {tray}
            </View>
          )}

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
  title: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    flexShrink: 0,
  },
  // **The form is the only thing on the sheet that gives.** Once the sheet is against its 85%
  // ceiling the column has to take the difference out of a child, and every other child here is
  // the size of what it holds — a title clipped by two pixels to make room for a picker is the
  // kind of shrinkage nobody asked for. React Native defaults a flex item to `flexShrink: 0`,
  // but `react-native-web` compiles `Text` to a DOM element the browser will shrink at 1, so
  // both ends of this are stated rather than left to a default that differs by target.
  form: { flexShrink: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  tray: {
    borderTopWidth: 2,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    flexShrink: 0,
  },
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

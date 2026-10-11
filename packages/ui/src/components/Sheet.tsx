import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { KeyboardEvent, LayoutChangeEvent } from 'react-native';
import type { ReactNode, RefObject } from 'react';
import { Grain } from './Grain';
import { Text } from './Text';
import { useColour } from '../theme';
import { useReducedMotion } from '../motion';
import { SCRIM_OPACITY, duration, radius, spacing } from '../tokens';

export interface SheetProps {
  visible: boolean;
  /** Names the sheet in sentence case, set as its heading: `New task`, `2 events here`. */
  title: string;
  /**
   * Drawn in place of the title row: the editor's `Cancel` and `Save` bar (#507). The title is
   * then still the sheet's name to a screen reader, and kept out of sight.
   */
  header?: ReactNode;
  /**
   * Nearly the whole screen, as the editor comp's sheet is, rather than 85% of it. It holds that
   * height however little it carries, so a last child with `marginTop: 'auto'` sits at its foot.
   */
  tall?: boolean;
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
   * The device's top safe-area inset, in dp — passed in for `bottomInset`'s reason.
   *
   * Only read while the keyboard is up. Then the 85% cap gives way to all the room above the
   * keyboard, and this is what keeps the title out from under the status bar and the notch.
   */
  topInset?: number;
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
   * The scrolling form, handed to a sheet that has to bring a row into view itself — the editor,
   * whose choice lists open under their row and would otherwise open below the fold (#350).
   */
  scrollRef?: RefObject<ScrollView | null>;
  /**
   * A `Notice` pinned directly above the footer, saying what the sheet just did on its own.
   *
   * Fixed rather than scrolling, and below the picker rather than above it, for the same reason
   * the footer is fixed: a strip offering to undo something is worth nothing if the form it is
   * reporting on can scroll it out of sight. It draws its own rod, so this slot adds no rule of
   * its own — two would read as an empty band between them.
   */
  notice?: ReactNode;
  /**
   * The sheet has left the screen — not been asked to, which is `visible` turning false (#297).
   *
   * What opens the system's own UI next waits for this: iOS will not present a view controller
   * from one still presenting, so a share sheet opened while this modal is on its way out never
   * appears. iOS and the web say when through the modal's `onDismiss`. Android's `Modal` has
   * none, and its sheet is gone as soon as `visible` is false, so it is said then.
   */
  onClosed?: () => void;
}

/**
 * How a sheet sits over an open keyboard (#96).
 *
 * `lift` is how far the sheet's bottom edge rises, and `maxHeight` is what it may fill once it
 * has — `undefined` while the keyboard is down, when the 85% cap in the styles applies.
 *
 * **The lift is the part of the keyboard the window has not already made room for.** A window
 * that resizes for the keyboard (Android's `adjustResize`) shrinks the modal by the keyboard's
 * height, and lifting by the full height on top of that would leave a keyboard-sized gap. So the
 * shrink seen since the keyboard was down is subtracted, which answers the full height where
 * nothing resized and zero where the OS already did the work. `restHeight` is the modal's height
 * with no keyboard; before anything has been measured the two are equal and the lift is the whole
 * keyboard, which is the case this was built for.
 *
 * **The cap gives way while the keyboard is up.** The board behind is already covered by it, so
 * holding back 15% of what is left for a board nobody can see only takes room from the field
 * being typed into. The sheet keeps clear of the status bar by `topInset` and a step of air.
 */
export function keyboardLift({
  keyboard,
  restHeight,
  height,
  topInset,
}: {
  keyboard: number;
  restHeight: number;
  height: number;
  topInset: number;
}): { lift: number; maxHeight: number | undefined } {
  if (keyboard <= 0) return { lift: 0, maxHeight: undefined };
  const lift = Math.max(0, keyboard - Math.max(0, restHeight - height));
  if (height <= 0) return { lift, maxHeight: undefined };
  return { lift, maxHeight: Math.max(0, height - lift - topInset - spacing.md) };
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
 *
 * **It rides the keyboard** (#96): the bottom edge sits on it, the form is what yields, and the
 * notice and footer stay pinned directly above it — see `keyboardLift`. That is the sheet's
 * behaviour rather than a screen's, so any sheet that gains a text field inherits it.
 */
/**
 * A tall sheet's height: 94% of the window, as the editor comp draws it, but never so tall that
 * its head reaches into the status bar, which keeps `topInset` and a step of air clear. Before
 * the window is measured, 94%.
 */
export function tallHeight(
  windowHeight: number,
  topInset: number,
): { height: number | `${number}%`; maxHeight: number | `${number}%` } {
  if (windowHeight <= 0) return { height: '94%', maxHeight: '94%' };
  const room = Math.min(windowHeight * 0.94, windowHeight - topInset - spacing.md);
  return { height: room, maxHeight: room };
}

export function Sheet({
  visible,
  title,
  onDismiss,
  children,
  footer,
  bottomInset = 0,
  topInset = 0,
  plane,
  onPlaneClose,
  scrollRef,
  notice,
  onClosed,
  header,
  tall = false,
}: SheetProps) {
  const colour = useColour();
  const reducedMotion = useReducedMotion();
  const rise = useRef(new Animated.Value(0)).current;
  const [keyboard, setKeyboard] = useState(0);
  const [height, setHeight] = useState(0);
  /** The modal's height the last time it was measured with the keyboard down. */
  const restHeight = useRef(0);

  useEffect(() => {
    if (!visible) return;
    // iOS reports the keyboard as it *starts* moving, so the sheet can move with it; Android only
    // reports it once it has arrived, and the sheet follows in one step, as Android's own do.
    const ios = Platform.OS === 'ios';
    const moveWith = (event: KeyboardEvent) => {
      if (!ios || reducedMotion || !(event.duration > 0)) return;
      LayoutAnimation.configureNext(
        LayoutAnimation.create(event.duration, LayoutAnimation.Types.keyboard, 'opacity'),
      );
    };
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => {
      moveWith(event);
      setKeyboard(event.endCoordinates.height);
    });
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (event) => {
      moveWith(event);
      setKeyboard(0);
    });
    return () => {
      shown.remove();
      hidden.remove();
      setKeyboard(0);
    };
  }, [visible, reducedMotion]);

  const measure = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    if (keyboard === 0) restHeight.current = next;
    setHeight(next);
  };

  const wasVisible = useRef(visible);
  useEffect(() => {
    if (Platform.OS === 'android' && wasVisible.current && !visible) onClosed?.();
    wasVisible.current = visible;
  }, [visible, onClosed]);

  const { lift, maxHeight } = keyboardLift({
    keyboard,
    restHeight: restHeight.current === 0 ? height : restHeight.current,
    height,
    topInset,
  });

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
      onDismiss={Platform.OS === 'android' ? undefined : onClosed}
      accessibilityViewIsModal
    >
      <View testID="sheet-root" style={[styles.root, { paddingBottom: lift }]} onLayout={measure}>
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
              // The keyboard covers the home indicator, so its inset is not the sheet's to keep.
              paddingBottom: keyboard > 0 ? 0 : bottomInset,
              // A tall sheet stops short of the status bar as well: at 94% alone its Cancel and
              // Save sat under a tall one, where Android gives the touch to the system.
              ...(tall ? tallHeight(height, topInset) : null),
              ...(maxHeight === undefined ? null : { maxHeight }),
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
              ],
              opacity: rise,
            },
          ]}
        >
          {header === undefined ? (
            <Text variant="title" accessibilityRole="header" numberOfLines={2} style={styles.title}>
              {title}
            </Text>
          ) : (
            <>
              <Text accessibilityRole="header" style={styles.hidden}>
                {title}
              </Text>
              <View style={styles.header}>{header}</View>
            </>
          )}

          {/* The form scrolls; the footer does not. On a 390dp phone with the keyboard up there
              is not enough sheet left for the action to be somewhere the user has to find. */}
          <ScrollView
            ref={scrollRef}
            testID="sheet-content"
            // The form is what yields when a plane docks below it. Without this it keeps its
            // content height and pushes the plane and the footer off the bottom of the sheet.
            style={tall ? styles.tallForm : styles.form}
            contentContainerStyle={[styles.content, tall && styles.tallContent]}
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

          {/* A sheet is its own window, so it carries its own paper. */}
          <Grain />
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
    // The paper's trimmed corners, and nothing else: the comps' sheet has no rule and no grabber.
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  // **`flexShrink: 0` on everything but the form, and it is load-bearing.** The sheet is capped
  // at 85% and its children want more than that, so something has to give; left to itself the
  // column takes it from all of them, which clipped the title's own descenders and would squash
  // a 220dp wheel. The form is the one part with somewhere to put the loss — it scrolls.
  title: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md + spacing.xs,
    paddingBottom: spacing.sm,
    flexShrink: 0,
  },
  // Read by a screen reader, drawn nowhere.
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
  header: {
    paddingLeft: spacing.xs,
    paddingRight: spacing.sm,
    paddingTop: spacing.sm,
    flexShrink: 0,
  },
  form: { flexShrink: 1 },
  tallForm: { flex: 1 },
  tallContent: { flexGrow: 1 },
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
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    flexShrink: 0,
  },
});

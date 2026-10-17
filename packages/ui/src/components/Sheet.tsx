import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AccessibilityInfo,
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
import { backdropBlur } from './backdrop';
import { Grain } from './Grain';
import { Text } from './Text';
import { useColour, useTheme } from '../theme';
import { useReducedMotion } from '../motion';
import {
  BLUR_TINT_OPACITY,
  POPUP_MAX_WIDTH,
  SCRIM_OPACITY,
  duration,
  radius,
  spacing,
} from '../tokens';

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
   * A picker or a question, as a pop-up card in the middle of the screen (#657): one value set
   * or one question answered, then straight back to the form.
   *
   * The sheet behind is blurred (`backdrop.ts`) and lightly tinted, so the card stands clear of
   * it without a shadow — the world stays flat, and the blur is the depth. The card is the paper
   * itself, opaque, with its grain, 18dp corners and the 2dp `borderStrong` key rod on top, the
   * rule that closes the sheet. It is at most 360dp wide, 16dp in from the edges, and scrolls
   * inside itself when Text Size makes it taller than the screen.
   */
  plane?: ReactNode;
  /**
   * Closes `plane`. Tapping outside the card, the system Back button and Escape all route here
   * while it is open, so the first Back leaves the pop-up rather than the whole sheet — which is
   * what discards work. Left out, they close the sheet.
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
 * the footer for anyone who reaches neither. While a `plane` pops up, that middle one closes
 * the pop-up instead: the first Back on a phone leaves the picker, not the work.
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
  const { scheme } = useTheme();
  const reducedMotion = useReducedMotion();
  const rise = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const popping = plane !== undefined;
  const blur = backdropBlur();
  const behind = useRef<View>(null);
  const card = useRef<View>(null);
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

  useEffect(() => {
    if (!visible) return;
    openSheets += 1;
    announceSheets();
    return () => {
      openSheets -= 1;
      announceSheets();
    };
  }, [visible]);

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

  // The pop-up fades in and grows from 0.96; under Reduce Motion it only fades (#657). A screen
  // reader is taken into it, since everything behind it is hidden while it is open.
  useEffect(() => {
    if (!popping) {
      pop.setValue(0);
      return;
    }
    if (Platform.OS !== 'web' && card.current !== null) {
      AccessibilityInfo.sendAccessibilityEvent(card.current, 'focus');
    }
    Animated.timing(pop, {
      toValue: 1,
      duration: duration.base,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [popping, pop]);

  const Behind = blur?.Target ?? View;
  const closePlane = onPlaneClose ?? onDismiss;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={popping ? closePlane : onDismiss}
      onDismiss={Platform.OS === 'android' ? undefined : onClosed}
      accessibilityViewIsModal
      // The dialog's name, said as it opens: without it a screen reader says "dialog" (#734).
      aria-label={title}
    >
      <Behind
        ref={behind}
        testID="sheet-root"
        style={[styles.root, { paddingBottom: lift }]}
        onLayout={measure}
        // While the pop-up is open it is the whole screen to a screen reader.
        aria-hidden={popping}
        importantForAccessibility={popping ? 'no-hide-descendants' : 'auto'}
      >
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

          {notice === undefined ? null : <View style={styles.notice}>{notice}</View>}

          {footer === undefined ? null : (
            <View style={[styles.footer, { borderTopColor: colour.border }]}>{footer}</View>
          )}

          {/* A sheet is its own window, so it carries its own paper. */}
          <Grain />
        </Animated.View>
      </Behind>

      {popping ? (
        <Animated.View
          style={[
            styles.popLayer,
            {
              paddingTop: topInset + spacing.md,
              paddingBottom: (keyboard > 0 ? lift : bottomInset) + spacing.md,
              opacity: pop,
            },
          ]}
        >
          {blur === null ? null : (
            <blur.View target={behind} scheme={scheme} style={StyleSheet.absoluteFill} />
          )}
          {/* Outside the card is "not now": a wheel keeps what it was turned to, a question
              leaves nothing done. Named, for the sheet scrim's reason. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={closePlane}
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: colour.scrim,
                opacity: blur === null ? SCRIM_OPACITY : BLUR_TINT_OPACITY,
              },
            ]}
          />
          <Animated.View
            ref={card}
            testID="sheet-plane"
            role="dialog"
            aria-modal
            aria-labelledby={PLANE_TITLE}
            accessibilityViewIsModal
            style={[
              styles.card,
              {
                backgroundColor: colour.surface,
                transform: reducedMotion
                  ? []
                  : [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
              },
            ]}
          >
            <View style={[styles.rod, { backgroundColor: colour.borderStrong }]} />
            <ScrollView
              style={styles.cardScroll}
              contentContainerStyle={styles.cardContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {plane}
            </ScrollView>
            <Grain />
          </Animated.View>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

/**
 * How many sheets are open, on any screen (#609). A tab tutorial waits for none, so it never
 * opens over the radar, the editor or a sign-in: the person is in the middle of something there.
 */
let openSheets = 0;
const sheetListeners = new Set<() => void>();

function announceSheets() {
  for (const listener of sheetListeners) listener();
}

function watchSheets(listener: () => void) {
  sheetListeners.add(listener);
  return () => {
    sheetListeners.delete(listener);
  };
}

export function useOpenSheetCount(): number {
  return useSyncExternalStore(
    watchSheets,
    () => openSheets,
    () => openSheets,
  );
}

/**
 * The pop-up's title, which names its card (#734). Every pop-up is a `PickerPlane`, which sets
 * its title under this id, and only one is ever open.
 */
export const PLANE_TITLE = 'sheet-plane-title';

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
  // The pop-up's layer covers the sheet and centres the card in what the insets and the
  // keyboard leave.
  popLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  card: {
    width: '100%',
    maxWidth: POPUP_MAX_WIDTH,
    maxHeight: '100%',
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  // The key rod: the 2dp rule that closes a sheet, here closing the card's top edge. A bar
  // rather than a border, so the trimmed corners cut it instead of bending it.
  rod: { height: 2 },
  cardScroll: { flexGrow: 0, flexShrink: 1 },
  cardContent: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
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

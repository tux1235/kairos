import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { SwipePager } from '../calendar/SwipePager';
import { useColour } from '../theme';
import { useReducedMotion } from '../motion';
import { duration, spacing } from '../tokens';

export interface TutorialSlide {
  /** What the slide teaches, as a short instruction: `Swipe to turn the page`. */
  heading: string;
  /** One or two sentences under it. */
  body: string;
  /** The picture: a still scene drawn from the tab's own parts (`TutorialScene`). */
  scene: ReactNode;
}

export interface TutorialSheetProps {
  visible: boolean;
  /** The tab's name: `Calendar`. */
  title: string;
  slides: readonly TutorialSlide[];
  /** Done, ✕, the scrim, Back and Escape all land here, and every one of them means "seen". */
  onClose: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * A tab's tutorial (#609; owner, through Impeccable `shape`, 2026-10-17): three slides on a
 * sheet, shown the first time the tab is opened.
 *
 * **A visit to the tab, not a mode.** It is a Sheet, so the tab stays in view behind it, and each
 * slide's picture is a still print of that tab's own parts. There is **one way out and it is
 * final**: Done on the last slide, ✕ at any point, the scrim and Back all close it for good. A
 * separate "Don't show this again" would have meant the same thing.
 *
 * The slides sit side by side in one row and the row moves, so the sheet is as tall as the
 * tallest slide and does not jump between them. They turn by swipe (the board's `SwipePager`),
 * by Back and Next, and by the arrow keys on the web. Nothing turns by itself.
 *
 * Where it stands is the Schedule tab's step rule, drawn small: a 3dp bar per slide, key ink up
 * to this one and hairline after it.
 */
export function TutorialSheet({
  visible,
  title,
  slides,
  onClose,
  bottomInset,
  topInset,
}: TutorialSheetProps) {
  const colour = useColour();
  const reducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [width, setWidth] = useState(0);
  const shift = useRef(new Animated.Value(0)).current;
  const last = slides.length - 1;

  const go = (direction: -1 | 1) =>
    setIndex((current) => Math.min(last, Math.max(0, current + direction)));

  useEffect(() => {
    if (!visible) setIndex(0);
  }, [visible]);

  useEffect(() => {
    const to = -index * width;
    if (reducedMotion || width === 0) {
      shift.setValue(to);
      return;
    }
    Animated.timing(shift, {
      toValue: to,
      duration: duration.base,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [index, width, reducedMotion, shift]);

  // The arrow keys turn the slides on the web, where there is no swipe under a keyboard.
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <Sheet
      visible={visible}
      title={title}
      onDismiss={onClose}
      bottomInset={bottomInset}
      topInset={topInset}
      header={
        <View style={styles.head}>
          <Text variant="title" numberOfLines={1} style={styles.name}>
            {title}
          </Text>
          <Button label="Close tutorial" icon="close" variant="plain" onPress={onClose} />
        </View>
      }
      footer={
        <>
          <View style={styles.steps} testID="tutorial-steps">
            {slides.map((slide, at) => (
              <View
                key={slide.heading}
                style={[
                  styles.step,
                  { backgroundColor: at <= index ? colour.borderStrong : colour.border },
                ]}
              />
            ))}
          </View>
          {index === 0 ? null : <Button label="Back" variant="plain" onPress={() => go(-1)} />}
          {index === last ? (
            <Button label="Done" variant="primary" onPress={onClose} />
          ) : (
            <Button label="Next" variant="primary" onPress={() => go(1)} />
          )}
        </>
      }
    >
      <View
        style={styles.window}
        onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      >
        <SwipePager onStep={go}>
          {width === 0 ? (
            slides[index] === undefined ? null : (
              <View testID="tutorial-slide">
                <Slide slide={slides[index]} />
              </View>
            )
          ) : (
            <Animated.View
              style={[
                styles.row,
                { width: width * slides.length, transform: [{ translateX: shift }] },
              ]}
            >
              {slides.map((slide, at) => (
                <View
                  key={slide.heading}
                  style={{ width }}
                  aria-hidden={at !== index}
                  testID={at === index ? 'tutorial-slide' : undefined}
                >
                  <Slide slide={slide} />
                </View>
              ))}
            </Animated.View>
          )}
        </SwipePager>
      </View>
    </Sheet>
  );
}

function Slide({ slide }: { slide: TutorialSlide }) {
  return (
    <View style={styles.slide}>
      {slide.scene}
      <Text variant="heading" style={styles.heading}>
        {slide.heading}
      </Text>
      <Text variant="note" tone="muted">
        {slide.body}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingLeft: spacing.md - spacing.xs,
  },
  name: { flexShrink: 1 },
  window: { overflow: 'hidden', marginHorizontal: -spacing.md },
  row: { flexDirection: 'row' },
  slide: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.sm },
  heading: { marginTop: spacing.md, marginBottom: spacing.xs },
  // The steps take the footer's leading end; Back and Next keep its trailing end.
  steps: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.xs,
    marginRight: 'auto',
  },
  step: { width: 18, height: 3 },
});

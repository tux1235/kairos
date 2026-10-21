/**
 * The Live Activity for the next event (#719): the Lock Screen banner and the Dynamic Island.
 *
 * Drawn by `expo-widgets` in the widget extension, from what `live-activity.ts` works out. Like
 * the Today widget (`day-widget.ios.tsx`), the `'widget'` function is compiled to a string and
 * run there on its own, so the stocks' colours are written out inside it, from `tokens.ts`, and
 * the type is San Francisco, heavy and tightly set.
 *
 * **Two phases, and the app needn't be running for the second.** Kairos starts or updates the
 * activity with the event's start as its `staleDate`. Before it, `NEXT` counts down to the start;
 * once iOS marks the content stale, the same activity reads `NOW` and counts down to the end.
 * Both countdowns are SwiftUI timers, which tick on their own.
 *
 * The banner follows the phone: Overprint by day, Black Stock by night. The Dynamic Island is
 * always black, so it's always printed in Black Stock's inks.
 */
import { HStack, Rectangle, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  activityBackgroundTint,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  monospacedDigit,
  multilineTextAlignment,
  padding,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity } from 'expo-widgets';
import type { LiveActivityEnvironment } from 'expo-widgets';
import type { LiveActivityProps } from '../live-activity';

const NextEvent = (props: LiveActivityProps, environment: LiveActivityEnvironment) => {
  'widget';
  // `tokens.ts`: background, text, textMuted, accent; riso blue is `inkFor`'s Blue.
  const stock = (night: boolean) => ({
    night,
    paper: night ? '#0A0A0B' : '#F7F7F3',
    key: night ? '#EFECE7' : '#1D1B20',
    muted: night ? '#B9B4BD' : '#4F4C55',
    pink: night ? '#FF5CC2' : '#F7409F',
    blue: night ? '#4DA6FF' : '#0078BF',
  });
  const lock = stock(environment.colorScheme === 'dark');
  const island = stock(true);
  // Stale from the event's start on: see the header.
  const now = environment.isStale === true || Date.now() >= props.startMs;
  const target = new Date(now ? props.endMs : props.startMs);
  const countdown = { lower: new Date(Math.min(Date.now(), target.getTime())), upper: target };

  type Stock = ReturnType<typeof stock>;
  const caps = (words: string, ink: string) => (
    <Text
      modifiers={[
        font({ size: 11, weight: 'heavy' }),
        kerning(0.8),
        foregroundStyle(ink),
        lineLimit(1),
      ]}
    >
      {words.toUpperCase()}
    </Text>
  );
  // `NOW` is the spot colour's (today, now); `NEXT` is muted, as on the widget.
  const phase = (inks: Stock) => caps(now ? 'Now' : 'Next', now ? inks.pink : inks.muted);
  const rod = (inks: Stock, height: number) => (
    <Rectangle
      modifiers={[
        foregroundStyle(inks.night ? props.inkDark : props.inkLight),
        frame({ width: 3, height }),
      ]}
    />
  );
  // Riso blue holds AA only as large type (4.4:1 on paper), so a figure under 18pt is key ink.
  const figure = (inks: Stock, size: number) => (
    <Text
      modifiers={[
        font({ size, weight: 'heavy' }),
        monospacedDigit(),
        kerning(-size / 24),
        foregroundStyle(size < 18 ? inks.key : inks.blue),
        lineLimit(1),
      ]}
    >
      {props.time}
    </Text>
  );
  // A timer Text takes all the width it's offered, so it's given a fixed one, set to the right.
  const timer = (inks: Stock, size: number, width: number) => (
    <Text
      timerInterval={countdown}
      countsDown
      modifiers={[
        font({ size, weight: 'heavy' }),
        monospacedDigit(),
        foregroundStyle(inks.key),
        multilineTextAlignment('trailing'),
        frame({ width, alignment: 'trailing' }),
        lineLimit(1),
      ]}
    />
  );
  const title = (inks: Stock, lines: number) => (
    <Text
      modifiers={[
        font({ size: 15, weight: 'semibold' }),
        foregroundStyle(inks.key),
        lineLimit(lines),
      ]}
    >
      {props.title}
    </Text>
  );
  const detail = (inks: Stock) =>
    props.detail === '' ? null : (
      <Text
        modifiers={[
          font({ size: 12, weight: 'medium' }),
          monospacedDigit(),
          foregroundStyle(inks.muted),
          lineLimit(1),
        ]}
      >
        {props.detail}
      </Text>
    );
  const until = (inks: Stock) => caps(now ? 'Ends in' : 'Starts in', inks.muted);

  return {
    banner: (
      <HStack
        alignment="top"
        spacing={12}
        modifiers={[
          padding({ all: 16 }),
          activityBackgroundTint(lock.paper),
          widgetURL(props.link),
        ]}
      >
        <VStack alignment="leading" spacing={4}>
          {phase(lock)}
          <HStack spacing={8}>
            {rod(lock, 30)}
            {figure(lock, 34)}
          </HStack>
          {title(lock, 2)}
          {detail(lock)}
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={4}>
          {until(lock)}
          {timer(lock, 22, 96)}
        </VStack>
      </HStack>
    ),
    compactLeading: (
      <HStack spacing={6} modifiers={[widgetURL(props.link)]}>
        {rod(island, 14)}
        {now ? caps('Now', island.pink) : figure(island, 14)}
      </HStack>
    ),
    compactTrailing: timer(island, 14, 56),
    minimal: <HStack modifiers={[widgetURL(props.link)]}>{rod(island, 14)}</HStack>,
    expandedLeading: (
      <VStack alignment="leading" spacing={4} modifiers={[widgetURL(props.link)]}>
        {phase(island)}
        <HStack spacing={8}>
          {rod(island, 20)}
          {figure(island, 22)}
        </HStack>
      </VStack>
    ),
    expandedTrailing: (
      <VStack alignment="trailing" spacing={4}>
        {until(island)}
        {timer(island, 22, 96)}
      </VStack>
    ),
    expandedBottom: (
      <VStack alignment="leading" spacing={2}>
        {title(island, 1)}
        {detail(island)}
      </VStack>
    ),
  };
};

/** The activity, by the name its content state carries. */
export default createLiveActivity<LiveActivityProps>('KairosNextEvent', NextEvent);

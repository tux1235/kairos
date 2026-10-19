/**
 * The Today widget on iOS (#718): small leads with what is now or next, medium lists the day.
 *
 * Drawn by `expo-widgets` in the widget extension, from the readings `widget-day.ts` works out.
 * The `'widget'` function below is compiled to a string and run there on its own: it can use
 * `@expo/ui`'s SwiftUI views and modifiers and plain JavaScript, and nothing else from this file
 * or the app. So the two stocks' colours are written out inside it, from `tokens.ts`:
 * Overprint's paper and key by day, Black Stock's by night, following the phone.
 *
 * Type is the system face, heavy and tightly set. The extension cannot load the app's Bricolage
 * cuts (the fonts are registered with the app, not the extension), so iOS is the one place
 * Kairos prints in San Francisco.
 */
import { HStack, Link, Rectangle, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  monospacedDigit,
  padding,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';
import type { WidgetEnvironment } from 'expo-widgets';
import type { ReactElement } from 'react';
import type { WidgetDay } from '../widget-day';

/** Before Kairos has laid down a timeline, the widget is drawn with no reading at all. */
type DayWidgetProps = WidgetDay | Partial<WidgetDay>;

const DayWidget = (props: DayWidgetProps, environment: WidgetEnvironment) => {
  'widget';
  const night = environment.colorScheme === 'dark';
  // `tokens.ts`: background, text, textMuted, accent, borderStrong; riso blue is `inkFor`'s Blue.
  const paper = night ? '#0A0A0B' : '#F7F7F3';
  const key = night ? '#EFECE7' : '#1D1B20';
  const muted = night ? '#B9B4BD' : '#4F4C55';
  const pink = night ? '#FF5CC2' : '#F7409F';
  const blue = night ? '#4DA6FF' : '#0078BF';
  const today = 'kairos://widget';
  const medium = environment.widgetFamily === 'systemMedium';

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
  const rod = (ink: string, height: number) => (
    <Rectangle modifiers={[foregroundStyle(ink), frame({ width: 3, height })]} />
  );
  // Riso blue holds AA only as large type (4.4:1 on paper), so a figure under 18pt is key ink.
  const figure = (time: string, size: number) => (
    <Text
      modifiers={[
        font({ size, weight: 'heavy' }),
        monospacedDigit(),
        kerning(-size / 24),
        foregroundStyle(size < 18 ? key : blue),
        lineLimit(1),
      ]}
    >
      {time}
    </Text>
  );
  const words = (text: string, size: number, lines: number, ink: string) => (
    <Text modifiers={[font({ size, weight: 'semibold' }), foregroundStyle(ink), lineLimit(lines)]}>
      {text}
    </Text>
  );
  // One event on a line: its rod in its calendar's ink, its start and title in key ink.
  const row = (event: {
    time: string;
    title: string;
    inkLight: string;
    inkDark: string;
    link: string;
  }) => (
    <Link key={event.link} destination={event.link}>
      <HStack spacing={8}>
        {rod(night ? event.inkDark : event.inkLight, 16)}
        {figure(event.time, 15)}
        {words(event.title, 15, 1, key)}
        <Spacer />
      </HStack>
    </Link>
  );
  // Top-leading, the way every Kairos list starts: a column, then space, inside a row, then space.
  const page = (content: ReactElement, link: string) => (
    <HStack modifiers={[containerBackground(paper, 'widget'), widgetURL(link)]}>
      <VStack alignment="leading" spacing={4}>
        {content}
        <Spacer />
      </VStack>
      <Spacer />
    </HStack>
  );

  if (props.state === undefined) {
    return page(words('Open Kairos to see your day', 15, 3, key), today);
  }
  const day = props as WidgetDay;
  const nothing = day.state === 'over' ? 'Nothing else today' : 'Nothing on';
  const tomorrow = day.tomorrow;

  if (!medium) {
    const lead = day.lead;
    if (lead === null) {
      return page(
        <VStack alignment="leading" spacing={4}>
          {words(nothing, 15, 2, key)}
          {tomorrow === null ? null : caps('Tomorrow', muted)}
          {tomorrow === null ? null : figure(tomorrow.allDay ? 'All day' : tomorrow.time, 20)}
          {tomorrow === null ? null : words(tomorrow.title, 14, 2, key)}
        </VStack>,
        tomorrow?.link ?? today,
      );
    }
    return page(
      <VStack alignment="leading" spacing={4}>
        {caps(lead.now ? 'Now' : 'Next', muted)}
        <HStack spacing={8}>
          {rod(night ? lead.inkDark : lead.inkLight, 30)}
          {figure(lead.time, 34)}
        </HStack>
        {words(lead.title, 15, 2, key)}
        {day.then === null ? null : (
          <Text
            modifiers={[
              font({ size: 12, weight: 'medium' }),
              monospacedDigit(),
              foregroundStyle(muted),
            ]}
          >
            {`then ${day.then}`}
          </Text>
        )}
      </VStack>,
      lead.link,
    );
  }

  // Medium: the day's figure in pink (today, the one thing pink means), under it the weekday,
  // a 2pt key rule, and the rest of the day beside them.
  return (
    <HStack
      alignment="top"
      spacing={14}
      modifiers={[containerBackground(paper, 'widget'), widgetURL(today)]}
    >
      <VStack alignment="leading" spacing={0}>
        <Text
          modifiers={[
            font({ size: 44, weight: 'heavy' }),
            monospacedDigit(),
            kerning(-2),
            foregroundStyle(pink),
          ]}
        >
          {day.dayNumber}
        </Text>
        {caps(day.weekday, key)}
        <Spacer />
      </VStack>
      <Rectangle modifiers={[foregroundStyle(key), frame({ width: 2 })]} />
      <VStack alignment="leading" spacing={7} modifiers={[padding({ top: 4 })]}>
        {day.allDay.length === 0 ? null : (
          <HStack spacing={4}>
            {caps('All day ·', muted)}
            {words(
              `${day.allDay[0]}${day.allDay.length > 1 ? ` +${day.allDay.length - 1}` : ''}`,
              12,
              1,
              muted,
            )}
          </HStack>
        )}
        {day.rows.length === 0 ? words(nothing, 15, 1, key) : null}
        {day.rows.map(row)}
        {day.more > 0 ? caps(`+${day.more} more today`, muted) : null}
        {day.rows.length === 0 && tomorrow !== null ? caps('Tomorrow', muted) : null}
        {day.rows.length === 0 && tomorrow !== null
          ? row(tomorrow.allDay ? { ...tomorrow, time: 'All day' } : tomorrow)
          : null}
        <Spacer />
      </VStack>
      <Spacer />
    </HStack>
  );
};

/** The widget, by the name `app.json`'s `expo-widgets` entry gives it. */
export default createWidget<DayWidgetProps>('KairosDay', DayWidget);

/**
 * The Today widget on Android (#718), drawn by `react-native-android-widget` from the readings
 * `widget-day.ts` works out.
 *
 * One widget that can be resized, as Android's widgets are: under `WIDE_DP` across it is the
 * small layout, which leads with what is now or next, and past it the medium one, which lists the
 * day. It is drawn twice, Overprint and Black Stock, and the launcher shows the one that matches
 * the phone. Type is Bricolage: the plugin copies the cuts into the app's assets (`app.json`).
 */
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { ColorProp, WidgetInfo, WidgetRepresentation } from 'react-native-android-widget';
import type { WidgetDay, WidgetEvent } from '../widget-day';
import { WIDGET_TODAY_LINK } from '../widget-day';

/** The widget's name, as `app.json`'s `react-native-android-widget` entry gives it. */
export const DAY_WIDGET = 'KairosDay';

/** From this width the widget lists the day. A 4×2 placement is about 250dp on a phone. */
const WIDE_DP = 250;

/** `tokens.ts`, per stock: background, text, textMuted, accent, borderStrong; blue is `inkFor`'s. */
const STOCKS = {
  light: { paper: '#F7F7F3', key: '#1D1B20', muted: '#4F4C55', pink: '#F7409F', blue: '#0078BF' },
  dark: { paper: '#0A0A0B', key: '#EFECE7', muted: '#B9B4BD', pink: '#FF5CC2', blue: '#4DA6FF' },
} as const;

type Stock = (typeof STOCKS)['light' | 'dark'];

/** The widget for one reading, on both stocks. `null` before Kairos has laid one down. */
export function drawDay(day: WidgetDay | null, info: WidgetInfo): WidgetRepresentation {
  const wide = info.width >= WIDE_DP;
  return {
    light: <DayWidget day={day} wide={wide} stock={STOCKS.light} night={false} />,
    dark: <DayWidget day={day} wide={wide} stock={STOCKS.dark} night />,
  };
}

interface DayWidgetProps {
  day: WidgetDay | null;
  wide: boolean;
  stock: Stock;
  night: boolean;
}

function DayWidget({ day, wide, stock, night }: DayWidgetProps) {
  if (day === null) {
    return (
      <Page stock={stock} link={WIDGET_TODAY_LINK}>
        <Words text="Open Kairos to see your day" size={15} lines={3} ink={stock.key} />
      </Page>
    );
  }
  const nothing = day.state === 'over' ? 'Nothing else today' : 'Nothing on';
  const tomorrow = day.tomorrow;
  const ink = (event: WidgetEvent) => (night ? event.inkDark : event.inkLight) as ColorProp;

  if (!wide) {
    const lead = day.lead;
    if (lead === null) {
      return (
        <Page stock={stock} link={tomorrow?.link ?? WIDGET_TODAY_LINK}>
          <Words text={nothing} size={15} lines={2} ink={stock.key} />
          {tomorrow === null ? null : <Caps text="Tomorrow" ink={stock.muted} gap={10} />}
          {tomorrow === null ? null : (
            <Figure text={tomorrow.allDay ? 'All day' : tomorrow.time} size={20} stock={stock} />
          )}
          {tomorrow === null ? null : (
            <Words text={tomorrow.title} size={14} lines={2} ink={stock.key} />
          )}
        </Page>
      );
    }
    return (
      <Page stock={stock} link={lead.link}>
        <Caps text={lead.now ? 'Now' : 'Next'} ink={stock.muted} />
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
          <Rod ink={ink(lead)} height={30} />
          <Figure text={lead.time} size={34} stock={stock} />
        </FlexWidget>
        <Words text={lead.title} size={15} lines={2} ink={stock.key} />
        {day.then === null ? null : (
          <TextWidget
            text={`then ${day.then}`}
            style={{
              fontSize: 12,
              fontFamily: 'Bricolage-Text-500',
              color: stock.muted,
              marginTop: 2,
            }}
          />
        )}
      </Page>
    );
  }

  const allDay =
    day.allDay.length === 0
      ? null
      : `${day.allDay[0]}${day.allDay.length > 1 ? ` +${day.allDay.length - 1}` : ''}`;
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: WIDGET_TODAY_LINK }}
      accessibilityLabel={`Today, ${day.weekday} ${day.dayNumber}`}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        flexDirection: 'row',
        backgroundColor: stock.paper,
        borderRadius: 22,
        padding: 16,
      }}
    >
      {/* The day's figure in pink: today, the one thing pink means. */}
      <FlexWidget style={{ flexDirection: 'column', marginRight: 14 }}>
        <TextWidget
          text={day.dayNumber}
          style={{
            fontSize: 44,
            fontFamily: 'Bricolage-Display-800',
            color: stock.pink,
            letterSpacing: -2,
          }}
        />
        <Caps text={day.weekday} ink={stock.key} />
      </FlexWidget>
      <FlexWidget
        style={{ width: 2, height: 'match_parent', backgroundColor: stock.key, marginRight: 14 }}
      />
      <FlexWidget style={{ flex: 1, flexDirection: 'column', paddingTop: 4 }}>
        {allDay === null ? null : (
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Caps text="All day ·" ink={stock.muted} />
            <TextWidget
              text={allDay}
              maxLines={1}
              truncate="END"
              style={{
                fontSize: 12,
                fontFamily: 'Bricolage-Text-700',
                color: stock.muted,
                marginLeft: 4,
              }}
            />
          </FlexWidget>
        )}
        {day.rows.length === 0 ? (
          <Words text={nothing} size={15} lines={1} ink={stock.key} />
        ) : null}
        {day.rows.map((event) => (
          <Row key={event.link} event={event} ink={ink(event)} stock={stock} />
        ))}
        {day.more > 0 ? <Caps text={`+${day.more} more today`} ink={stock.muted} gap={6} /> : null}
        {day.rows.length === 0 && tomorrow !== null ? (
          <Caps text="Tomorrow" ink={stock.muted} gap={10} />
        ) : null}
        {day.rows.length === 0 && tomorrow !== null ? (
          <Row
            event={tomorrow.allDay ? { ...tomorrow, time: 'All day' } : tomorrow}
            ink={ink(tomorrow)}
            stock={stock}
          />
        ) : null}
      </FlexWidget>
    </FlexWidget>
  );
}

/** The small layout's ground: paper, top-leading, the whole widget opening `link`. */
function Page({
  stock,
  link,
  children,
}: {
  stock: Stock;
  link: string;
  children: React.ReactNode;
}) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: link }}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        flexDirection: 'column',
        backgroundColor: stock.paper,
        borderRadius: 22,
        padding: 16,
      }}
    >
      {children}
    </FlexWidget>
  );
}

/** One event on a line: its rod in its calendar's ink, its start and title in key ink. */
function Row({ event, ink, stock }: { event: WidgetEvent; ink: ColorProp; stock: Stock }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: event.link }}
      accessibilityLabel={`${event.time}, ${event.title}`}
      style={{ flexDirection: 'row', alignItems: 'center', marginTop: 7, width: 'match_parent' }}
    >
      <Rod ink={ink} height={16} />
      <Figure text={event.time} size={15} stock={stock} />
      <TextWidget
        text={event.title}
        maxLines={1}
        truncate="END"
        style={{ fontSize: 15, fontFamily: 'Bricolage-Text-700', color: stock.key, marginLeft: 8 }}
      />
    </FlexWidget>
  );
}

function Rod({ ink, height }: { ink: ColorProp; height: number }) {
  return <FlexWidget style={{ width: 3, height, backgroundColor: ink, marginRight: 8 }} />;
}

/** A start in riso blue, which holds AA only as large type (4.4:1 on paper): under 18, key ink. */
function Figure({ text, size, stock }: { text: string; size: number; stock: Stock }) {
  return (
    <TextWidget
      text={text}
      maxLines={1}
      style={{
        fontSize: size,
        fontFamily: 'Bricolage-Title-800',
        color: size < 18 ? stock.key : stock.blue,
        letterSpacing: -size / 24,
      }}
    />
  );
}

function Caps({ text, ink, gap = 0 }: { text: string; ink: string; gap?: number }) {
  return (
    <TextWidget
      text={text.toUpperCase()}
      maxLines={1}
      truncate="END"
      style={{
        fontSize: 11,
        fontFamily: 'Bricolage-Text-800',
        color: ink as ColorProp,
        letterSpacing: 0.8,
        marginTop: gap,
      }}
    />
  );
}

function Words({
  text,
  size,
  lines,
  ink,
}: {
  text: string;
  size: number;
  lines: number;
  ink: string;
}) {
  return (
    <TextWidget
      text={text}
      maxLines={lines}
      truncate="END"
      style={{
        fontSize: size,
        fontFamily: 'Bricolage-Text-700',
        color: ink as ColorProp,
        marginTop: 4,
      }}
    />
  );
}

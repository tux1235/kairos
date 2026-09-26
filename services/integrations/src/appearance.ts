/**
 * #284 / ADR-010 decision 4: an event's own colour and tags, to and from each provider.
 *
 * Kairos stores a colour from a fixed palette (`packages/ui`'s `calendarColours`, mirrored in
 * `PALETTE` below — the server cannot import the UI package). Every colour read from a provider
 * becomes a palette colour, and every colour written picks the provider's nearest, so a palette
 * colour survives the round trip through Google's `colorId` and ICS's `COLOR` unchanged.
 *
 * One rule decides what a pull changes (`pulledAppearance`): a provider value replaces the local
 * one only when it is actually different — for a colour, a different palette colour — and an
 * automatic colour (Outlook's first category) only fills an event that has none of its own.
 */

/** `packages/ui/src/tokens.ts`'s `calendarColours`, in its order: Blue, Teal, Green, Gold,
 * Orange, Red, Pink, Plum, Violet, Graphite. Keep the two in step. */
export const PALETTE = [
  '#3B82F6',
  '#0D9488',
  '#15803D',
  '#B7791F',
  '#EA580C',
  '#DC2626',
  '#DB2777',
  '#C026D3',
  '#8B5CF6',
  '#71717A',
] as const;

const [BLUE, TEAL, GREEN, GOLD, ORANGE, RED, PINK, PLUM, VIOLET, GRAPHITE] = PALETTE;

function rgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/** The palette colour nearest `hex` (`#rrggbb`), by distance in RGB. */
export function nearestPaletteColour(hex: string): string {
  const [r, g, b] = rgb(hex);
  let best: string = PALETTE[0];
  let bestDistance = Infinity;
  for (const candidate of PALETTE) {
    const [cr, cg, cb] = rgb(candidate);
    const distance = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

// Google's 11 event colours (`colors.get`): 1 Lavender, 2 Sage, 3 Grape, 4 Flamingo, 5 Banana,
// 6 Tangerine, 7 Peacock, 8 Graphite, 9 Blueberry, 10 Basil, 11 Tomato — each read as its nearest
// palette colour, and each palette colour written as the Google colour that reads back as it.
// Blueberry and Peacock both read as Blue, so an event edited in Kairos goes back as Peacock.
const FROM_GOOGLE: Record<string, string> = {
  '1': VIOLET,
  '2': TEAL,
  '3': PLUM,
  '4': PINK,
  '5': GOLD,
  '6': ORANGE,
  '7': BLUE,
  '8': GRAPHITE,
  '9': BLUE,
  '10': GREEN,
  '11': RED,
};
const TO_GOOGLE: Record<string, string> = {
  [BLUE]: '7',
  [TEAL]: '2',
  [GREEN]: '10',
  [GOLD]: '5',
  [ORANGE]: '6',
  [RED]: '11',
  [PINK]: '4',
  [PLUM]: '3',
  [VIOLET]: '1',
  [GRAPHITE]: '8',
};

/** The `colorId` to write, or `null` (Google's calendar colour) for an event without its own. */
export function googleColorIdFor(colour: string | null): string | null {
  return colour === null ? null : (TO_GOOGLE[nearestPaletteColour(colour)] ?? null);
}

export function colourFromGoogle(colorId: string | undefined): string | undefined {
  return colorId === undefined ? undefined : FROM_GOOGLE[colorId];
}

/** Where Kairos keeps an event's tags on Google: invisible in its UI (ADR-010 decision 4). */
export const GOOGLE_TAGS_PROPERTY = 'kairosTags';

// Outlook's category presets (`outlookCategory.color`), by the colour each is named for.
const FROM_OUTLOOK: Record<string, string> = {
  preset0: RED,
  preset1: ORANGE,
  preset2: GOLD,
  preset3: GOLD,
  preset4: GREEN,
  preset5: TEAL,
  preset6: GREEN,
  preset7: BLUE,
  preset8: VIOLET,
  preset9: PINK,
  preset10: GRAPHITE,
  preset11: GRAPHITE,
  preset12: GRAPHITE,
  preset13: GRAPHITE,
  preset14: GRAPHITE,
  preset15: RED,
  preset16: ORANGE,
  preset17: GOLD,
  preset18: GOLD,
  preset19: GREEN,
  preset20: TEAL,
  preset21: GREEN,
  preset22: BLUE,
  preset23: PLUM,
  preset24: PINK,
};

export function colourFromOutlookCategory(preset: string | undefined): string | undefined {
  return preset === undefined ? undefined : FROM_OUTLOOK[preset];
}

// RFC 7986 `COLOR` is a CSS colour name. Each palette colour is written as the name nearest it;
// reading takes those names and a few plain ones, each as its nearest palette colour.
const TO_ICS: Record<string, string> = {
  [BLUE]: 'royalblue',
  [TEAL]: 'teal',
  [GREEN]: 'forestgreen',
  [GOLD]: 'darkgoldenrod',
  [ORANGE]: 'orangered',
  [RED]: 'crimson',
  [PINK]: 'mediumvioletred',
  [PLUM]: 'darkorchid',
  [VIOLET]: 'mediumslateblue',
  [GRAPHITE]: 'dimgray',
};
const CSS_NAMES: Record<string, string> = {
  royalblue: '#4169E1',
  teal: '#008080',
  forestgreen: '#228B22',
  darkgoldenrod: '#B8860B',
  orangered: '#FF4500',
  crimson: '#DC143C',
  mediumvioletred: '#C71585',
  darkorchid: '#9932CC',
  mediumslateblue: '#7B68EE',
  dimgray: '#696969',
  red: '#FF0000',
  orange: '#FFA500',
  yellow: '#FFFF00',
  gold: '#FFD700',
  green: '#008000',
  blue: '#0000FF',
  purple: '#800080',
  violet: '#EE82EE',
  pink: '#FFC0CB',
  brown: '#A52A2A',
  gray: '#808080',
  grey: '#808080',
  black: '#000000',
};

export function icsColourName(colour: string): string {
  return TO_ICS[nearestPaletteColour(colour)] as string;
}

/** A `COLOR` value as a palette colour; `null` for a name this does not know. */
export function colourFromIcs(value: string): string | null {
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return nearestPaletteColour(trimmed);
  const hex = CSS_NAMES[trimmed.toLowerCase()];
  return hex === undefined ? null : nearestPaletteColour(hex);
}

/** A provider's tag list the way the client keeps tags: trimmed, non-empty, unique ignoring case. */
export function tagsFromProvider(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const tag of tags.map((it) => it.trim())) {
    if (tag === '' || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    kept.push(tag);
  }
  return kept;
}

/** What a provider says about an event's appearance; a key it cannot carry is left out. */
export interface ProviderAppearance {
  colour?: string;
  tags?: string[];
  /** The colour is one the provider chose, not the user (Outlook's first category). */
  colourIsAutomatic?: boolean;
}

export interface Appearance {
  colour: string | null;
  tags: string[];
}

/**
 * The colour and tags a pull writes. A new row (`local` undefined) gets the provider's or none;
 * an existing row gets only the keys that change, so a user's own colour and tags survive.
 */
export function pulledAppearance(
  local: Appearance | undefined,
  incoming: ProviderAppearance,
): Partial<Appearance> {
  if (local === undefined) return { colour: incoming.colour ?? null, tags: incoming.tags ?? [] };
  const changes: Partial<Appearance> = {};
  if (incoming.colour !== undefined) {
    const same = local.colour !== null && nearestPaletteColour(local.colour) === incoming.colour;
    const allowed = !incoming.colourIsAutomatic || local.colour === null;
    if (!same && allowed) changes.colour = incoming.colour;
  }
  if (
    incoming.tags !== undefined &&
    (incoming.tags.length !== local.tags.length ||
      incoming.tags.some((tag, i) => tag !== local.tags[i]))
  ) {
    changes.tags = incoming.tags;
  }
  return changes;
}

/** An event read from ICS (`icsToEvents`) as what it says. ICS cannot say "no colour" or "no
 * tags" — a missing `COLOR` is also what Apple Calendar leaves after rewriting an event — so
 * neither being there says nothing. */
export function icsAppearance(input: Appearance): ProviderAppearance {
  return {
    ...(input.colour === null ? {} : { colour: input.colour }),
    ...(input.tags.length === 0 ? {} : { tags: input.tags }),
  };
}

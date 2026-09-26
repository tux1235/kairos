import { describe, expect, it } from 'vitest';
import {
  PALETTE,
  colourFromGoogle,
  colourFromIcs,
  colourFromOutlookCategory,
  googleColorIdFor,
  icsColourName,
  nearestPaletteColour,
  pulledAppearance,
  tagsFromProvider,
} from '../src/appearance.js';

// #284 / ADR-010 decision 4.
describe('nearestPaletteColour', () => {
  it('keeps a palette colour as it is, whatever its case', () => {
    expect(nearestPaletteColour('#dc2626')).toBe('#DC2626');
  });

  it('moves an off-palette colour to the nearest palette one', () => {
    expect(nearestPaletteColour('#FF0000')).toBe('#DC2626');
  });
});

describe('Google colorId', () => {
  it('round-trips every palette colour through its colorId', () => {
    for (const hex of PALETTE) {
      expect(colourFromGoogle(googleColorIdFor(hex) ?? undefined)).toBe(hex);
    }
  });

  it('writes no colour as no colorId, and reads an unknown or absent one as nothing', () => {
    expect(googleColorIdFor(null)).toBeNull();
    expect(colourFromGoogle(undefined)).toBeUndefined();
    expect(colourFromGoogle('99')).toBeUndefined();
  });

  it("reads each of Google's 11 colours as a palette colour", () => {
    expect(colourFromGoogle('11')).toBe('#DC2626'); // Tomato → Red
    expect(colourFromGoogle('9')).toBe('#3B82F6'); // Blueberry → Blue
  });
});

describe('Outlook category colour', () => {
  it('reads a preset as a palette colour, and none as nothing', () => {
    expect(colourFromOutlookCategory('preset0')).toBe('#DC2626');
    expect(colourFromOutlookCategory('preset7')).toBe('#3B82F6');
    expect(colourFromOutlookCategory('none')).toBeUndefined();
    expect(colourFromOutlookCategory(undefined)).toBeUndefined();
  });
});

describe('RFC 7986 COLOR', () => {
  it('writes a CSS colour name that reads back as the same palette colour', () => {
    for (const hex of PALETTE) {
      expect(icsColourName(hex)).toMatch(/^[a-z]+$/);
      expect(colourFromIcs(icsColourName(hex))).toBe(hex);
    }
  });

  it('reads a known name in any case, or a hex value, and nothing for an unknown name', () => {
    expect(colourFromIcs('Crimson')).toBe('#DC2626');
    expect(colourFromIcs('red')).toBe('#DC2626');
    expect(colourFromIcs('#3b82f6')).toBe('#3B82F6');
    expect(colourFromIcs('papayawhip-ish')).toBeNull();
  });
});

describe('tagsFromProvider', () => {
  it('trims, drops empties and keeps the first of two tags equal ignoring case', () => {
    expect(tagsFromProvider([' Work ', '', 'work', 'Home'])).toEqual(['Work', 'Home']);
  });
});

describe('pulledAppearance', () => {
  const local = { colour: '#B7791F', tags: ['Work'] };

  it('gives a new row what the provider carries, or no colour and no tags', () => {
    expect(pulledAppearance(undefined, { colour: '#DC2626', tags: ['a'] })).toEqual({
      colour: '#DC2626',
      tags: ['a'],
    });
    expect(pulledAppearance(undefined, {})).toEqual({ colour: null, tags: [] });
  });

  it('changes nothing the provider does not carry', () => {
    expect(pulledAppearance(local, {})).toEqual({});
  });

  it('takes a provider colour that is a different palette colour', () => {
    expect(pulledAppearance(local, { colour: '#DC2626' })).toEqual({ colour: '#DC2626' });
  });

  it("keeps the local colour when the provider's is the same palette colour (nothing lost)", () => {
    expect(pulledAppearance({ ...local, colour: '#b7791f' }, { colour: '#B7791F' })).toEqual({});
    // Off the palette locally: the provider's is its nearest, so it is the same colour.
    expect(pulledAppearance({ ...local, colour: '#FF0000' }, { colour: '#DC2626' })).toEqual({});
  });

  it("never overwrites a local colour with a provider's automatic one", () => {
    expect(pulledAppearance(local, { colour: '#DC2626', colourIsAutomatic: true })).toEqual({});
    expect(
      pulledAppearance({ ...local, colour: null }, { colour: '#DC2626', colourIsAutomatic: true }),
    ).toEqual({ colour: '#DC2626' });
  });

  it('takes changed tags, and leaves equal ones alone', () => {
    expect(pulledAppearance(local, { tags: ['Work', 'Home'] })).toEqual({ tags: ['Work', 'Home'] });
    expect(pulledAppearance(local, { tags: [] })).toEqual({ tags: [] });
    expect(pulledAppearance(local, { tags: ['Work'] })).toEqual({});
  });
});

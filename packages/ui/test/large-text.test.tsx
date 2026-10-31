// @vitest-environment jsdom
/**
 * What the Android device pass found at a large Text Size (#646, #647, #650): text a capped
 * style still cut, a meta line that cut the time zone, an address broken at its dot, and the way
 * up that pushed the pager's Next arrow off the screen. Their layout is the phone's; what is
 * tested here is what each one is handed.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { androidScale, cappedOnAndroid } from '../src/components/Text';
import { unbrokenParts } from '../src/calendar/PosterHeader';
import { addressesWhole } from '../src/components/Notice';
import { UpButton } from '../src/calendar/UpButton';

afterEach(cleanup);

const NO_BREAK = String.fromCharCode(0xa0);
const WORD_JOINER = String.fromCharCode(0x2060);

describe('a capped style on Android (#646)', () => {
  it('scales the line and the tracking by the cap, as the size is', () => {
    const pinned = cappedOnAndroid({ fontSize: 13, lineHeight: 16, letterSpacing: 0.4 }, 1.2, 1);

    expect(pinned.lineHeight).toBeCloseTo(19.2);
    expect(pinned.letterSpacing).toBeCloseTo(0.48);
  });

  it('sets the size a hair under a whole pixel, so rounding up lands on the cap and not past it', () => {
    // 13 × 1.2 × 1.05 = 16.38px: Android rounds a size up, to 17, and `11` no longer fit.
    const { fontSize } = cappedOnAndroid({ fontSize: 13 }, 1.2, 1.05);

    expect(Math.ceil(fontSize! * 1.05)).toBe(16);
  });

  it('leaves what the style does not set unset', () => {
    expect(cappedOnAndroid({ fontSize: 13 }, 1.2, 2)).toEqual({ fontSize: 30.99 / 2 });
  });
});

describe('text on Android at a large Text Size (#831)', () => {
  it('is set at the full Text Size by hand, as iOS draws it, not by Android’s curve', () => {
    expect(androidScale(2)).toBe(2);
    expect(androidScale(1.3)).toBe(1.3);
  });

  it('stops at its cap, and below the cap follows Text Size by hand too', () => {
    expect(androidScale(2, 1.4)).toBe(1.4);
    expect(androidScale(1.2, 1.4)).toBe(1.2);
  });

  it('leaves text that sizes itself alone: the poster numeral, the view pills', () => {
    expect(androidScale(2, undefined, false)).toBeNull();
    expect(androidScale(2, 1.4, false)).toBeNull();
  });

  it('is left to Android at 100%, where there is nothing to scale', () => {
    expect(androidScale(1)).toBeNull();
    expect(androidScale(1, 1.4)).toBeNull();
  });
});

describe('the poster’s meta line (#647)', () => {
  it('breaks only after a dot, so the time zone goes whole onto a second line', () => {
    expect(unbrokenParts('October · week 41 · Europe/Zagreb')).toBe(
      `October${NO_BREAK}· week${NO_BREAK}41${NO_BREAK}· Europe/Zagreb`,
    );
  });

  it('keeps a line with one part as it is, but for its spaces', () => {
    expect(unbrokenParts('October 2026')).toBe(`October${NO_BREAK}2026`);
  });
});

describe('an address in a notice (#650)', () => {
  it('joins its dots, so Android breaks before it rather than at `gmail.`', () => {
    expect(addressesWhole('Signed in as ana@gmail.com.')).toBe(
      `Signed in as ana@gmail${WORD_JOINER}.${WORD_JOINER}com.`,
    );
  });

  it('leaves a sentence with no address alone', () => {
    expect(addressesWhole('Deleted Work. Its tasks are still here.')).toBe(
      'Deleted Work. Its tasks are still here.',
    );
  });
});

describe('the way up (#647)', () => {
  it('reads as where it goes back to, and goes there', () => {
    const onPress = vi.fn();
    renderBoard(<UpButton name="Month" onPress={onPress} />);

    fireEvent.click(screen.getByRole('button', { name: 'Back to Month' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('sets its word until it is measured too wide for its room', () => {
    renderBoard(<UpButton name="Month" onPress={() => {}} />);

    expect(screen.getByRole('button', { name: 'Back to Month' }).textContent).toContain('Month');
  });

  it('is one keyboard stop, not its measuring copy as well (NFR-6, #729)', () => {
    const { container } = renderBoard(<UpButton name="Month" onPress={() => {}} />);

    const stops = Array.from(container.querySelectorAll('[tabindex="0"]'));
    expect(stops.map((stop) => stop.getAttribute('aria-label'))).toEqual(['Back to Month']);
  });
});

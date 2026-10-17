// @vitest-environment jsdom
/**
 * Which tab tutorials this device has seen (#609).
 *
 * The blob is read field by field, the way `parseSettings` reads its own: a tab that is missing,
 * or holds anything but `true`, has not been seen. That is the safe side to fall on, since the
 * worst a wrong `false` costs is three slides shown once more.
 */
import { describe, expect, it } from 'vitest';
import {
  NONE_SEEN,
  TUTORIALS_KEY,
  parseSeenTutorials,
  readSeenTutorials,
  writeSeenTutorials,
} from '../src/tutorial-storage';

describe('parseSeenTutorials', () => {
  it('reads nothing stored as nothing seen', () => {
    expect(parseSeenTutorials(null)).toEqual(NONE_SEEN);
  });

  it('reads each tab it was told about', () => {
    expect(parseSeenTutorials('{"calendar":true,"schedule":true}')).toEqual({
      calendar: true,
      tasks: false,
      schedule: true,
    });
  });

  it('takes only true as seen', () => {
    expect(parseSeenTutorials('{"calendar":"yes","tasks":1,"schedule":false}')).toEqual(NONE_SEEN);
  });

  it('reads a broken blob as nothing seen', () => {
    expect(parseSeenTutorials('{calendar')).toEqual(NONE_SEEN);
    expect(parseSeenTutorials('[true]')).toEqual(NONE_SEEN);
    expect(parseSeenTutorials('null')).toEqual(NONE_SEEN);
  });
});

describe('the device copy', () => {
  it('reads back what was written, under a versioned key', async () => {
    const seen = { calendar: true, tasks: false, schedule: true };
    expect(await writeSeenTutorials(seen)).toBe(true);
    expect(window.localStorage.getItem(TUTORIALS_KEY)).not.toBeNull();
    expect(await readSeenTutorials()).toEqual(seen);
  });

  it('starts with nothing seen on a device that was never told', async () => {
    expect(await readSeenTutorials()).toEqual(NONE_SEEN);
  });
});

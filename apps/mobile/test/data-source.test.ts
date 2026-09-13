/**
 * What the Settings screen's Data source row says, for each place the board's calendar can come
 * from (FR-1, NFR-2). The owner approved the four states on 2026-09-13; the row replaces a line
 * that said "nothing is synced yet" for as long as sync has existed.
 */
import { describe, expect, it } from 'vitest';
import { dataSourceReading } from '../src/data-source';

describe('dataSourceReading', () => {
  it('says the calendar is only on this device when no account has ever synced it', () => {
    expect(dataSourceReading('device', 'android')).toEqual({
      value: 'This device only',
      muted: false,
      note: '',
    });
  });

  it('says it is synced while the connection is up', () => {
    expect(dataSourceReading('synced', 'android')).toEqual({
      value: 'Synced with your account',
      muted: false,
      note: '',
    });
  });

  it('says it is waiting, and that nothing is lost, while signed in without a connection', () => {
    const reading = dataSourceReading('waiting', 'android');
    expect(reading.value).toBe('Waiting to sync');
    expect(reading.muted).toBe(true);
    expect(reading.note).toMatch(/saved on this device/);
  });

  it('says whose calendar a signed-out phone is still showing, and what a sign-in does to it', () => {
    const reading = dataSourceReading('held', 'android');
    expect(reading.value).toBe('This device');
    expect(reading.note).toMatch(/last account/);
    expect(reading.note).toMatch(/different account replaces it/);
  });

  it('says browser rather than device on the web, which keeps its own calendar', () => {
    expect(dataSourceReading('device', 'web').value).toBe('This browser only');
  });
});

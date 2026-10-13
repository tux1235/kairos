// @vitest-environment jsdom
/**
 * The editor's title, a heading typed straight onto the paper (#674).
 *
 * On a phone it wraps onto its own lines, so a long title is read from its first word rather than
 * left scrolled to its end. The web keeps one line: its multi-line input doesn't grow with its text.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { Platform } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { TextField } from '../src/components/TextField';

afterEach(cleanup);

/** Draws the field as `os` would, for one test. */
function on(os: string) {
  const was = Platform.OS;
  Object.assign(Platform, { OS: os });
  return () => Object.assign(Platform, { OS: was });
}

function title(onChange = vi.fn()) {
  renderBoard(
    <TextField
      label="Title"
      value=""
      onChange={onChange}
      appearance="title"
      placeholder="Untitled"
    />,
  );
  return { field: screen.getByLabelText('Title'), onChange };
}

describe('the title field', () => {
  it('wraps on a phone, and turns a pasted line break into a space', () => {
    const restore = on('android');
    try {
      const { field, onChange } = title();

      expect(field.tagName).toBe('TEXTAREA');
      fireEvent.change(field, { target: { value: 'Standup\nwith the team' } });
      expect(onChange).toHaveBeenCalledWith('Standup with the team');
    } finally {
      restore();
    }
  });

  it('stays one line on the web', () => {
    const { field } = title();

    expect(field.tagName).toBe('INPUT');
  });
});

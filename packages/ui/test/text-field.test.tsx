// @vitest-environment jsdom
/**
 * A text field shows where it is (run 6, owner, both platforms).
 *
 * The field used to be bare text on its row, so an empty one — a password has no placeholder —
 * was nothing at all to aim at. It is drawn as a box now, and the box is asserted here rather than
 * left to a screenshot, because a boundary is only a boundary if it clears 3:1 on both benches.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { Platform } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, night, renderBoard, renderOn, rgb } from './board';
import { TextField } from '../src/components/TextField';
import { radius } from '../src/tokens';

afterEach(cleanup);

function field() {
  return screen.getByLabelText('Password');
}

describe('TextField', () => {
  it('is outlined at rest, in an ink that marks where it starts', () => {
    renderBoard(<TextField label="Password" kind="password" value="" onChange={vi.fn()} />);

    const style = getComputedStyle(field());
    expect(style.borderTopColor).toBe(rgb(day.textMuted));
    expect(style.borderTopWidth).toBe('1.5px');
    expect(style.borderTopLeftRadius).toBe(`${radius.md}px`);
  });

  it('takes key ink while it is being typed into', () => {
    const onCommit = vi.fn();
    renderBoard(
      <TextField
        label="Password"
        kind="password"
        value=""
        onChange={vi.fn()}
        onCommit={onCommit}
      />,
    );

    fireEvent.focus(field());
    expect(getComputedStyle(field()).borderTopColor).toBe(rgb(day.text));
    expect(getComputedStyle(field()).borderTopWidth).toBe('2px');

    // Leaving it puts the rest outline back, and still commits the value.
    fireEvent.blur(field());
    expect(getComputedStyle(field()).borderTopColor).toBe(rgb(day.textMuted));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('draws the same outline on the night bench', () => {
    renderOn('dark', <TextField label="Password" kind="password" value="" onChange={vi.fn()} />);

    expect(getComputedStyle(field()).borderTopColor).toBe(rgb(night.textMuted));
  });

  // Owner, 2026-09-30: letters could be typed into Minutes. The number pad has none, but a
  // hardware keyboard, a paste or the web does.
  it('keeps a number field to whole numbers, dropping whatever is not a digit', () => {
    const onChange = vi.fn();
    renderBoard(<TextField label="Minutes" kind="number" value="" onChange={onChange} />);
    const minutes = screen.getByLabelText('Minutes');

    fireEvent.change(minutes, { target: { value: '9a0' } });
    expect(onChange).toHaveBeenLastCalledWith('90');
    fireEvent.change(minutes, { target: { value: '-1.5' } });
    expect(onChange).toHaveBeenLastCalledWith('15');
    fireEvent.change(minutes, { target: { value: 'abc' } });
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  // #588: Android clipped the empty title's placeholder to its first letter, `U`, under the
  // title's -1.4 tracking. Typed text with that tracking draws whole, so only the placeholder
  // is set untracked.
  it("sets the title's tracking on a title, not on its placeholder (#588)", () => {
    const props = { label: 'Title', placeholder: 'Untitled', appearance: 'title' as const };
    renderBoard(<TextField {...props} value="" onChange={vi.fn()} />);
    expect(getComputedStyle(screen.getByLabelText('Title')).letterSpacing).toBe('0px');

    cleanup();
    renderBoard(<TextField {...props} value="Exam week" onChange={vi.fn()} />);
    expect(getComputedStyle(screen.getByLabelText('Title')).letterSpacing).toBe('-1.4px');
  });

  it('leaves any other kind as typed', () => {
    const onChange = vi.fn();
    renderBoard(<TextField label="Name" value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hall 2b' } });
    expect(onChange).toHaveBeenLastCalledWith('Hall 2b');
  });

  // #674: a long title wraps onto its own lines on a phone, so it is read from its first word
  // instead of being left scrolled to its end. The web keeps one line: its multi-line input
  // doesn't grow with its text.
  it('wraps a title on a phone, and turns a pasted line break into a space (#674)', () => {
    const was = Platform.OS;
    Object.assign(Platform, { OS: 'android' });
    try {
      const onChange = vi.fn();
      renderBoard(<TextField label="Title" value="" onChange={onChange} appearance="title" />);
      const title = screen.getByLabelText('Title');

      expect(title.tagName).toBe('TEXTAREA');
      fireEvent.change(title, { target: { value: 'Standup\nwith the team' } });
      expect(onChange).toHaveBeenLastCalledWith('Standup with the team');
    } finally {
      Object.assign(Platform, { OS: was });
    }
  });

  // #693: beside `flex: 1`, native layout takes a basis of 0, so in the editor's auto-height box
  // the wrapped title was its 28dp floor, less than one line, and iOS showed a strip from its
  // middle. The wrapped title is sized by its text instead.
  it('sizes a wrapped title by its text, not by a zero flex basis (#693)', () => {
    const was = Platform.OS;
    Object.assign(Platform, { OS: 'ios' });
    try {
      renderBoard(<TextField label="Title" value="Exam" onChange={vi.fn()} appearance="title" />);
      const style = getComputedStyle(screen.getByLabelText('Title'));
      expect(style.flexGrow).toBe('0');
      expect(style.flexBasis).toBe('auto');
    } finally {
      Object.assign(Platform, { OS: was });
    }
  });

  it('keeps a title to one line on the web (#674)', () => {
    renderBoard(<TextField label="Title" value="" onChange={vi.fn()} appearance="title" />);
    expect(screen.getByLabelText('Title').tagName).toBe('INPUT');
  });
});

/**
 * A heading's level, for the web's outline (#738): spread onto a `header`, which is otherwise an
 * `h1` there, so a page's one `h1` is its name and its sections sit under it.
 *
 * React Native's types don't know `aria-level`; react-native-web sets it and draws the `h2` or
 * `h3` it names. Native has no heading levels, and ignores it.
 */
export function headingLevel(level: 1 | 2 | 3): object {
  return { 'aria-level': level };
}

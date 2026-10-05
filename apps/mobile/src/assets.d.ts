/**
 * Bundled files the app and the design system import: an asset id under Metro, a URL under Vite.
 * The design system declares `*.png` for its own typecheck; the app compiles its source too.
 */
declare module '*.png' {
  const source: number | string;
  export default source;
}

declare module '*.ttf' {
  const source: number;
  export default source;
}

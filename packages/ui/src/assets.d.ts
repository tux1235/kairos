/** Images bundled with the design system: an asset id under Metro, a URL under Vite. */
declare module '*.png' {
  const source: number | string;
  export default source;
}

/**
 * Placeholder `dev` task for the client apps.
 *
 * P0 deliberately does not run `expo init` — see docs/adr/ADR-003. This script exists so
 * `pnpm dev` still enumerates every workspace and tells the developer exactly what is missing
 * and where the decision is recorded, instead of silently succeeding.
 */
const name = process.argv[2] ?? 'this package';

console.log(
  [
    '',
    `  ${name} is not scaffolded yet.`,
    '',
    '  P0 ships the workspace, the contracts and the services. The Expo application shell is',
    "  Dev A's first P1 issue; the reasoning is in docs/adr/ADR-003.",
    '',
    '  Running now:  services/api  (http://127.0.0.1:3001)',
    '                services/solver (http://127.0.0.1:8000)',
    '',
  ].join('\n'),
);

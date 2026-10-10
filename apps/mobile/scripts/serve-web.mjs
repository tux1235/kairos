// Serves the web export (`expo export --platform web`) on Railway (#468, ADR-021).
//
// usage: node scripts/serve-web.mjs [root=dist]   (PORT from the environment, 8080 otherwise)
//
// A static export writes one HTML file per route, so a dynamic route is one file with its
// brackets in the name: `availability/[token].html`. Every link's own path is rewritten to
// that file (and an email's unsubscribe path to `unsubscribe/[token].html`), and the page reads
// its token from the address once it runs. Anything else is
// served as exported — `/settings` from `settings.html` or `settings/index.html` — and an
// unknown path gets the export's own not-found page with a 404.
//
// Every file is gzipped once, at start, and held in memory: the export is a few megabytes and
// never changes while the process lives. The fingerprinted bundle under `/_expo/static/` is
// cached for a year; HTML is revalidated, so a deploy is seen on the next visit.
//
// A link page's address carries its token, so nothing on the page may pass it on:
// `Referrer-Policy: no-referrer` keeps it out of any request the page makes, and
// `X-Robots-Tag` keeps a crawler that is handed a link from indexing it.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(process.argv[2] ?? 'dist');
const port = Number(process.env.PORT ?? 8080);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Every file in the export, keyed by its path from the root with forward slashes. */
const files = new Map();
function load(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      load(full);
      continue;
    }
    const raw = fs.readFileSync(full);
    const key = path.relative(root, full).split(path.sep).join('/');
    files.set(key, {
      type: TYPES[path.extname(entry.name)] ?? 'application/octet-stream',
      raw,
      gzip: zlib.gzipSync(raw, { level: 9 }),
    });
  }
}
load(root);

/** The pages reached by a token in their path: an availability link, and an email's unsubscribe. */
const TOKEN_PAGES = [
  { page: 'availability/[token].html', path: /^\/availability\/[^/]+\/?$/ },
  { page: 'unsubscribe/[token].html', path: /^\/unsubscribe\/[^/]+\/?$/ },
];

/** The exported file a request path names, or `undefined`. */
function resolve(pathname) {
  const tokenPage = TOKEN_PAGES.find((it) => it.path.test(pathname));
  if (tokenPage !== undefined) return tokenPage.page;
  const clean = pathname.replace(/^\/+|\/+$/g, '');
  // An exported file's own name may hold brackets or a group's parentheses; a request may not,
  // so a link page is reached only through the rewrite and a group only through its URL.
  if (/[[\]()]/.test(clean) || clean.split('/').includes('..')) return undefined;
  for (const candidate of clean === ''
    ? ['index.html']
    : [clean, `${clean}.html`, `${clean}/index.html`]) {
    if (files.has(candidate)) return candidate;
  }
  return undefined;
}

const server = http.createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }

  const found = resolve(pathname);
  const key = found ?? '+not-found.html';
  const file = files.get(key);
  if (!file) {
    response.writeHead(404).end();
    return;
  }

  const headers = {
    'Content-Type': file.type,
    'Cache-Control': key.startsWith('_expo/static/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Accept-Encoding',
  };
  if (TOKEN_PAGES.some((it) => it.page === key)) headers['X-Robots-Tag'] = 'noindex, nofollow';
  const gzip = /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
  if (gzip) headers['Content-Encoding'] = 'gzip';
  const body = gzip ? file.gzip : file.raw;
  headers['Content-Length'] = body.length;

  response.writeHead(found ? 200 : 404, headers);
  response.end(request.method === 'HEAD' ? undefined : body);
});

server.listen(port, '0.0.0.0', () => {
  console.log(`serving ${files.size} files from ${root} on ${port}`);
});

/**
 * The web export's server on Railway (#468, ADR-021): every link's path serves the one exported
 * link page, the rest of the export is served as written, and nothing outside it is reachable.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PORT = 48468;
const base = `http://127.0.0.1:${PORT}`;
let root: string;
let child: ChildProcess;

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kairos-web-'));
  const write = (file: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), body);
  };
  write('index.html', 'board');
  write('settings.html', 'settings');
  write('settings/system.html', 'system');
  write('availability/[token].html', 'link page');
  write('unsubscribe/[token].html', 'unsubscribe page');
  write('(app)/settings.html', 'group copy');
  write('+not-found.html', 'not found');
  write('_expo/static/js/web/entry-abc.js', 'bundle');
  fs.writeFileSync(path.join(os.tmpdir(), 'kairos-secret.txt'), 'secret');

  child = spawn(process.execPath, [path.resolve('scripts/serve-web.mjs'), root], {
    env: { ...process.env, PORT: String(PORT) },
  });
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => {
      if (String(chunk).includes('serving')) resolve();
    });
    child.on('exit', (code) => reject(new Error(`server exited ${code}`)));
  });
});

afterAll(() => {
  child.kill();
  fs.rmSync(root, { recursive: true, force: true });
});

async function get(pathname: string, headers: Record<string, string> = {}) {
  const response = await fetch(base + pathname, { headers });
  return { status: response.status, body: await response.text(), headers: response.headers };
}

describe('serve-web', () => {
  it("serves the link page for any link's token, kept out of indexes and referrers", async () => {
    for (const token of ['abc123', 'Zx_9-k', 'abc123/']) {
      const page = await get(`/availability/${token}`);
      expect(page).toMatchObject({ status: 200, body: 'link page' });
      expect(page.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(page.headers.get('referrer-policy')).toBe('no-referrer');
    }
  });

  it('serves the unsubscribe page for any email’s token, kept out of indexes (#580)', async () => {
    const page = await get('/unsubscribe/u_9-Zx');
    expect(page).toMatchObject({ status: 200, body: 'unsubscribe page' });
    expect(page.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(await get('/unsubscribe/a/b')).toMatchObject({ status: 404 });
  });

  it('serves the rest of the export at its own routes', async () => {
    expect(await get('/')).toMatchObject({ status: 200, body: 'board' });
    expect(await get('/settings')).toMatchObject({ status: 200, body: 'settings' });
    expect(await get('/settings/system')).toMatchObject({ status: 200, body: 'system' });
  });

  it('answers 404 with the not-found page for anything else', async () => {
    expect(await get('/nowhere')).toMatchObject({ status: 404, body: 'not found' });
    expect(await get('/availability')).toMatchObject({ status: 404 });
    expect(await get('/availability/a/b')).toMatchObject({ status: 404 });
    // A group's exported copy is not an address of its own.
    expect(await get('/(app)/settings')).toMatchObject({ status: 404 });
    expect(await get('/..%2F..%2Fkairos-secret.txt')).toMatchObject({ status: 404 });
    expect(await get('/%2e%2e/kairos-secret.txt')).toMatchObject({ status: 404 });
  });

  it('caches the fingerprinted bundle for a year and revalidates HTML', async () => {
    const bundle = await get('/_expo/static/js/web/entry-abc.js');
    expect(bundle.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(bundle.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect((await get('/settings')).headers.get('cache-control')).toBe('no-cache');
  });

  it('gzips for a client that accepts it', async () => {
    const response = await fetch(`${base}/settings`, { headers: { 'Accept-Encoding': 'gzip' } });
    expect(response.headers.get('content-encoding')).toBe('gzip');
    expect(await response.text()).toBe('settings');
  });
});

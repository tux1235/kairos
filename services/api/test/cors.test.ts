import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

// #405: the web target sends a CORS preflight before any call with a bearer token or a JSON
// body. The phone apps send none, so only the web target needs this.
const app = buildApp({
  solverUrl: 'http://127.0.0.1:1',
  webOrigins: ['https://kairos.example'],
});

afterAll(async () => {
  await app.close();
});

function preflight(origin: string, url = '/v1/schedule-jobs/validate') {
  return app.inject({
    method: 'OPTIONS',
    url,
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type',
    },
  });
}

describe('CORS (#405)', () => {
  it('answers a preflight from an allowed origin', async () => {
    const response = await preflight('https://kairos.example');
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('https://kairos.example');
    expect(response.headers['access-control-allow-headers']).toBe('authorization, content-type');
    expect(response.headers['access-control-allow-methods']).toBe('GET, POST, PUT, PATCH, DELETE');
  });

  it('answers a preflight on a route with a parameter', async () => {
    const response = await preflight('https://kairos.example', '/v1/events/abc');
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('https://kairos.example');
  });

  it('gives another origin no Access-Control-Allow-Origin', async () => {
    const response = await preflight('https://evil.example');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-methods']).toBeUndefined();
  });

  it('marks an allowed origin on the real call too', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { origin: 'https://kairos.example' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('https://kairos.example');
    expect(response.headers.vary).toBe('Origin');
  });

  it('adds nothing to a call from another origin', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { origin: 'https://evil.example' },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('reads the list from KAIROS_WEB_ORIGINS, never allowing everyone', async () => {
    const saved = process.env.KAIROS_WEB_ORIGINS;
    process.env.KAIROS_WEB_ORIGINS = 'https://a.example, https://b.example';
    const envApp = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    try {
      for (const origin of ['https://a.example', 'https://b.example']) {
        const response = await envApp.inject({
          method: 'OPTIONS',
          url: '/v1/me',
          headers: { origin, 'access-control-request-method': 'GET' },
        });
        expect(response.headers['access-control-allow-origin']).toBe(origin);
      }
    } finally {
      await envApp.close();
      if (saved === undefined) delete process.env.KAIROS_WEB_ORIGINS;
      else process.env.KAIROS_WEB_ORIGINS = saved;
    }
  });

  it("allows the dev server's origin outside production only", async () => {
    const saved = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'development';
      const devApp = buildApp({ solverUrl: 'http://127.0.0.1:1' });
      const dev = await devApp.inject({
        method: 'OPTIONS',
        url: '/v1/me',
        headers: { origin: 'http://localhost:8082', 'access-control-request-method': 'GET' },
      });
      await devApp.close();
      expect(dev.headers['access-control-allow-origin']).toBe('http://localhost:8082');

      process.env.NODE_ENV = 'production';
      const prodApp = buildApp({ solverUrl: 'http://127.0.0.1:1' });
      const prod = await prodApp.inject({
        method: 'OPTIONS',
        url: '/v1/me',
        headers: { origin: 'http://localhost:8082', 'access-control-request-method': 'GET' },
      });
      await prodApp.close();
      expect(prod.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      process.env.NODE_ENV = saved;
    }
  });
});

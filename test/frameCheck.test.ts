import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkFrameEmbedding } from '../src/server/frameCheck.js';

const APP_ORIGIN = 'https://tabquay.example:12321';

describe('frame embedding check', () => {
  let server: http.Server;
  let base: string;

  beforeAll(async () => {
    server = http.createServer((request, response) => {
      const html = '<!doctype html><html><head></head><body>test</body></html>';
      switch (request.url) {
        case '/allow':
          response.writeHead(200, { 'Content-Type': 'text/html' });
          response.end(html);
          return;
        case '/deny':
          response.writeHead(200, { 'Content-Type': 'text/html', 'X-Frame-Options': 'DENY' });
          response.end(html);
          return;
        case '/same':
          response.writeHead(200, { 'Content-Type': 'text/html', 'X-Frame-Options': 'SAMEORIGIN' });
          response.end(html);
          return;
        case '/meta':
          response.writeHead(200, { 'Content-Type': 'text/html' });
          response.end(
            '<!doctype html><html><head><meta http-equiv="refresh" content="0; URL=/deny"></head></html>',
          );
          return;
        case '/csp-none':
          response.writeHead(200, {
            'Content-Type': 'text/html',
            'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
          });
          response.end(html);
          return;
        case '/csp-self':
          response.writeHead(200, {
            'Content-Type': 'text/html',
            'Content-Security-Policy': "frame-ancestors 'self'",
          });
          response.end(html);
          return;
        case '/csp-allow':
          response.writeHead(200, {
            'Content-Type': 'text/html',
            'Content-Security-Policy': `default-src 'self'; frame-ancestors 'self' ${APP_ORIGIN}`,
          });
          response.end(html);
          return;
        case '/csp-other':
          response.writeHead(200, {
            'Content-Type': 'text/html',
            'Content-Security-Policy': 'frame-ancestors https://other.example',
          });
          response.end(html);
          return;
        default:
          response.writeHead(404);
          response.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('test server did not bind');
    }
    base = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('allows pages without frame restrictions', async () => {
    await expect(checkFrameEmbedding(`${base}/allow`, APP_ORIGIN)).resolves.toEqual({
      blocked: false,
      reason: '',
    });
  });

  it('detects X-Frame-Options restrictions', async () => {
    await expect(checkFrameEmbedding(`${base}/deny`, APP_ORIGIN)).resolves.toEqual({
      blocked: true,
      reason: 'X-Frame-Options: DENY',
    });
    await expect(checkFrameEmbedding(`${base}/same`, APP_ORIGIN)).resolves.toEqual({
      blocked: true,
      reason: 'X-Frame-Options: SAMEORIGIN',
    });
    await expect(checkFrameEmbedding(`${base}/same`, base)).resolves.toEqual({
      blocked: false,
      reason: '',
    });
  });

  it('follows meta refresh before checking headers', async () => {
    await expect(checkFrameEmbedding(`${base}/meta`, APP_ORIGIN)).resolves.toEqual({
      blocked: true,
      reason: 'X-Frame-Options: DENY',
    });
  });

  it('evaluates CSP frame-ancestors', async () => {
    expect((await checkFrameEmbedding(`${base}/csp-none`, APP_ORIGIN)).blocked).toBe(true);
    expect((await checkFrameEmbedding(`${base}/csp-self`, APP_ORIGIN)).blocked).toBe(true);
    expect((await checkFrameEmbedding(`${base}/csp-self`, base)).blocked).toBe(false);
    expect((await checkFrameEmbedding(`${base}/csp-allow`, APP_ORIGIN)).blocked).toBe(false);
    expect((await checkFrameEmbedding(`${base}/csp-other`, APP_ORIGIN)).blocked).toBe(true);
  });
});

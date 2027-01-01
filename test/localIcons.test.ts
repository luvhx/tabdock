import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalIconStore } from '../src/server/localIcons.js';

const safeSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#123456"/></svg>';

describe('LocalIconStore', () => {
  let directory: string;
  let store: LocalIconStore;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tabquay-icons-test-'));
    store = new LocalIconStore(path.join(directory, 'icons'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('persists uploaded icons, reads them and lists them in search', () => {
    const saved = store.save(Buffer.from(safeSvg), 'My Service Logo.svg');
    expect(saved.name).toBe('my-service-logo');
    expect(saved.iconUrl).toMatch(/^\/api\/public\/icons\/local\/my-service-logo--[a-f0-9]{8}\.svg$/);

    const fileName = decodeURIComponent(saved.iconUrl.split('/').pop()!);
    expect(store.read(fileName)?.contentType).toBe('image/svg+xml');
    expect(store.read(fileName)?.body.toString('utf8')).toContain('<svg');

    expect(store.search('service').icons.map((icon) => icon.name)).toEqual(['my-service-logo']);
    expect(store.search('').icons[0]).toMatchObject({
      collection: '本地图标',
      source: 'local',
      previewUrl: saved.iconUrl,
    });

    const reloaded = new LocalIconStore(path.join(directory, 'icons'));
    expect(reloaded.search('my-service').total).toBe(1);
    expect(reloaded.read('../config.json')).toBeNull();
  });

  it('rejects unsafe SVG uploads and unsupported content', () => {
    expect(() =>
      store.save(
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
        'bad.svg',
      ),
    ).toThrow('SVG 文件包含不支持的内容');
    expect(() => store.save(Buffer.from('not an image'), 'note.txt')).toThrow('仅支持');
  });

  it('extracts an icon from a tag page with a relative icon link', async () => {
    const server = http.createServer((request, response) => {
      if (request.url === '/page') {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end(
          '<!doctype html><html><head><link rel="icon" href="/icon.svg"></head><body>ok</body></html>',
        );
        return;
      }
      if (request.url === '/icon.svg') {
        response.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        response.end(safeSvg);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('test server did not bind');
      }
      const saved = await store.fetchFromUrl(`http://127.0.0.1:${address.port}/page`);
      expect(saved.iconUrl).toContain('/api/public/icons/local/127-0-0-1--');
      expect(store.search('127').total).toBe(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { buildOnePanelSignature, OnePanelClient, OnePanelError } from '../src/server/onepanel.js';

interface TestServer {
  server: http.Server;
  baseUrl: string;
  requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders }>;
}

const servers: TestServer[] = [];

async function startServer(handler: (request: http.IncomingMessage, response: http.ServerResponse) => void): Promise<TestServer> {
  const requests: TestServer['requests'] = [];
  const server = http.createServer((request, response) => {
    requests.push({ method: request.method ?? '', url: request.url ?? '', headers: request.headers });
    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('test server did not bind to a TCP port');
  }
  const result = { server, baseUrl: `http://127.0.0.1:${address.port}`, requests };
  servers.push(result);
  return result;
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (entry) =>
        new Promise<void>((resolve) => {
          entry.server.close(() => resolve());
        }),
    ),
  );
});

describe('OnePanelClient', () => {
  it('signs requests and unwraps successful responses', async () => {
    const { baseUrl, requests } = await startServer((request, response) => {
      response.setHeader('Content-Type', 'application/json');
      if (request.url === '/api/v2/containers/list') {
        response.end(JSON.stringify({ code: 200, data: [{ name: 'nas', state: 'running' }] }));
        return;
      }
      if (request.url === '/api/v2/dashboard/current/all/all') {
        response.end(JSON.stringify({ code: 200, data: { cpuUsedPercent: 12.5, memoryUsed: 42 } }));
        return;
      }
      response.statusCode = 404;
      response.end(JSON.stringify({ code: 404, message: 'not found' }));
    });

    const client = new OnePanelClient({ baseUrl, apiKey: 'api-key', timeoutMs: 3000 });
    const containers = await client.getContainers();
    const current = await client.getCurrent();

    expect(containers).toEqual([{ name: 'nas', state: 'running' }]);
    expect(current).toEqual({ cpuUsedPercent: 12.5, memoryUsed: 42 });
    expect(requests.map((request) => request.method)).toEqual(['POST', 'GET']);

    for (const request of requests) {
      const timestamp = String(request.headers['1panel-timestamp']);
      expect(timestamp).toMatch(/^\d+$/);
      expect(request.headers['1panel-token']).toBe(buildOnePanelSignature('api-key', timestamp));
    }
  });

  it('surfaces a non-200 API envelope as an error', async () => {
    const { baseUrl } = await startServer((_request, response) => {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ code: 401, message: 'source IP not allowed' }));
    });
    const client = new OnePanelClient({ baseUrl, apiKey: 'api-key', timeoutMs: 3000 });
    await expect(client.getCurrent()).rejects.toBeInstanceOf(OnePanelError);
    await expect(client.getCurrent()).rejects.toThrow('source IP not allowed');
  });

  it('reports a clear error when it is not configured', async () => {
    const client = new OnePanelClient({ baseUrl: '', apiKey: '', timeoutMs: 3000 });
    await expect(client.getCurrent()).rejects.toThrow('未配置 1Panel 数据源');
  });
});

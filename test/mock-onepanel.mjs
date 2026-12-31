import http from 'node:http';

const port = Number(process.env.MOCK_PORT ?? 19080);
const GiB = 1024 ** 3;
const startedAt = Date.now() - 90_000_000;

const server = http.createServer((request, response) => {
  const url = request.url ?? '';
  const json = (payload, status = 200) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(payload));
  };

  if (!request.headers['1panel-token'] || !request.headers['1panel-timestamp']) {
    json({ code: 401, message: 'missing API key headers' });
    return;
  }

  if (url === '/api/v2/containers/list') {
    json({
      code: 200,
      data: [
        { name: 'mock-app', state: 'running' },
        { name: 'mock-db', state: 'running' },
        { name: 'mock-paused', state: 'paused' },
        { name: 'mock-stopped', state: 'exited' },
      ],
    });
    return;
  }

  if (url === '/api/v2/dashboard/current/all/all') {
    const tick = Math.floor(Date.now() / 1000);
    json({
      code: 200,
      data: {
        uptime: Math.floor((Date.now() - startedAt) / 1000),
        timeSinceUptime: new Date(startedAt).toISOString(),
        procs: 128,
        load1: 0.42,
        load5: 0.36,
        load15: 0.31,
        cpuUsedPercent: 24.6,
        cpuTotal: 4,
        memoryTotal: 8 * GiB,
        memoryUsed: 3.1 * GiB,
        memoryAvailable: 4.9 * GiB,
        memoryUsedPercent: 38.75,
        swapMemoryTotal: 2 * GiB,
        swapMemoryUsed: 0.4 * GiB,
        swapMemoryAvailable: 1.6 * GiB,
        swapMemoryUsedPercent: 20,
        diskData: [
          {
            path: '/',
            type: 'ext4',
            device: '/dev/sda1',
            total: 120 * GiB,
            used: 42 * GiB,
            free: 78 * GiB,
            usedPercent: 35,
          },
          {
            path: '/srv/data',
            type: 'ext4',
            device: '/dev/sdb1',
            total: 500 * GiB,
            used: 210 * GiB,
            free: 290 * GiB,
            usedPercent: 42,
          },
        ],
        netBytesSent: 1000 + tick * 3000,
        netBytesRecv: 2000 + tick * 9000,
        ioReadBytes: 3000 + tick * 12000,
        ioWriteBytes: 4000 + tick * 4000,
      },
    });
    return;
  }

  if (url === '/api/v2/dashboard/base/all/all') {
    json({
      code: 200,
      data: {
        hostname: 'homelab-host',
        os: 'linux',
        platform: 'debian',
        platformVersion: '12 (bookworm)',
        prettyDistro: 'Debian GNU/Linux 12',
        kernelVersion: '6.1.0-mock',
        ipV4Addr: '192.168.1.10',
        cpuModelName: 'Mock CPU 4-Core',
        cpuCores: 2,
        cpuLogicalCores: 4,
      },
    });
    return;
  }

  json({ code: 404, message: 'not found' }, 404);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[mock-onepanel] listening on http://127.0.0.1:${port}`);
});

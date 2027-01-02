import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { AuthStore } from './auth.js';
import { StatusHistory } from './history.js';
import { AlertLog } from './alertLog.js';
import { TagHistory } from './tagHistory.js';
import { SessionStore } from './sessions.js';
import { loadEnv } from './env.js';
import { OnePanelClient } from './onepanel.js';
import { StatusService } from './status.js';
import { ConfigStore } from './store.js';

function main(): void {
  const env = loadEnv();
  const store = new ConfigStore(env.configFile);
  const auth = new AuthStore(path.join(env.dataDir, 'auth.json'), env.password);
  const history = new StatusHistory(path.join(env.dataDir, 'status-history.json'));
  const alertLog = new AlertLog(path.join(env.dataDir, 'alert-log.json'));
  const tagHistory = new TagHistory(path.join(env.dataDir, 'tag-history.json'));
  const sessions = new SessionStore(path.join(env.dataDir, 'sessions.json'));
  const client = new OnePanelClient(env.onepanel);
  const status = new StatusService({
    client,
    store,
    history,
    alertLog,
    tagHistory,
    intervals: {
      system: env.systemPollMs,
      containers: env.containerPollMs,
      http: env.httpPollMs,
    },
  });
  const app = createApp({ env, store, status, auth, history, alertLog, tagHistory, sessions });
  const indexFile = path.join(env.webDistDir, 'index.html');

  if (!fs.existsSync(indexFile)) {
    console.warn('[startup] 未找到前端构建文件，请先执行 npm run build');
  }
  if (env.sessionSecretGenerated) {
    console.warn('[startup] 未设置 SESSION_SECRET，已生成临时密钥；重启后现有登录会话会失效');
  }
  if (!client.configured) {
    console.warn('[startup] 未配置 1Panel 数据源，系统状态与容器状态暂不可用');
  }
  if (env.password.length < 12) {
    console.warn('[startup] PANEL_PASSWORD 较短，建议使用至少 12 位密码');
  }

  const server = app.listen(env.port, env.host, () => {
    const host = env.host === '0.0.0.0' || env.host === '::' ? 'localhost' : env.host;
    console.log(`[startup] TabQuay 已启动：http://${host}:${env.port}`);
    console.log(`[startup] 配置数据文件：${env.configFile}`);
    status.start();
  });

  server.on('error', (error) => {
    console.error('[server] 监听端口失败：', error);
    status.stop();
    process.exitCode = 1;
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`[shutdown] 收到 ${signal}，正在关闭`);
    status.stop();
    server.close(() => {
      process.exit(0);
    });
    const forceExit = setTimeout(() => {
      server.closeAllConnections?.();
      process.exit(1);
    }, 5000);
    forceExit.unref();
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

try {
  main();
} catch (error) {
  console.error('[startup] 启动失败：', error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

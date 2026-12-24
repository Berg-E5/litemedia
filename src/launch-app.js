import { spawn } from 'node:child_process';
import { startServer } from './server.js';
import { resolveBrowserExecutable } from './utils/paths.js';
import { store } from './services/store.js';

const PORT = Number(process.env.OPENPOST_PORT) || 3890;
const URL = `http://127.0.0.1:${PORT}`;

async function main() {
  await startServer(PORT);

  const settings = store.getSettings();
  const browserExe = resolveBrowserExecutable(settings.browserPath);

  if (browserExe) {
    console.log(`正在以独立桌面窗口模式打开 OpenPost (${browserExe})...`);
    const child = spawn(browserExe, [`--app=${URL}`, '--window-size=1360,860'], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  } else {
    console.log(`请在浏览器手动访问：${URL}`);
  }
}

main().catch((err) => {
  console.error('启动 OpenPost 失败:', err);
  process.exit(1);
});

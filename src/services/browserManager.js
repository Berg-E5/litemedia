import fs from 'node:fs';
import { spawn, execFile } from 'node:child_process';
import { chromium } from 'playwright-core';
import { getAccountProfileDir, resolveBrowserExecutable } from '../utils/paths.js';
import { store } from './store.js';

const STEALTH_INIT_SCRIPT = () => {
  Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  if (!window.chrome) {
    window.chrome = { runtime: {} };
  }
  const origQuery = window.navigator.permissions?.query;
  if (origQuery) {
    window.navigator.permissions.query = (parameters) =>
      parameters.name === 'notifications'
        ? Promise.resolve({ state: Notification.permission })
        : origQuery(parameters);
  }
};

function gracefulClosePid(pid) {
  return new Promise((resolve) => {
    if (!pid) return resolve();
    if (process.platform === 'win32') {
      // 不带 /F 发送正常 WM_CLOSE，确保 Chrome 完整将 Cookie 刷盘写入磁盘
      execFile('taskkill', ['/PID', String(pid)], () => resolve());
    } else {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // ignore
      }
      resolve();
    }
  });
}

function forceKillPid(pid) {
  return new Promise((resolve) => {
    if (!pid) return resolve();
    if (process.platform === 'win32') {
      execFile('taskkill', ['/F', '/T', '/PID', String(pid)], () => resolve());
    } else {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // ignore
      }
      resolve();
    }
  });
}

class BrowserManager {
  constructor() {
    // accountId -> { context, mode, openedAt }
    this.activeContexts = new Map();
    // accountId -> { child, mode, openedAt, exited }
    this.pureProcesses = new Map();
  }

  getExecutablePath() {
    const settings = store.getSettings();
    const exe = resolveBrowserExecutable(settings.browserPath);
    if (!exe) {
      throw new Error('未检测到本机 Chrome 或 Edge 浏览器，请在“系统设置”中手动指定浏览器可执行文件路径。');
    }
    return exe;
  }

  isAccountBusy(accountId) {
    return this.activeContexts.has(accountId) || this.pureProcesses.has(accountId);
  }

  async closePureChrome(accountId) {
    const proc = this.pureProcesses.get(accountId);
    if (!proc) return;
    this.pureProcesses.delete(accountId);
    if (proc.exited) return;

    await gracefulClosePid(proc.child.pid);
    // 给 Chrome 最多 2.5 秒优雅关闭并刷盘保存 Cookie
    const start = Date.now();
    while (!proc.exited && Date.now() - start < 2500) {
      await new Promise((r) => setTimeout(r, 150));
    }
    if (!proc.exited) {
      await forceKillPid(proc.child.pid);
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  async closeAccountContext(accountId) {
    await this.closePureChrome(accountId);
    const entry = this.activeContexts.get(accountId);
    if (!entry) return;
    this.activeContexts.delete(accountId);
    try {
      await entry.context.close();
    } catch {
      // ignore already closed
    }
  }

  /**
   * 启动 100% 原版纯净 Chrome（无 CDP、无 Playwright 注入、零自动化特征）
   * 专用于扫码登录和独立后台工作台，彻底避免抖音/快手/视频号“二维码失效”风控！
   */
  async launchPureChrome(accountId, url, { mode = 'login', onExit = null } = {}) {
    await this.closeAccountContext(accountId);
    await new Promise((r) => setTimeout(r, 350));

    const executablePath = this.getExecutablePath();
    const userDataDir = getAccountProfileDir(accountId);

    const args = [
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--start-maximized',
      url
    ];

    const child = spawn(executablePath, args, {
      stdio: 'ignore',
      detached: false
    });

    const record = { child, mode, openedAt: Date.now(), exited: false };
    this.pureProcesses.set(accountId, record);

    child.on('exit', () => {
      record.exited = true;
      const current = this.pureProcesses.get(accountId);
      if (current && current.child === child) {
        this.pureProcesses.delete(accountId);
      }
      if (typeof onExit === 'function') {
        onExit();
      }
    });

    return record;
  }

  /**
   * 启动 Playwright 持久化上下文（用于自动上传视频、填写表单、检测登录态）
   */
  async launchContext(accountId, { headless = false, mode = 'task', viewport = null } = {}) {
    await this.closeAccountContext(accountId);
    await new Promise((r) => setTimeout(r, 400));

    const executablePath = this.getExecutablePath();
    const userDataDir = getAccountProfileDir(accountId);

    const context = await chromium.launchPersistentContext(userDataDir, {
      executablePath,
      headless,
      viewport,
      ignoreDefaultArgs: [
        '--enable-automation',
        '--disable-extensions',
        '--disable-component-extensions-with-background-pages'
      ],
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-infobars',
        '--start-maximized'
      ]
    });

    await context.addInitScript(STEALTH_INIT_SCRIPT);

    const entry = { context, mode, openedAt: Date.now() };
    this.activeContexts.set(accountId, entry);

    context.on('close', () => {
      const current = this.activeContexts.get(accountId);
      if (current && current.context === context) {
        this.activeContexts.delete(accountId);
      }
    });

    return context;
  }

  async getOrCreatePage(context) {
    const pages = context.pages();
    if (pages.length > 0) {
      return pages[0];
    }
    return await context.newPage();
  }

  async removeProfileData(accountId) {
    await this.closeAccountContext(accountId);
    const dir = getAccountProfileDir(accountId);
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore locked files
    }
  }
}

export const browserManager = new BrowserManager();

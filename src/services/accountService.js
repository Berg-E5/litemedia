import { v4 as uuidv4 } from 'uuid';
import { getAdapter } from '../adapters/registry.js';
import { browserManager } from './browserManager.js';
import { eventBus } from './eventBus.js';
import { store } from './store.js';

const activeLoginSessions = new Map();

function getElectronBridge() {
  return globalThis.__OPENPOST_ELECTRON__ || null;
}

export const accountService = {
  list() {
    return store.listAccounts().map((acc) => ({
      ...acc,
      busy: browserManager.isAccountBusy(acc.id),
      loggingIn: activeLoginSessions.has(acc.id)
    }));
  },

  create({ platform, remark = '', group = '默认分组', proxy = '' }) {
    const adapter = getAdapter(platform);
    const now = new Date().toISOString();
    const account = {
      id: `acc_${uuidv4().slice(0, 8)}`,
      platform: adapter.id,
      platformName: adapter.shortName,
      nickname: '',
      avatar: '',
      remark: remark.trim() || `${adapter.shortName}账号`,
      group: group.trim() || '默认分组',
      proxy: String(proxy || '').trim(),
      status: 'offline', // 'online' | 'offline' | 'logging_in' | 'checking'
      lastCheckedAt: null,
      createdAt: now,
      updatedAt: now
    };
    store.addAccount(account);
    eventBus.emit('account:updated', account);
    return account;
  },

  update(id, patch) {
    const allowed = {};
    if (patch.remark !== undefined) allowed.remark = String(patch.remark).trim();
    if (patch.group !== undefined) allowed.group = String(patch.group).trim() || '默认分组';
    if (patch.nickname !== undefined) allowed.nickname = String(patch.nickname).trim();
    if (patch.proxy !== undefined) allowed.proxy = String(patch.proxy).trim();
    const updated = store.updateAccount(id, allowed);
    if (updated) {
      eventBus.emit('account:updated', updated);
    }
    return updated;
  },

  async remove(id) {
    activeLoginSessions.delete(id);
    const electron = getElectronBridge();
    if (electron) {
      await electron.clearAccountPartition(id);
    }
    await browserManager.removeProfileData(id);
    const ok = store.deleteAccount(id);
    if (ok) {
      eventBus.emit('account:deleted', { id });
    }
    return ok;
  },

  /**
   * 优先使用易媒助手同款 Electron 内嵌「登录账号」隔离窗口；
   * 若在非 Electron 纯网页模式下运行，则自动降级为原版纯净 Chrome 隔离窗口。
   */
  async startLogin(id) {
    const account = store.getAccount(id);
    if (!account) throw new Error('账号不存在');
    const adapter = getAdapter(account.platform);
    const loginUrl = adapter.urls.login || adapter.urls.home;
    const electron = getElectronBridge();

    const session = { cancelled: false, finalizing: false };
    activeLoginSessions.set(id, session);

    store.updateAccount(id, { status: 'logging_in' });
    eventBus.emit('account:updated', { ...store.getAccount(id), loggingIn: true });

    if (electron) {
      eventBus.emit('system:notice', {
        level: 'info',
        message: `已打开「${account.remark}」(${adapter.shortName}) 内嵌登录窗口，扫码进入后台后将自动保存！`
      });

      await electron.openAccountWindow({
        account,
        adapterMeta: adapter.getMetadata(),
        url: loginUrl,
        mode: 'login',
        onLoginSuccess: async (info) => {
          activeLoginSessions.delete(id);
          const updated = store.updateAccount(id, {
            status: 'online',
            nickname: info.nickname || account.nickname || account.remark,
            avatar: info.avatar || account.avatar || '',
            lastCheckedAt: new Date().toISOString()
          });
          eventBus.emit('account:updated', { ...updated, loggingIn: false });
          eventBus.emit('system:notice', {
            level: 'success',
            message: `「${updated.nickname || updated.remark}」(${adapter.shortName}) 登录成功！`
          });
        },
        onLoginCancel: () => {
          if (activeLoginSessions.get(id) === session) {
            activeLoginSessions.delete(id);
            const curr = store.getAccount(id);
            if (curr && curr.status === 'logging_in') {
              const updated = store.updateAccount(id, { status: 'offline' });
              eventBus.emit('account:updated', { ...updated, loggingIn: false });
            }
          }
        }
      });
      return { started: true, accountId: id, mode: 'electron' };
    }

    // 降级：纯浏览器模式下使用原版纯净 Chrome
    eventBus.emit('system:notice', {
      level: 'info',
      message: `已为「${account.remark}」(${adapter.shortName}) 打开独立 Chrome 窗口，扫码登录进后台后关闭窗口或点“我已登录完成”即可。`
    });

    await browserManager.launchPureChrome(id, loginUrl, {
      mode: 'login',
      onExit: () => {
        if (!session.cancelled && !session.finalizing && activeLoginSessions.get(id) === session) {
          this.confirmLogin(id).catch(() => {});
        }
      }
    });

    return { started: true, accountId: id, mode: 'chrome' };
  },

  async confirmLogin(id) {
    const account = store.getAccount(id);
    if (!account) throw new Error('账号不存在');
    const adapter = getAdapter(account.platform);
    const electron = getElectronBridge();

    if (electron && electron.confirmLoginManual(id)) {
      return { ok: true };
    }

    const session = activeLoginSessions.get(id);
    if (session) {
      if (session.finalizing) return { ok: true };
      session.finalizing = true;
    }

    await browserManager.closePureChrome(id);
    activeLoginSessions.delete(id);

    eventBus.emit('system:notice', {
      level: 'info',
      message: `正在校验「${account.remark}」(${adapter.shortName}) 的登录状态并读取昵称...`
    });

    await new Promise((r) => setTimeout(r, 600));
    const updated = await this.checkStatus(id);
    if (updated.status === 'online') {
      eventBus.emit('system:notice', {
        level: 'success',
        message: `「${updated.nickname || updated.remark}」(${adapter.shortName}) 登录成功并已保存隔离会话！`
      });
    } else {
      eventBus.emit('system:notice', {
        level: 'warn',
        message: `未检测到「${account.remark}」的有效登录态，请确认扫码后已进入创作者后台再试。`
      });
    }
    return updated;
  },

  async cancelLogin(id) {
    const session = activeLoginSessions.get(id);
    if (session) {
      session.cancelled = true;
      activeLoginSessions.delete(id);
    }
    const electron = getElectronBridge();
    if (electron) {
      electron.closeAccountWindow(id);
    }
    await browserManager.closePureChrome(id);
    const updated = store.updateAccount(id, { status: 'offline' });
    if (updated) {
      eventBus.emit('account:updated', { ...updated, loggingIn: false });
    }
    return { ok: true };
  },

  /**
   * 检测单个账号的登录态是否有效
   */
  async checkStatus(id) {
    const account = store.getAccount(id);
    if (!account) throw new Error('账号不存在');
    const adapter = getAdapter(account.platform);
    const electron = getElectronBridge();

    store.updateAccount(id, { status: 'checking' });
    eventBus.emit('account:updated', store.getAccount(id));

    if (electron) {
      try {
        const res = await electron.checkAccountSession(account, adapter.getMetadata());
        const updated = store.updateAccount(id, {
          status: res.loggedIn ? 'online' : 'offline',
          nickname: res.nickname || account.nickname,
          avatar: res.avatar || account.avatar,
          lastCheckedAt: new Date().toISOString()
        });
        eventBus.emit('account:updated', updated);
        return updated;
      } catch (err) {
        const updated = store.updateAccount(id, {
          status: 'offline',
          lastCheckedAt: new Date().toISOString()
        });
        eventBus.emit('account:updated', updated);
        throw err;
      }
    }

    const settings = store.getSettings();
    let context;
    try {
      context = await browserManager.launchContext(id, {
        headless: Boolean(settings.headlessCheck),
        mode: 'check'
      });
      const page = await browserManager.getOrCreatePage(context);
      const res = await adapter.checkLogin(page);
      const updated = store.updateAccount(id, {
        status: res.loggedIn ? 'online' : 'offline',
        nickname: res.nickname || account.nickname,
        avatar: res.avatar || account.avatar,
        lastCheckedAt: new Date().toISOString()
      });
      eventBus.emit('account:updated', updated);
      return updated;
    } catch (err) {
      const updated = store.updateAccount(id, {
        status: 'offline',
        lastCheckedAt: new Date().toISOString()
      });
      eventBus.emit('account:updated', updated);
      throw err;
    } finally {
      if (context) {
        await browserManager.closeAccountContext(id);
      }
    }
  },

  /**
   * 一键打开该账号独立隔离的平台创作者后台（看数据、回评论/私信、管作品）
   */
  async openWorkspace(id, section = 'home') {
    const account = store.getAccount(id);
    if (!account) throw new Error('账号不存在');
    const adapter = getAdapter(account.platform);
    const targetUrl = adapter.urls[section] || adapter.urls.home;
    const electron = getElectronBridge();

    if (electron) {
      const sectionNames = { home: '主页', works: '作品', data: '数据', messages: '互动' };
      await electron.openWorkspaceTab({
        account,
        adapterMeta: adapter.getMetadata(),
        url: targetUrl,
        sectionLabel: sectionNames[section] || ''
      });
      eventBus.emit('system:notice', {
        level: 'info',
        message: `已在多标签聚合工作台打开「${account.nickname || account.remark}」(${adapter.shortName})`
      });
      return { opened: true, url: targetUrl, mode: 'electron-hub' };
    }

    await browserManager.launchPureChrome(id, targetUrl, { mode: 'workspace' });
    eventBus.emit('system:notice', {
      level: 'info',
      message: `已打开「${account.nickname || account.remark}」(${adapter.shortName}) 的创作者后台`
    });
    return { opened: true, url: targetUrl, mode: 'chrome' };
  }
};

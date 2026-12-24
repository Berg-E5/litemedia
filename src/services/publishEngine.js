import fs from 'node:fs';
import { v4 as uuidv4 } from 'uuid';
import { getAdapter } from '../adapters/registry.js';
import { getPlatformRule } from '../config/platformRules.js';
import { browserManager } from './browserManager.js';
import { eventBus } from './eventBus.js';
import { store } from './store.js';

class PublishEngine {
  constructor() {
    this.runningTaskIds = new Set();
  }

  createTask(input) {
    const settings = store.getSettings();
    const accountIds = Array.isArray(input.accountIds) ? [...new Set(input.accountIds)] : [];
    if (accountIds.length === 0) {
      throw new Error('请至少选择一个目标发布账号');
    }

    const contentType = input.contentType === 'image_text' ? 'image_text' : 'video';
    const videoPath = String(input.videoPath || '').trim();
    const images = Array.isArray(input.images) ? input.images.filter((i) => i && i.path && fs.existsSync(i.path)) : [];

    if (contentType === 'video') {
      if (!videoPath || !fs.existsSync(videoPath)) {
        throw new Error(`视频文件不存在或未选择：${videoPath || '（空）'}`);
      }
    } else if (images.length === 0) {
      throw new Error('图文发布请至少上传 1 张图片素材');
    }

    const items = accountIds.map((accId) => {
      const acc = store.getAccount(accId);
      if (!acc) {
        throw new Error(`目标账号不存在：${accId}`);
      }
      return {
        accountId: acc.id,
        platform: acc.platform,
        platformName: acc.platformName,
        accountName: acc.nickname || acc.remark,
        status: 'pending', // 'pending' | 'running' | 'success' | 'awaiting_confirm' | 'failed'
        message: '等待执行',
        url: '',
        logs: [],
        startedAt: null,
        finishedAt: null
      };
    });

    const isScheduled = Boolean(input.scheduledAt && new Date(input.scheduledAt).getTime() > Date.now() + 5000);
    const now = new Date().toISOString();

    const task = {
      id: `task_${uuidv4().slice(0, 8)}`,
      contentType,
      title: String(input.title || '').trim() || '未命名作品',
      description: String(input.description || '').trim(),
      tags: Array.isArray(input.tags)
        ? input.tags.map((t) => String(t).trim().replace(/^#+/, '')).filter(Boolean)
        : [],
      platformOverrides: input.platformOverrides && typeof input.platformOverrides === 'object' ? input.platformOverrides : {},
      videoPath,
      videoName: input.videoName || (videoPath ? videoPath.split(/[\\/]/).pop() : ''),
      images,
      coverPath: input.coverPath || '',
      coverUrl: input.coverUrl || '',
      publishMode: input.publishMode || settings.defaultPublishMode || 'review',
      scheduledAt: isScheduled ? new Date(input.scheduledAt).toISOString() : null,
      status: isScheduled ? 'scheduled' : 'queued',
      items,
      createdAt: now,
      updatedAt: now
    };

    store.addTask(task);
    eventBus.emit('task:updated', task);

    if (!isScheduled) {
      this.executeTask(task.id);
    } else {
      eventBus.emit('system:notice', {
        level: 'info',
        message: `定时任务「${task.title}」已加入队列，将于 ${new Date(task.scheduledAt).toLocaleString('zh-CN')} 自动执行`
      });
    }

    return task;
  }

  retryFailed(taskId) {
    const task = store.getTask(taskId);
    if (!task) throw new Error('任务不存在');
    if (this.runningTaskIds.has(taskId)) {
      throw new Error('该任务正在运行中，请稍候');
    }

    const hasFailed = task.items.some((item) => item.status === 'failed' || item.status === 'pending');
    if (!hasFailed) {
      throw new Error('该任务没有需要重试的失败账号');
    }

    const updated = store.updateTask(taskId, (curr) => ({
      ...curr,
      status: 'queued',
      items: curr.items.map((item) =>
        item.status === 'failed'
          ? { ...item, status: 'pending', message: '等待重试', startedAt: null, finishedAt: null }
          : item
      )
    }));
    eventBus.emit('task:updated', updated);
    this.executeTask(taskId);
    return updated;
  }

  async executeTask(taskId) {
    if (this.runningTaskIds.has(taskId)) return;
    const task = store.getTask(taskId);
    if (!task) return;

    this.runningTaskIds.add(taskId);
    const settings = store.getSettings();
    const concurrency = Math.max(1, Math.min(4, Number(settings.maxConcurrency) || 2));
    const intervalMs = Math.max(0, Number(settings.publishIntervalSec) || 5) * 1000;

    store.updateTask(taskId, { status: 'running' });
    eventBus.emit('task:updated', store.getTask(taskId));

    const pendingItems = task.items.filter((i) => i.status === 'pending');
    let cursor = 0;

    const runWorker = async (workerIndex) => {
      // 错峰启动防同时弹出一堆窗口或触发瞬时风控
      if (workerIndex > 0 && intervalMs > 0) {
        await new Promise((r) => setTimeout(r, Math.min(intervalMs, 4000) * workerIndex));
      }

      while (cursor < pendingItems.length) {
        const item = pendingItems[cursor++];
        await this._executeSingleAccount(taskId, item.accountId);
        if (cursor < pendingItems.length && intervalMs > 0) {
          await new Promise((r) => setTimeout(r, intervalMs));
        }
      }
    };

    try {
      const workers = Array.from({ length: Math.min(concurrency, pendingItems.length) }, (_, idx) =>
        runWorker(idx)
      );
      await Promise.all(workers);

      const finalTask = store.getTask(taskId);
      if (finalTask) {
        const states = finalTask.items.map((i) => i.status);
        const allOk = states.every((s) => s === 'success' || s === 'awaiting_confirm');
        const allFailed = states.every((s) => s === 'failed');
        const nextStatus = allOk ? 'completed' : allFailed ? 'failed' : 'partial';

        const saved = store.updateTask(taskId, { status: nextStatus });
        eventBus.emit('task:updated', saved);
        eventBus.emit('system:notice', {
          level: allOk ? 'success' : allFailed ? 'error' : 'warn',
          message: `分发任务「${saved.title}」执行完毕（${
            allOk ? '全部就绪/成功' : allFailed ? '全部失败，可查看日志排查' : '部分完成，可一键重试失败账号'
          }）`
        });
      }
    } finally {
      this.runningTaskIds.delete(taskId);
    }
  }

  _updateItem(taskId, accountId, patch) {
    const updated = store.updateTask(taskId, (curr) => ({
      ...curr,
      items: curr.items.map((item) => (item.accountId === accountId ? { ...item, ...patch } : item))
    }));
    if (updated) {
      eventBus.emit('task:updated', updated);
    }
  }

  _appendItemLog(taskId, accountId, level, message) {
    const entry = {
      time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      level,
      message
    };
    const updated = store.updateTask(taskId, (curr) => ({
      ...curr,
      items: curr.items.map((item) =>
        item.accountId === accountId
          ? { ...item, logs: [...(item.logs || []).slice(-40), entry] }
          : item
      )
    }));
    eventBus.log(taskId, accountId, level, message);
    return updated;
  }

  async _executeSingleAccount(taskId, accountId) {
    const task = store.getTask(taskId);
    const account = store.getAccount(accountId);
    if (!task || !account) return;

    const adapter = getAdapter(account.platform);
    const settings = store.getSettings();

    this._updateItem(taskId, accountId, {
      status: 'running',
      message: `正在启动 ${adapter.shortName} 独立浏览器环境...`,
      startedAt: new Date().toISOString()
    });

    const ctx = {
      log: (level, message) => {
        this._appendItemLog(taskId, accountId, level, message);
      }
    };

    // 合并按平台差异化微调后的专属文案与发布设置，并按平台官方规则自动适配！
    const rule = getPlatformRule(account.platform);
    const savedPref = (settings.platformPreferences && settings.platformPreferences[account.platform]) || {};
    const override = {
      ...(savedPref.remember ? savedPref : {}),
      ...((task.platformOverrides && task.platformOverrides[account.platform]) || {})
    };

    let finalTitle = String(override.title || task.title || '').trim();
    if (rule.noPunctuationTitle) {
      finalTitle = finalTitle.replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s]/g, '').trim();
    }
    if (rule.hasTitle && rule.titleMax && finalTitle.length > rule.titleMax) {
      finalTitle = finalTitle.slice(0, rule.titleMax);
    }

    let finalDesc = String(
      override.description !== undefined && override.description !== '' ? override.description : task.description || ''
    ).trim();
    if (rule.descMax && finalDesc.length > rule.descMax) {
      finalDesc = finalDesc.slice(0, rule.descMax);
    }

    const rawTags = Array.isArray(override.tags) && override.tags.length > 0 ? override.tags : task.tags || [];
    const finalTags = rule.maxTags ? rawTags.slice(0, rule.maxTags) : rawTags;

    const effectivePayload = {
      contentType: task.contentType || 'video',
      title: finalTitle,
      description: finalDesc,
      tags: finalTags,
      rule,
      platformParams: override,
      location: String(override.location || '').trim(),
      visibility: override.visibility || 'public',
      declaration: String(override.declaration || '').trim(),
      music: override.music || null,
      videoPath: task.videoPath,
      images: task.images || [],
      coverPath: override.coverPath || task.coverPath || '',
      publishMode: task.publishMode
    };

    // 优先使用 Electron 同内核原生发布引擎（与登录窗 100% 同一隔离分区，支持视频和图文，零掉线！）
    const electron = globalThis.__OPENPOST_ELECTRON__;
    const preferElectronNative =
      electron &&
      typeof electron.publishInNativeWindow === 'function' &&
      (settings.publishEngineMode !== 'playwright' || effectivePayload.contentType === 'image_text');

    if (preferElectronNative) {
      try {
        const result = await electron.publishInNativeWindow({
          account,
          adapterMeta: adapter.getMetadata(),
          payload: effectivePayload,
          onLog: (level, msg) => ctx.log(level, msg)
        });
        this._updateItem(taskId, accountId, {
          status: result.status || 'success',
          message: result.message || '执行成功',
          url: result.url || '',
          finishedAt: new Date().toISOString()
        });
        return;
      } catch (err) {
        ctx.log('error', `发布遇到异常：${err.message}`);
        this._updateItem(taskId, accountId, {
          status: 'failed',
          message: err.message || '未知错误',
          finishedAt: new Date().toISOString()
        });
        return;
      }
    }

    let context;
    let shouldKeepOpen = false;
    try {
      ctx.log('info', `启动账号「${account.nickname || account.remark}」(${adapter.shortName}) 隔离会话`);
      context = await browserManager.launchContext(accountId, {
        headless: false,
        mode: 'publish'
      });

      if (electron && typeof electron.exportCookiesForPlaywright === 'function') {
        const syncedCookies = await electron.exportCookiesForPlaywright(accountId);
        if (syncedCookies.length > 0) {
          await context.addCookies(syncedCookies).catch(() => {});
          ctx.log('info', `已同步内嵌窗口隔离会话（${syncedCookies.length} 条 Cookie）`);
        }
      }

      const page = await browserManager.getOrCreatePage(context);

      const result = await adapter.publishVideo(page, effectivePayload, ctx);

      shouldKeepOpen = Boolean(result.keepOpen);
      this._updateItem(taskId, accountId, {
        status: result.status || 'success',
        message: result.message || '执行成功',
        url: result.url || '',
        finishedAt: new Date().toISOString()
      });

      if (!shouldKeepOpen) {
        await new Promise((r) => setTimeout(r, 2500));
        await browserManager.closeAccountContext(accountId);
      }
    } catch (err) {
      ctx.log('error', `发布遇到异常：${err.message}`);
      shouldKeepOpen = Boolean(settings.keepBrowserOpenOnError);
      this._updateItem(taskId, accountId, {
        status: 'failed',
        message: err.message || '未知错误',
        finishedAt: new Date().toISOString()
      });
      if (context && !shouldKeepOpen) {
        await browserManager.closeAccountContext(accountId);
      }
    }
  }
}

export const publishEngine = new PublishEngine();

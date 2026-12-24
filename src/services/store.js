import fs from 'node:fs';
import { DB_FILE, ensureDirectories, detectLocalBrowsers } from '../utils/paths.js';

const DEFAULT_SETTINGS = {
  browserPath: '',
  defaultPublishMode: 'review', // 'review' (半自动停在发布前核对) | 'auto' (全自动点击发布)
  publishEngineMode: 'electron', // 'electron' (推荐：与登录窗100%同一内核隔离分区) | 'playwright'
  maxConcurrency: 2,
  publishIntervalSec: 8,
  headlessCheck: false,
  keepBrowserOpenOnError: true,
  schedulerEnabled: true,
  minimizeToTray: true,
  autoCheckUpdate: true,
  aiConfig: {
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat'
  },
  platformPreferences: {}, // 记住各平台的常用设置（位置/可见性/创作声明/分类等）
  tagPresets: [
    '日常vlog',
    '干货分享',
    '好物推荐',
    '生活记录',
    '教程',
    '涨知识'
  ]
};

function createInitialDb() {
  const detected = detectLocalBrowsers();
  return {
    version: 1,
    accounts: [],
    drafts: [],
    tasks: [],
    settings: {
      ...DEFAULT_SETTINGS,
      browserPath: detected[0]?.executablePath || ''
    }
  };
}

class LocalStore {
  constructor() {
    ensureDirectories();
    this.data = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        return {
          ...createInitialDb(),
          ...parsed,
          settings: {
            ...DEFAULT_SETTINGS,
            ...(parsed.settings || {}),
            aiConfig: {
              ...DEFAULT_SETTINGS.aiConfig,
              ...(parsed.settings?.aiConfig || {})
            },
            platformPreferences: {
              ...(parsed.settings?.platformPreferences || {})
            }
          },
          accounts: Array.isArray(parsed.accounts)
            ? parsed.accounts.map((a) =>
                a.status === 'logging_in' || a.status === 'checking' ? { ...a, status: 'offline' } : a
              )
            : [],
          drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
          tasks: Array.isArray(parsed.tasks)
            ? parsed.tasks.map((t) => {
                if (t.status === 'running' || t.status === 'queued') {
                  return {
                    ...t,
                    status: 'partial',
                    items: (t.items || []).map((it) =>
                      it.status === 'running' || it.status === 'pending'
                        ? { ...it, status: 'failed', message: '软件重启导致任务中断，可点击“仅重试失败账号”继续' }
                        : it
                    )
                  };
                }
                return t;
              })
            : []
        };
      }
    } catch (err) {
      console.error('[Store] Failed to load db.json, creating fresh store:', err.message);
    }
    const fresh = createInitialDb();
    this._persist(fresh);
    return fresh;
  }

  _persist(data = this.data) {
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  save() {
    this._persist();
  }

  // ---- Settings ----
  getSettings() {
    return this.data.settings;
  }

  updateSettings(patch) {
    this.data.settings = {
      ...this.data.settings,
      ...patch,
      aiConfig: {
        ...DEFAULT_SETTINGS.aiConfig,
        ...(this.data.settings?.aiConfig || {}),
        ...(patch.aiConfig || {})
      },
      platformPreferences: {
        ...(this.data.settings?.platformPreferences || {}),
        ...(patch.platformPreferences || {})
      }
    };
    this.save();
    return this.data.settings;
  }

  exportBackup() {
    return {
      exportedAt: new Date().toISOString(),
      app: 'LiteMedia',
      version: 2,
      accounts: this.data.accounts,
      drafts: this.data.drafts,
      settings: this.data.settings
    };
  }

  importBackup(payload) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('无效的备份文件格式');
    }
    if (Array.isArray(payload.accounts)) {
      const existingIds = new Set(this.data.accounts.map((a) => a.id));
      for (const acc of payload.accounts) {
        if (acc && acc.id && acc.platform && !existingIds.has(acc.id)) {
          this.data.accounts.push({ ...acc, status: 'offline' });
          existingIds.add(acc.id);
        }
      }
    }
    if (Array.isArray(payload.drafts)) {
      const existingDraftIds = new Set(this.data.drafts.map((d) => d.id));
      for (const d of payload.drafts) {
        if (d && d.id && !existingDraftIds.has(d.id)) {
          this.data.drafts.push(d);
          existingDraftIds.add(d.id);
        }
      }
    }
    if (payload.settings && typeof payload.settings === 'object') {
      this.updateSettings(payload.settings);
    } else {
      this.save();
    }
    return {
      accountsCount: this.data.accounts.length,
      draftsCount: this.data.drafts.length
    };
  }

  // ---- Accounts ----
  listAccounts() {
    return this.data.accounts;
  }

  getAccount(id) {
    return this.data.accounts.find((a) => a.id === id) || null;
  }

  addAccount(account) {
    this.data.accounts.unshift(account);
    this.save();
    return account;
  }

  updateAccount(id, patch) {
    const idx = this.data.accounts.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    this.data.accounts[idx] = {
      ...this.data.accounts[idx],
      ...patch,
      updatedAt: new Date().toISOString()
    };
    this.save();
    return this.data.accounts[idx];
  }

  deleteAccount(id) {
    const before = this.data.accounts.length;
    this.data.accounts = this.data.accounts.filter((a) => a.id !== id);
    if (this.data.accounts.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  // ---- Drafts ----
  listDrafts() {
    return this.data.drafts;
  }

  getDraft(id) {
    return this.data.drafts.find((d) => d.id === id) || null;
  }

  upsertDraft(draft) {
    const idx = this.data.drafts.findIndex((d) => d.id === draft.id);
    if (idx === -1) {
      this.data.drafts.unshift(draft);
    } else {
      this.data.drafts[idx] = { ...this.data.drafts[idx], ...draft };
    }
    this.save();
    return draft;
  }

  deleteDraft(id) {
    const before = this.data.drafts.length;
    this.data.drafts = this.data.drafts.filter((d) => d.id !== id);
    if (this.data.drafts.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  // ---- Tasks ----
  listTasks() {
    return this.data.tasks;
  }

  getTask(id) {
    return this.data.tasks.find((t) => t.id === id) || null;
  }

  addTask(task) {
    this.data.tasks.unshift(task);
    // 保留最近 200 条任务记录避免文件无限膨胀
    if (this.data.tasks.length > 200) {
      this.data.tasks = this.data.tasks.slice(0, 200);
    }
    this.save();
    return task;
  }

  updateTask(id, updater) {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const current = this.data.tasks[idx];
    const next = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
    this.data.tasks[idx] = {
      ...next,
      updatedAt: new Date().toISOString()
    };
    this.save();
    return this.data.tasks[idx];
  }

  deleteTask(id) {
    const before = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter((t) => t.id !== id);
    if (this.data.tasks.length !== before) {
      this.save();
      return true;
    }
    return false;
  }
}

export const store = new LocalStore();

const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';

// 全局防崩溃保护，避免网络波动或子页面异常导致整个桌面客户端闪退
process.on('uncaughtException', (err) => {
  console.error('[Desktop] Uncaught exception:', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Desktop] Unhandled rejection:', reason?.message || reason);
});

const {
  app,
  BrowserWindow,
  WebContentsView,
  session,
  ipcMain,
  clipboard,
  Menu,
  Tray,
  nativeImage,
  shell,
  net
} = require('electron');

const { runNativePublish } = require('./nativePublisher.cjs');
const { syncOfficialMusic, destroyLiveSession, closeAllMusicSessions } = require('./officialMusicBridge.cjs');

const ROOT_DIR = path.resolve(__dirname, '..');
// 打包安装态将用户数据放到标准可写目录 AppData\Roaming\LiteMedia，避免 Program Files 只读报错；
// 源码运行态仍保存在项目根目录 data/，保留本地数据兼容。
const BASE_DATA_DIR = app.isPackaged
  ? path.join(app.getPath('appData'), 'LiteMedia')
  : path.join(ROOT_DIR, 'data');
process.env.LITEMEDIA_DATA_DIR = BASE_DATA_DIR;

const ELECTRON_DATA_DIR = path.join(BASE_DATA_DIR, 'electron-data');
const APP_ICON_PATH = path.join(__dirname, 'icon.png');
const TRAY_ICON_PATH = path.join(__dirname, 'tray-icon.png');

fs.mkdirSync(ELECTRON_DATA_DIR, { recursive: true });
app.setPath('userData', ELECTRON_DATA_DIR);

function getCleanChromeUA() {
  const chromeVer = process.versions.chrome || '132.0.0.0';
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
}

const CLEAN_UA = getCleanChromeUA();
const BAR_HEIGHT = 74;
const HUB_HEADER_HEIGHT = 82;

let mainWindow = null;
let tray = null;
let isQuitting = false;
let storeRef = null;
let eventBusRef = null;

// accountId -> { win, barView, contentView, state, mode, timer }
const accountWindows = new Map();
// partition -> { username, password }
const proxyCredentials = new Map();

// 多标签聚合工作台状态
const hub = {
  win: null,
  headerView: null,
  tabs: [], // [{ tabId, accountId, label, color, homeUrl, url, proxy, view, zoomFactor }]
  activeTabId: null
};

function isAllowedWebUrl(url = '') {
  return /^(https?|about|blob|data|javascript):/i.test(url);
}

/**
 * 彻底拦截抖音 bytedance://、快手 kwai://、B站 bilibili://、小红书 xhsdiscover:// 等
 * 网页尝试唤起桌面客户端的自定义协议，防止 Windows 弹出“无法打开此 xxx 链接”系统提示框
 */
function attachProtocolBlocker(wc, ses) {
  wc.on('will-navigate', (event, navUrl) => {
    if (navUrl && !isAllowedWebUrl(navUrl)) {
      event.preventDefault();
    }
  });
  wc.on('will-frame-navigate', (event) => {
    if (event.url && !isAllowedWebUrl(event.url)) {
      event.preventDefault();
    }
  });
  wc.on('will-redirect', (event, navUrl) => {
    if (navUrl && !isAllowedWebUrl(navUrl)) {
      event.preventDefault();
    }
  });

  if (ses && !ses.__openpostProtocolBlocked) {
    ses.__openpostProtocolBlocked = true;
    ses.webRequest.onBeforeRequest((details, callback) => {
      const u = details.url || '';
      if (/^(https?|wss?|file|blob|data|chrome|devtools|about):/i.test(u)) {
        callback({});
      } else {
        callback({ cancel: true });
      }
    });
  }
}

function getPartition(accountId) {
  const safeId = String(accountId).replace(/[^a-zA-Z0-9_-]/g, '');
  return `persist:acc_${safeId}`;
}

/**
 * 为指定账号的隔离分区配置独立代理 IP（支持 http / https / socks5 及带用户名密码）
 */
async function applyAccountProxy(ses, partition, rawProxy = '') {
  const proxyStr = String(rawProxy || '').trim();
  if (!proxyStr) {
    proxyCredentials.delete(partition);
    await ses.setProxy({ mode: 'system' }).catch(() => {});
    return '';
  }

  try {
    const normalized = /^[a-z0-9]+:\/\//i.test(proxyStr) ? proxyStr : `http://${proxyStr}`;
    const parsed = new URL(normalized);
    if (parsed.username || parsed.password) {
      proxyCredentials.set(partition, {
        username: decodeURIComponent(parsed.username),
        password: decodeURIComponent(parsed.password)
      });
    } else {
      proxyCredentials.delete(partition);
    }
    const scheme = parsed.protocol.replace(':', '');
    const proxyRules = `${scheme}://${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}`;
    await ses.setProxy({ proxyRules });
    return proxyRules;
  } catch {
    await ses.setProxy({ proxyRules: proxyStr }).catch(() => {});
    return proxyStr;
  }
}

function getPlatformNotice(platformId, mode) {
  if (mode === 'publish') {
    return '正在软件内嵌隔离窗口执行自动化上传与文案填写，请勿随意关闭窗口...';
  }
  if (mode !== 'login') {
    return '当前为该账号独立物理隔离会话，Cookie 与缓存与其他账号完全隔离，互不串号';
  }
  const map = {
    douyin: '提示：请使用抖音 App 扫码或手机号验证码登录（首次登录的抖音号在登录 2~3 次后更稳定）；进入后台后自动保存',
    kuaishou: '提示：请使用快手 App 扫码或手机号登录，进入快手创作者后台后将自动保存隔离会话',
    channels: '提示：请使用微信扫描二维码登录视频号助手，确认登录后进入后台自动保存',
    xiaohongshu: '提示：请使用小红书 App 扫码或手机号验证登录，进入创作者后台后自动保存',
    bilibili: '提示：请使用哔哩哔哩 App 扫码登录创作中心，登录成功后自动保存'
  };
  return map[platformId] || '请使用对应平台 App 扫码或账号登录，成功进入创作者后台后将自动保存登录态';
}

function sendBarState(winEntry, patch) {
  if (!winEntry || winEntry.win.isDestroyed()) return;
  winEntry.state = { ...winEntry.state, ...patch };
  try {
    winEntry.barView.webContents.send('bar:state', winEntry.state);
  } catch {
    // ignore
  }
}

function layoutAccountWindow(winEntry) {
  if (!winEntry || winEntry.win.isDestroyed()) return;
  const [w, h] = winEntry.win.getContentSize();
  winEntry.barView.setBounds({ x: 0, y: 0, width: w, height: BAR_HEIGHT });
  winEntry.contentView.setBounds({
    x: 0,
    y: BAR_HEIGHT,
    width: w,
    height: Math.max(100, h - BAR_HEIGHT)
  });
}

async function inspectPageLoginState(webContents, adapterMeta) {
  try {
    const url = webContents.getURL() || '';
    const lowerUrl = url.toLowerCase();
    const isLoginUrl =
      (adapterMeta.loginUrlPatterns || []).some((p) => lowerUrl.includes(p.toLowerCase())) ||
      lowerUrl.includes('passport.') ||
      lowerUrl.includes('/login') ||
      lowerUrl.includes('/signin');

    const domInfo = await webContents.executeJavaScript(`
      (async () => {
        // 穿透 Shadow DOM（兼容微信视频号 Wujie 微前端）收集文本与元素
        const collectTextAndNodes = (root, texts = [], roots = []) => {
          if (!root) return { texts, roots };
          roots.push(root);
          if (root.innerText) texts.push(root.innerText.slice(0, 2000));
          const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
          for (const el of all) {
            if (el.shadowRoot) collectTextAndNodes(el.shadowRoot, texts, roots);
          }
          return { texts, roots };
        };
        const { texts, roots } = collectTextAndNodes(document.body || document);
        const text = texts.join('\\n').slice(0, 4500);
        const hasPassword = roots.some(r => r.querySelector && !!r.querySelector('input[type="password"]'));
        const loginKeywords = ['扫码登录', '微信扫一扫', '验证码登录', '密码登录', '手机号登录', '立即登录', '登录/注册', '我是创作者', '请登录', '二维码登录', 'Sign in', 'Log in to TikTok'];
        const hasLoginWord = loginKeywords.some(k => text.includes(k));

        let nickname = '';
        let avatar = '';
        const host = (location.hostname || '').toLowerCase();

        // 1) 优先尝试平台官方同源用户信息接口（100%准确，绝不会误抓首页推荐博主）
        const tryJson = async (apiUrl) => {
          try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 2200);
            const res = await fetch(apiUrl, { credentials: 'include', signal: ctrl.signal });
            clearTimeout(timer);
            if (!res.ok) return null;
            return await res.json();
          } catch {
            return null;
          }
        };

        if (!hasPassword && !hasLoginWord) {
          if (host.includes('douyin.com')) {
            for (const ep of ['/web/api/media/user/info/', '/aweme/v1/creator/user/info/']) {
              const j = await tryJson(ep);
              const u = j?.user || j?.user_info || j?.data?.user || j?.data?.user_info || j?.data;
              if (u && typeof u.nickname === 'string' && u.nickname.trim()) {
                nickname = u.nickname.trim();
                const av =
                  u.avatar_larger?.url_list?.[0] ||
                  u.avatar_medium?.url_list?.[0] ||
                  u.avatar_thumb?.url_list?.[0] ||
                  u.avatar_url ||
                  '';
                if (av) avatar = av;
                break;
              }
            }
          } else if (host.includes('bilibili.com')) {
            const j = await tryJson('https://api.bilibili.com/x/web-interface/nav');
            if (j?.data?.isLogin && j?.data?.uname) {
              nickname = String(j.data.uname).trim();
              if (j.data.face) avatar = String(j.data.face);
            }
          } else if (host.includes('xiaohongshu.com')) {
            const j = await tryJson('/api/galaxy/user/info');
            const u = j?.data?.user || j?.data;
            if (u && (u.nickname || u.name)) {
              nickname = String(u.nickname || u.name).trim();
              if (u.avatar || u.image) avatar = String(u.avatar || u.image);
            }
          }
        }

        // 2) 严格限定作用域的 DOM 兜底（仅查顶部导航栏 / 左侧个人资料区，严格排除推荐榜/案例/作品列表）
        const EXCLUDE_ANCESTOR =
          '[class*="recommend"], [class*="hot-"], [class*="rank"], [class*="billboard"], [class*="case"], ' +
          '[class*="showcase"], [class*="feed"], [class*="carousel"], [class*="swiper"], [class*="video-list"], ' +
          '[class*="work-list"], [class*="creator-list"], [class*="author-list"], [class*="banner"], ' +
          '[class*="inspiration"], [class*="discover"], [class*="example"], [class*="ranking"]';

        const isExcluded = (el) => {
          try {
            return Boolean(el && el.closest && el.closest(EXCLUDE_ANCESTOR));
          } catch {
            return false;
          }
        };

        const isInProfileChrome = (el) => {
          if (!el || isExcluded(el)) return false;
          try {
            const rect = el.getBoundingClientRect();
            if (!rect || rect.width <= 0 || rect.height <= 0) return false;
            // 创作者后台本人信息永远在顶部栏（top <= 130）或左上侧边栏个人卡片（left <= 340 && top <= 360）
            const inTopBar = rect.top >= -5 && rect.top <= 130;
            const inLeftProfile = rect.left >= -5 && rect.left <= 340 && rect.top >= -5 && rect.top <= 360;
            return inTopBar || inLeftProfile;
          } catch {
            return false;
          }
        };

        const isValidName = (raw) => {
          const t = String(raw || '').trim().split('\\n')[0].trim();
          if (!t || t.length < 1 || t.length > 32) return false;
          if (/^[\\d.,+\\s万千百十亿%]+$/.test(t)) return false;
          if (/登录|注册|扫码|发布|创作|首页|管理|助手|工作台|粉丝|获赞|关注|作品|数据|通知|消息|设置|退出|切换|认证|等级|升级|VIP|免费|推荐|热门|榜单|搜索|教程|活动|学院|客服|帮助|中心|高清|草稿|正式运营|试运营|新手期|个人|机构|企业/i.test(t)) {
            return false;
          }
          return true;
        };

        const queryAllInRoots = (sel) => {
          const list = [];
          for (const r of roots) {
            try {
              if (r.querySelectorAll) list.push(...r.querySelectorAll(sel));
            } catch {}
          }
          return list;
        };

        // 先定位本人头像节点（限定顶部栏 / 左侧栏）
        let avatarEl = null;
        if (!avatar) {
          const imgSelectors = [
            'header [class*="avatar"] img',
            '[class*="header"] [class*="avatar"] img',
            '[class*="sider"] [class*="avatar"] img',
            '[class*="sidebar"] [class*="avatar"] img',
            '[class*="baseinfo"] img',
            '.finder-avatar img',
            '.header-avatar img',
            '.weui-desktop-account__img',
            '[class*="avatar"] img',
            'header img'
          ];
          for (const sel of imgSelectors) {
            for (const img of queryAllInRoots(sel)) {
              if (!isInProfileChrome(img)) continue;
              const src = img.src || '';
              if (!src || (!src.startsWith('http') && !src.startsWith('//'))) continue;
              if (/upload|banner|logo|icon|qrcode|qr_|badge|vip|level|medal/i.test(src)) continue;
              const rect = img.getBoundingClientRect();
              if (rect.width < 18 || rect.height < 18 || rect.width > 120) continue;
              avatar = src.startsWith('//') ? 'https:' + src : src;
              avatarEl = img;
              break;
            }
            if (avatar) break;
          }
        }

        // 若找到了本人头像，优先在头像所属的紧凑个人资料容器内提取紧邻昵称（确保头像与昵称100%是同一个人）
        if (!nickname && avatarEl) {
          let box = avatarEl.parentElement;
          for (let depth = 0; depth < 4 && box && box !== document.body; depth++) {
            const rect = box.getBoundingClientRect();
            if (rect.height <= 220 && rect.width <= 460 && !isExcluded(box)) {
              const nameNodes = box.querySelectorAll('[class*="name"], [class*="nick"], [class*="title"], span, p, div');
              for (const node of nameNodes) {
                if (node.children && node.children.length > 2) continue;
                const cand = (node.innerText || '').trim().split('\\n')[0].trim();
                if (isValidName(cand)) {
                  nickname = cand;
                  break;
                }
              }
              if (nickname) break;
            }
            box = box.parentElement;
          }
        }

        // 最后再在顶部栏 / 左侧个人资料区按选择器兜底查找
        if (!nickname) {
          const scopedNameSelectors = [
            '.finder-nickname',
            '.weui-desktop-account__nickname',
            '#entity-name',
            '.header-right-name',
            'header [class*="nickname"]',
            'header [class*="user-name"]',
            'header [class*="userName"]',
            'header [class*="name-"]',
            '[class*="header"] [class*="nickname"]',
            '[class*="header"] [class*="user-name"]',
            '[class*="header"] [class*="name-"]',
            '[class*="baseinfo"] [class*="name"]',
            '[class*="sider"] [class*="name"]',
            '[class*="account-name"]',
            '[class*="user-info"] [class*="name"]'
          ];
          for (const sel of scopedNameSelectors) {
            for (const el of queryAllInRoots(sel)) {
              if (!isInProfileChrome(el)) continue;
              const cand = (el.innerText || '').trim().split('\\n')[0].trim();
              if (isValidName(cand)) {
                nickname = cand;
                break;
              }
            }
            if (nickname) break;
          }
        }

        return { hasPassword, hasLoginWord, nickname, avatar };
      })()
    `);

    return {
      url,
      isLoginUrl,
      hasLoginPrompt: Boolean(domInfo.hasPassword || domInfo.hasLoginWord),
      nickname: domInfo.nickname || '',
      avatar: domInfo.avatar || ''
    };
  } catch {
    return { url: '', isLoginUrl: true, hasLoginPrompt: true, nickname: '', avatar: '' };
  }
}

function closeAccountWindow(accountId) {
  const entry = accountWindows.get(accountId);
  if (!entry) return;
  if (entry.timer) clearInterval(entry.timer);
  accountWindows.delete(accountId);
  if (!entry.win.isDestroyed()) {
    entry.win.destroy();
  }
}

/**
 * 打开易媒助手同款内嵌「登录账号 / 发布预览」隔离窗口
 */
async function openAccountWindow({
  account,
  adapterMeta,
  url,
  mode = 'login',
  onLoginSuccess = null,
  onLoginCancel = null
}) {
  closeAccountWindow(account.id);

  const partition = getPartition(account.id);
  const ses = session.fromPartition(partition);
  ses.setUserAgent(CLEAN_UA);
  await applyAccountProxy(ses, partition, account.proxy || '');

  const initialCookies = await ses.cookies.get({}).catch(() => []);
  const initialCookieSig = new Set(initialCookies.map((c) => `${c.domain}|${c.name}|${c.value}`));

  const win = new BrowserWindow({
    width: 1140,
    height: 780,
    minWidth: 860,
    minHeight: 600,
    center: true,
    icon: fs.existsSync(APP_ICON_PATH) ? APP_ICON_PATH : undefined,
    parent: mode === 'login' && mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    title:
      mode === 'login'
        ? `登录账号 - ${adapterMeta.shortName}（${account.remark}）`
        : mode === 'publish'
        ? `自动发布 - ${adapterMeta.shortName}（${account.nickname || account.remark}）`
        : `${adapterMeta.name} - ${account.nickname || account.remark}`,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    show: true
  });
  win.setMenuBarVisibility(false);

  const barView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'bar-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const contentView = new WebContentsView({
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  contentView.webContents.setUserAgent(CLEAN_UA);
  attachProtocolBlocker(contentView.webContents, ses);

  contentView.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
    if (nextUrl && /^https?:\/\//i.test(nextUrl)) {
      contentView.webContents.loadURL(nextUrl);
    }
    return { action: 'deny' };
  });

  win.contentView.addChildView(barView);
  win.contentView.addChildView(contentView);

  const entry = {
    accountId: account.id,
    win,
    barView,
    contentView,
    mode,
    homeUrl: adapterMeta.urls.home || url,
    adapterMeta,
    zoomFactor: 1.0,
    completed: false,
    timer: null,
    onConfirmManual: null,
    state: {
      url,
      zoomPercent: 100,
      mode,
      badge: `${adapterMeta.shortName} · ${account.remark}${account.proxy ? ' · 独立代理' : ''}`,
      notice: getPlatformNotice(adapterMeta.id, mode),
      loading: true
    }
  };
  accountWindows.set(account.id, entry);

  layoutAccountWindow(entry);
  win.on('resize', () => layoutAccountWindow(entry));

  await barView.webContents.loadFile(path.join(__dirname, 'browser-bar.html'));

  const wc = contentView.webContents;
  const syncUrl = () => {
    const currentUrl = wc.getURL();
    if (currentUrl) sendBarState(entry, { url: currentUrl });
  };
  wc.on('did-start-loading', () => sendBarState(entry, { loading: true }));
  wc.on('did-stop-loading', () => {
    sendBarState(entry, { loading: false });
    syncUrl();
  });
  wc.on('did-navigate', syncUrl);
  wc.on('did-navigate-in-page', syncUrl);

  win.center();
  win.show();
  win.focus();
  layoutAccountWindow(entry);

  if (mode === 'login') {
    const openedAt = Date.now();
    let stableHits = 0;

    const finalizeLogin = async (forcedByUser = false) => {
      if (entry.completed) return;
      const info = await inspectPageLoginState(wc, adapterMeta);
      const currCookies = await ses.cookies.get({}).catch(() => []);
      const newCookies = currCookies.filter((c) => !initialCookieSig.has(`${c.domain}|${c.name}|${c.value}`));

      if (!forcedByUser) {
        if (Date.now() - openedAt < 4500) return;
        const matchesHome =
          (adapterMeta.loggedInUrlPatterns || []).length > 0 &&
          adapterMeta.loggedInUrlPatterns.some((p) => info.url.toLowerCase().includes(p.toLowerCase()));
        const looksLoggedIn = newCookies.length >= 2 && !info.isLoginUrl && !info.hasLoginPrompt && matchesHome;
        if (!looksLoggedIn) {
          stableHits = 0;
          return;
        }
        stableHits += 1;
        if (stableHits < 2) return;
      } else {
        if (currCookies.length === 0 || (info.isLoginUrl && newCookies.length === 0)) {
          sendBarState(entry, {
            notice: '⚠️ 暂未检测到登录凭证，请先完成扫码/验证进入创作者后台后再点“我已登录完成”'
          });
          return;
        }
      }

      entry.completed = true;
      if (entry.timer) clearInterval(entry.timer);

      sendBarState(entry, {
        notice: `✅ 登录成功${info.nickname ? `（${info.nickname}）` : ''}！正在保存隔离会话...`
      });

      if (typeof onLoginSuccess === 'function') {
        await onLoginSuccess({
          loggedIn: true,
          nickname: info.nickname,
          avatar: info.avatar,
          currentUrl: info.url
        });
      }

      setTimeout(() => closeAccountWindow(account.id), 1200);
    };

    entry.onConfirmManual = () => finalizeLogin(true);
    entry.timer = setInterval(() => {
      if (!win.isDestroyed()) {
        finalizeLogin(false).catch(() => {});
      }
    }, 2000);
  }

  win.on('closed', () => {
    if (entry.timer) clearInterval(entry.timer);
    if (accountWindows.get(account.id) === entry) {
      accountWindows.delete(account.id);
    }
    if (mode === 'login' && !entry.completed && typeof onLoginCancel === 'function') {
      onLoginCancel();
    }
  });

  wc.loadURL(url);
  return entry;
}

// ======================================================
// 多标签聚合工作台（指纹浏览器式：单窗口管理所有账号后台）
// ======================================================
function broadcastHubState() {
  if (!hub.win || hub.win.isDestroyed() || !hub.headerView) return;
  try {
    hub.headerView.webContents.send('hub:update', getHubSerializableState());
  } catch {
    // ignore
  }
}

function getHubSerializableState() {
  return {
    activeTabId: hub.activeTabId,
    tabs: hub.tabs.map((t) => ({
      tabId: t.tabId,
      accountId: t.accountId,
      label: t.label,
      color: t.color,
      url: t.url,
      proxy: t.proxy,
      zoomPercent: Math.round((t.zoomFactor || 1) * 100)
    }))
  };
}

function layoutHub() {
  if (!hub.win || hub.win.isDestroyed() || !hub.headerView) return;
  const [w, h] = hub.win.getContentSize();
  hub.headerView.setBounds({ x: 0, y: 0, width: w, height: HUB_HEADER_HEIGHT });
  for (const tab of hub.tabs) {
    if (tab.tabId === hub.activeTabId) {
      tab.view.setBounds({ x: 0, y: HUB_HEADER_HEIGHT, width: w, height: Math.max(100, h - HUB_HEADER_HEIGHT) });
    } else {
      tab.view.setBounds({ x: -10000, y: -10000, width: 100, height: 100 });
    }
  }
}

async function ensureHubWindow() {
  if (hub.win && !hub.win.isDestroyed()) {
    hub.win.show();
    hub.win.focus();
    return;
  }

  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 620,
    center: true,
    icon: fs.existsSync(APP_ICON_PATH) ? APP_ICON_PATH : undefined,
    title: '轻媒助手 · 多账号聚合工作台（独立隔离防串号）',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    show: true
  });
  win.setMenuBarVisibility(false);

  const headerView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'hub-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.contentView.addChildView(headerView);
  hub.win = win;
  hub.headerView = headerView;
  hub.tabs = [];
  hub.activeTabId = null;

  layoutHub();
  win.on('resize', layoutHub);
  win.on('closed', () => {
    hub.win = null;
    hub.headerView = null;
    hub.tabs = [];
    hub.activeTabId = null;
  });

  await headerView.webContents.loadFile(path.join(__dirname, 'workspace-hub.html'));
}

async function openWorkspaceTab({ account, adapterMeta, url, sectionLabel = '' }) {
  await ensureHubWindow();

  const existing = hub.tabs.find((t) => t.accountId === account.id);
  if (existing) {
    hub.activeTabId = existing.tabId;
    if (url && existing.url !== url) {
      existing.view.webContents.loadURL(url);
    }
    layoutHub();
    broadcastHubState();
    hub.win.focus();
    return { opened: true, reused: true };
  }

  const partition = getPartition(account.id);
  const ses = session.fromPartition(partition);
  ses.setUserAgent(CLEAN_UA);
  const appliedProxy = await applyAccountProxy(ses, partition, account.proxy || '');

  const view = new WebContentsView({
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  const wc = view.webContents;
  wc.setUserAgent(CLEAN_UA);
  attachProtocolBlocker(wc, ses);
  wc.setWindowOpenHandler(({ url: nextUrl }) => {
    if (nextUrl && /^https?:\/\//i.test(nextUrl)) wc.loadURL(nextUrl);
    return { action: 'deny' };
  });

  hub.win.contentView.addChildView(view);

  const tabId = `tab_${account.id}_${Date.now()}`;
  const tab = {
    tabId,
    accountId: account.id,
    label: `${adapterMeta.shortName} · ${account.nickname || account.remark}${sectionLabel ? ` (${sectionLabel})` : ''}`,
    color: adapterMeta.color || '#4f46e5',
    homeUrl: adapterMeta.urls.home || url,
    url,
    proxy: appliedProxy,
    view,
    zoomFactor: 1.0
  };
  hub.tabs.push(tab);
  hub.activeTabId = tabId;

  const updateUrl = () => {
    tab.url = wc.getURL() || tab.url;
    broadcastHubState();
  };
  wc.on('did-navigate', updateUrl);
  wc.on('did-navigate-in-page', updateUrl);
  wc.on('did-stop-loading', updateUrl);

  layoutHub();
  broadcastHubState();
  wc.loadURL(url);
  hub.win.focus();
  return { opened: true, tabId };
}

function closeHubTab(tabId) {
  const idx = hub.tabs.findIndex((t) => t.tabId === tabId);
  if (idx === -1) return;
  const [removed] = hub.tabs.splice(idx, 1);
  if (hub.win && !hub.win.isDestroyed()) {
    try {
      hub.win.contentView.removeChildView(removed.view);
    } catch {
      // ignore
    }
  }
  try {
    removed.view.webContents.destroy();
  } catch {
    // ignore
  }

  if (hub.tabs.length === 0) {
    hub.activeTabId = null;
    if (hub.win && !hub.win.isDestroyed()) hub.win.close();
    return;
  }

  if (hub.activeTabId === tabId) {
    hub.activeTabId = hub.tabs[Math.max(0, idx - 1)].tabId;
  }
  layoutHub();
  broadcastHubState();
}

/**
 * 静默检测 Electron 独立分区里的登录态
 */
async function checkAccountSession(account, adapterMeta) {
  const partition = getPartition(account.id);
  const ses = session.fromPartition(partition);
  ses.setUserAgent(CLEAN_UA);
  await applyAccountProxy(ses, partition, account.proxy || '');

  const cookies = await ses.cookies.get({}).catch(() => []);
  if (cookies.length === 0) {
    return { loggedIn: false, nickname: '', avatar: '' };
  }

  const hiddenWin = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  hiddenWin.webContents.setUserAgent(CLEAN_UA);
  attachProtocolBlocker(hiddenWin.webContents, ses);

  try {
    await hiddenWin.loadURL(adapterMeta.urls.upload || adapterMeta.urls.home);
    await new Promise((r) => setTimeout(r, 4200));
    const info = await inspectPageLoginState(hiddenWin.webContents, adapterMeta);
    const loggedIn = !info.isLoginUrl && !info.hasLoginPrompt;
    return {
      loggedIn,
      nickname: loggedIn ? info.nickname : '',
      avatar: loggedIn ? info.avatar : '',
      currentUrl: info.url
    };
  } catch {
    return { loggedIn: false, nickname: '', avatar: '' };
  } finally {
    if (!hiddenWin.isDestroyed()) hiddenWin.destroy();
  }
}

async function exportCookiesForPlaywright(accountId) {
  const partition = getPartition(accountId);
  const ses = session.fromPartition(partition);
  const cookies = await ses.cookies.get({}).catch(() => []);
  return cookies
    .filter((c) => c.name && c.domain)
    .map((c) => {
      const sameSiteMap = { no_restriction: 'None', lax: 'Lax', strict: 'Strict' };
      const item = {
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path || '/',
        httpOnly: Boolean(c.httpOnly),
        secure: Boolean(c.secure)
      };
      if (c.expirationDate) item.expires = c.expirationDate;
      if (sameSiteMap[c.sameSite]) item.sameSite = sameSiteMap[c.sameSite];
      return item;
    });
}

async function clearAccountPartition(accountId) {
  closeAccountWindow(accountId);
  const hubTab = hub.tabs.find((t) => t.accountId === accountId);
  if (hubTab) closeHubTab(hubTab.tabId);
  // 若该账号正在作为官方音乐保活会话，删除账号时立即销毁
  const acc = storeRef ? storeRef.getAccount(accountId) : null;
  if (acc) destroyLiveSession(acc.platform);
  const partition = getPartition(accountId);
  proxyCredentials.delete(partition);
  const ses = session.fromPartition(partition);
  await ses.clearStorageData().catch(() => {});
  await ses.clearCache().catch(() => {});
}

// ---- IPC: Single Account Window Bar ----
function findEntryByBarSender(sender) {
  for (const entry of accountWindows.values()) {
    if (!entry.win.isDestroyed() && entry.barView.webContents === sender) {
      return entry;
    }
  }
  return null;
}

ipcMain.handle('bar:init', (event) => {
  const entry = findEntryByBarSender(event.sender);
  return entry ? entry.state : {};
});

ipcMain.on('bar:action', (event, action) => {
  const entry = findEntryByBarSender(event.sender);
  if (!entry || entry.win.isDestroyed()) return;
  const wc = entry.contentView.webContents;

  switch (action) {
    case 'back':
      if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
      break;
    case 'forward':
      if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
      break;
    case 'reload':
      wc.reload();
      break;
    case 'home':
      wc.loadURL(entry.homeUrl);
      break;
    case 'copy-url':
      clipboard.writeText(wc.getURL() || entry.state.url || '');
      break;
    case 'zoom-in':
      entry.zoomFactor = Math.min(2.0, Number((entry.zoomFactor + 0.1).toFixed(2)));
      wc.setZoomFactor(entry.zoomFactor);
      sendBarState(entry, { zoomPercent: Math.round(entry.zoomFactor * 100) });
      break;
    case 'zoom-out':
      entry.zoomFactor = Math.max(0.5, Number((entry.zoomFactor - 0.1).toFixed(2)));
      wc.setZoomFactor(entry.zoomFactor);
      sendBarState(entry, { zoomPercent: Math.round(entry.zoomFactor * 100) });
      break;
    case 'zoom-reset':
      entry.zoomFactor = 1.0;
      wc.setZoomFactor(1.0);
      sendBarState(entry, { zoomPercent: 100 });
      break;
    case 'confirm-login':
      if (typeof entry.onConfirmManual === 'function') entry.onConfirmManual();
      break;
    default:
      break;
  }
});

// ---- IPC: Multi-Tab Workspace Hub ----
ipcMain.handle('hub:state', () => getHubSerializableState());
ipcMain.on('hub:activate', (_e, tabId) => {
  if (hub.tabs.some((t) => t.tabId === tabId)) {
    hub.activeTabId = tabId;
    layoutHub();
    broadcastHubState();
  }
});
ipcMain.on('hub:close', (_e, tabId) => closeHubTab(tabId));
ipcMain.on('hub:nav', (_e, action) => {
  const active = hub.tabs.find((t) => t.tabId === hub.activeTabId);
  if (!active) return;
  const wc = active.view.webContents;
  if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  else if (action === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  else if (action === 'reload') wc.reload();
  else if (action === 'home') wc.loadURL(active.homeUrl);
  else if (action === 'copy-url') clipboard.writeText(wc.getURL() || active.url || '');
  else if (action === 'zoom-in') {
    active.zoomFactor = Math.min(2.0, Number((active.zoomFactor + 0.1).toFixed(2)));
    wc.setZoomFactor(active.zoomFactor);
    broadcastHubState();
  } else if (action === 'zoom-out') {
    active.zoomFactor = Math.max(0.5, Number((active.zoomFactor - 0.1).toFixed(2)));
    wc.setZoomFactor(active.zoomFactor);
    broadcastHubState();
  }
});

// ---- Proxy Auth Handler ----
app.on('login', (event, webContents, _request, authInfo, callback) => {
  if (!authInfo.isProxy) return;
  for (const [part, creds] of proxyCredentials.entries()) {
    if (webContents.session === session.fromPartition(part)) {
      event.preventDefault();
      callback(creds.username, creds.password);
      return;
    }
  }
});

// ---- System Tray ----
function setupTray() {
  try {
    const icon = fs.existsSync(TRAY_ICON_PATH)
      ? nativeImage.createFromPath(TRAY_ICON_PATH)
      : nativeImage.createFromPath(APP_ICON_PATH);
    tray = new Tray(icon);
    tray.setToolTip('轻媒助手 · LiteMedia（后台定时发布调度运行中）');

    const showMain = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    };

    const menu = Menu.buildFromTemplate([
      { label: '打开轻媒助手主窗口', click: showMain },
      {
        label: '打开多账号聚合工作台',
        click: () => {
          if (hub.win && !hub.win.isDestroyed()) {
            hub.win.show();
            hub.win.focus();
          } else {
            showMain();
          }
        }
      },
      {
        label: '检查软件更新',
        click: () => {
          showMain();
          if (eventBusRef) eventBusRef.emit('update:open-modal', { triggerCheck: true });
        }
      },
      { type: 'separator' },
      {
        label: '彻底退出轻媒助手',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray.setContextMenu(menu);
    tray.on('click', showMain);
    tray.on('double-click', showMain);
  } catch (err) {
    console.warn('[Tray] Failed to initialize tray:', err.message);
  }
}

// ---- Main Window Bootstrap ----
async function startDesktopApp() {
  Menu.setApplicationMenu(null);

  globalThis.__OPENPOST_ELECTRON__ = {
    openAccountWindow,
    closeAccountWindow,
    openWorkspaceTab,
    confirmLoginManual: (accountId) => {
      const entry = accountWindows.get(accountId);
      if (entry && typeof entry.onConfirmManual === 'function') {
        entry.onConfirmManual();
        return true;
      }
      return false;
    },
    checkAccountSession,
    exportCookiesForPlaywright,
    clearAccountPartition,
    revealFile: (filePath) => {
      if (filePath && fs.existsSync(filePath)) {
        shell.showItemInFolder(filePath);
        return true;
      }
      return false;
    },
    openExternal: (url) => {
      if (url && /^https?:\/\//i.test(url)) {
        shell.openExternal(url);
        return true;
      }
      return false;
    },
    fetchJson: async (url, headers = {}) => {
      // Electron net.fetch 自动继承 Windows 系统代理（如 127.0.0.1:10808），直连/代理环境下都能稳定请求 GitHub
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const res = await net.fetch(url, {
          headers,
          redirect: 'follow',
          signal: ctrl.signal
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return await res.json();
      } finally {
        clearTimeout(timer);
      }
    },
    downloadFile: async (url, destPath, onProgress) => {
      const res = await net.fetch(url, {
        headers: { 'User-Agent': CLEAN_UA },
        redirect: 'follow'
      });
      if (!res.ok || !res.body) {
        throw new Error(`下载失败 (HTTP ${res.status})`);
      }
      const totalBytes = Number(res.headers.get('content-length')) || 0;
      const partPath = `${destPath}.part`;
      const fileStream = fs.createWriteStream(partPath);
      const reader = res.body.getReader();
      let downloadedBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          downloadedBytes += value.byteLength;
          fileStream.write(Buffer.from(value));
          if (typeof onProgress === 'function') {
            onProgress({ downloadedBytes, totalBytes });
          }
        }
        await new Promise((resolve, reject) => {
          fileStream.on('finish', resolve);
          fileStream.on('error', reject);
          fileStream.end();
        });
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        fs.renameSync(partPath, destPath);
      } catch (err) {
        fileStream.destroy();
        try {
          if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
        throw err;
      }
    },
    installUpdateFile: async (filePath) => {
      if (!filePath || !fs.existsSync(filePath)) {
        throw new Error('安装包文件不存在');
      }
      try {
        const child = spawn(filePath, [], {
          detached: true,
          stdio: 'ignore'
        });
        child.unref();
      } catch {
        await shell.openPath(filePath);
      }
      // 延迟退出当前实例，避免安装程序覆盖程序文件时出现占用冲突
      setTimeout(() => {
        isQuitting = true;
        app.quit();
      }, 450);
      return true;
    },
    syncOfficialMusic: (params) =>
      syncOfficialMusic({
        ...params,
        rootDir: ROOT_DIR,
        cleanUA: CLEAN_UA,
        getPartition,
        applyAccountProxy,
        attachProtocolBlocker
      }),
    publishInNativeWindow: (params) =>
      runNativePublish({
        ...params,
        openAccountWindow,
        closeAccountWindow,
        sendBarState,
        inspectPageLoginState
      })
  };

  const serverModuleUrl = pathToFileURL(path.join(ROOT_DIR, 'src', 'server.js')).href;
  const storeModuleUrl = pathToFileURL(path.join(ROOT_DIR, 'src', 'services', 'store.js')).href;
  const eventBusModuleUrl = pathToFileURL(path.join(ROOT_DIR, 'src', 'services', 'eventBus.js')).href;
  const [{ startServer }, { store }, { eventBus }] = await Promise.all([
    import(serverModuleUrl),
    import(storeModuleUrl),
    import(eventBusModuleUrl)
  ]);
  storeRef = store;
  eventBusRef = eventBus;

  const { port } = await startServer(Number(process.env.OPENPOST_PORT) || 3890);

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1060,
    minHeight: 700,
    icon: fs.existsSync(APP_ICON_PATH) ? APP_ICON_PATH : undefined,
    title: '轻媒助手 · LiteMedia',
    autoHideMenuBar: true,
    backgroundColor: '#f4f6fa',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.setMenuBarVisibility(false);

  setupTray();

  mainWindow.on('close', (event) => {
    const minimizeToTray = storeRef ? storeRef.getSettings().minimizeToTray !== false : true;
    if (!isQuitting && minimizeToTray && tray) {
      event.preventDefault();
      mainWindow.hide();
      return;
    }
  });

  mainWindow.on('closed', () => {
    closeAllMusicSessions();
    for (const id of [...accountWindows.keys()]) closeAccountWindow(id);
    if (hub.win && !hub.win.isDestroyed()) hub.win.destroy();
    mainWindow = null;
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}`);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    closeAllMusicSessions();
    for (const id of [...accountWindows.keys()]) closeAccountWindow(id);
    if (hub.win && !hub.win.isDestroyed()) hub.win.destroy();
    if (tray && !tray.isDestroyed()) {
      tray.destroy();
      tray = null;
    }
  });

  app.whenReady().then(startDesktopApp).catch((err) => {
    console.error('[OpenPost Desktop] Failed to start:', err);
    app.quit();
  });

  app.on('window-all-closed', () => {
    if (isQuitting) app.quit();
  });
}

function createEmptyPublishItem(prefs = {}) {
  const overrides = {};
  for (const [pid, pref] of Object.entries(prefs || {})) {
    if (pref && pref.remember) {
      overrides[pid] = { ...pref, remember: true };
    }
  }
  return {
    id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    draftId: null,
    title: '',
    description: '',
    tags: [],
    videoPath: '',
    videoName: '',
    videoUrl: '',
    originalVideoPath: '',
    originalVideoName: '',
    originalVideoUrl: '',
    mixedBgmTitle: '',
    videoMeta: null, // { width, height, orientation: 'landscape'|'portrait'|'square', ratioLabel }
    coverPath: '',
    coverUrl: '',
    targetPlatforms: null, // null 表示尚未初始化，按已绑平台与画面比例智能初始化
    targetPlatformsCustomized: false,
    platformOverrides: overrides
  };
}

const PLATFORM_TITLE_LIMITS = {
  douyin: 30,
  kuaishou: 30,
  channels: 16,
  xiaohongshu: 20,
  bilibili: 80,
  xigua: 30,
  toutiao: 30,
  baijiahao: 40,
  qie: 40,
  wechat_mp: 64,
  weibo: 40,
  zhihu: 50,
  sohu: 40,
  netease: 40,
  dayu: 40,
  iqiyi: 40,
  yidian: 40,
  youtube: 100,
  tiktok: 80,
  x: 120
};

const state = {
  view: 'dashboard',
  appVersion: '1.2.8',
  updateState: null,
  platforms: [],
  platformRules: {},
  accounts: [],
  drafts: [],
  tasks: [],
  settings: {},
  detectedBrowsers: [],
  accountFilter: 'all',
  taskFilter: 'all',
  modalSelectedPlatform: 'douyin',
  activeRightPlatform: 'douyin',
  contentType: 'video', // 'video' | 'image_text'
  videoItems: [createEmptyPublishItem()],
  activeVideoIndex: 0,
  imageDraft: {
    draftId: null,
    title: '',
    description: '',
    tags: [],
    images: [], // [{ path, url, name }]
    coverPath: '',
    coverUrl: '',
    targetPlatforms: null,
    targetPlatformsCustomized: false,
    platformOverrides: {}
  },
  selectedAccountIds: new Set()
};

const CATEGORY_LABELS = [
  { id: 'short_video', label: '国内短视频主力' },
  { id: 'media', label: '国内综合自媒体' },
  { id: 'overseas', label: '海外出海平台' }
];

const VIEW_META = {
  dashboard: {
    title: '工作台总览',
    subtitle: '免费、开源、本地多账号隔离运行，一站式覆盖国内外 20 大主流视频与自媒体平台'
  },
  publish: {
    title: '多平台发布工作台',
    subtitle: '支持多视频免费批量发布、图文/动态分发、右侧按平台独立配置封面/标题/位置与 AI 改写'
  },
  accounts: {
    title: '多账号矩阵管理',
    subtitle: '每个账号独立浏览器隔离分区 + 独立代理 IP，一键在多标签聚合工作台看数据与回私信'
  },
  drafts: {
    title: '本地草稿箱',
    subtitle: '随时保存未完成或需多次复用的视频/图文内容组合'
  },
  tasks: {
    title: '发布队列与实时日志',
    subtitle: '实时查看每个平台账号的上传执行进度，支持失败账号单独重试防重复发'
  },
  settings: {
    title: '系统设置与插件管理',
    subtitle: '配置同内核发布引擎、系统托盘挂机、AI 文案改写、防风控策略与数据备份'
  }
};

const STATUS_TEXT = {
  online: '在线',
  offline: '未登录/已失效',
  logging_in: '等待扫码中...',
  checking: '检测中...',
  pending: '排队中',
  queued: '排队中',
  scheduled: '定时等待中',
  running: '执行中',
  success: '已发布',
  awaiting_confirm: '已填好·待确认',
  completed: '已完成',
  partial: '部分完成',
  failed: '失败'
};

// ---- Helpers ----
function getActiveItem() {
  if (state.contentType === 'image_text') return state.imageDraft;
  if (!state.videoItems.length) state.videoItems = [createEmptyPublishItem(state.settings.platformPreferences)];
  if (state.activeVideoIndex >= state.videoItems.length) state.activeVideoIndex = state.videoItems.length - 1;
  return state.videoItems[state.activeVideoIndex];
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: options.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

function toast(message, level = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${level}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function getPlatform(id) {
  return (
    state.platforms.find((p) => p.id === id) || {
      id,
      shortName: id,
      name: id,
      color: '#374151',
      badgeBg: '#f3f4f6'
    }
  );
}

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function switchView(viewName) {
  state.view = viewName;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
  const meta = VIEW_META[viewName] || VIEW_META.dashboard;
  document.getElementById('page-title').textContent = meta.title;
  document.getElementById('page-subtitle').textContent = meta.subtitle;
  renderAll();
}

// ---- Bootstrap & SSE ----
async function loadBootstrap() {
  const data = await api('/api/bootstrap');
  state.appVersion = data.appVersion || state.appVersion;
  state.updateState = data.updateState || state.updateState;
  state.platforms = data.platforms || [];
  state.platformRules = data.platformRules || {};
  state.accounts = data.accounts || [];
  state.drafts = data.drafts || [];
  state.tasks = data.tasks || [];
  state.settings = data.settings || {};
  state.detectedBrowsers = data.detectedBrowsers || [];

  // 初始化记住的平台偏好设置到空项
  const prefs = state.settings.platformPreferences || {};
  if (state.videoItems.length === 1 && !state.videoItems[0].videoPath && !state.videoItems[0].title) {
    state.videoItems[0] = createEmptyPublishItem(prefs);
  }
  if (!state.imageDraft.title && state.imageDraft.images.length === 0) {
    state.imageDraft.platformOverrides = createEmptyPublishItem(prefs).platformOverrides;
  }

  if (state.selectedAccountIds.size === 0) {
    for (const acc of state.accounts) {
      if (acc.status === 'online') state.selectedAccountIds.add(acc.id);
    }
  }

  const defMode = state.settings.defaultPublishMode || 'review';
  const radio = document.querySelector(`input[name="publishMode"][value="${defMode}"]`);
  if (radio) {
    radio.checked = true;
    syncModeCardStyles();
  }

  renderAll();
  renderUpdateIndicators();

  // 启动后延迟静默检查一次新版本（不打扰首屏加载）
  if (state.settings.autoCheckUpdate !== false && !window.__litemediaAutoChecked) {
    window.__litemediaAutoChecked = true;
    setTimeout(() => {
      checkForUpdates({ silent: true }).catch(() => {});
    }, 4500);
  }
}

function connectSSE() {
  const es = new EventSource('/api/events');
  const dot = document.getElementById('sse-dot');
  const txt = document.getElementById('sse-text');

  es.addEventListener('connected', () => {
    dot.className = 'dot online';
    txt.textContent = '本地引擎已连接';
  });

  es.addEventListener('system:notice', (e) => {
    const { payload } = JSON.parse(e.data);
    toast(payload.message, payload.level || 'info');
  });

  es.addEventListener('update:status', (e) => {
    const { payload } = JSON.parse(e.data);
    state.updateState = payload;
    renderUpdateIndicators();
    renderUpdateModal();
  });

  es.addEventListener('update:open-modal', (e) => {
    const { payload } = JSON.parse(e.data);
    openUpdateModal(Boolean(payload?.triggerCheck));
  });

  es.addEventListener('account:updated', (e) => {
    const { payload } = JSON.parse(e.data);
    const idx = state.accounts.findIndex((a) => a.id === payload.id);
    if (idx === -1) state.accounts.unshift(payload);
    else state.accounts[idx] = payload;
    renderAll();
  });

  es.addEventListener('account:deleted', (e) => {
    const { payload } = JSON.parse(e.data);
    state.accounts = state.accounts.filter((a) => a.id !== payload.id);
    state.selectedAccountIds.delete(payload.id);
    renderAll();
  });

  es.addEventListener('task:updated', (e) => {
    const { payload } = JSON.parse(e.data);
    const idx = state.tasks.findIndex((t) => t.id === payload.id);
    if (idx === -1) state.tasks.unshift(payload);
    else state.tasks[idx] = payload;
    renderAll();
  });

  es.addEventListener('task:log', (e) => {
    const { payload } = JSON.parse(e.data);
    const task = state.tasks.find((t) => t.id === payload.taskId);
    if (!task) return;
    const item = task.items.find((i) => i.accountId === payload.accountId);
    if (!item) return;
    item.logs = item.logs || [];
    item.logs.push({ time: payload.time, level: payload.level, message: payload.message });
    if (state.view === 'tasks') renderTasks();
  });

  es.onerror = () => {
    dot.className = 'dot danger';
    txt.textContent = '引擎重连中...';
  };
}

// ---- Renderers ----
function renderAll() {
  document.getElementById('nav-count-accounts').textContent = state.accounts.length;
  document.getElementById('nav-count-drafts').textContent = state.drafts.length;
  document.getElementById('nav-count-tasks').textContent = state.tasks.length;

  renderDashboard();
  renderPublishStudio();
  renderAccounts();
  renderDrafts();
  renderTasks();
  renderSettings();
}

function renderDashboard() {
  const onlineCount = state.accounts.filter((a) => a.status === 'online').length;
  const scheduledCount = state.tasks.filter((t) => t.status === 'scheduled').length;
  const successItems = state.tasks.reduce(
    (sum, t) => sum + (t.items || []).filter((i) => i.status === 'success' || i.status === 'awaiting_confirm').length,
    0
  );

  document.getElementById('dashboard-stats').innerHTML = `
    <div class="stat-card">
      <div class="stat-label">矩阵账号总数</div>
      <div class="stat-value">${state.accounts.length}</div>
      <div class="stat-foot">当前在线可用 ${onlineCount} 个（不限数量）</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">累计分发成功/就绪</div>
      <div class="stat-value">${successItems}</div>
      <div class="stat-foot">总计 ${state.tasks.length} 次分发任务</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">定时队列等待中</div>
      <div class="stat-value">${scheduledCount}</div>
      <div class="stat-foot">后台调度器：${state.settings.schedulerEnabled ? '运行中' : '已暂停'}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">本地草稿箱</div>
      <div class="stat-value">${state.drafts.length}</div>
      <div class="stat-foot">支持视频与图文草稿</div>
    </div>
  `;

  document.getElementById('dashboard-platforms').innerHTML = CATEGORY_LABELS.map((cat) => {
    const items = state.platforms.filter((p) => (p.category || 'short_video') === cat.id);
    if (items.length === 0) return '';
    return `
      <div class="platform-cat-block">
        <div class="platform-cat-title">${esc(cat.label)}（${items.length}）</div>
        <div class="platform-grid">
          ${items
            .map((p) => {
              const total = state.accounts.filter((a) => a.platform === p.id).length;
              const online = state.accounts.filter((a) => a.platform === p.id && a.status === 'online').length;
              return `
                <div class="platform-tile" data-add-platform="${p.id}">
                  <span class="platform-pill" style="background:${p.badgeBg};color:${p.color};">${esc(p.shortName)}</span>
                  <div class="platform-tile-count">已绑 ${total} · 在线 ${online}</div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }).join('');

  const recent = state.tasks.slice(0, 5);
  document.getElementById('dashboard-recent-tasks').innerHTML =
    recent.length === 0
      ? `<div class="empty-state" style="padding:24px;">还没有发布记录，去「一键发布」发一条试试吧！</div>`
      : recent
          .map(
            (t) => `
          <div class="recent-item">
            <div>
              <div style="font-weight:600;">${esc(t.title)}</div>
              <div class="muted-xs">${t.items.length} 个账号 · ${fmtTime(t.createdAt)}</div>
            </div>
            <span class="status-badge status-${t.status}">${STATUS_TEXT[t.status] || t.status}</span>
          </div>
        `
          )
          .join('');
}

// ======================================================
// 易媒助手同款：多视频批量 + 图文 + 右侧平台独立设置渲染
// ======================================================
function renderPublishStudio() {
  const isImage = state.contentType === 'image_text';
  const item = getActiveItem();

  // 模式 Tab 状态
  document.querySelectorAll('#content-type-tabs .type-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.contentType === state.contentType);
  });

  document.getElementById('video-upload-section').style.display = isImage ? 'none' : 'block';
  document.getElementById('batch-video-tabs').style.display = isImage ? 'none' : 'flex';
  document.getElementById('btn-add-more-videos').style.display = isImage ? 'none' : 'inline-flex';
  document.getElementById('image-mode-banner').style.display = isImage ? 'block' : 'none';
  document.getElementById('images-upload-section').style.display = isImage ? 'block' : 'none';
  document.getElementById('desc-label').textContent = isImage ? '图文正文 / 动态内容' : '视频简介';

  // 顶部批量视频标签栏
  if (!isImage) {
    document.getElementById('batch-video-tabs').innerHTML = state.videoItems
      .map((v, idx) => {
        const label = v.videoName || v.title || `待添加视频 ${idx + 1}`;
        const okIcon = v.videoPath ? '✅ ' : '🎬 ';
        return `
          <div class="video-tab-pill ${idx === state.activeVideoIndex ? 'active' : ''}" data-video-tab="${idx}">
            <span class="video-tab-name" title="${esc(label)}">${okIcon}${esc(label)}</span>
            ${state.videoItems.length > 1 ? `<button type="button" class="video-tab-close" data-video-tab-close="${idx}">×</button>` : ''}
          </div>
        `;
      })
      .join('');

    const validVideoCount = state.videoItems.filter((v) => v.videoPath).length;
    document.getElementById('btn-open-publish-modal').textContent =
      validVideoCount > 1 ? `批量发布 (${validVideoCount}个视频)` : '立即发布';

    const hasVideo = Boolean(item.videoPath);
    document.getElementById('video-dropzone').style.display = hasVideo ? 'none' : 'block';
    document.getElementById('video-ready-card').style.display = hasVideo ? 'block' : 'none';
    if (hasVideo) {
      document.getElementById('video-file-name').textContent = item.videoName || item.videoPath;
      const aspectBadge = document.getElementById('video-aspect-badge');
      if (item.videoMeta && item.videoMeta.width && item.videoMeta.height) {
        const oriText =
          item.videoMeta.orientation === 'landscape'
            ? '横屏'
            : item.videoMeta.orientation === 'portrait'
            ? '竖屏'
            : '方形';
        aspectBadge.style.display = 'inline-flex';
        aspectBadge.textContent = `📐 ${item.videoMeta.width}×${item.videoMeta.height} · ${oriText} ${item.videoMeta.ratioLabel}`;
      } else {
        aspectBadge.style.display = 'none';
      }
      const bgmBadge = document.getElementById('video-bgm-badge');
      const restoreBtn = document.getElementById('btn-restore-orig-video');
      if (item.mixedBgmTitle) {
        bgmBadge.style.display = 'inline-flex';
        bgmBadge.textContent = `🎵 已混音配乐：${item.mixedBgmTitle}`;
        restoreBtn.style.display = item.originalVideoPath ? 'inline-flex' : 'none';
      } else {
        bgmBadge.style.display = 'none';
        restoreBtn.style.display = 'none';
      }
    }
    document.getElementById('pub-video-path').value = item.videoPath || '';
  } else {
    document.getElementById('btn-open-publish-modal').textContent = '发布图文';
    renderImagesGrid();
  }

  document.getElementById('editing-draft-badge').style.display = item.draftId ? 'inline-block' : 'none';

  // 目标发布平台选择器（支持按视频/图文、横屏16:9/竖屏9:16灵活勾选）
  renderTargetPlatformsPanel();

  // 同步中间输入框（避免打字时抢光标）
  const titleEl = document.getElementById('pub-title');
  if (document.activeElement !== titleEl) titleEl.value = item.title || '';
  const descEl = document.getElementById('pub-desc');
  if (document.activeElement !== descEl) descEl.value = item.description || '';
  updateCounters();

  // 话题标签与预设
  document.getElementById('pub-tags-list').innerHTML = (item.tags || [])
    .map((tag, idx) => `<span class="tag-chip">#${esc(tag)} <button type="button" data-remove-tag="${idx}">×</button></span>`)
    .join('');

  const presets = state.settings.tagPresets || [];
  document.getElementById('preset-tags-row').innerHTML =
    presets.length > 0
      ? `<span class="muted-xs">常用话题：</span>` +
        presets.map((tag) => `<button type="button" class="preset-tag" data-preset-tag="${esc(tag)}">#${esc(tag)}</button>`).join('')
      : '';

  // 右侧竖向平台图标栏 & 平台独立发布设置
  renderRightPlatformRail();
  renderRightPlatformSettings();

  // 同步发布确认弹窗里的账号选择器
  renderPublishModalAccountList();
}

function renderImagesGrid() {
  const imgs = state.imageDraft.images || [];
  const maxImgs = 35;
  document.getElementById('images-counter').textContent = `共 ${imgs.length} 张，还能上传 ${Math.max(0, maxImgs - imgs.length)} 张`;

  const cardsHtml = imgs
    .map(
      (img, idx) => `
      <div class="image-thumb-card">
        <img src="${esc(img.url)}" alt="" />
        <div class="image-thumb-bar">
          <span>${idx === 0 ? '首图' : `#${idx + 1}`}</span>
          <div style="display:flex;gap:3px;">
            ${idx > 0 ? `<button type="button" data-img-left="${idx}" title="前移">←</button>` : ''}
            ${idx < imgs.length - 1 ? `<button type="button" data-img-right="${idx}" title="后移">→</button>` : ''}
            <button type="button" data-img-del="${idx}" title="删除">×</button>
          </div>
        </div>
      </div>
    `
    )
    .join('');

  const addTile =
    imgs.length < maxImgs
      ? `<div class="image-add-tile" id="btn-grid-add-images">+<span>添加图片</span></div>`
      : '';

  document.getElementById('images-preview-grid').innerHTML = cardsHtml + addTile;
}

function isPlatformCompatible(pid, contentType = state.contentType) {
  if (contentType === 'image_text') {
    return getRule(pid).supportsImageText !== false;
  }
  return true;
}

function getBoundPlatformIds() {
  return [...new Set(state.accounts.map((a) => a.platform))];
}

function computeDefaultTargetPlatforms(contentType = state.contentType, videoMeta = null) {
  const compatibleAll = state.platforms.filter((p) => isPlatformCompatible(p.id, contentType)).map((p) => p.id);
  const boundCompat = getBoundPlatformIds().filter((pid) => compatibleAll.includes(pid));
  let base = boundCompat.length > 0 ? boundCompat : compatibleAll;

  if (contentType === 'video' && videoMeta && (videoMeta.orientation === 'landscape' || videoMeta.orientation === 'portrait')) {
    const matched = base.filter((pid) => {
      const pref = getRule(pid).preferredAspect || 'both';
      return pref === 'both' || pref === videoMeta.orientation;
    });
    if (matched.length > 0) base = matched;
  }
  return base;
}

function ensureTargetPlatforms(item, contentType = state.contentType) {
  if (!item) return [];
  if (!Array.isArray(item.targetPlatforms)) {
    item.targetPlatforms = computeDefaultTargetPlatforms(contentType, item.videoMeta);
  }
  // 图文模式下自动过滤掉纯视频平台，防止误选
  if (contentType === 'image_text') {
    item.targetPlatforms = item.targetPlatforms.filter((pid) => isPlatformCompatible(pid, 'image_text'));
  }
  return item.targetPlatforms;
}

function probeVideoMetadata(videoUrl) {
  return new Promise((resolve) => {
    if (!videoUrl) return resolve(null);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    const timer = setTimeout(() => {
      v.removeAttribute('src');
      resolve(null);
    }, 4000);

    v.onloadedmetadata = () => {
      clearTimeout(timer);
      const w = v.videoWidth || 0;
      const h = v.videoHeight || 0;
      v.removeAttribute('src');
      if (!w || !h) return resolve(null);
      const ratio = w / h;
      let orientation = 'square';
      let ratioLabel = '1:1';
      if (ratio > 1.08) {
        orientation = 'landscape';
        ratioLabel = Math.abs(ratio - 16 / 9) < 0.16 ? '16:9' : Math.abs(ratio - 4 / 3) < 0.14 ? '4:3' : `${ratio.toFixed(2)}:1`;
      } else if (ratio < 0.92) {
        orientation = 'portrait';
        ratioLabel = Math.abs(ratio - 9 / 16) < 0.1 ? '9:16' : Math.abs(ratio - 3 / 4) < 0.1 ? '3:4' : `1:${(1 / ratio).toFixed(2)}`;
      }
      resolve({ width: w, height: h, orientation, ratioLabel });
    };
    v.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    v.src = videoUrl;
  });
}

function renderTargetPlatformsPanel() {
  const grid = document.getElementById('target-platforms-grid');
  if (!grid || state.platforms.length === 0) return;
  const item = getActiveItem();
  const isImage = state.contentType === 'image_text';
  const selected = new Set(ensureTargetPlatforms(item, state.contentType));
  const boundSet = new Set(getBoundPlatformIds());

  document.getElementById('target-platforms-count').textContent = `已选 ${selected.size} 个`;
  document.getElementById('btn-preset-landscape').style.display = isImage ? 'none' : 'inline-flex';
  document.getElementById('btn-preset-portrait').style.display = isImage ? 'none' : 'inline-flex';
  document.getElementById('btn-batch-platforms').style.display =
    !isImage && state.videoItems.length > 1 ? 'inline-flex' : 'none';

  // 已绑定账号的平台排在最前面，方便快速勾选
  const sorted = [...state.platforms].sort((a, b) => {
    const ba = boundSet.has(a.id) ? 0 : 1;
    const bb = boundSet.has(b.id) ? 0 : 1;
    if (ba !== bb) return ba - bb;
    const ca = isPlatformCompatible(a.id, state.contentType) ? 0 : 1;
    const cb = isPlatformCompatible(b.id, state.contentType) ? 0 : 1;
    return ca - cb;
  });

  grid.innerHTML = sorted
    .map((p) => {
      const rule = getRule(p.id);
      const compat = isPlatformCompatible(p.id, state.contentType);
      const isSelected = compat && selected.has(p.id);
      const isBound = boundSet.has(p.id);
      const prefAspect = rule.preferredAspect || 'both';
      const videoOri = !isImage && item.videoMeta ? item.videoMeta.orientation : null;
      const aspectMismatch =
        isSelected &&
        videoOri &&
        ((videoOri === 'portrait' && prefAspect === 'landscape') ||
          (videoOri === 'landscape' && prefAspect === 'portrait'));

      let miniTag = '';
      if (!compat) {
        miniTag = `<span class="plat-tag-mini">仅视频</span>`;
      } else if (!isImage && prefAspect === 'landscape') {
        miniTag = `<span class="plat-tag-mini">16:9</span>`;
      } else if (!isImage && prefAspect === 'portrait') {
        miniTag = `<span class="plat-tag-mini">9:16</span>`;
      }

      const titleTip = !compat
        ? `${p.name} 仅支持视频发布，不支持图文`
        : aspectMismatch
        ? `${p.name} 主打${prefAspect === 'landscape' ? '横屏 16:9' : '竖屏 9:16'}，当前视频为${videoOri === 'portrait' ? '竖屏' : '横屏'}`
        : `${p.name}（${rule.aspectLabel || '横竖均可'}${isBound ? ' · 已绑定账号' : ' · 未绑定账号'}）`;

      return `
        <button
          type="button"
          class="target-plat-chip ${isSelected ? 'selected' : ''} ${!compat ? 'disabled' : ''} ${aspectMismatch ? 'aspect-mismatch' : ''}"
          data-toggle-target-platform="${p.id}"
          ${!compat ? 'disabled' : ''}
          title="${esc(titleTip)}"
        >
          ${isBound ? `<span class="plat-bound-dot" title="已绑定账号"></span>` : ''}
          <span>${esc(p.shortName)}</span>
          ${miniTag}
        </button>
      `;
    })
    .join('');

  const hintEl = document.getElementById('target-platforms-hint');
  if (isImage) {
    hintEl.textContent =
      '已自动屏蔽不支持图文的纯视频平台（B站、西瓜、爱奇艺、YouTube、TikTok）；绿点表示你已绑定账号，点击发布时仅分发给勾选平台。';
  } else if (item.videoMeta) {
    const ori = item.videoMeta.orientation === 'landscape' ? '横屏' : item.videoMeta.orientation === 'portrait' ? '竖屏' : '方形';
    hintEl.textContent = `当前视频已识别为 ${ori} ${item.videoMeta.ratioLabel}（橙色边框表示该平台主打相反画幅，可点击取消跳过）；绿点表示已绑定账号。`;
  } else {
    hintEl.textContent = '可按需要自由勾选本次要发布的平台（绿点表示已绑定账号）；批量多视频时每个视频可独立设置不同目标平台。';
  }
}

function renderRightPlatformRail() {
  const item = getActiveItem();
  const rail = document.getElementById('yimei-platform-rail');
  if (!rail || state.platforms.length === 0) return;
  const selected = new Set(ensureTargetPlatforms(item, state.contentType));

  rail.innerHTML = state.platforms
    .map((p) => {
      const ov = (item.platformOverrides && item.platformOverrides[p.id]) || {};
      const hasCustom = Boolean(ov.title || ov.description || (ov.tags && ov.tags.length) || ov.coverUrl || ov.location || ov.declaration || ov.music);
      const isSelected = selected.has(p.id) && isPlatformCompatible(p.id, state.contentType);
      return `
        <button
          type="button"
          class="rail-platform-btn ${state.activeRightPlatform === p.id ? 'active' : ''} ${isSelected ? '' : 'rail-unselected'}"
          data-rail-platform="${p.id}"
          title="${esc(p.name)}${isSelected ? '（已选发布）' : '（未选中）'}"
        >
          <span class="rail-platform-abbr" style="color:${p.color};">${esc(p.shortName.slice(0, 3))}</span>
          ${hasCustom ? `<span class="rail-dot-custom" title="已配置专属设置"></span>` : ''}
          ${isSelected ? `<span class="rail-dot-selected" title="已选为目标发布平台"></span>` : ''}
        </button>
      `;
    })
    .join('');
}

function getRule(pid) {
  return (
    state.platformRules[pid] || {
      hasTitle: true,
      titleLabel: '平台独立标题（选填）',
      titleMin: 0,
      titleMax: PLATFORM_TITLE_LIMITS[pid] || 30,
      descMax: 1000,
      maxTags: 5,
      tagFormat: 'single',
      coverHint: '',
      rules: [],
      fields: []
    }
  );
}

function renderRightPlatformSettings() {
  const pid = state.activeRightPlatform || 'douyin';
  const p = getPlatform(pid);
  const rule = getRule(pid);
  const item = getActiveItem();
  const ov = (item.platformOverrides && item.platformOverrides[pid]) || {};
  const savedPref = (state.settings.platformPreferences && state.settings.platformPreferences[pid]) || {};

  const badge = document.getElementById('active-setting-platform-badge');
  badge.textContent = p.name;
  badge.style.background = p.badgeBg;
  badge.style.color = p.color;

  const selectedTargets = new Set(ensureTargetPlatforms(item, state.contentType));
  const compat = isPlatformCompatible(pid, state.contentType);
  const enableCb = document.getElementById('right-platform-enabled');
  if (enableCb) {
    enableCb.checked = compat && selectedTargets.has(pid);
    enableCb.disabled = !compat;
  }

  // 规则卡片 + 实时合规校验
  const effectiveTitle = (ov.title || item.title || '').trim();
  const effectiveDesc = (ov.description || item.description || '').trim();
  const effectiveTags = Array.isArray(ov.tags) && ov.tags.length > 0 ? ov.tags : item.tags || [];
  const warnings = [];

  if (!compat) {
    warnings.push(`${p.shortName} 仅支持视频发布，不支持当前“图文/动态”模式，已自动排除`);
  } else if (state.contentType === 'video' && item.videoMeta) {
    const pref = rule.preferredAspect || 'both';
    if (item.videoMeta.orientation === 'portrait' && pref === 'landscape') {
      warnings.push(`当前视频为竖屏 ${item.videoMeta.ratioLabel}，${p.shortName} 主打横屏 16:9（若不想发此平台，可取消勾选上方“发布到此平台”）`);
    } else if (item.videoMeta.orientation === 'landscape' && pref === 'portrait') {
      warnings.push(`当前视频为横屏 ${item.videoMeta.ratioLabel}，${p.shortName} 主打竖屏 9:16（若不想发此平台，可取消勾选上方“发布到此平台”）`);
    }
  }

  if (rule.hasTitle) {
    if (rule.titleMax && effectiveTitle.length > rule.titleMax) {
      warnings.push(`有效标题 ${effectiveTitle.length} 字，超出 ${p.shortName} 上限 ${rule.titleMax} 字（发布时将自动截断，建议在此写专属短标题）`);
    }
    if (rule.titleMin && effectiveTitle.length > 0 && effectiveTitle.length < rule.titleMin) {
      warnings.push(`${p.shortName} 标题要求至少 ${rule.titleMin} 字（当前 ${effectiveTitle.length} 字）`);
    }
    if (rule.noPunctuationTitle && /[^\u4e00-\u9fa5a-zA-Z0-9\s]/.test(effectiveTitle)) {
      warnings.push(`${p.shortName} 短标题禁止特殊标点，发布时将自动清除非法符号`);
    }
  }
  if (rule.descMax && effectiveDesc.length > rule.descMax) {
    warnings.push(`有效简介 ${effectiveDesc.length} 字，超出 ${p.shortName} 上限 ${rule.descMax} 字`);
  }
  if (rule.maxTags && effectiveTags.length > rule.maxTags) {
    warnings.push(`当前 ${effectiveTags.length} 个话题，超出 ${p.shortName} 建议上限 ${rule.maxTags} 个（发布时自动保留前 ${rule.maxTags} 个）`);
  }
  if (rule.minTags && effectiveTags.length < rule.minTags) {
    warnings.push(`${p.shortName} 至少需要填写 ${rule.minTags} 个标签`);
  }

  const rulesHtml = (rule.rules || []).map((r) => `<div>• ${esc(r)}</div>`).join('');
  const checkHtml =
    warnings.length > 0
      ? warnings.map((w) => `<div class="rule-check-item rule-check-warn">⚠️ ${esc(w)}</div>`).join('')
      : effectiveTitle || effectiveDesc
      ? `<div class="rule-check-item rule-check-ok">✅ 当前内容完全符合 ${esc(p.shortName)} 发布规范</div>`
      : '';
  document.getElementById('right-platform-rules-box').innerHTML = `${rulesHtml}${checkHtml}`;

  // 封面显示与比例建议
  document.getElementById('right-cover-hint').textContent = rule.coverHint || '';
  const coverUrl = ov.coverUrl || item.coverUrl || '';
  const coverBox = document.getElementById('cover-preview-box');
  coverBox.innerHTML = coverUrl
    ? `<img src="${esc(coverUrl)}" alt="封面" />`
    : `<span class="muted-xs">暂无封面</span>`;
  document.getElementById('btn-right-capture').style.display = state.contentType === 'video' ? 'inline-block' : 'none';

  // 平台独立标题（按 rule.hasTitle 动态显隐，例如快手/TikTok/X 无独立标题框）
  const titleGroup = document.getElementById('right-title-group');
  if (rule.hasTitle) {
    titleGroup.style.display = 'block';
    const maxLen = rule.titleMax || 30;
    document.getElementById('right-title-label').textContent = rule.titleLabel || '平台独立标题（选填）';
    const rTitle = document.getElementById('right-platform-title');
    rTitle.maxLength = maxLen;
    rTitle.placeholder = `留空沿用默认标题（建议 ${rule.titleMin ? `${rule.titleMin}~` : '0~'}${maxLen} 字）`;
    if (document.activeElement !== rTitle) rTitle.value = ov.title || '';
    document.getElementById('right-title-counter').textContent = `${(ov.title || '').length}/${maxLen}`;
  } else {
    titleGroup.style.display = 'none';
  }

  // 平台独立简介
  document.getElementById('right-desc-label').textContent = rule.hasTitle
    ? '平台独立简介（选填）'
    : `${p.shortName} 专属描述 / 正文（选填，留空将自动合并默认标题+简介）`;
  document.getElementById('right-desc-limit').textContent = rule.descMax ? `上限 ${rule.descMax} 字` : '';
  const rDesc = document.getElementById('right-platform-desc');
  if (document.activeElement !== rDesc) rDesc.value = ov.description || '';

  // 平台独立话题与格式化预览（如微博双井号 #话题#）
  document.getElementById('right-tag-limit').textContent = rule.maxTags ? `最多 ${rule.maxTags} 个` : '';
  const rTags = document.getElementById('right-platform-tags');
  if (document.activeElement !== rTags) rTags.value = Array.isArray(ov.tags) ? ov.tags.join(', ') : '';
  const previewTags = effectiveTags.slice(0, rule.maxTags || 10);
  document.getElementById('right-tag-preview').textContent =
    previewTags.length > 0
      ? `最终话题格式预览：${previewTags
          .map((t) => (rule.tagFormat === 'double' ? `#${t}#` : rule.tagFormat === 'enter' ? `[${t}]` : `#${t}`))
          .join(' ')}`
      : '';

  // 音乐选择区块（按平台是否支持配乐动态显示）
  const musicGroup = document.getElementById('right-music-group');
  if (rule.supportsMusic) {
    musicGroup.style.display = 'block';
    const music = ov.music || savedPref.music || null;
    const trigger = document.getElementById('btn-open-music-modal');
    const disp = document.getElementById('right-music-display');
    const clearBtn = document.getElementById('btn-clear-music');
    const audioEl = document.getElementById('right-music-preview');
    if (music && (music.query || music.fileName)) {
      trigger.classList.add('has-music');
      disp.textContent = music.artist
        ? `🎵 ${music.query} - ${music.artist}`
        : music.query
        ? `🎵 ${music.query}`
        : `🎵 本地：${music.fileName}`;
      clearBtn.style.display = 'inline-block';
      const playSrc = music.previewUrl || music.fileUrl || '';
      if (playSrc) {
        audioEl.style.display = 'block';
        const fullUrl = playSrc.startsWith('http') ? playSrc : new URL(playSrc, location.origin).href;
        if (audioEl.src !== fullUrl) audioEl.src = fullUrl;
      } else {
        audioEl.style.display = 'none';
        audioEl.removeAttribute('src');
      }
      const mixRightBtn = document.getElementById('btn-mix-right-music');
      if (mixRightBtn) {
        mixRightBtn.style.display = state.contentType === 'video' && Boolean(item.videoPath) ? 'inline-flex' : 'none';
      }
      const slideshowRightBtn = document.getElementById('btn-slideshow-right-music');
      if (slideshowRightBtn) {
        slideshowRightBtn.style.display =
          state.contentType === 'image_text' && (state.imageDraft.images || []).length > 0 ? 'inline-flex' : 'none';
      }
    } else {
      trigger.classList.remove('has-music');
      disp.textContent = '🎵 点击添加合适作品风格音乐';
      clearBtn.style.display = 'none';
      audioEl.style.display = 'none';
      audioEl.removeAttribute('src');
      const mixRightBtn = document.getElementById('btn-mix-right-music');
      if (mixRightBtn) mixRightBtn.style.display = 'none';
      const slideshowRightBtn = document.getElementById('btn-slideshow-right-music');
      if (slideshowRightBtn) slideshowRightBtn.style.display = 'none';
    }
  } else {
    musicGroup.style.display = 'none';
  }

  // 记住设置复选框
  document.getElementById('right-remember-pref').checked = Boolean(ov.remember ?? savedPref.remember);

  // 动态渲染该平台专属字段（分区/自制转载/原创/位置/可见性/声明/面向儿童等）
  const fieldsContainer = document.getElementById('right-platform-dynamic-fields');
  const fields = rule.fields || [];
  if (fields.length === 0) {
    fieldsContainer.innerHTML = `<div class="muted-xs">该平台无额外专属参数。</div>`;
  } else {
    fieldsContainer.innerHTML = fields
      .map((f) => {
        const curVal =
          ov[f.key] !== undefined
            ? ov[f.key]
            : savedPref[f.key] !== undefined
            ? savedPref[f.key]
            : f.defaultValue;

        if (f.type === 'text') {
          return `
            <div class="form-group" style="margin-bottom:10px;">
              <label class="form-label">${esc(f.label)}</label>
              <input type="text" class="input" data-dyn-key="${esc(f.key)}" data-dyn-type="text" value="${esc(curVal || '')}" placeholder="${esc(f.placeholder || '')}" />
            </div>
          `;
        }
        if (f.type === 'select') {
          return `
            <div class="form-group" style="margin-bottom:10px;">
              <label class="form-label">${esc(f.label)}</label>
              <select class="input" data-dyn-key="${esc(f.key)}" data-dyn-type="select">
                ${(f.options || [])
                  .map((opt) => `<option value="${esc(opt.value)}" ${String(curVal ?? '') === String(opt.value) ? 'selected' : ''}>${esc(opt.label)}</option>`)
                  .join('')}
              </select>
            </div>
          `;
        }
        if (f.type === 'radio') {
          return `
            <div class="form-group" style="margin-bottom:10px;">
              <label class="form-label">${esc(f.label)}</label>
              <div class="radio-inline" style="gap:10px;flex-wrap:wrap;">
                ${(f.options || [])
                  .map(
                    (opt) => `
                    <label>
                      <input type="radio" name="dyn_${esc(pid)}_${esc(f.key)}" data-dyn-key="${esc(f.key)}" data-dyn-type="radio" value="${esc(opt.value)}" ${String(curVal ?? '') === String(opt.value) ? 'checked' : ''} />
                      ${esc(opt.label)}
                    </label>
                  `
                  )
                  .join('')}
              </div>
            </div>
          `;
        }
        if (f.type === 'checkbox') {
          return `
            <div class="form-group" style="margin-bottom:8px;">
              <label class="switch-row">
                <input type="checkbox" data-dyn-key="${esc(f.key)}" data-dyn-type="checkbox" ${curVal ? 'checked' : ''} />
                <span>${esc(f.label)}</span>
              </label>
            </div>
          `;
        }
        return '';
      })
      .join('');
  }
}

async function savePlatformPreference(pid, ov) {
  const rule = getRule(pid);
  const toSave = { remember: Boolean(ov.remember) };
  if (ov.music) toSave.music = ov.music;
  for (const f of rule.fields || []) {
    if (ov[f.key] !== undefined) toSave[f.key] = ov[f.key];
  }
  const nextPrefs = {
    ...(state.settings.platformPreferences || {}),
    [pid]: toSave
  };
  state.settings.platformPreferences = nextPrefs;
  await api('/api/settings', {
    method: 'PUT',
    body: JSON.stringify({ platformPreferences: nextPrefs })
  }).catch(() => {});
}

function updateRightOverride(patch) {
  const item = getActiveItem();
  const pid = state.activeRightPlatform || 'douyin';
  item.platformOverrides = item.platformOverrides || {};
  item.platformOverrides[pid] = {
    ...(item.platformOverrides[pid] || {}),
    ...patch
  };
  renderRightPlatformRail();

  if (item.platformOverrides[pid].remember) {
    savePlatformPreference(pid, item.platformOverrides[pid]);
  }
}

function updateCounters() {
  const isImage = state.contentType === 'image_text';
  const titleLen = document.getElementById('pub-title').value.length;
  const descLen = document.getElementById('pub-desc').value.length;
  document.getElementById('title-counter').textContent = `${titleLen} / ${isImage ? 20 : 30}`;
  document.getElementById('desc-counter').textContent = `${descLen} / ${isImage ? 5000 : 1000}`;
}

function getActivePublishTargetPlatforms() {
  if (state.contentType === 'image_text') {
    return ensureTargetPlatforms(state.imageDraft, 'image_text');
  }
  const readyVideos = state.videoItems.filter((v) => v.videoPath);
  const list = readyVideos.length > 0 ? readyVideos : [getActiveItem()];
  const union = new Set();
  for (const v of list) {
    for (const pid of ensureTargetPlatforms(v, 'video')) {
      union.add(pid);
    }
  }
  return [...union];
}

function renderPublishModalAccountList() {
  const showAll = Boolean(document.getElementById('pub-show-all-platforms')?.checked);
  const activeTargetPlatforms = getActivePublishTargetPlatforms();
  const targetSet = new Set(activeTargetPlatforms);

  const barEl = document.getElementById('pub-target-platforms-bar');
  if (barEl) {
    if (activeTargetPlatforms.length > 0) {
      const boundSet = new Set(getBoundPlatformIds());
      const names = activeTargetPlatforms.map((pid) => getPlatform(pid).shortName).join('、');
      const unbound = activeTargetPlatforms.filter((pid) => !boundSet.has(pid)).map((pid) => getPlatform(pid).shortName);
      barEl.textContent =
        `已筛选目标平台（${activeTargetPlatforms.length}个）：${names}` +
        (unbound.length > 0 ? `（其中 ${unbound.join('、')} 暂未绑定账号）` : '');
    } else {
      barEl.textContent = '未限定目标平台（可在左侧“目标发布平台”中勾选，或勾选右上角“显示全部平台”）。';
    }
  }

  const visibleAccounts =
    showAll || activeTargetPlatforms.length === 0
      ? state.accounts
      : state.accounts.filter((a) => targetSet.has(a.platform));

  const groupBox = document.getElementById('pub-group-pills');
  const groups = [...new Set(visibleAccounts.map((a) => a.group || '默认分组'))];
  groupBox.innerHTML =
    groups.length > 0
      ? `<span class="muted-xs" style="align-self:center;">按分组快选：</span>` +
        groups
          .map((g) => {
            const count = visibleAccounts.filter((a) => (a.group || '默认分组') === g).length;
            return `<button type="button" class="group-pill" data-select-group="${esc(g)}">${esc(g)} (${count})</button>`;
          })
          .join('')
      : '';

  const container = document.getElementById('pub-account-selector');
  if (state.accounts.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="padding:18px;">
        <p>还没有绑定任何平台账号</p>
        <button type="button" class="btn btn-primary btn-sm" style="margin-top:10px;" id="btn-empty-add-acc">+ 先去添加账号</button>
      </div>
    `;
    return;
  }

  if (visibleAccounts.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="padding:18px;">
        <p>你勾选的目标平台暂无已绑定账号</p>
        <p class="muted-xs" style="margin-top:6px;">可先添加对应平台账号，或勾选上方“显示全部平台”选择其他账号</p>
      </div>
    `;
    return;
  }

  container.innerHTML = visibleAccounts
    .map((acc) => {
      const p = getPlatform(acc.platform);
      const checked = state.selectedAccountIds.has(acc.id);
      return `
        <label class="account-select-item ${checked ? 'checked' : ''}">
          <input type="checkbox" data-pub-account="${acc.id}" ${checked ? 'checked' : ''} />
          <span class="platform-pill" style="background:${p.badgeBg};color:${p.color};">${esc(p.shortName)}</span>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${esc(acc.nickname || acc.remark)}
            </div>
            <div class="muted-xs">${esc(acc.group || '默认分组')}</div>
          </div>
          <span class="status-badge status-${acc.status}">${STATUS_TEXT[acc.status] || acc.status}</span>
        </label>
      `;
    })
    .join('');
}

function openPublishModal(defaultScheduleLater = false) {
  if (state.contentType === 'video') {
    const readyVideos = state.videoItems.filter((v) => v.videoPath);
    if (readyVideos.length === 0) {
      toast('请先添加至少一个视频文件（或校验本地视频路径）', 'error');
      return;
    }
    document.getElementById('publish-modal-title').textContent =
      readyVideos.length > 1 ? `批量发布 ${readyVideos.length} 个视频 · 选择账号` : '选择发布账号';
    document.getElementById('publish-modal-summary').textContent =
      readyVideos.length > 1
        ? `即将批量分发 ${readyVideos.length} 个视频：${readyVideos.map((v) => v.title || v.videoName).join('、')}`
        : `即将分发视频：${readyVideos[0].title || readyVideos[0].videoName}`;
  } else {
    if (state.imageDraft.images.length === 0) {
      toast('图文发布请先至少上传 1 张图片', 'error');
      return;
    }
    document.getElementById('publish-modal-title').textContent = '发布图文/动态 · 选择账号';
    document.getElementById('publish-modal-summary').textContent = `即将分发图文：${state.imageDraft.title || '未命名动态'}（共 ${state.imageDraft.images.length} 张图片）`;
  }

  // 默认按本次勾选的“目标发布平台”自动过滤并勾选对应的在线账号
  const showAllCb = document.getElementById('pub-show-all-platforms');
  if (showAllCb) showAllCb.checked = false;
  const activeTargetSet = new Set(getActivePublishTargetPlatforms());
  if (activeTargetSet.size > 0) {
    const matchingAccounts = state.accounts.filter((a) => activeTargetSet.has(a.platform));
    const matchingOnline = matchingAccounts.filter((a) => a.status === 'online');
    state.selectedAccountIds = new Set((matchingOnline.length > 0 ? matchingOnline : matchingAccounts).map((a) => a.id));
  }

  const schedRadio = document.querySelector(`input[name="scheduleType"][value="${defaultScheduleLater ? 'later' : 'now'}"]`);
  if (schedRadio) schedRadio.checked = true;
  const dt = document.getElementById('pub-schedule-time');
  dt.style.display = defaultScheduleLater ? 'block' : 'none';
  if (defaultScheduleLater && !dt.value) {
    const soon = new Date(Date.now() + 30 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    dt.value = `${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}T${pad(soon.getHours())}:${pad(soon.getMinutes())}`;
  }

  renderPublishModalAccountList();
  document.getElementById('publish-modal').style.display = 'flex';
}

function closePublishModal() {
  document.getElementById('publish-modal').style.display = 'none';
}

// ---- Frame Picker Modal ----
function openFramePickerModal() {
  const item = getActiveItem();
  if (!item.videoUrl) {
    toast('当前视频是通过本机路径免拷贝导入的，无法直接预览截帧；可使用“上传封面”或拖拽导入视频后截帧', 'warn');
    return;
  }
  const player = document.getElementById('frame-video-player');
  player.src = item.videoUrl;
  document.getElementById('frame-modal').style.display = 'flex';
}

function closeFramePickerModal() {
  const player = document.getElementById('frame-video-player');
  player.pause();
  player.removeAttribute('src');
  document.getElementById('frame-modal').style.display = 'none';
}

async function captureFrameToCover(applyToAll = true) {
  const video = document.getElementById('frame-video-player');
  if (!video || !video.videoWidth) {
    toast('视频画面尚未加载完成，请稍候 1 秒再截取', 'warn');
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);

  const res = await api('/api/media/cover-base64', {
    method: 'POST',
    body: JSON.stringify({ dataUrl })
  });
  const item = getActiveItem();
  if (applyToAll) {
    item.coverPath = res.coverPath;
    item.coverUrl = res.coverUrl;
    toast('已设为全部平台默认封面！', 'success');
  } else {
    updateRightOverride({ coverPath: res.coverPath, coverUrl: res.coverUrl });
    toast(`已设为 ${getPlatform(state.activeRightPlatform).shortName} 专属封面！`, 'success');
  }
  closeFramePickerModal();
  renderPublishStudio();
}

// ---- Accounts, Drafts, Tasks, Settings Renderers ----
function renderAccounts() {
  const filtersEl = document.getElementById('account-platform-filters');
  const usedPlatformIds = new Set(state.accounts.map((a) => a.platform));
  const pills = [
    { id: 'all', label: `全部 (${state.accounts.length})` },
    ...CATEGORY_LABELS.map((cat) => {
      const catIds = new Set(state.platforms.filter((p) => (p.category || 'short_video') === cat.id).map((p) => p.id));
      const count = state.accounts.filter((a) => catIds.has(a.platform)).length;
      return { id: `cat:${cat.id}`, label: `${cat.label} (${count})` };
    }),
    ...state.platforms
      .filter((p) => usedPlatformIds.has(p.id))
      .map((p) => ({
        id: p.id,
        label: `${p.shortName} (${state.accounts.filter((a) => a.platform === p.id).length})`
      }))
  ];
  filtersEl.innerHTML = pills
    .map((pill) => `<button class="pill ${state.accountFilter === pill.id ? 'active' : ''}" data-acc-filter="${pill.id}">${esc(pill.label)}</button>`)
    .join('');

  let list = state.accounts;
  if (state.accountFilter.startsWith('cat:')) {
    const catId = state.accountFilter.slice(4);
    const catPlatformIds = new Set(state.platforms.filter((p) => (p.category || 'short_video') === catId).map((p) => p.id));
    list = state.accounts.filter((a) => catPlatformIds.has(a.platform));
  } else if (state.accountFilter !== 'all') {
    list = state.accounts.filter((a) => a.platform === state.accountFilter);
  }

  const grid = document.getElementById('accounts-grid');
  if (list.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        <p style="font-size:15px;font-weight:600;color:var(--text);">暂无账号</p>
        <p style="margin-top:6px;">点击右上角“添加新账号”，支持无限绑定 20 大国内外平台账号。</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map((acc) => {
      const p = getPlatform(acc.platform);
      const displayName = acc.nickname || acc.remark;
      return `
        <div class="account-card">
          <div class="account-card-top">
            <div class="account-avatar" style="background:${p.badgeBg};color:${p.color};">
              ${acc.avatar ? `<img src="${esc(acc.avatar)}" alt="" />` : esc(p.shortName.slice(0, 2))}
            </div>
            <div class="account-info">
              <div class="account-name-row">
                <span class="account-name">${esc(displayName)}</span>
                <span class="platform-pill" style="background:${p.badgeBg};color:${p.color};">${esc(p.shortName)}</span>
              </div>
              <div class="account-meta">
                备注：${esc(acc.remark)} · 分组：${esc(acc.group || '默认分组')}
                ${acc.proxy ? ` · <span style="color:var(--primary);font-weight:600;">🌐 独立代理</span>` : ''}
              </div>
              <div class="account-meta">上次检测：${fmtTime(acc.lastCheckedAt)}</div>
            </div>
            <span class="status-badge status-${acc.status}">${STATUS_TEXT[acc.status] || acc.status}</span>
          </div>

          <div class="workspace-shortcuts">
            <span class="muted-xs" style="align-self:center;">多标签后台直达：</span>
            <button class="btn btn-xs btn-secondary" data-ws="${acc.id}" data-section="home">主页</button>
            <button class="btn btn-xs btn-secondary" data-ws="${acc.id}" data-section="works">作品</button>
            <button class="btn btn-xs btn-secondary" data-ws="${acc.id}" data-section="data">数据</button>
            <button class="btn btn-xs btn-secondary" data-ws="${acc.id}" data-section="messages">评论/互动</button>
          </div>

          <div class="account-card-actions">
            ${
              acc.status === 'logging_in'
                ? `<button class="btn btn-sm btn-success" data-acc-confirm-login="${acc.id}">✅ 我已登录完成</button>
                   <button class="btn btn-sm btn-secondary" data-acc-cancel-login="${acc.id}">取消登录</button>`
                : `<button class="btn btn-sm btn-primary" data-acc-login="${acc.id}">📱 扫码登录/续期</button>
                   <button class="btn btn-sm btn-secondary" data-acc-check="${acc.id}">🔍 检测状态</button>`
            }
            <button class="btn btn-sm btn-ghost" data-acc-edit="${acc.id}">编辑</button>
            <button class="btn btn-sm btn-danger" style="margin-left:auto;" data-acc-del="${acc.id}">删除</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderDrafts() {
  const grid = document.getElementById('drafts-grid');
  if (state.drafts.length === 0) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">草稿箱空空如也，在「一键发布」中点击“保存草稿”即可保存。</div>`;
    return;
  }

  grid.innerHTML = state.drafts
    .map(
      (d) => `
      <div class="draft-card">
        <div class="draft-thumb">
          ${
            d.coverUrl
              ? `<img src="${esc(d.coverUrl)}" alt="" />`
              : d.contentType === 'image_text' && d.images?.[0]?.url
              ? `<img src="${esc(d.images[0].url)}" alt="" />`
              : `<span>${d.contentType === 'image_text' ? `🖼️ 图文 (${(d.images || []).length}张)` : `🎬 ${esc(d.videoName || '未关联视频')}`}</span>`
          }
        </div>
        <div class="draft-body">
          <div class="draft-title">${esc(d.title)}</div>
          <div class="draft-desc">${esc(d.description || '无简介')}</div>
          <div class="muted-xs">
            话题：${(d.tags || []).map((t) => `#${esc(t)}`).join(' ') || '无'}
          </div>
          <div class="draft-footer">
            <span class="muted-xs">${fmtTime(d.updatedAt)}</span>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-xs btn-danger" data-draft-del="${d.id}">删除</button>
              <button class="btn btn-xs btn-primary" data-draft-load="${d.id}">载入去发布</button>
            </div>
          </div>
        </div>
      </div>
    `
    )
    .join('');
}

function renderTasks() {
  document.querySelectorAll('#task-status-filters .pill').forEach((el) => {
    el.classList.toggle('active', el.dataset.filter === state.taskFilter);
  });

  const filtered = state.tasks.filter((t) => {
    if (state.taskFilter === 'all') return true;
    if (state.taskFilter === 'failed') return t.status === 'failed' || t.status === 'partial';
    return t.status === state.taskFilter;
  });

  document.getElementById('tasks-summary').textContent = `共显示 ${filtered.length} / ${state.tasks.length} 条任务`;

  const list = document.getElementById('tasks-list');
  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state">当前筛选条件下暂无任务记录</div>`;
    return;
  }

  list.innerHTML = filtered
    .map((t) => {
      const hasFailed = (t.items || []).some((i) => i.status === 'failed');
      return `
        <div class="task-card">
          <div class="task-header">
            <div>
              <div class="task-title">
                ${esc(t.title)}
                <span class="status-badge status-${t.status}" style="margin-left:8px;">${STATUS_TEXT[t.status] || t.status}</span>
              </div>
              <div class="task-sub">
                ${t.contentType === 'image_text' ? `🖼️ 图文（${(t.images || []).length}张图）` : `🎬 视频：${esc(t.videoName || t.videoPath)}`} · 模式：${t.publishMode === 'auto' ? '全自动发布' : '核对后手动发布'} · 创建于 ${fmtTime(t.createdAt)}
                ${t.scheduledAt ? ` · ⏰ 定时：${fmtTime(t.scheduledAt)}` : ''}
              </div>
            </div>
            <div style="display:flex;gap:8px;">
              ${t.status === 'scheduled' ? `<button class="btn btn-sm btn-primary" data-task-run="${t.id}">立即执行</button>` : ''}
              ${hasFailed && t.status !== 'running' ? `<button class="btn btn-sm btn-secondary" data-task-retry="${t.id}">🔄 仅重试失败账号</button>` : ''}
              <button class="btn btn-sm btn-ghost" data-task-del="${t.id}">删除记录</button>
            </div>
          </div>

          <div class="task-items">
            ${(t.items || [])
              .map((item) => {
                const p = getPlatform(item.platform);
                const logsHtml = (item.logs || [])
                  .map((l) => `<div class="log-line log-${l.level}">[${esc(l.time)}] ${esc(l.message)}</div>`)
                  .join('');
                return `
                  <div class="task-item-row">
                    <div class="task-item-top">
                      <div style="display:flex;align-items:center;gap:8px;">
                        <span class="platform-pill" style="background:${p.badgeBg};color:${p.color};">${esc(p.shortName)}</span>
                        <strong>${esc(item.accountName)}</strong>
                      </div>
                      <span class="status-badge status-${item.status}">${STATUS_TEXT[item.status] || item.status}</span>
                    </div>
                    <div class="task-item-msg">${esc(item.message || '')}</div>
                    ${logsHtml ? `<div class="task-logs">${logsHtml}</div>` : ''}
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderSettings() {
  const s = state.settings || {};
  const ai = s.aiConfig || {};
  document.getElementById('set-browser-path').value = s.browserPath || '';
  document.getElementById('set-concurrency').value = s.maxConcurrency || 2;
  document.getElementById('set-interval').value = s.publishIntervalSec ?? 8;
  document.getElementById('set-default-mode').value = s.defaultPublishMode || 'review';
  document.getElementById('set-engine-mode').value = s.publishEngineMode || 'electron';
  document.getElementById('set-minimize-tray').checked = s.minimizeToTray !== false;
  document.getElementById('set-keep-open-error').checked = Boolean(s.keepBrowserOpenOnError);
  document.getElementById('set-scheduler-enabled').checked = Boolean(s.schedulerEnabled);
  document.getElementById('set-headless-check').checked = Boolean(s.headlessCheck);
  document.getElementById('set-auto-check-update').checked = s.autoCheckUpdate !== false;
  document.getElementById('set-tag-presets').value = (s.tagPresets || []).join(', ');
  document.getElementById('set-ai-url').value = ai.baseUrl || 'https://api.deepseek.com/v1';
  document.getElementById('set-ai-model').value = ai.model || 'deepseek-chat';
  document.getElementById('set-ai-key').value = ai.apiKey || '';

  document.getElementById('detected-browsers-list').innerHTML =
    state.detectedBrowsers.length === 0
      ? `<span class="muted">未自动探测到浏览器，请手动填写路径</span>`
      : state.detectedBrowsers
          .map((b) => `<button type="button" class="btn btn-sm btn-secondary" data-use-browser="${esc(b.executablePath)}">使用 ${esc(b.name)}</button>`)
          .join('');

  document.getElementById('settings-adapters-list').innerHTML = CATEGORY_LABELS.map((cat, idx) => {
    const items = state.platforms.filter((p) => (p.category || 'short_video') === cat.id);
    if (items.length === 0) return '';
    return `
      <details class="adapter-group" ${idx === 0 ? 'open' : ''}>
        <summary class="adapter-group-summary">
          <span>${esc(cat.label)}</span>
          <span class="nav-count">${items.length} 个平台</span>
        </summary>
        <div class="adapter-group-body">
          ${items
            .map(
              (p) => `
              <div class="adapter-item">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <span class="platform-pill" style="background:${p.badgeBg};color:${p.color};">${esc(p.name)}</span>
                  <code>src/adapters/${esc(p.id)}.js</code>
                </div>
                <p class="muted-xs" style="margin-top:6px;">${esc(p.tips || '')}</p>
              </div>
            `
            )
            .join('')}
        </div>
      </details>
    `;
  }).join('');

  if (state.view === 'settings') {
    refreshCacheStats();
    renderUpdateIndicators();
  }
}

// ---- Auto Update UI ----
function renderUpdateIndicators() {
  const u = state.updateState;
  const ver = u?.currentVersion || state.appVersion || '1.2.1';
  const sidebarVer = document.getElementById('sidebar-version-label');
  const settingsVer = document.getElementById('settings-current-version');
  const sidebarBtn = document.getElementById('btn-sidebar-check-update');
  const settingsSummary = document.getElementById('settings-update-summary');

  if (sidebarVer) sidebarVer.textContent = `v${ver}`;
  if (settingsVer) settingsVer.textContent = `当前 v${ver}`;

  if (sidebarBtn) {
    if (u?.status === 'downloading') {
      sidebarBtn.classList.add('has-update');
      sidebarBtn.textContent = `下载中 ${u.percent || 0}%`;
    } else if (u?.status === 'downloaded' && u.hasUpdate) {
      sidebarBtn.classList.add('has-update');
      sidebarBtn.textContent = `安装 v${u.latestVersion}`;
    } else if (u?.hasUpdate) {
      sidebarBtn.classList.add('has-update');
      sidebarBtn.textContent = `新版本 v${u.latestVersion}`;
    } else {
      sidebarBtn.classList.remove('has-update');
      sidebarBtn.textContent = '检查更新';
    }
  }

  if (settingsSummary && u) {
    if (u.status === 'downloaded' && u.hasUpdate) {
      settingsSummary.textContent = `已下载新版本 v${u.latestVersion} 安装包，点击“检查更新”即可一键安装并重启升级。`;
    } else if (u.hasUpdate) {
      settingsSummary.textContent = `发现新版本 v${u.latestVersion}（当前 v${ver}），点击“检查更新”查看更新说明并一键升级。`;
    } else if (u.status === 'up_to_date') {
      settingsSummary.textContent = `当前 v${ver} 已是 GitHub Releases 最新版本（上次检查：${fmtTime(u.checkedAt)}）。`;
    }
  }
}

function renderUpdateModal() {
  const modal = document.getElementById('update-modal');
  if (!modal || modal.style.display === 'none') return;
  const u = state.updateState || { status: 'idle', currentVersion: state.appVersion };
  const ver = u.currentVersion || state.appVersion || '1.2.1';

  const badge = document.getElementById('update-version-badge');
  const pubAt = document.getElementById('update-published-at');
  const banner = document.getElementById('update-status-banner');
  const notes = document.getElementById('update-release-notes');
  const progWrap = document.getElementById('update-progress-wrap');
  const progBar = document.getElementById('update-progress-bar');
  const progText = document.getElementById('update-progress-text');
  const btnRecheck = document.getElementById('btn-update-recheck');
  const btnDownload = document.getElementById('btn-update-download');
  const btnInstall = document.getElementById('btn-update-install');

  badge.textContent = u.hasUpdate ? `当前 v${ver} → 最新 v${u.latestVersion}` : `当前版本 v${ver}`;
  pubAt.textContent = u.publishedAt ? `发布于 ${fmtTime(u.publishedAt)}` : '';

  banner.className = 'update-status-banner';
  progWrap.style.display = 'none';
  btnDownload.style.display = 'none';
  btnInstall.style.display = 'none';
  btnRecheck.disabled = u.status === 'checking' || u.status === 'downloading';

  if (u.status === 'checking') {
    banner.classList.add('info');
    banner.textContent = '正在连接 GitHub Releases 检查最新版本，请稍候...';
  } else if (u.status === 'up_to_date') {
    banner.classList.add('success');
    banner.textContent = `你当前使用的 v${ver} 已经是最新版本，无需更新。`;
  } else if (u.status === 'available') {
    banner.classList.add('info');
    const sizeTip = u.asset?.sizeMB ? `（安装包约 ${u.asset.sizeMB} MB）` : '';
    banner.textContent = `发现新版本 ${u.releaseName || `v${u.latestVersion}`}${sizeTip}！更新不会清除你的账号与草稿数据。`;
    if (u.asset?.downloadUrl) {
      btnDownload.style.display = 'inline-flex';
      btnDownload.disabled = false;
    }
  } else if (u.status === 'downloading') {
    banner.classList.add('info');
    banner.textContent = `正在后台高速下载 ${u.asset?.name || `v${u.latestVersion}`} 安装包...`;
    progWrap.style.display = 'block';
    progBar.style.width = `${u.percent || 0}%`;
    progText.textContent = `已下载 ${u.downloadedMB || 0} MB / ${u.totalMB || u.asset?.sizeMB || '?'} MB (${u.percent || 0}%)`;
  } else if (u.status === 'downloaded') {
    banner.classList.add('success');
    banner.textContent = `v${u.latestVersion} 安装包已下载完成！点击下方按钮将自动启动安装向导并关闭当前窗口。`;
    progWrap.style.display = 'block';
    progBar.style.width = '100%';
    progText.textContent = `下载完成：${u.asset?.name || ''}`;
    btnInstall.style.display = 'inline-flex';
  } else if (u.status === 'error') {
    banner.classList.add('error');
    banner.textContent = u.error || '检查更新失败，请稍后重试或前往 GitHub 手动下载。';
  } else {
    banner.textContent = '点击“重新检查”获取最新版本信息。';
  }

  if (u.releaseNotes) {
    notes.style.display = 'block';
    notes.textContent = u.releaseNotes;
  } else {
    notes.style.display = 'none';
  }
}

async function checkForUpdates({ silent = false } = {}) {
  try {
    const res = await api('/api/system/check-update', { method: 'POST' });
    state.updateState = res;
    renderUpdateIndicators();
    renderUpdateModal();
    if (silent && res.hasUpdate) {
      toast(`发现轻媒助手新版本 v${res.latestVersion}！点击左下角“新版本”即可一键更新`, 'info');
    }
    return res;
  } catch (err) {
    if (!silent) toast(err.message, 'error');
    return null;
  }
}

function openUpdateModal(triggerCheck = true) {
  const modal = document.getElementById('update-modal');
  modal.style.display = 'flex';
  renderUpdateModal();
  if (triggerCheck && state.updateState?.status !== 'downloading') {
    checkForUpdates({ silent: false });
  }
}

function closeUpdateModal() {
  document.getElementById('update-modal').style.display = 'none';
}

async function refreshCacheStats() {
  try {
    const stats = await api('/api/system/cache-stats');
    const el = document.getElementById('cache-size-label');
    if (el) el.textContent = `${stats.totalMB} MB`;
  } catch {
    // ignore
  }
}

// ---- Account Modal ----
function openAccountModal(account = null, presetPlatform = 'douyin') {
  const modal = document.getElementById('account-modal');
  const isEdit = Boolean(account);
  document.getElementById('account-modal-title').textContent = isEdit ? '编辑账号信息' : '添加平台账号';
  document.getElementById('modal-account-id').value = isEdit ? account.id : '';
  document.getElementById('modal-account-nickname-group').style.display = isEdit ? 'block' : 'none';
  document.getElementById('modal-account-nickname').value = isEdit ? account.nickname || '' : '';
  document.getElementById('modal-account-remark').value = isEdit ? account.remark : '';
  document.getElementById('modal-account-group').value = isEdit ? account.group || '默认分组' : '默认分组';
  document.getElementById('modal-account-proxy').value = isEdit ? account.proxy || '' : '';
  document.getElementById('modal-platform-group').style.display = isEdit ? 'none' : 'block';
  document.getElementById('modal-auto-login-wrap').style.display = isEdit ? 'none' : 'block';

  state.modalSelectedPlatform = isEdit ? account.platform : presetPlatform;
  renderModalPlatforms();
  modal.style.display = 'flex';
}

function closeAccountModal() {
  document.getElementById('account-modal').style.display = 'none';
}

function renderModalPlatforms() {
  document.getElementById('modal-platform-grid').innerHTML = CATEGORY_LABELS.map((cat) => {
    const items = state.platforms.filter((p) => (p.category || 'short_video') === cat.id);
    return `
      <div class="modal-cat-section">
        <div class="platform-cat-title">${esc(cat.label)}</div>
        <div class="platform-select-grid-inner">
          ${items
            .map(
              (p) => `
              <div class="platform-option ${state.modalSelectedPlatform === p.id ? 'selected' : ''}" data-modal-platform="${p.id}">
                ${esc(p.shortName)}
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;
  }).join('');
}

function syncModeCardStyles() {
  const val = document.querySelector('input[name="publishMode"]:checked')?.value || 'review';
  document.getElementById('mode-card-review').classList.toggle('selected', val === 'review');
  document.getElementById('mode-card-auto').classList.toggle('selected', val === 'auto');
}

function addTag(raw) {
  const clean = String(raw || '').trim().replace(/^#+/, '');
  if (!clean) return;
  const item = getActiveItem();
  item.tags = item.tags || [];
  if (!item.tags.includes(clean)) {
    item.tags.push(clean);
    renderPublishStudio();
  }
}

async function uploadMultipleVideos(fileList, replaceCurrent = false) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|mkv|avi|flv|webm)$/i.test(f.name));
  if (files.length === 0) return;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    toast(`正在导入视频 (${i + 1}/${files.length})：${file.name}...`, 'info');
    const fd = new FormData();
    fd.append('file', file);
    const res = await api('/api/media/video', { method: 'POST', body: fd });
    const defaultTitle = (res.videoName || '').replace(/\.[^.]+$/, '').slice(0, 30);

    const active = getActiveItem();
    let targetItem = active;
    if (i === 0 && (replaceCurrent || !active.videoPath)) {
      active.videoPath = res.videoPath;
      active.videoName = res.videoName;
      active.videoUrl = res.videoUrl;
      active.originalVideoPath = '';
      active.originalVideoName = '';
      active.originalVideoUrl = '';
      active.mixedBgmTitle = '';
      active.videoMeta = null;
      if (!active.title) active.title = defaultTitle;
      if (!active.description) active.description = defaultTitle;
      targetItem = active;
    } else {
      const next = createEmptyPublishItem(state.settings.platformPreferences);
      next.videoPath = res.videoPath;
      next.videoName = res.videoName;
      next.videoUrl = res.videoUrl;
      next.title = defaultTitle;
      next.description = defaultTitle;
      state.videoItems.push(next);
      state.activeVideoIndex = state.videoItems.length - 1;
      targetItem = next;
    }

    // 自动探测视频真实宽高与横竖屏比例，并智能匹配目标平台
    const meta = await probeVideoMetadata(res.videoUrl);
    if (meta) {
      targetItem.videoMeta = meta;
      if (!targetItem.targetPlatformsCustomized) {
        targetItem.targetPlatforms = computeDefaultTargetPlatforms('video', meta);
      }
    }
    renderPublishStudio();
  }
  const activeMeta = getActiveItem().videoMeta;
  if (files.length === 1 && activeMeta) {
    const ori = activeMeta.orientation === 'landscape' ? '横屏' : activeMeta.orientation === 'portrait' ? '竖屏' : '方形';
    toast(`已导入视频（${ori} ${activeMeta.ratioLabel}，${activeMeta.width}×${activeMeta.height}），已自动匹配适配平台！`, 'success');
  } else {
    toast(`已成功导入 ${files.length} 个视频！`, 'success');
  }
}

async function triggerAIRewrite(btnEl) {
  const item = getActiveItem();
  if (!item.title && !item.description) {
    toast('请先填写标题或简介，AI 才能为你改写各平台专属文案', 'warn');
    return;
  }
  const selectedTargets = ensureTargetPlatforms(item, state.contentType);
  const boundPlatforms = [...new Set(state.accounts.map((a) => a.platform))];
  const targetPlatforms =
    selectedTargets.length > 0
      ? selectedTargets
      : boundPlatforms.length > 0
      ? boundPlatforms
      : ['douyin', 'kuaishou', 'channels', 'xiaohongshu', 'bilibili'];

  const oldText = btnEl.textContent;
  btnEl.disabled = true;
  btnEl.textContent = '✨ AI 改写中...';
  try {
    const res = await api('/api/ai/rewrite', {
      method: 'POST',
      body: JSON.stringify({
        title: item.title,
        description: item.description,
        tags: item.tags || [],
        platforms: targetPlatforms
      })
    });
    item.platformOverrides = item.platformOverrides || {};
    for (const [pid, ov] of Object.entries(res.overrides || {})) {
      item.platformOverrides[pid] = {
        ...(item.platformOverrides[pid] || {}),
        ...ov
      };
    }
    renderPublishStudio();
    toast(`✨ 已为 ${Object.keys(res.overrides || {}).length} 个平台生成专属文案，点击右侧平台图标可逐一查看！`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btnEl.disabled = false;
    btnEl.textContent = oldText;
  }
}

// ---- Events Binding ----
function bindEvents() {
  document.getElementById('nav-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item');
    if (btn) switchView(btn.dataset.view);
  });

  document.body.addEventListener('click', async (e) => {
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      switchView(jump.dataset.jump);
      return;
    }

    const addPlat = e.target.closest('[data-add-platform]');
    if (addPlat) {
      openAccountModal(null, addPlat.dataset.addPlatform);
      return;
    }

    const modalPlat = e.target.closest('[data-modal-platform]');
    if (modalPlat) {
      state.modalSelectedPlatform = modalPlat.dataset.modalPlatform;
      renderModalPlatforms();
      return;
    }

    const railBtn = e.target.closest('[data-rail-platform]');
    if (railBtn) {
      state.activeRightPlatform = railBtn.dataset.railPlatform;
      renderRightPlatformRail();
      renderRightPlatformSettings();
      return;
    }

    const togglePlatBtn = e.target.closest('[data-toggle-target-platform]');
    if (togglePlatBtn && !togglePlatBtn.disabled) {
      const pid = togglePlatBtn.dataset.toggleTargetPlatform;
      const item = getActiveItem();
      const list = new Set(ensureTargetPlatforms(item, state.contentType));
      if (list.has(pid)) {
        list.delete(pid);
      } else {
        list.add(pid);
        state.activeRightPlatform = pid;
      }
      item.targetPlatforms = [...list];
      item.targetPlatformsCustomized = true;
      renderTargetPlatformsPanel();
      renderRightPlatformRail();
      renderRightPlatformSettings();
      return;
    }

    const platPresetBtn = e.target.closest('[data-plat-preset]');
    if (platPresetBtn) {
      const preset = platPresetBtn.dataset.platPreset;
      const item = getActiveItem();
      const compatAll = state.platforms
        .filter((p) => isPlatformCompatible(p.id, state.contentType))
        .map((p) => p.id);
      const boundCompat = getBoundPlatformIds().filter((pid) => compatAll.includes(pid));
      const pool = boundCompat.length > 0 ? boundCompat : compatAll;

      let next = [];
      if (preset === 'clear') {
        next = [];
      } else if (preset === 'all') {
        next = compatAll;
      } else if (preset === 'bound') {
        next = boundCompat;
        if (next.length === 0) toast('当前暂无已绑定且支持该类型的平台，已清空选择', 'info');
      } else if (preset === 'smart') {
        next = computeDefaultTargetPlatforms(state.contentType, item.videoMeta);
      } else if (preset === 'landscape') {
        next = pool.filter((pid) => {
          const pref = getRule(pid).preferredAspect || 'both';
          return pref === 'landscape' || pref === 'both';
        });
      } else if (preset === 'portrait') {
        next = pool.filter((pid) => {
          const pref = getRule(pid).preferredAspect || 'both';
          return pref === 'portrait' || pref === 'both';
        });
      }
      item.targetPlatforms = [...new Set(next)];
      item.targetPlatformsCustomized = true;
      if (item.targetPlatforms.length > 0 && !item.targetPlatforms.includes(state.activeRightPlatform)) {
        state.activeRightPlatform = item.targetPlatforms[0];
      }
      renderTargetPlatformsPanel();
      renderRightPlatformRail();
      renderRightPlatformSettings();
      return;
    }

    const typeTab = e.target.closest('[data-content-type]');
    if (typeTab) {
      state.contentType = typeTab.dataset.contentType;
      const item = getActiveItem();
      const validTargets = ensureTargetPlatforms(item, state.contentType);
      if (validTargets.length > 0 && !isPlatformCompatible(state.activeRightPlatform, state.contentType)) {
        state.activeRightPlatform = validTargets[0];
      }
      renderPublishStudio();
      return;
    }

    const vTabClose = e.target.closest('[data-video-tab-close]');
    if (vTabClose) {
      e.stopPropagation();
      const idx = Number(vTabClose.dataset.videoTabClose);
      state.videoItems.splice(idx, 1);
      if (state.activeVideoIndex >= state.videoItems.length) {
        state.activeVideoIndex = Math.max(0, state.videoItems.length - 1);
      }
      renderPublishStudio();
      return;
    }

    const vTab = e.target.closest('[data-video-tab]');
    if (vTab) {
      state.activeVideoIndex = Number(vTab.dataset.videoTab);
      renderPublishStudio();
      return;
    }

    const accFilter = e.target.closest('[data-acc-filter]');
    if (accFilter) {
      state.accountFilter = accFilter.dataset.accFilter;
      renderAccounts();
      return;
    }

    const taskFilter = e.target.closest('#task-status-filters .pill');
    if (taskFilter) {
      state.taskFilter = taskFilter.dataset.filter;
      renderTasks();
      return;
    }

    const presetTag = e.target.closest('[data-preset-tag]');
    if (presetTag) {
      addTag(presetTag.dataset.presetTag);
      return;
    }

    const removeTag = e.target.closest('[data-remove-tag]');
    if (removeTag) {
      getActiveItem().tags.splice(Number(removeTag.dataset.removeTag), 1);
      renderPublishStudio();
      return;
    }

    if (e.target.closest('#btn-grid-add-images')) {
      document.getElementById('images-file-input').click();
      return;
    }

    const imgLeft = e.target.closest('[data-img-left]');
    if (imgLeft) {
      const i = Number(imgLeft.dataset.imgLeft);
      const arr = state.imageDraft.images;
      [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      renderImagesGrid();
      return;
    }

    const imgRight = e.target.closest('[data-img-right]');
    if (imgRight) {
      const i = Number(imgRight.dataset.imgRight);
      const arr = state.imageDraft.images;
      [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
      renderImagesGrid();
      return;
    }

    const imgDel = e.target.closest('[data-img-del]');
    if (imgDel) {
      state.imageDraft.images.splice(Number(imgDel.dataset.imgDel), 1);
      renderImagesGrid();
      return;
    }

    const groupBtn = e.target.closest('[data-select-group]');
    if (groupBtn) {
      const groupName = groupBtn.dataset.selectGroup;
      const showAll = Boolean(document.getElementById('pub-show-all-platforms')?.checked);
      const targetSet = new Set(getActivePublishTargetPlatforms());
      const pool =
        showAll || targetSet.size === 0
          ? state.accounts
          : state.accounts.filter((a) => targetSet.has(a.platform));
      const groupAccs = pool.filter((a) => (a.group || '默认分组') === groupName);
      const allSelected = groupAccs.every((a) => state.selectedAccountIds.has(a.id));
      for (const a of groupAccs) {
        if (allSelected) state.selectedAccountIds.delete(a.id);
        else state.selectedAccountIds.add(a.id);
      }
      renderPublishModalAccountList();
      return;
    }

    const seekBtn = e.target.closest('[data-seek-pct]');
    if (seekBtn) {
      const video = document.getElementById('frame-video-player');
      if (video && video.duration) {
        video.currentTime = video.duration * Number(seekBtn.dataset.seekPct);
      }
      return;
    }

    const musicStyleBtn = e.target.closest('[data-music-style]');
    if (musicStyleBtn) {
      document.getElementById('music-query-input').value = musicStyleBtn.dataset.musicStyle;
      return;
    }

    const aiPreset = e.target.closest('[data-ai-preset]');
    if (aiPreset) {
      const presets = {
        deepseek: { url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
        qwen: { url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
        kimi: { url: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
        ollama: { url: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' }
      };
      const picked = presets[aiPreset.dataset.aiPreset];
      if (picked) {
        document.getElementById('set-ai-url').value = picked.url;
        document.getElementById('set-ai-model').value = picked.model;
        toast('已填入推荐 API 地址和模型名，请补充你的 API Key 后点击保存', 'info');
      }
      return;
    }

    if (e.target.id === 'btn-empty-add-acc') {
      closePublishModal();
      openAccountModal();
      return;
    }

    const useBrowser = e.target.closest('[data-use-browser]');
    if (useBrowser) {
      document.getElementById('set-browser-path').value = useBrowser.dataset.useBrowser;
      toast('已填入浏览器路径，别忘了点“保存全部设置”', 'info');
      return;
    }

    // Account actions
    const loginBtn = e.target.closest('[data-acc-login]');
    if (loginBtn) {
      try {
        await api(`/api/accounts/${loginBtn.dataset.accLogin}/login`, { method: 'POST' });
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const confirmLoginBtn = e.target.closest('[data-acc-confirm-login]');
    if (confirmLoginBtn) {
      try {
        await api(`/api/accounts/${confirmLoginBtn.dataset.accConfirmLogin}/confirm-login`, { method: 'POST' });
        toast('正在校验并保存登录状态...', 'info');
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const cancelLoginBtn = e.target.closest('[data-acc-cancel-login]');
    if (cancelLoginBtn) {
      try {
        await api(`/api/accounts/${cancelLoginBtn.dataset.accCancelLogin}/cancel-login`, { method: 'POST' });
        toast('已取消扫码登录', 'info');
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const checkBtn = e.target.closest('[data-acc-check]');
    if (checkBtn) {
      try {
        toast('正在检测登录态...', 'info');
        const updated = await api(`/api/accounts/${checkBtn.dataset.accCheck}/check`, { method: 'POST' });
        toast(`检测完成：${updated.nickname || updated.remark} 当前${STATUS_TEXT[updated.status]}`, updated.status === 'online' ? 'success' : 'warn');
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const wsBtn = e.target.closest('[data-ws]');
    if (wsBtn) {
      try {
        await api(`/api/accounts/${wsBtn.dataset.ws}/workspace`, {
          method: 'POST',
          body: JSON.stringify({ section: wsBtn.dataset.section })
        });
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const editBtn = e.target.closest('[data-acc-edit]');
    if (editBtn) {
      const acc = state.accounts.find((a) => a.id === editBtn.dataset.accEdit);
      if (acc) openAccountModal(acc);
      return;
    }

    const delAccBtn = e.target.closest('[data-acc-del]');
    if (delAccBtn) {
      if (!confirm('确定删除该账号及其本地隔离会话数据吗？')) return;
      try {
        await api(`/api/accounts/${delAccBtn.dataset.accDel}`, { method: 'DELETE' });
        toast('账号已删除', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    // Draft actions
    const loadDraftBtn = e.target.closest('[data-draft-load]');
    if (loadDraftBtn) {
      const d = state.drafts.find((x) => x.id === loadDraftBtn.dataset.draftLoad);
      if (!d) return;
      state.contentType = d.contentType === 'image_text' ? 'image_text' : 'video';
      if (state.contentType === 'image_text') {
        state.imageDraft = {
          draftId: d.id,
          title: d.title || '',
          description: d.description || '',
          tags: [...(d.tags || [])],
          images: [...(d.images || [])],
          coverPath: d.coverPath || '',
          coverUrl: d.coverUrl || '',
          targetPlatforms: Array.isArray(d.targetPlatforms) ? [...d.targetPlatforms] : null,
          targetPlatformsCustomized: Array.isArray(d.targetPlatforms),
          platformOverrides: JSON.parse(JSON.stringify(d.platformOverrides || {}))
        };
      } else {
        const loaded = createEmptyPublishItem();
        loaded.draftId = d.id;
        loaded.title = d.title || '';
        loaded.description = d.description || '';
        loaded.tags = [...(d.tags || [])];
        loaded.videoPath = d.videoPath || '';
        loaded.videoName = d.videoName || '';
        loaded.videoUrl = d.videoUrl || '';
        loaded.coverPath = d.coverPath || '';
        loaded.coverUrl = d.coverUrl || '';
        loaded.targetPlatforms = Array.isArray(d.targetPlatforms) ? [...d.targetPlatforms] : null;
        loaded.targetPlatformsCustomized = Array.isArray(d.targetPlatforms);
        loaded.platformOverrides = JSON.parse(JSON.stringify(d.platformOverrides || {}));
        state.videoItems[state.activeVideoIndex] = loaded;
      }
      state.selectedAccountIds = new Set(d.accountIds || []);
      switchView('publish');
      toast('已载入草稿到发布工作台', 'success');
      return;
    }

    const delDraftBtn = e.target.closest('[data-draft-del]');
    if (delDraftBtn) {
      if (!confirm('确定删除这条草稿吗？')) return;
      await api(`/api/drafts/${delDraftBtn.dataset.draftDel}`, { method: 'DELETE' });
      state.drafts = state.drafts.filter((d) => d.id !== delDraftBtn.dataset.draftDel);
      renderAll();
      toast('草稿已删除', 'success');
      return;
    }

    // Task actions
    const retryBtn = e.target.closest('[data-task-retry]');
    if (retryBtn) {
      try {
        await api(`/api/tasks/${retryBtn.dataset.taskRetry}/retry`, { method: 'POST' });
        toast('已重新启动失败账号的重试任务', 'info');
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const runNowBtn = e.target.closest('[data-task-run]');
    if (runNowBtn) {
      try {
        await api(`/api/tasks/${runNowBtn.dataset.taskRun}/run-now`, { method: 'POST' });
        toast('已立即启动该定时任务', 'info');
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const delTaskBtn = e.target.closest('[data-task-del]');
    if (delTaskBtn) {
      if (!confirm('确定删除该发布记录吗？')) return;
      await api(`/api/tasks/${delTaskBtn.dataset.taskDel}`, { method: 'DELETE' });
      state.tasks = state.tasks.filter((t) => t.id !== delTaskBtn.dataset.taskDel);
      renderAll();
      return;
    }
  });

  // Topbar quick buttons
  document.getElementById('btn-quick-add-account').addEventListener('click', () => openAccountModal());
  document.getElementById('btn-open-add-account').addEventListener('click', () => openAccountModal());
  document.getElementById('btn-quick-publish').addEventListener('click', () => switchView('publish'));

  document.getElementById('btn-check-all-accounts').addEventListener('click', async () => {
    try {
      await api('/api/accounts/check-all', { method: 'POST' });
      toast('已开始顺序检测所有账号登录态，请稍候...', 'info');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Account Modal
  document.getElementById('account-modal-close').addEventListener('click', closeAccountModal);
  document.getElementById('account-modal-cancel').addEventListener('click', closeAccountModal);
  document.getElementById('account-modal-save').addEventListener('click', async () => {
    const id = document.getElementById('modal-account-id').value;
    const nickname = document.getElementById('modal-account-nickname').value.trim();
    const remark = document.getElementById('modal-account-remark').value.trim();
    const group = document.getElementById('modal-account-group').value.trim() || '默认分组';
    const proxy = document.getElementById('modal-account-proxy').value.trim();
    try {
      if (id) {
        await api(`/api/accounts/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ nickname, remark, group, proxy })
        });
        toast('账号信息已更新', 'success');
      } else {
        const created = await api('/api/accounts', {
          method: 'POST',
          body: JSON.stringify({ platform: state.modalSelectedPlatform, remark, group, proxy })
        });
        toast('账号创建成功', 'success');
        if (document.getElementById('modal-auto-login').checked) {
          switchView('accounts');
          await api(`/api/accounts/${created.id}/login`, { method: 'POST' });
        }
      }
      closeAccountModal();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Video upload & batch buttons
  const videoInput = document.getElementById('video-file-input');
  let replaceCurrentVideoFlag = false;

  document.getElementById('video-dropzone').addEventListener('click', () => {
    replaceCurrentVideoFlag = true;
    videoInput.click();
  });
  document.getElementById('btn-change-video').addEventListener('click', () => {
    replaceCurrentVideoFlag = true;
    videoInput.click();
  });
  document.getElementById('btn-add-more-videos').addEventListener('click', () => {
    replaceCurrentVideoFlag = false;
    videoInput.click();
  });

  videoInput.addEventListener('change', async () => {
    try {
      await uploadMultipleVideos(videoInput.files, replaceCurrentVideoFlag);
    } catch (err) {
      toast(err.message, 'error');
    }
    videoInput.value = '';
  });

  const dropzone = document.getElementById('video-dropzone');
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', async (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    try {
      await uploadMultipleVideos(e.dataTransfer?.files, true);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.getElementById('btn-reveal-file').addEventListener('click', async () => {
    const item = getActiveItem();
    if (!item.videoPath) return;
    try {
      await api('/api/system/reveal-file', {
        method: 'POST',
        body: JSON.stringify({ path: item.videoPath })
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.getElementById('btn-clear-current-video').addEventListener('click', () => {
    const item = getActiveItem();
    item.videoPath = '';
    item.videoName = '';
    item.videoUrl = '';
    item.originalVideoPath = '';
    item.originalVideoName = '';
    item.originalVideoUrl = '';
    item.mixedBgmTitle = '';
    item.videoMeta = null;
    renderPublishStudio();
  });

  document.getElementById('btn-restore-orig-video').addEventListener('click', () => {
    const item = getActiveItem();
    if (!item.originalVideoPath) return;
    item.videoPath = item.originalVideoPath;
    item.videoName = item.originalVideoName;
    item.videoUrl = item.originalVideoUrl;
    item.originalVideoPath = '';
    item.originalVideoName = '';
    item.originalVideoUrl = '';
    item.mixedBgmTitle = '';
    renderPublishStudio();
    toast('已还原为未混音的原视频！', 'info');
  });

  document.getElementById('btn-validate-path').addEventListener('click', async () => {
    const rawPath = document.getElementById('pub-video-path').value.trim();
    try {
      const res = await api('/api/media/validate-path', {
        method: 'POST',
        body: JSON.stringify({ path: rawPath })
      });
      const item = getActiveItem();
      item.videoPath = res.videoPath;
      item.videoName = res.videoName;
      item.videoUrl = '';
      item.videoMeta = null;
      if (!item.title) item.title = res.videoName.replace(/\.[^.]+$/, '').slice(0, 30);
      renderPublishStudio();
      toast(`路径有效：${res.videoName}（${(res.size / 1024 / 1024).toFixed(1)} MB）`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 批量同步标题 / 简介 / 话题（易媒同款 VIP 效率工具免费用）
  document.getElementById('btn-batch-title').addEventListener('click', () => {
    const curr = getActiveItem();
    if (!curr.title) return toast('请先在当前视频填写一个标题', 'warn');
    state.videoItems.forEach((v) => (v.title = curr.title));
    toast(`已将当前标题批量同步至全部 ${state.videoItems.length} 个视频`, 'success');
    renderPublishStudio();
  });

  document.getElementById('btn-batch-desc').addEventListener('click', () => {
    const curr = getActiveItem();
    state.videoItems.forEach((v) => (v.description = curr.description));
    toast(`已将当前简介批量同步至全部 ${state.videoItems.length} 个视频`, 'success');
  });

  document.getElementById('btn-batch-tags').addEventListener('click', () => {
    const curr = getActiveItem();
    state.videoItems.forEach((v) => (v.tags = [...(curr.tags || [])]));
    toast(`已将当前话题批量同步至全部 ${state.videoItems.length} 个视频`, 'success');
  });

  document.getElementById('btn-ai-rewrite').addEventListener('click', (e) => triggerAIRewrite(e.currentTarget));
  document.getElementById('btn-ai-rewrite-img').addEventListener('click', (e) => triggerAIRewrite(e.currentTarget));

  // Center text inputs
  document.getElementById('pub-title').addEventListener('input', (e) => {
    getActiveItem().title = e.target.value;
    updateCounters();
    renderRightPlatformSettings();
  });
  document.getElementById('pub-desc').addEventListener('input', (e) => {
    getActiveItem().description = e.target.value;
    updateCounters();
    renderRightPlatformSettings();
  });
  document.getElementById('pub-tag-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(e.target.value);
      e.target.value = '';
    }
  });

  // Images upload
  const imgInput = document.getElementById('images-file-input');
  imgInput.addEventListener('change', async () => {
    const files = Array.from(imgInput.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    const remain = Math.max(0, 35 - state.imageDraft.images.length);
    if (remain === 0) return toast('最多支持上传 35 张图片', 'warn');
    const fd = new FormData();
    files.slice(0, remain).forEach((f) => fd.append('files', f));
    try {
      toast(`正在上传 ${Math.min(files.length, remain)} 张图片...`, 'info');
      const res = await api('/api/media/images', { method: 'POST', body: fd });
      state.imageDraft.images.push(...(res.images || []));
      renderImagesGrid();
      toast('图片已添加！', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    imgInput.value = '';
  });

  // Right platform settings bindings (dynamic per-platform fields)
  document.getElementById('right-platform-title').addEventListener('input', (e) => {
    const pid = state.activeRightPlatform;
    const rule = getRule(pid);
    document.getElementById('right-title-counter').textContent = `${e.target.value.length}/${rule.titleMax || 30}`;
    updateRightOverride({ title: e.target.value });
    renderRightPlatformSettings();
  });
  document.getElementById('right-platform-desc').addEventListener('input', (e) => {
    updateRightOverride({ description: e.target.value });
    renderRightPlatformSettings();
  });
  document.getElementById('right-platform-tags').addEventListener('input', (e) => {
    const tags = e.target.value
      .split(/[,，]/)
      .map((t) => t.trim().replace(/^#+/, ''))
      .filter(Boolean);
    updateRightOverride({ tags });
    renderRightPlatformSettings();
  });

  const dynContainer = document.getElementById('right-platform-dynamic-fields');
  const handleDynField = (e) => {
    const el = e.target.closest('[data-dyn-key]');
    if (!el) return;
    const key = el.dataset.dynKey;
    const type = el.dataset.dynType;
    const val = type === 'checkbox' ? el.checked : el.value;
    updateRightOverride({ [key]: val });
  };
  dynContainer.addEventListener('input', handleDynField);
  dynContainer.addEventListener('change', handleDynField);

  document.getElementById('right-remember-pref').addEventListener('change', (e) => {
    const pid = state.activeRightPlatform;
    const item = getActiveItem();
    item.platformOverrides = item.platformOverrides || {};
    const current = { ...(item.platformOverrides[pid] || {}), remember: e.target.checked };
    // 把当前界面上所有动态字段值一并收集保存
    dynContainer.querySelectorAll('[data-dyn-key]').forEach((el) => {
      const k = el.dataset.dynKey;
      const t = el.dataset.dynType;
      if (t === 'checkbox') current[k] = el.checked;
      else if (t === 'radio') {
        if (el.checked) current[k] = el.value;
      } else current[k] = el.value;
    });
    item.platformOverrides[pid] = current;
    savePlatformPreference(pid, current);
    toast(e.target.checked ? `已记住 ${getPlatform(pid).shortName} 的全部专属发布参数` : '已取消记住该平台设置', 'info');
  });

  document.getElementById('btn-reset-platform-setting').addEventListener('click', () => {
    const item = getActiveItem();
    if (item.platformOverrides) {
      delete item.platformOverrides[state.activeRightPlatform];
    }
    renderPublishStudio();
    toast('已恢复该平台默认设置', 'info');
  });

  document.getElementById('right-platform-enabled').addEventListener('change', (e) => {
    const pid = state.activeRightPlatform;
    const item = getActiveItem();
    const list = new Set(ensureTargetPlatforms(item, state.contentType));
    if (e.target.checked && isPlatformCompatible(pid, state.contentType)) {
      list.add(pid);
    } else {
      list.delete(pid);
    }
    item.targetPlatforms = [...list];
    item.targetPlatformsCustomized = true;
    renderTargetPlatformsPanel();
    renderRightPlatformRail();
  });

  document.getElementById('btn-batch-platforms').addEventListener('click', () => {
    const activeTargets = [...ensureTargetPlatforms(getActiveItem(), 'video')];
    for (const v of state.videoItems) {
      v.targetPlatforms = [...activeTargets];
      v.targetPlatformsCustomized = true;
    }
    toast(`已将当前勾选的 ${activeTargets.length} 个目标平台同步到全部 ${state.videoItems.length} 个视频`, 'success');
  });

  // Cover upload & Frame picker modal
  const coverInput = document.getElementById('cover-file-input');
  document.getElementById('btn-upload-cover').addEventListener('click', () => coverInput.click());
  document.getElementById('btn-clear-cover').addEventListener('click', () => {
    const item = getActiveItem();
    if (item.platformOverrides?.[state.activeRightPlatform]?.coverUrl) {
      updateRightOverride({ coverPath: '', coverUrl: '' });
    } else {
      item.coverPath = '';
      item.coverUrl = '';
    }
    renderPublishStudio();
  });
  coverInput.addEventListener('change', async () => {
    const file = coverInput.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api('/api/media/cover', { method: 'POST', body: fd });
      const item = getActiveItem();
      if (!item.coverUrl) {
        item.coverPath = res.coverPath;
        item.coverUrl = res.coverUrl;
      } else {
        updateRightOverride({ coverPath: res.coverPath, coverUrl: res.coverUrl });
      }
      renderPublishStudio();
      toast('封面已上传！', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    coverInput.value = '';
  });

  document.getElementById('btn-open-frame-picker').addEventListener('click', openFramePickerModal);
  document.getElementById('btn-right-capture').addEventListener('click', openFramePickerModal);
  document.getElementById('frame-modal-close').addEventListener('click', closeFramePickerModal);
  document.getElementById('frame-modal-cancel').addEventListener('click', closeFramePickerModal);
  document.getElementById('btn-capture-current-platform').addEventListener('click', () => captureFrameToCover(false));
  document.getElementById('btn-capture-all-platforms').addEventListener('click', () => captureFrameToCover(true));

  // Music picker modal（按当前平台定制专属分类与热歌榜 + 实时搜歌 + 双引擎试听 + 本地曲库）
  const musicModalState = {
    platform: 'douyin',
    purpose: 'platform', // 'platform' | 'mix' | 'slideshow'
    accountId: '',
    categories: [],
    activeCategory: '',
    tracks: [],
    playingId: null,
    pickedTrack: null
  };

  // 全平台视频 BGM 混音状态
  const bgmMixState = {
    music: null
  };

  // 图集 + 配乐转轮播视频状态
  const slideshowState = {
    music: null,
    result: null
  };

  function updateSlideshowSummary() {
    const imgs = state.imageDraft.images || [];
    const perDur = Number(document.getElementById('slideshow-per-dur')?.value || 2.5);
    const trans = document.getElementById('slideshow-transition')?.value || 'fade';
    const transDur = imgs.length > 1 && trans !== 'none' ? Math.min(0.5, perDur * 0.35) : 0;
    const estDur =
      imgs.length === 0
        ? 0
        : imgs.length === 1
        ? Math.max(4, perDur)
        : Number((imgs.length * perDur - (imgs.length - 1) * transDur).toFixed(1));
    const el = document.getElementById('slideshow-summary');
    if (el) {
      el.innerHTML = `当前图集共 <strong>${imgs.length} 张图片</strong>，预计生成约 <strong>${estDur} 秒</strong> 带背景音乐的 MP4 轮播短视频；生成后可一键载入「发视频」工作台，分发给微信视频号、快手、小红书、B站、企鹅号等所有平台！`;
    }
  }

  function renderSlideshowModal() {
    updateSlideshowSummary();
    const m = slideshowState.music;
    const titleEl = document.getElementById('slideshow-music-title');
    const subEl = document.getElementById('slideshow-music-sub');
    const audioEl = document.getElementById('slideshow-music-audio');
    const clearBtn = document.getElementById('btn-slideshow-clear-music');

    if (m && (m.query || m.fileName)) {
      titleEl.textContent = m.artist ? `${m.query} - ${m.artist}` : m.query || m.fileName;
      subEl.textContent = m.filePath ? `本地音频：${m.fileName || m.query}` : '在线曲库音频（合成时自动拉取并写入视频音轨）';
      clearBtn.style.display = 'inline-block';
      const src = m.previewUrl || m.fileUrl || '';
      if (src) {
        audioEl.style.display = 'block';
        const full = src.startsWith('http') ? src : new URL(src, location.origin).href;
        if (audioEl.src !== full) audioEl.src = full;
      } else {
        audioEl.style.display = 'none';
      }
    } else {
      titleEl.textContent = '暂未选择背景音乐（将生成静音轮播）';
      subEl.textContent = '支持直接从抖音热门曲库挑歌，或上传本地 MP3/WAV';
      clearBtn.style.display = 'none';
      audioEl.style.display = 'none';
      audioEl.removeAttribute('src');
    }

    const excludeDouyin = document.getElementById('slideshow-exclude-douyin')?.checked !== false;
    const toPubBtn = document.getElementById('btn-slideshow-to-publish');
    if (toPubBtn) {
      toPubBtn.textContent = excludeDouyin
        ? '🚀 载入到「发视频」（自动排除抖音）'
        : '🚀 载入到「发视频」一键分发全平台';
    }
    const previewWrap = document.getElementById('slideshow-preview-wrap');
    const player = document.getElementById('slideshow-result-player');
    const metaEl = document.getElementById('slideshow-result-meta');
    const runBtn = document.getElementById('btn-run-slideshow');
    if (slideshowState.result && slideshowState.result.videoUrl) {
      const r = slideshowState.result;
      previewWrap.style.display = 'block';
      toPubBtn.style.display = 'inline-flex';
      runBtn.textContent = '🔄 调整参数重新生成';
      metaEl.textContent = `${r.width}×${r.height} · ${r.durationSec}秒 · ${(r.size / 1024 / 1024).toFixed(1)} MB${r.bgmTitle ? ` · 🎵 ${r.bgmTitle}` : ''}`;
      const fullVid = new URL(r.videoUrl, location.origin).href;
      if (player.src !== fullVid) player.src = fullVid;
    } else {
      previewWrap.style.display = 'none';
      toPubBtn.style.display = 'none';
      runBtn.textContent = '⚡ 生成轮播视频';
      player.pause();
      player.removeAttribute('src');
    }
  }

  function openSlideshowModal(presetMusic = null) {
    const imgs = state.imageDraft.images || [];
    if (imgs.length === 0) {
      toast('请先在图文发布区至少上传 1 张图片，再合成轮播视频', 'warn');
      return;
    }
    if (presetMusic) {
      slideshowState.music = { ...presetMusic };
    } else if (!slideshowState.music) {
      const douyinMusic =
        state.imageDraft.platformOverrides?.douyin?.music ||
        state.imageDraft.platformOverrides?.tiktok?.music ||
        state.settings.platformPreferences?.douyin?.music ||
        null;
      if (douyinMusic) slideshowState.music = { ...douyinMusic };
    }
    slideshowState.result = null;
    renderSlideshowModal();
    document.getElementById('slideshow-modal').style.display = 'flex';
  }

  function closeSlideshowModal() {
    document.getElementById('slideshow-music-audio')?.pause();
    document.getElementById('slideshow-result-player')?.pause();
    document.getElementById('slideshow-modal').style.display = 'none';
  }

  function renderBgmMixModal() {
    const m = bgmMixState.music;
    const titleEl = document.getElementById('mix-music-title');
    const subEl = document.getElementById('mix-music-sub');
    const audioEl = document.getElementById('mix-music-audio');
    if (m && (m.query || m.fileName)) {
      titleEl.textContent = m.artist ? `${m.query} - ${m.artist}` : m.query || m.fileName;
      subEl.textContent = m.filePath ? `本地音频：${m.fileName || m.query}` : '在线曲库音频（混音时自动拉取无损混入视频音轨）';
      const src = m.previewUrl || m.fileUrl || '';
      if (src) {
        audioEl.style.display = 'block';
        const full = src.startsWith('http') ? src : new URL(src, location.origin).href;
        if (audioEl.src !== full) audioEl.src = full;
      } else {
        audioEl.style.display = 'none';
      }
    } else {
      titleEl.textContent = '暂未选择背景音乐';
      subEl.textContent = '请先点右侧“曲库选歌”挑一首热门 BGM，或点“本地音频”上传 MP3/WAV';
      audioEl.style.display = 'none';
      audioEl.removeAttribute('src');
    }

    const item = getActiveItem();
    const previewWrap = document.getElementById('mix-preview-wrap');
    const resultPlayer = document.getElementById('mix-result-player');
    const resultMeta = document.getElementById('mix-result-meta');
    const runBtn = document.getElementById('btn-run-bgm-mix');
    if (item.mixedBgmTitle && item.videoUrl) {
      previewWrap.style.display = 'block';
      resultMeta.textContent = `当前成品：${item.videoName}`;
      const fullVid = new URL(item.videoUrl, location.origin).href;
      if (resultPlayer.src !== fullVid) resultPlayer.src = fullVid;
      runBtn.textContent = '🔄 调整参数重新混音';
    } else {
      previewWrap.style.display = 'none';
      resultPlayer.pause();
      resultPlayer.removeAttribute('src');
      runBtn.textContent = '⚡ 开始混音合成';
    }
  }

  function openBgmMixModal(presetMusic = null) {
    const item = getActiveItem();
    if (state.contentType !== 'video' || !item.videoPath) {
      toast('请先在发布工作台导入一个视频文件，再进行视频配乐混音', 'warn');
      return;
    }
    if (presetMusic) {
      bgmMixState.music = presetMusic;
    } else if (!bgmMixState.music) {
      // 自动继承右侧抖音/TikTok 已选的音乐（如有）
      const douyinMusic =
        item.platformOverrides?.douyin?.music ||
        item.platformOverrides?.tiktok?.music ||
        state.settings.platformPreferences?.douyin?.music ||
        null;
      if (douyinMusic) bgmMixState.music = { ...douyinMusic };
    }
    renderBgmMixModal();
    document.getElementById('bgm-mix-modal').style.display = 'flex';
  }

  function closeBgmMixModal() {
    document.getElementById('mix-music-audio')?.pause();
    document.getElementById('mix-result-player')?.pause();
    document.getElementById('bgm-mix-modal').style.display = 'none';
  }

  function fmtDur(sec) {
    if (!sec) return '本地';
    const m = Math.floor(sec / 60);
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function renderMusicCategories() {
    const primary = musicModalState.categories.filter((c) => c.primary !== false);
    const secondary = musicModalState.categories.filter((c) => c.primary === false);
    const activeSecondary = secondary.find((c) => c.id === musicModalState.activeCategory);

    document.getElementById('music-categories-bar').innerHTML =
      primary
        .map(
          (c) =>
            `<button type="button" class="music-cat-pill ${musicModalState.activeCategory === c.id ? 'active' : ''}" data-music-cat="${esc(c.id)}">${esc(c.label)}</button>`
        )
        .join('') +
      (activeSecondary
        ? `<button type="button" class="music-cat-pill active" data-music-cat="${esc(activeSecondary.id)}">${esc(activeSecondary.label)}</button>`
        : '') +
      (secondary.length > 0
        ? `<button type="button" class="music-more-btn" id="btn-music-more" title="更多分类">❯</button>`
        : '');

    document.getElementById('music-more-dropdown').innerHTML = secondary
      .map(
        (c) =>
          `<button type="button" class="music-more-item ${musicModalState.activeCategory === c.id ? 'active' : ''}" data-music-cat="${esc(c.id)}">${esc(c.label)}</button>`
      )
      .join('');
  }

  function renderMusicTracks() {
    const listEl = document.getElementById('music-track-list');
    if (musicModalState.tracks.length === 0) {
      listEl.innerHTML = `<div class="empty-state" style="padding:28px;">${
        musicModalState.activeCategory === 'local'
          ? '还没有上传过本地音频，点右上角“📂 上传本地音频”即可保存到个人本地曲库。'
          : '没有搜到匹配歌曲，换个歌名或分类试试吧。'
      }</div>`;
      return;
    }

    listEl.innerHTML = musicModalState.tracks
      .map((t) => {
        const isPlaying = musicModalState.playingId === t.id;
        const isPicked = musicModalState.pickedTrack && musicModalState.pickedTrack.id === t.id;
        return `
          <div class="music-track-row ${isPlaying ? 'playing' : ''} ${isPicked ? 'selected' : ''}">
            <div class="music-track-cover" data-music-play="${esc(t.id)}" title="点击试听">
              ${t.cover ? `<img src="${esc(t.cover)}" alt="" />` : '🎵'}
            </div>
            <div class="music-track-info">
              <div class="music-track-title">${esc(t.title)}</div>
              <div class="music-track-sub">${esc(t.artist)}${t.album ? ` · ${esc(t.album)}` : ''} · ${fmtDur(t.durationSec)}</div>
            </div>
            <button type="button" class="btn btn-xs ${isPlaying ? 'btn-primary' : 'btn-secondary'}" data-music-play="${esc(t.id)}">
              ${isPlaying ? '⏸ 暂停' : '▶ 试听'}
            </button>
            <button type="button" class="btn btn-xs ${isPicked ? 'btn-success' : 'btn-primary-soft'}" data-music-pick="${esc(t.id)}">
              ${isPicked ? '✓ 已选用' : '选用'}
            </button>
            ${
              t.source === 'local'
                ? `<button type="button" class="btn btn-xs btn-ghost" data-music-del-local="${esc(t.fileName)}" title="删除本地音频">🗑️</button>`
                : ''
            }
          </div>
        `;
      })
      .join('');
  }

  function updateMusicPickedSummary() {
    const el = document.getElementById('music-picked-summary');
    const p = musicModalState.pickedTrack;
    if (p) {
      el.innerHTML = `<strong style="color:var(--primary);">已选：🎵 ${esc(p.title)} - ${esc(p.artist)}</strong>`;
    } else {
      el.textContent = '请从上方列表点击“选用”一首歌，或直接输入关键词点确定';
    }
  }

  async function triggerOfficialMusicSync(categoryLabel = '', q = '') {
    const listEl = document.getElementById('music-track-list');
    const pName = getPlatform(musicModalState.platform).shortName;
    const catObj = musicModalState.categories.find((c) => c.id === musicModalState.activeCategory);
    const label = categoryLabel || catObj?.label || '推荐';
    listEl.innerHTML = `<div class="empty-state" style="padding:28px;">⚡ 正在使用已登录的 ${esc(pName)} 账号拉取官方「${esc(label)}」真实曲库（约 5~8 秒）...</div>`;
    try {
      const res = await api('/api/music/official-sync', {
        method: 'POST',
        body: JSON.stringify({
          platform: musicModalState.platform,
          categoryLabel: label,
          q
        })
      });
      if (res.ok && res.items && res.items.length > 0) {
        musicModalState.tracks = res.items;
        renderMusicTracks();
        toast(`✅ 已同步 ${pName} 官方真实曲库（共 ${res.items.length} 首）！`, 'success');
      } else {
        listEl.innerHTML = `<div class="empty-state" style="padding:24px;">暂未从官方页面捕获到「${esc(label)}」音乐列表（可能当前账号该分类为空，或需在发布页手动点选音乐）。<br/><button type="button" class="btn btn-sm btn-secondary" style="margin-top:10px;" id="btn-fallback-public-music">切回公开曲库浏览</button></div>`;
      }
    } catch (err) {
      listEl.innerHTML = `<div class="empty-state" style="padding:24px;color:var(--danger);">同步失败：${esc(err.message)}</div>`;
    }
  }

  async function loadMusicCatalog(category = '', q = '') {
    const listEl = document.getElementById('music-track-list');
    const bannerEl = document.getElementById('music-source-banner');
    const pName = getPlatform(musicModalState.platform).shortName;
    const hasOnline = state.accounts.some((a) => a.platform === musicModalState.platform && a.status === 'online');

    listEl.innerHTML = `<div class="empty-state" style="padding:28px;">${
      hasOnline
        ? `⚡ 正在直连 ${esc(pName)} 官方真实曲库（首次激活约需 5~8 秒，切换分类秒开）...`
        : `🎵 正在加载 ${esc(pName)} 曲库...`
    }</div>`;

    try {
      const res = await api(
        `/api/music/search?platform=${encodeURIComponent(musicModalState.platform)}&category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}&preferOfficial=1&accountId=${encodeURIComponent(musicModalState.accountId || '')}`
      );
      musicModalState.activeCategory = res.category || category;
      renderMusicCategories();

      if (res.sourceType === 'official') {
        bannerEl.innerHTML = `<span style="color:#059669;font-weight:600;">🟢 已实时直连 ${esc(pName)} 官方真实曲库（账号：${esc(res.accountName || '')} · 含官方原声与个人收藏）</span>`;
      } else if (res.sourceType === 'local') {
        bannerEl.textContent = '📂 当前显示你的本地音频库（支持随时上传复用）';
      } else if (res.needsOfficialSync) {
        bannerEl.textContent = '';
        listEl.innerHTML = `
          <div class="empty-state" style="padding:26px; line-height:1.8;">
            <div style="font-weight:700;color:var(--text);margin-bottom:6px;">⭐ 暂无在线账号或「收藏」列表为空</div>
            <div>请确认在「多账号矩阵」中已扫码登录 ${esc(pName)} 账号（在线状态），即可直连拉取你的个人收藏音乐。</div>
            <div style="margin-top:12px;display:flex;gap:8px;justify-content:center;">
              <button type="button" class="btn btn-sm btn-primary" id="btn-try-official-sync-now">⚡ 重新直连同步</button>
              <button type="button" class="btn btn-sm btn-secondary" id="btn-fallback-public-music">返回「推荐」</button>
            </div>
          </div>
        `;
        return;
      } else {
        bannerEl.innerHTML = hasOnline
          ? `<span style="color:#d97706;">🟡 当前展示国内对应热歌库（点击上方“⚡ 同步官方曲库”可重试直连官方原声）</span>`
          : `💡 提示：在「多账号矩阵」扫码登录 ${esc(pName)} 账号后，可自动直连官方实时曲库与个人收藏`;
      }

      musicModalState.tracks = res.items || [];
      renderMusicTracks();
    } catch (err) {
      listEl.innerHTML = `<div class="empty-state" style="padding:28px;color:var(--danger);">曲库加载失败：${esc(err.message)}</div>`;
    }
  }

  async function openMusicModal(opts = {}) {
    const purpose = opts?.purpose || (opts?.forMix ? 'mix' : 'platform');
    musicModalState.purpose = purpose;
    const isCustomPurpose = purpose === 'mix' || purpose === 'slideshow';
    const pid = isCustomPurpose ? 'douyin' : state.activeRightPlatform;
    musicModalState.platform = pid;
    const item = getActiveItem();
    const cur =
      purpose === 'mix'
        ? bgmMixState.music
        : purpose === 'slideshow'
        ? slideshowState.music
        : item.platformOverrides?.[pid]?.music || state.settings.platformPreferences?.[pid]?.music || null;
    document.getElementById('music-modal-title').textContent =
      purpose === 'mix'
        ? '🎵 选择要混音进视频的背景音乐（全平台通用）'
        : purpose === 'slideshow'
        ? '🎵 选择轮播短视频的背景音乐（全平台通用）'
        : `🎵 ${getPlatform(pid).shortName}专属曲库（热歌榜 / 分类 / 搜歌试听）`;
    document.getElementById('music-query-input').value = cur?.query || '';
    document.getElementById('music-apply-all').checked = false;
    document.getElementById('music-apply-all').closest('label').style.display = isCustomPurpose ? 'none' : 'inline-flex';
    musicModalState.pickedTrack = cur?.query
      ? {
          id: cur.id || 'prev',
          title: cur.query,
          artist: cur.artist || '',
          cover: cur.cover || '',
          previewUrl: cur.previewUrl || cur.fileUrl || '',
          filePath: cur.filePath || '',
          fileName: cur.fileName || ''
        }
      : null;
    updateMusicPickedSummary();
    document.getElementById('music-modal').style.display = 'flex';

    // 同平台有多个账号时展示切换下拉框（方便查看不同账号的个人「收藏」）
    const platformAccs = state.accounts.filter((a) => a.platform === pid);
    const accSel = document.getElementById('music-account-select');
    if (platformAccs.length > 1) {
      accSel.style.display = 'inline-block';
      accSel.innerHTML = platformAccs
        .map((a) => `<option value="${esc(a.id)}">同步账号：${esc(a.nickname || a.remark)}</option>`)
        .join('');
      musicModalState.accountId = platformAccs[0].id;
    } else {
      accSel.style.display = 'none';
      musicModalState.accountId = platformAccs[0]?.id || '';
    }

    // 每次打开按当前平台重新加载该平台专属音乐分类
    musicModalState.categories = await api(`/api/music/categories?platform=${encodeURIComponent(pid)}`).catch(() => []);
    musicModalState.activeCategory = musicModalState.categories[0]?.id || '';
    renderMusicCategories();
    await loadMusicCatalog(musicModalState.activeCategory, '');
  }

  function closeMusicModal() {
    const player = document.getElementById('music-modal-player');
    player.pause();
    musicModalState.playingId = null;
    document.getElementById('music-modal').style.display = 'none';
  }

  document.getElementById('btn-open-music-modal').addEventListener('click', () => openMusicModal({ purpose: 'platform' }));
  document.getElementById('btn-open-bgm-mix').addEventListener('click', () => openBgmMixModal());
  document.getElementById('btn-mix-right-music').addEventListener('click', () => {
    const item = getActiveItem();
    const pid = state.activeRightPlatform;
    const m = item.platformOverrides?.[pid]?.music || state.settings.platformPreferences?.[pid]?.music || null;
    openBgmMixModal(m);
  });
  document.getElementById('btn-open-slideshow-modal').addEventListener('click', () => openSlideshowModal());
  document.getElementById('btn-slideshow-right-music').addEventListener('click', () => {
    const pid = state.activeRightPlatform;
    const m =
      state.imageDraft.platformOverrides?.[pid]?.music || state.settings.platformPreferences?.[pid]?.music || null;
    openSlideshowModal(m);
  });
  document.getElementById('slideshow-modal-close').addEventListener('click', closeSlideshowModal);
  document.getElementById('slideshow-modal-cancel').addEventListener('click', closeSlideshowModal);
  document.getElementById('btn-slideshow-pick-library').addEventListener('click', () => {
    openMusicModal({ purpose: 'slideshow' });
  });
  document.getElementById('btn-slideshow-clear-music').addEventListener('click', () => {
    slideshowState.music = null;
    renderSlideshowModal();
  });
  const slideshowLocalAudioInput = document.getElementById('slideshow-local-audio-input');
  document.getElementById('btn-slideshow-upload-local').addEventListener('click', () => slideshowLocalAudioInput.click());
  slideshowLocalAudioInput.addEventListener('change', async () => {
    const file = slideshowLocalAudioInput.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      toast('正在导入本地音频...', 'info');
      const res = await api('/api/media/audio', { method: 'POST', body: fd });
      slideshowState.music = {
        id: `local_${res.fileName}`,
        query: res.fileName.replace(/\.[^.]+$/, ''),
        artist: '本地音频',
        previewUrl: res.fileUrl,
        filePath: res.filePath,
        fileUrl: res.fileUrl,
        fileName: res.fileName
      };
      renderSlideshowModal();
      toast('本地音频已就绪，点击“生成轮播视频”即可合成！', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    slideshowLocalAudioInput.value = '';
  });

  document.getElementById('slideshow-per-dur').addEventListener('input', (e) => {
    document.getElementById('slideshow-per-dur-val').textContent = `${e.target.value} 秒`;
    updateSlideshowSummary();
  });
  document.getElementById('slideshow-transition').addEventListener('change', updateSlideshowSummary);
  document.getElementById('slideshow-bgm-vol').addEventListener('input', (e) => {
    document.getElementById('slideshow-bgm-vol-val').textContent = `${e.target.value}%`;
  });
  document.getElementById('slideshow-exclude-douyin').addEventListener('change', () => {
    renderSlideshowModal();
  });

  document.getElementById('btn-run-slideshow').addEventListener('click', async () => {
    const imgs = (state.imageDraft.images || []).map((i) => i.path).filter(Boolean);
    if (imgs.length === 0) return toast('请先至少上传 1 张图片', 'error');
    const btn = document.getElementById('btn-run-slideshow');
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ 正在合成轮播短视频（请稍候）...';
    try {
      const res = await api('/api/media/images-to-video', {
        method: 'POST',
        body: JSON.stringify({
          imagePaths: imgs,
          title: state.imageDraft.title || '图集配乐视频',
          music: slideshowState.music,
          aspect: document.getElementById('slideshow-aspect').value,
          durationPerImage: Number(document.getElementById('slideshow-per-dur').value) || 2.5,
          transition: document.getElementById('slideshow-transition').value,
          bgMode: document.getElementById('slideshow-bg-mode').value,
          bgmVolume: Number(document.getElementById('slideshow-bgm-vol').value) / 100,
          fadeOut: document.getElementById('slideshow-fade-out').checked
        })
      });
      slideshowState.result = res;
      renderSlideshowModal();
      toast(`🎬 轮播短视频合成成功（${res.durationSec} 秒），可直接预览或一键载入「发视频」！`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      if (btn.textContent.includes('正在合成')) btn.textContent = oldText;
    }
  });

  document.getElementById('btn-slideshow-to-publish').addEventListener('click', () => {
    const r = slideshowState.result;
    if (!r || !r.videoPath) return;

    const excludeDouyin = document.getElementById('slideshow-exclude-douyin')?.checked !== false;

    // 完整携带图文的标题、简介、话题和平台独立文案，并清除抖音/TikTok单独配乐防双重BGM
    const clonedOverrides = JSON.parse(JSON.stringify(state.imageDraft.platformOverrides || {}));
    if (clonedOverrides.douyin?.music) delete clonedOverrides.douyin.music;
    if (clonedOverrides.tiktok?.music) delete clonedOverrides.tiktok.music;

    const orientation = r.width > r.height * 1.08 ? 'landscape' : r.height > r.width * 1.08 ? 'portrait' : 'square';
    const videoMeta = {
      width: r.width,
      height: r.height,
      orientation,
      ratioLabel: r.aspect || (orientation === 'landscape' ? '16:9' : '9:16')
    };

    let targetPlatforms = computeDefaultTargetPlatforms('video', videoMeta);
    if (excludeDouyin) {
      targetPlatforms = targetPlatforms.filter((pid) => pid !== 'douyin');
      // 自动把原「发图文」的目标平台收窄为仅抖音，并保留抖音原生选歌，避免两边重复发
      state.imageDraft.targetPlatforms = ['douyin'];
      state.imageDraft.targetPlatformsCustomized = true;
      if (slideshowState.music && !state.imageDraft.platformOverrides?.douyin?.music) {
        state.imageDraft.platformOverrides = state.imageDraft.platformOverrides || {};
        state.imageDraft.platformOverrides.douyin = {
          ...(state.imageDraft.platformOverrides.douyin || {}),
          music: { ...slideshowState.music }
        };
      }
    }

    const newItem = createEmptyPublishItem(state.settings.platformPreferences);
    newItem.title = state.imageDraft.title || '';
    newItem.description = state.imageDraft.description || '';
    newItem.tags = [...(state.imageDraft.tags || [])];
    newItem.videoPath = r.videoPath;
    newItem.videoName = r.videoName;
    newItem.videoUrl = r.videoUrl;
    newItem.mixedBgmTitle = r.bgmTitle || '';
    newItem.videoMeta = videoMeta;
    newItem.targetPlatforms = targetPlatforms;
    newItem.targetPlatformsCustomized = true;
    newItem.platformOverrides = clonedOverrides;
    // 默认用第一张图作为封面（若尚未设置封面）
    if (state.imageDraft.coverPath) {
      newItem.coverPath = state.imageDraft.coverPath;
      newItem.coverUrl = state.imageDraft.coverUrl;
    } else if (state.imageDraft.images?.[0]) {
      newItem.coverPath = state.imageDraft.images[0].path;
      newItem.coverUrl = state.imageDraft.images[0].url;
    }

    if (state.videoItems.length === 1 && !state.videoItems[0].videoPath) {
      state.videoItems[0] = newItem;
      state.activeVideoIndex = 0;
    } else {
      state.videoItems.push(newItem);
      state.activeVideoIndex = state.videoItems.length - 1;
    }

    closeSlideshowModal();
    state.contentType = 'video';
    if (excludeDouyin && targetPlatforms.length > 0 && state.activeRightPlatform === 'douyin') {
      state.activeRightPlatform = targetPlatforms[0];
    }
    renderPublishStudio();
    toast(
      excludeDouyin
        ? '🚀 轮播视频已载入「发视频」（已自动排除抖音）；原「发图文」已自动设为仅发抖音原生图文+配乐，互不重复！'
        : '🚀 已载入「发视频」工作台（已携带标题/简介/话题并按画面比例匹配全平台），可直接点击立即发布！',
      'success'
    );
  });

  document.getElementById('bgm-mix-modal-close').addEventListener('click', closeBgmMixModal);
  document.getElementById('bgm-mix-modal-cancel').addEventListener('click', closeBgmMixModal);
  document.getElementById('btn-mix-pick-library').addEventListener('click', () => {
    openMusicModal({ purpose: 'mix' });
  });

  const mixLocalAudioInput = document.getElementById('mix-local-audio-input');
  document.getElementById('btn-mix-upload-local').addEventListener('click', () => mixLocalAudioInput.click());
  mixLocalAudioInput.addEventListener('change', async () => {
    const file = mixLocalAudioInput.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      toast('正在导入本地音频...', 'info');
      const res = await api('/api/media/audio', { method: 'POST', body: fd });
      bgmMixState.music = {
        id: `local_${res.fileName}`,
        query: res.fileName.replace(/\.[^.]+$/, ''),
        artist: '本地音频',
        previewUrl: res.fileUrl,
        filePath: res.filePath,
        fileUrl: res.fileUrl,
        fileName: res.fileName
      };
      renderBgmMixModal();
      toast('本地音频已就绪，点击“开始混音合成”即可生成全平台配乐视频！', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    mixLocalAudioInput.value = '';
  });

  document.getElementById('mix-orig-vol').addEventListener('input', (e) => {
    document.getElementById('mix-orig-vol-val').textContent = `${e.target.value}%`;
  });
  document.getElementById('mix-bgm-vol').addEventListener('input', (e) => {
    document.getElementById('mix-bgm-vol-val').textContent = `${e.target.value}%`;
  });

  document.getElementById('btn-run-bgm-mix').addEventListener('click', async () => {
    const item = getActiveItem();
    if (!item.videoPath) return toast('请先导入视频', 'error');
    if (!bgmMixState.music || (!bgmMixState.music.query && !bgmMixState.music.filePath && !bgmMixState.music.previewUrl)) {
      return toast('请先点“曲库选歌”或“本地音频”选择一首背景音乐', 'warn');
    }

    // 永远基于最原始的未混音视频进行混音，确保反复调节音量不会叠加失真
    const sourcePath = item.originalVideoPath || item.videoPath;
    const sourceName = item.originalVideoName || item.videoName;
    const sourceUrl = item.originalVideoUrl || item.videoUrl;

    const btn = document.getElementById('btn-run-bgm-mix');
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ 正在混音合成（画面无损直通）...';

    try {
      const res = await api('/api/media/mix-bgm', {
        method: 'POST',
        body: JSON.stringify({
          videoPath: sourcePath,
          videoName: sourceName,
          music: bgmMixState.music,
          originalVolume: Number(document.getElementById('mix-orig-vol').value) / 100,
          bgmVolume: Number(document.getElementById('mix-bgm-vol').value) / 100,
          loopBgm: document.getElementById('mix-loop-bgm').checked,
          fadeOut: document.getElementById('mix-fade-out').checked
        })
      });

      if (!item.originalVideoPath) {
        item.originalVideoPath = sourcePath;
        item.originalVideoName = sourceName;
        item.originalVideoUrl = sourceUrl;
      }
      item.videoPath = res.videoPath;
      item.videoName = res.videoName;
      item.videoUrl = res.videoUrl;
      item.mixedBgmTitle = res.bgmTitle || bgmMixState.music.query || '背景音乐';

      if (document.getElementById('mix-clear-douyin-bgm').checked && item.platformOverrides) {
        if (item.platformOverrides.douyin?.music) delete item.platformOverrides.douyin.music;
        if (item.platformOverrides.tiktok?.music) delete item.platformOverrides.tiktok.music;
      }

      renderPublishStudio();
      renderBgmMixModal();
      toast(`🎵 混音完成！已生成全平台配乐版视频「${res.videoName}」，可直接试听或关闭窗口发布！`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      if (btn.textContent.includes('正在混音')) btn.textContent = oldText;
    }
  });
  document.getElementById('music-modal-close').addEventListener('click', closeMusicModal);
  document.getElementById('music-modal-cancel').addEventListener('click', closeMusicModal);
  document.getElementById('btn-clear-music').addEventListener('click', () => {
    updateRightOverride({ music: null });
    renderRightPlatformSettings();
    toast('已清除该平台背景音乐设置', 'info');
  });

  document.getElementById('btn-music-search').addEventListener('click', () => {
    const q = document.getElementById('music-query-input').value.trim();
    loadMusicCatalog(musicModalState.activeCategory, q);
  });
  document.getElementById('music-query-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      loadMusicCatalog(musicModalState.activeCategory, e.target.value.trim());
    }
  });

  document.getElementById('btn-sync-official-music').addEventListener('click', () => {
    const q = document.getElementById('music-query-input').value.trim();
    triggerOfficialMusicSync('', q);
  });

  document.getElementById('music-account-select').addEventListener('change', (e) => {
    musicModalState.accountId = e.target.value;
    loadMusicCatalog(musicModalState.activeCategory, document.getElementById('music-query-input').value.trim());
  });

  document.getElementById('music-categories-bar').addEventListener('click', (e) => {
    if (e.target.closest('#btn-music-more')) {
      const dd = document.getElementById('music-more-dropdown');
      dd.style.display = dd.style.display === 'none' ? 'flex' : 'none';
      return;
    }
    const btn = e.target.closest('[data-music-cat]');
    if (!btn) return;
    document.getElementById('music-more-dropdown').style.display = 'none';
    musicModalState.activeCategory = btn.dataset.musicCat;
    document.getElementById('music-query-input').value = '';
    renderMusicCategories();
    loadMusicCatalog(musicModalState.activeCategory, '');
  });

  document.getElementById('music-more-dropdown').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-music-cat]');
    if (!btn) return;
    document.getElementById('music-more-dropdown').style.display = 'none';
    musicModalState.activeCategory = btn.dataset.musicCat;
    document.getElementById('music-query-input').value = '';
    renderMusicCategories();
    loadMusicCatalog(musicModalState.activeCategory, '');
  });

  document.getElementById('music-track-list').addEventListener('click', async (e) => {
    if (e.target.closest('#btn-try-official-sync-now')) {
      triggerOfficialMusicSync('收藏', '');
      return;
    }
    if (e.target.closest('#btn-fallback-public-music')) {
      musicModalState.activeCategory = musicModalState.categories[0]?.id || '';
      loadMusicCatalog(musicModalState.activeCategory, '');
      return;
    }
    const delBtn = e.target.closest('[data-music-del-local]');
    if (delBtn) {
      if (!confirm('确定删除该本地音频文件吗？')) return;
      await api(`/api/music/local/${encodeURIComponent(delBtn.dataset.musicDelLocal)}`, { method: 'DELETE' });
      loadMusicCatalog('local', '');
      return;
    }

    const playBtn = e.target.closest('[data-music-play]');
    if (playBtn) {
      const track = musicModalState.tracks.find((t) => t.id === playBtn.dataset.musicPlay);
      if (!track) return;
      const player = document.getElementById('music-modal-player');
      const bar = document.getElementById('music-now-playing');
      if (musicModalState.playingId === track.id && !player.paused) {
        player.pause();
        musicModalState.playingId = null;
      } else {
        musicModalState.playingId = track.id;
        bar.style.display = 'flex';
        document.getElementById('music-player-title').textContent = track.title;
        document.getElementById('music-player-artist').textContent = track.artist;
        const coverEl = document.getElementById('music-player-cover');
        if (track.cover) {
          coverEl.style.display = 'block';
          coverEl.src = track.cover;
        } else {
          coverEl.style.display = 'none';
        }
        player.src = track.previewUrl;
        player.play().catch(() => toast('正在解析试听音频，若该歌曲无版权试听片段仍可直接点“选用”', 'info'));
      }
      renderMusicTracks();
      return;
    }

    const pickBtn = e.target.closest('[data-music-pick]');
    if (pickBtn) {
      const track = musicModalState.tracks.find((t) => t.id === pickBtn.dataset.musicPick);
      if (!track) return;
      musicModalState.pickedTrack = track;
      document.getElementById('music-query-input').value = track.title;
      updateMusicPickedSummary();
      renderMusicTracks();
    }
  });

  const musicFileInput = document.getElementById('music-file-input');
  document.getElementById('btn-upload-music-file').addEventListener('click', () => musicFileInput.click());
  musicFileInput.addEventListener('change', async () => {
    const file = musicFileInput.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      toast(`正在导入本地音乐：${file.name}...`, 'info');
      const res = await api('/api/media/audio', { method: 'POST', body: fd });
      musicModalState.activeCategory = 'local';
      renderMusicCategories();
      await loadMusicCatalog('local', '');
      musicModalState.pickedTrack = {
        id: `local_${res.fileName}`,
        title: res.fileName.replace(/\.[^.]+$/, ''),
        artist: '本地音频库',
        previewUrl: res.fileUrl,
        filePath: res.filePath,
        fileName: res.fileName,
        source: 'local'
      };
      updateMusicPickedSummary();
      renderMusicTracks();
      toast('本地音频已入库，可随时试听与复用！', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    musicFileInput.value = '';
  });

  document.getElementById('music-modal-save').addEventListener('click', () => {
    const manualQuery = document.getElementById('music-query-input').value.trim();
    const picked = musicModalState.pickedTrack;
    if (!picked && !manualQuery) {
      toast('请先在列表中点击“选用”一首歌曲，或输入歌名关键词', 'warn');
      return;
    }
    const musicObj = picked
      ? {
          id: picked.id,
          query: picked.title,
          artist: picked.artist || '',
          cover: picked.cover || '',
          previewUrl: picked.previewUrl || '',
          filePath: picked.filePath || '',
          fileUrl: picked.source === 'local' ? picked.previewUrl : '',
          fileName: picked.fileName || ''
        }
      : { query: manualQuery };

    if (musicModalState.purpose === 'mix') {
      bgmMixState.music = musicObj;
      musicModalState.purpose = 'platform';
      closeMusicModal();
      renderBgmMixModal();
      toast(`已选定混音配乐「${musicObj.query}」，调好音量后点“开始混音合成”即可！`, 'success');
      return;
    }
    if (musicModalState.purpose === 'slideshow') {
      slideshowState.music = musicObj;
      musicModalState.purpose = 'platform';
      closeMusicModal();
      renderSlideshowModal();
      toast(`已选定轮播配乐「${musicObj.query}」，点击“生成轮播视频”即可合成！`, 'success');
      return;
    }

    if (document.getElementById('music-apply-all').checked) {
      const item = getActiveItem();
      item.platformOverrides = item.platformOverrides || {};
      for (const p of state.platforms) {
        if (getRule(p.id).supportsMusic) {
          item.platformOverrides[p.id] = { ...(item.platformOverrides[p.id] || {}), music: musicObj };
        }
      }
      toast(`已将「${musicObj.query}」应用到全部支持配乐的平台！`, 'success');
    } else {
      updateRightOverride({ music: musicObj });
      toast(`已为 ${getPlatform(state.activeRightPlatform).shortName} 选定配乐：${musicObj.query}`, 'success');
    }
    closeMusicModal();
    renderPublishStudio();
  });

  // Bottom bar buttons
  document.getElementById('btn-save-draft').addEventListener('click', async () => {
    const item = getActiveItem();
    try {
      const draft = await api('/api/drafts', {
        method: 'POST',
        body: JSON.stringify({
          id: item.draftId || undefined,
          contentType: state.contentType,
          title: item.title,
          description: item.description,
          tags: item.tags || [],
          targetPlatforms: ensureTargetPlatforms(item, state.contentType),
          platformOverrides: item.platformOverrides || {},
          videoPath: item.videoPath || '',
          videoName: item.videoName || '',
          videoUrl: item.videoUrl || '',
          images: item.images || [],
          coverPath: item.coverPath || '',
          coverUrl: item.coverUrl || '',
          accountIds: [...state.selectedAccountIds]
        })
      });
      item.draftId = draft.id;
      const idx = state.drafts.findIndex((d) => d.id === draft.id);
      if (idx === -1) state.drafts.unshift(draft);
      else state.drafts[idx] = draft;
      renderAll();
      toast('已保存到本地草稿箱！', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.getElementById('btn-open-publish-modal').addEventListener('click', () => openPublishModal(false));
  document.getElementById('btn-open-schedule-modal').addEventListener('click', () => openPublishModal(true));
  document.getElementById('btn-reset-publish').addEventListener('click', () => {
    if (!confirm('确定清空当前编辑区内容吗？')) return;
    if (state.contentType === 'image_text') {
      state.imageDraft = {
        draftId: null,
        title: '',
        description: '',
        tags: [],
        images: [],
        coverPath: '',
        coverUrl: '',
        targetPlatforms: null,
        targetPlatformsCustomized: false,
        platformOverrides: createEmptyPublishItem(state.settings.platformPreferences).platformOverrides
      };
    } else {
      state.videoItems = [createEmptyPublishItem(state.settings.platformPreferences)];
      state.activeVideoIndex = 0;
    }
    renderPublishStudio();
  });

  // Publish modal bindings
  document.getElementById('publish-modal-close').addEventListener('click', closePublishModal);
  document.getElementById('publish-modal-cancel').addEventListener('click', closePublishModal);
  document.getElementById('pub-account-selector').addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-pub-account]');
    if (!cb) return;
    if (cb.checked) state.selectedAccountIds.add(cb.dataset.pubAccount);
    else state.selectedAccountIds.delete(cb.dataset.pubAccount);
    renderPublishModalAccountList();
  });

  document.getElementById('pub-show-all-platforms').addEventListener('change', () => {
    renderPublishModalAccountList();
  });

  document.getElementById('btn-select-online').addEventListener('click', () => {
    const showAll = Boolean(document.getElementById('pub-show-all-platforms')?.checked);
    const targetSet = new Set(getActivePublishTargetPlatforms());
    const pool =
      showAll || targetSet.size === 0
        ? state.accounts
        : state.accounts.filter((a) => targetSet.has(a.platform));
    state.selectedAccountIds.clear();
    for (const acc of pool) {
      if (acc.status === 'online') state.selectedAccountIds.add(acc.id);
    }
    if (state.selectedAccountIds.size === 0) {
      pool.forEach((a) => state.selectedAccountIds.add(a.id));
    }
    renderPublishModalAccountList();
  });
  document.getElementById('btn-select-clear').addEventListener('click', () => {
    state.selectedAccountIds.clear();
    renderPublishModalAccountList();
  });

  document.querySelectorAll('input[name="publishMode"]').forEach((r) => {
    r.addEventListener('change', syncModeCardStyles);
  });

  document.querySelectorAll('input[name="scheduleType"]').forEach((r) => {
    r.addEventListener('change', () => {
      const isLater = document.querySelector('input[name="scheduleType"]:checked')?.value === 'later';
      const dt = document.getElementById('pub-schedule-time');
      dt.style.display = isLater ? 'block' : 'none';
      if (isLater && !dt.value) {
        const soon = new Date(Date.now() + 30 * 60 * 1000);
        const pad = (n) => String(n).padStart(2, '0');
        dt.value = `${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}T${pad(soon.getHours())}:${pad(soon.getMinutes())}`;
      }
    });
  });

  document.getElementById('btn-start-publish').addEventListener('click', async () => {
    const accountIds = [...state.selectedAccountIds];
    if (accountIds.length === 0) {
      toast('请至少勾选一个发布目标账号', 'error');
      return;
    }

    const publishMode = document.querySelector('input[name="publishMode"]:checked')?.value || 'review';
    const scheduleType = document.querySelector('input[name="scheduleType"]:checked')?.value || 'now';
    const scheduleInput = document.getElementById('pub-schedule-time').value;
    const scheduledAt = scheduleType === 'later' && scheduleInput ? new Date(scheduleInput).toISOString() : null;

    try {
      if (state.contentType === 'image_text') {
        const d = state.imageDraft;
        await api('/api/tasks', {
          method: 'POST',
          body: JSON.stringify({
            contentType: 'image_text',
            title: d.title,
            description: d.description,
            tags: d.tags || [],
            platformOverrides: d.platformOverrides || {},
            images: d.images || [],
            coverPath: d.coverPath || '',
            coverUrl: d.coverUrl || '',
            accountIds,
            publishMode,
            scheduledAt
          })
        });
        toast('图文分发任务已创建！', 'success');
      } else {
        const readyVideos = state.videoItems.filter((v) => v.videoPath);
        if (readyVideos.length === 1) {
          const v = readyVideos[0];
          await api('/api/tasks', {
            method: 'POST',
            body: JSON.stringify({
              contentType: 'video',
              title: v.title,
              description: v.description,
              tags: v.tags || [],
              platformOverrides: v.platformOverrides || {},
              videoPath: v.videoPath,
              videoName: v.videoName,
              coverPath: v.coverPath || '',
              coverUrl: v.coverUrl || '',
              accountIds,
              publishMode,
              scheduledAt
            })
          });
          toast('视频分发任务已创建！', 'success');
        } else {
          const showAll = Boolean(document.getElementById('pub-show-all-platforms')?.checked);
          const batchPayload = readyVideos.map((v) => {
            let videoAccountIds = accountIds;
            if (!showAll) {
              const vTargets = new Set(ensureTargetPlatforms(v, 'video'));
              if (vTargets.size > 0) {
                const filtered = accountIds.filter((id) => {
                  const acc = state.accounts.find((a) => a.id === id);
                  return acc && vTargets.has(acc.platform);
                });
                if (filtered.length > 0) videoAccountIds = filtered;
              }
            }
            return {
              contentType: 'video',
              title: v.title,
              description: v.description,
              tags: v.tags || [],
              platformOverrides: v.platformOverrides || {},
              videoPath: v.videoPath,
              videoName: v.videoName,
              coverPath: v.coverPath || '',
              coverUrl: v.coverUrl || '',
              accountIds: videoAccountIds,
              publishMode,
              scheduledAt
            };
          });
          await api('/api/tasks/batch', {
            method: 'POST',
            body: JSON.stringify({ tasks: batchPayload })
          });
          toast(`已批量创建 ${readyVideos.length} 个视频分发任务（已按各自目标平台智能路由账号）！`, 'success');
        }
      }
      closePublishModal();
      switchView('tasks');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Backup export & import
  document.getElementById('btn-export-backup').addEventListener('click', () => {
    window.location.href = '/api/backup/export';
  });
  document.getElementById('btn-clear-media-cache').addEventListener('click', async () => {
    if (!confirm('将安全清理未被引用的视频/图片/封面缓存（自动保留草稿箱和定时队列正在使用的素材），确定继续吗？')) return;
    try {
      const res = await api('/api/system/clear-cache', { method: 'POST' });
      await refreshCacheStats();
      toast(`🧹 清理完成：共删除 ${res.removedFiles} 个冗余缓存文件，释放 ${res.freedMB} MB 空间！`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  const backupInput = document.getElementById('import-backup-input');
  document.getElementById('btn-import-backup').addEventListener('click', () => backupInput.click());
  backupInput.addEventListener('change', async () => {
    const file = backupInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await api('/api/backup/import', {
        method: 'POST',
        body: JSON.stringify(json)
      });
      await loadBootstrap();
      toast(`备份导入成功！当前共 ${res.accountsCount} 个账号、${res.draftsCount} 篇草稿`, 'success');
    } catch (err) {
      toast(`导入失败：${err.message}`, 'error');
    }
    backupInput.value = '';
  });

  // Save settings
  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    const tagPresets = document
      .getElementById('set-tag-presets')
      .value.split(/[,，]/)
      .map((t) => t.trim().replace(/^#+/, ''))
      .filter(Boolean);

    const patch = {
      browserPath: document.getElementById('set-browser-path').value.trim(),
      maxConcurrency: Number(document.getElementById('set-concurrency').value) || 2,
      publishIntervalSec: Number(document.getElementById('set-interval').value) || 0,
      defaultPublishMode: document.getElementById('set-default-mode').value,
      publishEngineMode: document.getElementById('set-engine-mode').value,
      minimizeToTray: document.getElementById('set-minimize-tray').checked,
      keepBrowserOpenOnError: document.getElementById('set-keep-open-error').checked,
      schedulerEnabled: document.getElementById('set-scheduler-enabled').checked,
      headlessCheck: document.getElementById('set-headless-check').checked,
      autoCheckUpdate: document.getElementById('set-auto-check-update').checked,
      tagPresets,
      aiConfig: {
        baseUrl: document.getElementById('set-ai-url').value.trim(),
        model: document.getElementById('set-ai-model').value.trim(),
        apiKey: document.getElementById('set-ai-key').value.trim()
      }
    };
    try {
      state.settings = await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(patch)
      });
      renderAll();
      toast('系统设置已保存生效！', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Auto-update modal & buttons
  document.getElementById('btn-sidebar-check-update').addEventListener('click', () => {
    const alreadyHas = state.updateState && (state.updateState.hasUpdate || state.updateState.status === 'downloading');
    openUpdateModal(!alreadyHas);
  });
  document.getElementById('btn-settings-check-update').addEventListener('click', () => openUpdateModal(true));
  document.getElementById('btn-settings-open-github').addEventListener('click', async () => {
    const res = await api('/api/system/open-release-page', { method: 'POST' }).catch(() => null);
    if (!res?.ok && res?.url) window.open(res.url, '_blank');
  });
  document.getElementById('update-modal-close').addEventListener('click', closeUpdateModal);
  document.getElementById('update-modal-cancel').addEventListener('click', closeUpdateModal);
  document.getElementById('btn-update-recheck').addEventListener('click', () => checkForUpdates({ silent: false }));
  document.getElementById('btn-update-open-page').addEventListener('click', async () => {
    const res = await api('/api/system/open-release-page', { method: 'POST' }).catch(() => null);
    if (!res?.ok && res?.url) window.open(res.url, '_blank');
  });
  document.getElementById('btn-update-download').addEventListener('click', async () => {
    try {
      await api('/api/system/download-update', { method: 'POST' });
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  document.getElementById('btn-update-install').addEventListener('click', async () => {
    try {
      toast('正在启动更新安装程序并关闭当前窗口...', 'info');
      await api('/api/system/install-update', { method: 'POST' });
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// ---- Init ----
bindEvents();
connectSSE();
loadBootstrap().catch((err) => toast(`初始化失败：${err.message}`, 'error'));

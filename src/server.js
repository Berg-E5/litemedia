import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { listPlatforms } from './adapters/registry.js';
import { PLATFORM_RULES } from './config/platformRules.js';
import { accountService } from './services/accountService.js';
import { rewriteForPlatforms } from './services/aiService.js';
import { createSlideshowVideo, isFfmpegAvailable, mixBgmIntoVideo } from './services/audioMixService.js';
import { eventBus } from './services/eventBus.js';
import {
  deleteLocalMusic,
  getCategoriesForPlatform,
  resolvePlayablePreviewUrl,
  searchMusic
} from './services/musicService.js';
import { publishEngine } from './services/publishEngine.js';
import { scheduler } from './services/scheduler.js';
import { store } from './services/store.js';
import { updateService } from './services/updateService.js';
import {
  AUDIO_DIR,
  COVERS_DIR,
  IMAGES_DIR,
  PUBLIC_DIR,
  VIDEOS_DIR,
  detectLocalBrowsers,
  ensureDirectories
} from './utils/paths.js';

ensureDirectories();

const app = express();
const PORT = Number(process.env.OPENPOST_PORT) || 3890;

app.use(express.json({ limit: '20mb' }));
app.use('/media/videos', express.static(VIDEOS_DIR));
app.use('/media/covers', express.static(COVERS_DIR));
app.use('/media/images', express.static(IMAGES_DIR));
app.use('/media/audio', express.static(AUDIO_DIR));
app.use(express.static(PUBLIC_DIR));

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, VIDEOS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.mp4') || '.mp4';
      cb(null, `${Date.now()}_${uuidv4().slice(0, 6)}${ext}`);
    }
  }),
  limits: { fileSize: 4 * 1024 * 1024 * 1024 } // 4GB
});

const coverUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, COVERS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.jpg') || '.jpg';
      cb(null, `cover_${Date.now()}_${uuidv4().slice(0, 6)}${ext}`);
    }
  }),
  limits: { fileSize: 20 * 1024 * 1024 }
});

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, IMAGES_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.jpg') || '.jpg';
      cb(null, `img_${Date.now()}_${uuidv4().slice(0, 6)}${ext}`);
    }
  }),
  limits: { fileSize: 20 * 1024 * 1024, files: 35 }
});

const audioUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, AUDIO_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.mp3') || '.mp3';
      cb(null, `bgm_${Date.now()}_${uuidv4().slice(0, 6)}${ext}`);
    }
  }),
  limits: { fileSize: 50 * 1024 * 1024 }
});

// ---- Health & Bootstrap ----
app.get('/api/bootstrap', (_req, res) => {
  res.json({
    appVersion: updateService.currentVersion,
    updateState: updateService.getState(),
    ffmpegReady: isFfmpegAvailable(),
    platforms: listPlatforms(),
    platformRules: PLATFORM_RULES,
    accounts: accountService.list(),
    drafts: store.listDrafts(),
    tasks: store.listTasks(),
    settings: store.getSettings(),
    detectedBrowsers: detectLocalBrowsers()
  });
});

// ---- SSE 实时事件流 ----
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  eventBus.addClient(res);
});

// ---- 账号管理 ----
app.get('/api/accounts', (_req, res) => {
  res.json(accountService.list());
});

app.post('/api/accounts', (req, res) => {
  try {
    const account = accountService.create(req.body || {});
    res.json(account);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/accounts/:id', (req, res) => {
  const updated = accountService.update(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ error: '账号不存在' });
  res.json(updated);
});

app.delete('/api/accounts/:id', async (req, res) => {
  try {
    const ok = await accountService.remove(req.params.id);
    if (!ok) return res.status(404).json({ error: '账号不存在' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/accounts/:id/login', async (req, res) => {
  try {
    const result = await accountService.startLogin(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/accounts/:id/confirm-login', async (req, res) => {
  try {
    const result = await accountService.confirmLogin(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/accounts/:id/cancel-login', async (req, res) => {
  try {
    const result = await accountService.cancelLogin(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/accounts/:id/check', async (req, res) => {
  try {
    const updated = await accountService.checkStatus(req.params.id);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/accounts/check-all', async (_req, res) => {
  const accounts = store.listAccounts();
  res.json({ started: true, total: accounts.length });
  // 顺序逐个检测，防止同时弹窗过多
  (async () => {
    for (const acc of accounts) {
      try {
        await accountService.checkStatus(acc.id);
      } catch {
        // continue
      }
    }
    eventBus.emit('system:notice', { level: 'success', message: '全部账号登录态批量检测完成！' });
  })();
});

app.post('/api/accounts/:id/workspace', async (req, res) => {
  try {
    const section = req.body?.section || 'home';
    const result = await accountService.openWorkspace(req.params.id, section);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---- 媒体上传与本地路径校验 ----
app.post('/api/media/video', videoUpload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未收到视频文件' });
  // 修复中文文件名编码
  const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  res.json({
    videoPath: req.file.path,
    videoName: originalName,
    videoUrl: `/media/videos/${req.file.filename}`,
    size: req.file.size
  });
});

app.post('/api/media/validate-path', (req, res) => {
  const raw = String(req.body?.path || '').trim().replace(/^["']|["']$/g, '');
  if (!raw) return res.status(400).json({ error: '请输入文件路径' });
  if (!fs.existsSync(raw)) return res.status(404).json({ error: '文件不存在，请检查路径是否正确' });
  const stat = fs.statSync(raw);
  if (!stat.isFile()) return res.status(400).json({ error: '该路径不是有效文件' });
  res.json({
    videoPath: raw,
    videoName: path.basename(raw),
    size: stat.size
  });
});

app.post('/api/media/cover', coverUpload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未收到封面图片' });
  res.json({
    coverPath: req.file.path,
    coverUrl: `/media/covers/${req.file.filename}`
  });
});

app.post('/api/media/images', imageUpload.array('files', 35), (req, res) => {
  const files = req.files || [];
  if (files.length === 0) return res.status(400).json({ error: '未收到图片文件' });
  res.json({
    images: files.map((f) => ({
      path: f.path,
      url: `/media/images/${f.filename}`,
      name: Buffer.from(f.originalname, 'latin1').toString('utf8')
    }))
  });
});

app.post('/api/media/audio', audioUpload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未收到音频文件' });
  const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  res.json({
    filePath: req.file.path,
    fileUrl: `/media/audio/${req.file.filename}`,
    fileName: originalName
  });
});

// ---- 全平台视频 BGM 本地混音合成（FFmpeg 无损极速重封装）----
app.post('/api/media/mix-bgm', async (req, res) => {
  try {
    const body = req.body || {};
    const result = await mixBgmIntoVideo({
      videoPath: body.videoPath,
      videoName: body.videoName,
      music: body.music,
      originalVolume: body.originalVolume,
      bgmVolume: body.bgmVolume,
      loopBgm: body.loopBgm !== false,
      fadeOut: body.fadeOut !== false
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---- 图集 + 背景音乐一键合成轮播短视频（MP4，全平台通用）----
app.post('/api/media/images-to-video', async (req, res) => {
  try {
    const body = req.body || {};
    const result = await createSlideshowVideo({
      imagePaths: body.imagePaths,
      title: body.title,
      music: body.music,
      aspect: body.aspect,
      durationPerImage: body.durationPerImage,
      transition: body.transition,
      bgMode: body.bgMode,
      bgmVolume: body.bgmVolume,
      fadeOut: body.fadeOut !== false
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/media/cover-base64', (req, res) => {
  try {
    const dataUrl = String(req.body?.dataUrl || '');
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
    if (!match) return res.status(400).json({ error: '无效的图片数据' });
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const filename = `frame_${Date.now()}_${uuidv4().slice(0, 6)}.${ext}`;
    const targetPath = path.join(COVERS_DIR, filename);
    fs.writeFileSync(targetPath, Buffer.from(match[2], 'base64'));
    res.json({
      coverPath: targetPath,
      coverUrl: `/media/covers/${filename}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- 草稿箱 ----
app.get('/api/drafts', (_req, res) => {
  res.json(store.listDrafts());
});

app.post('/api/drafts', (req, res) => {
  const body = req.body || {};
  const now = new Date().toISOString();
  const draft = {
    id: body.id || `draft_${uuidv4().slice(0, 8)}`,
    contentType: body.contentType === 'image_text' ? 'image_text' : 'video',
    title: String(body.title || '').trim() || '未命名草稿',
    description: String(body.description || ''),
    tags: Array.isArray(body.tags) ? body.tags : [],
    targetPlatforms: Array.isArray(body.targetPlatforms) ? body.targetPlatforms : null,
    platformOverrides: body.platformOverrides && typeof body.platformOverrides === 'object' ? body.platformOverrides : {},
    videoPath: body.videoPath || '',
    videoName: body.videoName || '',
    videoUrl: body.videoUrl || '',
    images: Array.isArray(body.images) ? body.images : [],
    coverPath: body.coverPath || '',
    coverUrl: body.coverUrl || '',
    accountIds: Array.isArray(body.accountIds) ? body.accountIds : [],
    publishMode: body.publishMode || 'review',
    createdAt: body.createdAt || now,
    updatedAt: now
  };
  store.upsertDraft(draft);
  res.json(draft);
});

app.delete('/api/drafts/:id', (req, res) => {
  const ok = store.deleteDraft(req.params.id);
  if (!ok) return res.status(404).json({ error: '草稿不存在' });
  res.json({ ok: true });
});

// ---- 发布任务与定时队列 ----
app.get('/api/tasks', (_req, res) => {
  res.json(store.listTasks());
});

app.post('/api/tasks', (req, res) => {
  try {
    const task = publishEngine.createTask(req.body || {});
    res.json(task);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/tasks/:id/retry', (req, res) => {
  try {
    const task = publishEngine.retryFailed(req.params.id);
    res.json(task);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/tasks/:id/run-now', (req, res) => {
  const task = store.getTask(req.params.id);
  if (!task) return res.status(404).json({ error: '任务不存在' });
  store.updateTask(task.id, { scheduledAt: null, status: 'queued' });
  publishEngine.executeTask(task.id);
  res.json(store.getTask(task.id));
});

app.delete('/api/tasks/:id', (req, res) => {
  const ok = store.deleteTask(req.params.id);
  if (!ok) return res.status(404).json({ error: '任务不存在' });
  res.json({ ok: true });
});

// ---- 系统设置 ----
app.get('/api/settings', (_req, res) => {
  res.json({
    settings: store.getSettings(),
    detectedBrowsers: detectLocalBrowsers()
  });
});

app.put('/api/settings', (req, res) => {
  const updated = store.updateSettings(req.body || {});
  res.json(updated);
});

// ---- AI 多平台文案一键改写 ----
app.post('/api/ai/rewrite', async (req, res) => {
  try {
    const result = await rewriteForPlatforms(req.body || {});
    res.json({ overrides: result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---- 配置一键导出与导入恢复 ----
app.get('/api/backup/export', (_req, res) => {
  const data = store.exportBackup();
  res.setHeader('Content-Disposition', `attachment; filename="litemedia-backup-${Date.now()}.json"`);
  res.json(data);
});

app.post('/api/backup/import', (req, res) => {
  try {
    const summary = store.importBackup(req.body);
    res.json({ ok: true, ...summary });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---- 软件版本检查与一键自动更新（基于 GitHub Releases）----
app.get('/api/system/update-state', (_req, res) => {
  res.json(updateService.getState());
});

app.post('/api/system/check-update', async (_req, res) => {
  const result = await updateService.checkForUpdates();
  res.json(result);
});

app.post('/api/system/download-update', async (_req, res) => {
  try {
    const result = await updateService.startDownload();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/system/install-update', async (_req, res) => {
  try {
    const result = await updateService.installDownloadedUpdate();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/system/open-release-page', (_req, res) => {
  res.json(updateService.openReleasePage());
});

// ---- 本地文件定位（打开文件所在文件夹）----
app.post('/api/system/reveal-file', (req, res) => {
  const filePath = String(req.body?.path || '').trim();
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: '文件不存在' });
  }
  const electron = globalThis.__OPENPOST_ELECTRON__;
  if (electron && typeof electron.revealFile === 'function') {
    electron.revealFile(filePath);
    return res.json({ ok: true });
  }
  res.json({ ok: false, error: '当前非桌面端运行，无法调起资源管理器' });
});

// ---- 在线音乐曲库（按平台定制分类 / 真实国内热歌榜 / 双引擎试听 / 本地音频库）----
app.get('/api/music/categories', (req, res) => {
  const platform = String(req.query.platform || 'douyin');
  res.json(getCategoriesForPlatform(platform));
});

app.get('/api/music/search', async (req, res) => {
  try {
    const platform = String(req.query.platform || 'douyin');
    const category = String(req.query.category || '');
    const q = String(req.query.q || '');
    const preferOfficial = req.query.preferOfficial === '1';
    const preferredAccountId = String(req.query.accountId || '').trim();

    const cats = getCategoriesForPlatform(platform);
    const activeCat = cats.find((c) => c.id === category) || cats[0];

    // 若非本地音乐，且请求优先使用官方直连，并且本机已有该平台在线账号 -> 直接走官方保活会话拉取！
    const electron = globalThis.__OPENPOST_ELECTRON__;
    if (
      preferOfficial &&
      activeCat?.source !== 'local' &&
      electron &&
      typeof electron.syncOfficialMusic === 'function'
    ) {
      const onlineAccount =
        (preferredAccountId &&
          store.listAccounts().find((a) => a.id === preferredAccountId && a.platform === platform)) ||
        store.listAccounts().find((a) => a.platform === platform && a.status === 'online');
      if (onlineAccount) {
        try {
          const official = await Promise.race([
            electron.syncOfficialMusic({
              account: onlineAccount,
              platform,
              categoryLabel: activeCat?.label || '推荐',
              query: q
            }),
            new Promise((_, rej) => setTimeout(() => rej(new Error('官方曲库同步超时(18s)')), 18000))
          ]);
          if (official && official.ok && official.items.length > 0) {
            return res.json({
              platform,
              category: activeCat?.id || category,
              query: q,
              items: official.items,
              sourceType: 'official',
              accountName: official.accountName || onlineAccount.nickname || onlineAccount.remark
            });
          }
        } catch (err) {
          console.warn(`[Music] Official sync fallback for ${platform}:`, err.message);
        }
      }
    }

    const result = await searchMusic({ platform, category, q });
    res.json({ sourceType: result.sourceType || 'public', ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 音频流代理：给抖音/快手/小红书/视频号官方音频附带正确 Referer，确保 100% 流畅试听且支持拖动进度条
app.get('/api/music/proxy-audio', async (req, res) => {
  try {
    const audioUrl = String(req.query.url || '').trim();
    const platform = String(req.query.platform || 'douyin');
    if (!audioUrl || !/^https?:\/\//i.test(audioUrl)) {
      return res.status(400).send('Invalid url');
    }
    const refererMap = {
      douyin: 'https://creator.douyin.com/',
      kuaishou: 'https://cp.kuaishou.com/',
      xiaohongshu: 'https://creator.xiaohongshu.com/',
      channels: 'https://channels.weixin.qq.com/'
    };
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
      Referer: refererMap[platform] || 'https://creator.douyin.com/'
    };
    if (req.headers.range) headers.Range = req.headers.range;

    const upstream = await fetch(audioUrl, { headers, signal: AbortSignal.timeout(12000) });
    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status).send('Audio upstream failed');
    }
    res.status(upstream.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const val = upstream.headers.get(h);
      if (val) res.setHeader(h, val);
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.end(buf);
  } catch (err) {
    res.status(502).send(err.message);
  }
});

// 使用当前平台已登录在线账号直连同步官方真实曲库（包含 @原声 与个人「收藏」）
app.post('/api/music/official-sync', async (req, res) => {
  try {
    const platform = String(req.body?.platform || 'douyin');
    const categoryLabel = String(req.body?.categoryLabel || '推荐');
    const query = String(req.body?.q || '').trim();
    const electron = globalThis.__OPENPOST_ELECTRON__;
    if (!electron || typeof electron.syncOfficialMusic !== 'function') {
      return res.status(400).json({ error: '仅在桌面客户端模式下支持直连官方曲库' });
    }
    const onlineAccount =
      store.listAccounts().find((a) => a.platform === platform && a.status === 'online') ||
      store.listAccounts().find((a) => a.platform === platform);
    if (!onlineAccount) {
      return res.status(400).json({ error: `请先在“多账号矩阵”中添加并扫码登录一个该平台账号，再同步官方曲库` });
    }
    const result = await electron.syncOfficialMusic({
      account: onlineAccount,
      platform,
      categoryLabel,
      query
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/music/play', async (req, res) => {
  try {
    const playableUrl = await resolvePlayablePreviewUrl({
      source: String(req.query.source || '163'),
      rawId: String(req.query.rawId || ''),
      title: String(req.query.title || ''),
      artist: String(req.query.artist || '')
    });
    if (!playableUrl) {
      return res.status(404).json({ error: '该歌曲因平台版权限制暂无公开试听片段，但仍可直接选用并在发布时自动搜索匹配' });
    }
    res.redirect(302, playableUrl);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/music/local/:filename', (req, res) => {
  const ok = deleteLocalMusic(req.params.filename);
  if (!ok) return res.status(404).json({ error: '音频文件不存在' });
  res.json({ ok: true });
});

// ---- 本地媒体缓存统计与安全清理（保留草稿和待发定时任务正在引用的素材）----
function getDirStats(dir) {
  let bytes = 0;
  let count = 0;
  if (!fs.existsSync(dir)) return { bytes, count };
  for (const name of fs.readdirSync(dir)) {
    const fp = path.join(dir, name);
    try {
      const st = fs.statSync(fp);
      if (st.isFile()) {
        bytes += st.size;
        count += 1;
      }
    } catch {
      // ignore
    }
  }
  return { bytes, count };
}

app.get('/api/system/cache-stats', (_req, res) => {
  const videos = getDirStats(VIDEOS_DIR);
  const images = getDirStats(IMAGES_DIR);
  const covers = getDirStats(COVERS_DIR);
  const audio = getDirStats(AUDIO_DIR);
  const totalBytes = videos.bytes + images.bytes + covers.bytes + audio.bytes;
  res.json({
    totalBytes,
    totalMB: Number((totalBytes / 1024 / 1024).toFixed(2)),
    videos,
    images,
    covers,
    audio
  });
});

app.post('/api/system/clear-cache', (_req, res) => {
  // 收集草稿箱与待执行定时任务正在引用的文件，避免误删
  const protectedPaths = new Set();
  for (const d of store.listDrafts()) {
    if (d.videoPath) protectedPaths.add(path.resolve(d.videoPath));
    if (d.coverPath) protectedPaths.add(path.resolve(d.coverPath));
    for (const img of d.images || []) {
      if (img.path) protectedPaths.add(path.resolve(img.path));
    }
  }
  for (const t of store.listTasks()) {
    if (t.status === 'scheduled' || t.status === 'running' || t.status === 'queued') {
      if (t.videoPath) protectedPaths.add(path.resolve(t.videoPath));
      if (t.coverPath) protectedPaths.add(path.resolve(t.coverPath));
      for (const img of t.images || []) {
        if (img.path) protectedPaths.add(path.resolve(img.path));
      }
    }
  }

  let removedFiles = 0;
  let freedBytes = 0;
  for (const dir of [VIDEOS_DIR, IMAGES_DIR, COVERS_DIR]) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const fp = path.resolve(dir, name);
      if (protectedPaths.has(fp)) continue;
      try {
        const st = fs.statSync(fp);
        if (st.isFile()) {
          fs.unlinkSync(fp);
          removedFiles += 1;
          freedBytes += st.size;
        }
      } catch {
        // ignore locked
      }
    }
  }
  res.json({
    ok: true,
    removedFiles,
    freedMB: Number((freedBytes / 1024 / 1024).toFixed(2))
  });
});

// ---- 批量创建多个视频/图文发布任务 ----
app.post('/api/tasks/batch', (req, res) => {
  try {
    const list = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
    if (list.length === 0) return res.status(400).json({ error: '批量任务列表不能为空' });
    const created = list.map((item) => publishEngine.createTask(item));
    res.json({ count: created.length, tasks: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export function startServer(port = PORT) {
  return new Promise((resolve) => {
    const server = app.listen(port, '127.0.0.1', () => {
      scheduler.start();
      console.log(`\n🚀 轻媒助手 (LiteMedia) 已启动: http://127.0.0.1:${port}\n`);
      resolve({ server, port });
    });
  });
}

// 直接运行 server.js 时自动监听
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  startServer();
}

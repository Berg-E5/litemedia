const path = require('node:path');
const zlib = require('node:zlib');
const { BrowserWindow, session, ipcMain } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const IDLE_TTL_MS = 3 * 60 * 1000;
const liveSessions = new Map();

// ---- 生成 200x200 纯色 PNG Base64（内存态，通过标准 DataTransfer 注入，全程零 CDP！）----
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
let cachedPlaceholderBase64 = '';
function getPlaceholderBase64() {
  if (cachedPlaceholderBase64) return cachedPlaceholderBase64;
  const w = 200;
  const h = 200;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const stride = w * 3;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const idx = y * (stride + 1) + 1 + x * 3;
      raw[idx] = 238;
      raw[idx + 1] = 242;
      raw[idx + 2] = 255;
    }
  }
  const png = Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', zlib.deflateSync(raw)), makeChunk('IEND', Buffer.alloc(0))]);
  cachedPlaceholderBase64 = png.toString('base64');
  return cachedPlaceholderBase64;
}

// 接收 preload 旁路捕获的官方音乐 JSON 包
let ipcHooked = false;
function ensureIpcListener() {
  if (ipcHooked) return;
  ipcHooked = true;
  ipcMain.on('official-music:packet', (event, data) => {
    for (const sess of liveSessions.values()) {
      if (sess.wc && !sess.wc.isDestroyed() && sess.wc === event.sender) {
        try {
          const json = JSON.parse(data.text);
          sess.responses.push({ url: data.url, json });
          if (sess.responses.length > 30) sess.responses.shift();
          console.log(`[OfficialMusic] captured packet (${sess.platform}): ${String(data.url).slice(0, 90)}`);
        } catch {
          // ignore
        }
        break;
      }
    }
  });
}

// 从官方 JSON 响应中提取音乐列表
function extractMusicItemsFromJson(obj, platform = 'douyin') {
  const results = [];
  const seen = new Set();

  const walk = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 9) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el, depth + 1);
      return;
    }

    const title = node.title || node.music_name || node.song_name || node.musicTitle || '';
    const author =
      node.author ||
      node.author_name ||
      node.owner_nickname ||
      node.owner_nick_name ||
      node.music_author ||
      node.artist ||
      node.artist_name ||
      node.singer ||
      node.matched_pgc_sound?.author ||
      node.matched_song?.author ||
      node.user?.nickname ||
      node.user_name ||
      node.nickname ||
      (title.startsWith('@') ? title.replace(/^@/, '').replace(/创作的原声.*$/, '') : '') ||
      '';
    const playUrl =
      node.play_url?.url_list?.[0] ||
      node.play_url?.uri ||
      (typeof node.play_url === 'string' ? node.play_url : '') ||
      node.playUrl ||
      node.audio_url ||
      node.audioUrl ||
      node.music_url ||
      '';
    const cover =
      node.cover_thumb?.url_list?.[0] ||
      node.cover_medium?.url_list?.[0] ||
      node.cover_hd?.url_list?.[0] ||
      node.cover_large?.url_list?.[0] ||
      (typeof node.cover === 'string' ? node.cover : '') ||
      node.coverUrl ||
      node.avatar_thumb?.url_list?.[0] ||
      '';
    const rawId = String(node.id_str || node.mid || node.music_id || node.musicId || node.id || '');
    const durationRaw = Number(node.duration || node.audition_duration || node.shoot_duration || 0);
    const durationSec = durationRaw > 1000 ? Math.round(durationRaw / 1000) : Math.round(durationRaw);
    const useCount = Number(node.user_count || node.use_count || node.used_count || 0);

    if (
      title &&
      typeof title === 'string' &&
      title.length <= 120 &&
      playUrl &&
      typeof playUrl === 'string' &&
      /^https?:\/\//i.test(playUrl)
    ) {
      const key = rawId || `${title}|${author}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({
          id: `${platform}_off_${rawId || results.length}`,
          musicId: rawId,
          title: title.trim(),
          artist: String(author || '原声作者').trim(),
          album: useCount > 0 ? `${useCount >= 10000 ? `${(useCount / 10000).toFixed(1)}万人使用` : `${useCount}人使用`}` : '官方实时曲库',
          cover,
          durationSec: durationSec || 20,
          previewUrl: `/api/music/proxy-audio?platform=${encodeURIComponent(platform)}&url=${encodeURIComponent(playUrl)}`,
          rawPlayUrl: playUrl,
          source: 'official'
        });
      }
    }

    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') walk(val, depth + 1);
    }
  };

  walk(obj);
  return results;
}

function destroyLiveSession(platform) {
  const s = liveSessions.get(platform);
  if (!s) return;
  if (s.idleTimer) clearTimeout(s.idleTimer);
  liveSessions.delete(platform);
  try {
    if (s.win && !s.win.isDestroyed()) s.win.destroy();
  } catch {
    // ignore
  }
}

function resetIdleTimer(platform) {
  const s = liveSessions.get(platform);
  if (!s) return;
  s.lastUsedAt = Date.now();
  if (s.idleTimer) clearTimeout(s.idleTimer);
  s.idleTimer = setTimeout(() => destroyLiveSession(platform), IDLE_TTL_MS);
}

function collectFromSessionResponses(sess, platform) {
  const merged = [];
  const dedup = new Set();
  for (const pkt of sess.responses) {
    const items = extractMusicItemsFromJson(pkt.json, platform);
    for (const it of items) {
      const k = it.musicId || `${it.title}|${it.artist}`;
      if (!dedup.has(k)) {
        dedup.add(k);
        merged.push(it);
      }
    }
  }
  return merged;
}

async function waitForCapturedMusic(sess, platform, timeoutMs = 4500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const items = collectFromSessionResponses(sess, platform);
    if (items.length > 0) {
      await sleep(300);
      return collectFromSessionResponses(sess, platform);
    }
    await sleep(220);
  }
  return collectFromSessionResponses(sess, platform);
}

const PLATFORM_IMAGE_UPLOAD_URLS = {
  douyin: 'https://creator.douyin.com/creator-micro/content/upload?default-tab=3',
  kuaishou: 'https://cp.kuaishou.com/article/publish/video?tabType=2',
  xiaohongshu: 'https://creator.xiaohongshu.com/publish/publish?source=official&target=image',
  channels: 'https://channels.weixin.qq.com/platform/post/finderNewLifeCreate'
};

async function ensureMusicSession({ account, platform, cleanUA, getPartition, applyAccountProxy, attachProtocolBlocker }) {
  ensureIpcListener();

  const existing = liveSessions.get(platform);
  if (existing && existing.accountId === account.id && existing.win && !existing.win.isDestroyed() && existing.ready) {
    resetIdleTimer(platform);
    return existing;
  }

  destroyLiveSession(platform);

  const targetUrl = PLATFORM_IMAGE_UPLOAD_URLS[platform];
  if (!targetUrl) {
    throw new Error(`平台 ${platform} 暂不支持官方曲库直连`);
  }

  const partition = getPartition(account.id);
  const ses = session.fromPartition(partition);
  ses.setUserAgent(cleanUA);
  await applyAccountProxy(ses, partition, account.proxy || '');

  const win = new BrowserWindow({
    width: 1240,
    height: 820,
    show: false,
    webPreferences: {
      partition,
      preload: path.join(__dirname, 'music-probe-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });
  const wc = win.webContents;
  wc.setUserAgent(cleanUA);
  if (typeof attachProtocolBlocker === 'function') {
    attachProtocolBlocker(wc, ses);
  }

  const sess = {
    platform,
    accountId: account.id,
    win,
    wc,
    ses,
    ready: false,
    responses: [],
    lastUsedAt: Date.now(),
    idleTimer: null,
    queue: Promise.resolve()
  };
  liveSessions.set(platform, sess);

  console.log(`[OfficialMusic] loading ${platform} => ${targetUrl}`);
  await Promise.race([win.loadURL(targetUrl).catch(() => {}), sleep(5000)]);
  await sleep(1000);

  const curUrl = (wc.getURL() || '').toLowerCase();
  console.log(`[OfficialMusic] loaded url: ${curUrl}`);
  if (curUrl.includes('login') || curUrl.includes('passport')) {
    destroyLiveSession(platform);
    throw new Error('该平台账号登录已过期，请重新扫码登录');
  }

  // 通过标准浏览器 DataTransfer API 注入内存 200x200 占位图（全程零 CDP！）
  const b64 = getPlaceholderBase64();
  let injected = false;
  for (let i = 0; i < 6; i++) {
    injected = await wc
      .executeJavaScript(`
        (() => {
          const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
          const inp = inputs.find(el => (el.accept || '').includes('image')) || inputs[0];
          if (!inp) return false;
          const bin = atob(${JSON.stringify(b64)});
          const arr = new Uint8Array(bin.length);
          for (let k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
          const file = new File([arr], 'probe.png', { type: 'image/png' });
          const dt = new DataTransfer();
          dt.items.add(file);
          inp.files = dt.files;
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        })()
      `)
      .catch(() => false);
    if (injected) {
      console.log(`[OfficialMusic] ${platform} DataTransfer placeholder injected (try ${i + 1})`);
      break;
    }
    await sleep(450);
  }

  if (injected) {
    const start = Date.now();
    while (Date.now() - start < 7000) {
      const targetRect = await wc
        .executeJavaScript(`
          (() => {
            const all = Array.from(document.querySelectorAll('button, span, div, a'));
            // 找到“点击添加合适作品风格音乐”旁边的“选择音乐”按钮（即页面中第 2 个“选择音乐”）
            const musicLabels = all.filter(e => (e.innerText || '').trim() === '选择音乐' && e.offsetParent !== null && e.getBoundingClientRect().width > 0);
            const target =
              (musicLabels.length >= 2 ? musicLabels[musicLabels.length - 1] : null) ||
              all.find(e => (e.innerText || '').trim() === '点击添加合适作品风格音乐' && e.offsetParent !== null);
            if (!target) return null;
            target.scrollIntoView({ block: 'center' });
            const r = target.getBoundingClientRect();
            target.click();
            return {
              text: (target.innerText || '').trim(),
              tag: target.tagName,
              x: Math.round(r.left + r.width / 2),
              y: Math.round(r.top + r.height / 2),
              totalMusicLabels: musicLabels.length
            };
          })()
        `)
        .catch(() => null);
      if (targetRect) {
        // 仅触发一次点击（避免 click() + mouseDown/Up 双击把刚弹出的选乐窗又点关闭了！）
        console.log(`[OfficialMusic] ${platform} clicked trigger ONCE: ${targetRect.text} (${targetRect.tag} @ ${targetRect.x},${targetRect.y}, labels=${targetRect.totalMusicLabels})`);
        await sleep(1800);
        break;
      }
      await sleep(450);
    }
  } else {
    console.log(`[OfficialMusic] ${platform} no file input found`);
  }

  sess.ready = true;
  resetIdleTimer(platform);
  return sess;
}

/**
 * 直接从已打开的抖音/平台官方「选择音乐」弹窗 DOM 中读取真实渲染出的歌曲列表
 * （包含 @xxx创作的原声、作者、时长、封面，100% 所见即所得！）
 */
async function extractMusicItemsFromDom(wc, platform = 'douyin') {
  try {
    const res = await wc.executeJavaScript(`
      (() => {
        const items = [];
        const seen = new Set();
        const fullText = document.body.innerText || '';
        const tailText = fullText.slice(-1400).replace(/\\s+/g, ' ');

        // 策略1：扫描所有包含时长 “00:xx / 01:xx / 02:xx / 03:xx” 的叶子或小型容器节点（兼容 img 和 CSS background-image）
        const nodes = Array.from(document.querySelectorAll('div, span, p, li')).filter(el => {
          const t = (el.innerText || '').trim();
          return t.length >= 5 && t.length <= 60 && /\\b0[0-9]:[0-5][0-9]\\b/.test(t) && !t.includes('00:00') && !t.includes('播放页面展示为准') && el.children.length <= 3;
        });

        for (const durEl of nodes) {
          const durText = (durEl.innerText || '').trim();
          let card = durEl.parentElement;
          for (let d = 0; d < 4 && card; d++) {
            const ct = (card.innerText || '').trim();
            const lines = ct.split('\\n').map(s => s.trim()).filter(Boolean);
            if (lines.length >= 2 && lines.length <= 6 && ct.length < 220) {
              const title = lines.find(l => !/\\b0[0-9]:[0-5][0-9]\\b/.test(l) && !/^(使用|试听|推荐|热门榜|收藏|飙升榜|原创榜|卡点|已使用|选择音乐)$/.test(l) && !/^\\d+(\\.\\d+)?[万w]?人?使用/.test(l)) || '';
              const m = durText.match(/\\b(0[0-9]):([0-5][0-9])\\b/);
              const durationSec = m ? (Number(m[1]) * 60 + Number(m[2])) : 20;
              const artist = durText.replace(/[·•\\s]*0[0-9]:[0-5][0-9].*$/, '').trim() || '抖音原声';
              let cover = '';
              const img = card.querySelector('img');
              if (img && img.src && img.src.startsWith('http')) {
                cover = img.src;
              } else {
                const bgNode = Array.from(card.querySelectorAll('div, span')).find(n => (getComputedStyle(n).backgroundImage || '').includes('http'));
                if (bgNode) {
                  const bm = getComputedStyle(bgNode).backgroundImage.match(/url\\(["']?(https?:[^"')]+)["']?\\)/);
                  if (bm) cover = bm[1];
                }
              }
              if (title && !seen.has(title + '|' + artist)) {
                seen.add(title + '|' + artist);
                items.push({ title, artist, durationSec, cover });
              }
              break;
            }
            card = card.parentElement;
          }
        }
        return { count: items.length, items, hasHotWord: fullText.includes('热门榜'), tail: tailText.slice(0, 420) };
      })()
    `);
    console.log(`[OfficialMusic] DOM scan (${platform}): count=${res.count}, hasHot=${res.hasHotWord}, tail=${res.tail}`);
    return (res.items || []).map((it, idx) => ({
      id: `${platform}_dom_${idx}_${it.title.slice(0, 12)}`,
      title: it.title,
      artist: it.artist,
      album: `${platform === 'douyin' ? '抖音官方曲库' : '官方曲库'}`,
      cover: it.cover,
      durationSec: it.durationSec || 20,
      previewUrl: `/api/music/play?source=163&title=${encodeURIComponent(it.title)}&artist=${encodeURIComponent(it.artist)}`,
      source: 'official'
    }));
  } catch (e) {
    console.log('[OfficialMusic] DOM scan error:', e.message);
    return [];
  }
}

async function syncOfficialMusic({
  account,
  platform,
  categoryLabel = '推荐',
  query = '',
  cleanUA,
  getPartition,
  applyAccountProxy,
  attachProtocolBlocker
}) {
  const sess = await ensureMusicSession({
    account,
    platform,
    cleanUA,
    getPartition,
    applyAccountProxy,
    attachProtocolBlocker
  });

  const run = async () => {
    resetIdleTimer(platform);
    const wc = sess.wc;

    // 确保官方「选择音乐」弹窗当前处于打开状态（检查是否能看到“热门榜”或“搜索音乐”）
    const modalVisible = await wc
      .executeJavaScript(`
        (() => {
          return !!document.querySelector('input[placeholder*="搜索音乐"], input[placeholder*="搜索歌名"]') ||
            (document.body.innerText || '').includes('热门榜');
        })()
      `)
      .catch(() => false);

    if (!modalVisible) {
      await wc
        .executeJavaScript(`
          (() => {
            const all = Array.from(document.querySelectorAll('button, span, div, a'));
            const musicLabels = all.filter(e => (e.innerText || '').trim() === '选择音乐' && e.offsetParent !== null && e.getBoundingClientRect().width > 0);
            const target = musicLabels.length >= 2 ? musicLabels[musicLabels.length - 1] : musicLabels[0];
            if (target) { target.scrollIntoView({ block: 'center' }); target.click(); return true; }
            return false;
          })()
        `)
        .catch(() => {});
      await sleep(1500);
    }

    // 首次请求“推荐”优先返回网络包，若无网络包直接读已打开弹窗 DOM！
    if (!query && categoryLabel === '推荐') {
      const already = await waitForCapturedMusic(sess, platform, 1200);
      if (already.length > 0) {
        return { ok: true, source: 'official', accountName: account.nickname || account.remark, items: already };
      }
      const domItems = await extractMusicItemsFromDom(wc, platform);
      if (domItems.length > 0) {
        return { ok: true, source: 'official', accountName: account.nickname || account.remark, items: domItems };
      }
    }

    sess.responses = [];

    if (query) {
      const focused = await wc
        .executeJavaScript(`
          (() => {
            const inp = document.querySelector('input[placeholder*="搜索音乐"], input[placeholder*="搜索歌名"], input[placeholder*="音乐"]');
            if (!inp) return false;
            inp.focus();
            inp.click();
            inp.select?.();
            return true;
          })()
        `)
        .catch(() => false);
      if (focused) {
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'A', modifiers: ['control'] });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'A', modifiers: ['control'] });
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Backspace' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Backspace' });
        await sleep(100);
        await wc.insertText(query);
        await sleep(200);
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
      }
    } else if (categoryLabel) {
      await wc
        .executeJavaScript(`
          (() => {
            const inp = document.querySelector('input[placeholder*="搜索音乐"], input[placeholder*="搜索歌名"]');
            if (inp && inp.value) {
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
              if (setter) setter.call(inp, '');
              else inp.value = '';
              inp.dispatchEvent(new Event('input', { bubbles: true }));
            }
          })()
        `)
        .catch(() => {});

      const clickedDirect = await wc
        .executeJavaScript(`
          (() => {
            const target = ${JSON.stringify(categoryLabel)};
            const els = Array.from(document.querySelectorAll('span, div, li, button, a'));
            const hit = els.find(e => (e.innerText || '').trim() === target && e.offsetParent !== null && e.getBoundingClientRect().width > 0);
            if (hit) { hit.click(); return true; }
            return false;
          })()
        `)
        .catch(() => false);

      if (!clickedDirect) {
        await wc
          .executeJavaScript(`
            (() => {
              const anchor = Array.from(document.querySelectorAll('span, div')).find(e => ['卡点', '原创榜', '飙升榜'].includes((e.innerText || '').trim()) && e.offsetParent !== null);
              if (anchor) {
                const parent = anchor.closest('[class*="tab"], [class*="nav"], [class*="category"], div')?.parentElement || anchor.parentElement;
                if (parent) {
                  const icons = Array.from(parent.querySelectorAll('svg, button, span[role="button"], [class*="arrow"], [class*="more"], [class*="next"]'));
                  const rightBtn = icons[icons.length - 1];
                  if (rightBtn) rightBtn.click();
                }
              }
            })()
          `)
          .catch(() => {});
        await sleep(500);
        await wc
          .executeJavaScript(`
            (() => {
              const target = ${JSON.stringify(categoryLabel)};
              const els = Array.from(document.querySelectorAll('span, div, li, button, a'));
              const hit = els.find(e => (e.innerText || '').trim() === target && e.offsetParent !== null);
              if (hit) { hit.click(); return true; }
              return false;
            })()
          `)
          .catch(() => {});
      }
    }

    let items = await waitForCapturedMusic(sess, platform, 2400);
    if (items.length === 0) {
      items = await extractMusicItemsFromDom(wc, platform);
    }
    return {
      ok: items.length > 0,
      source: 'official',
      accountName: account.nickname || account.remark,
      items
    };
  };

  const next = sess.queue.then(run, run);
  sess.queue = next.catch(() => {});
  return next;
}

function closeAllMusicSessions() {
  for (const p of [...liveSessions.keys()]) destroyLiveSession(p);
}

module.exports = {
  syncOfficialMusic,
  destroyLiveSession,
  closeAllMusicSessions
};

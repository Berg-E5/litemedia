const fs = require('node:fs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 20 个平台的视频 & 图文发布元数据（在 Electron 同内核隔离分区中原生执行）
const PLATFORM_PUBLISH_CONFIG = {
  douyin: {
    videoUrl: 'https://creator.douyin.com/creator-micro/content/upload',
    imageUrl: 'https://creator.douyin.com/creator-micro/content/upload?default-tab=3',
    imagePreClicks: ['发布图文', '上传图文'],
    maxTitleLen: 30,
    titleSelectors: ['input[placeholder*="填写作品标题"]', 'input[placeholder*="好的标题"]', 'input[placeholder*="标题"]', '.semi-input-wrapper input'],
    descSelectors: ['.zone-container[contenteditable="true"]', '[data-placeholder*="作品简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  kuaishou: {
    videoUrl: 'https://cp.kuaishou.com/article/publish/video',
    imageUrl: 'https://cp.kuaishou.com/article/publish/video?tabType=2',
    imagePreClicks: ['上传图文', '发布图文'],
    imageUploadTriggerTexts: ['上传图片', '点击上传', '拖拽图片到此或点击上传'],
    videoUploadTriggerTexts: ['上传视频', '拖拽视频到此或点击上传'],
    mergeTitleIntoDesc: true,
    imageTitleSelectors: ['input[placeholder*="填写标题"]', 'input[placeholder*="输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: [
      '#work-description-edit',
      '[data-placeholder*="添加合适的话题"]',
      '[data-placeholder*="作品描述"]',
      '[data-placeholder*="描述"]',
      'div[placeholder*="添加合适的话题和描述"]',
      'div[placeholder*="描述"]',
      'textarea[placeholder*="描述"]',
      'textarea[placeholder*="作品"]',
      'textarea[placeholder*="说说"]',
      'div[contenteditable="true"]',
      'textarea.ant-input',
      'textarea'
    ],
    publishTexts: ['发布', '立即发布']
  },
  channels: {
    videoUrl: 'https://channels.weixin.qq.com/platform/post/create',
    imageUrl: 'https://channels.weixin.qq.com/platform/post/finderNewLifeCreate',
    imagePreClicks: ['发表图文', '发图文', '图文'],
    mergeTitleIntoDesc: true,
    imageTitleSelectors: ['input[placeholder*="填写标题"]', 'input[placeholder*="输入标题"]', 'input[placeholder*="标题"]'],
    shortTitleSelectors: ['input[placeholder*="概括视频主要内容"]', 'input[placeholder*="短标题"]'],
    descSelectors: [
      'div.input-editor[contenteditable="true"]',
      '[data-placeholder*="添加描述"]',
      '[data-placeholder*="填写描述"]',
      '[data-placeholder*="说点什么"]',
      '[contenteditable="true"]',
      'textarea'
    ],
    publishTexts: ['发表']
  },
  xiaohongshu: {
    videoUrl: 'https://creator.xiaohongshu.com/publish/publish?source=official',
    imageUrl: 'https://creator.xiaohongshu.com/publish/publish?source=official&target=image',
    videoPreClicks: ['上传视频'],
    imagePreClicks: ['上传图文'],
    maxTitleLen: 20,
    titleSelectors: ['input[placeholder*="填写标题"]', '.c-input_inner', 'input.d-text'],
    descSelectors: ['#post-textarea', '.ql-editor[contenteditable="true"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  bilibili: {
    videoUrl: 'https://member.bilibili.com/platform/upload/video/frame',
    imageUrl: 'https://member.bilibili.com/platform/upload/text/new-edit',
    maxTitleLen: 80,
    titleSelectors: ['input[placeholder*="请输入稿件标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['.ql-editor[contenteditable="true"]', 'textarea[placeholder*="填写更全面的相关信息"]'],
    tagInputSelectors: ['input[placeholder*="按回车键Enter创建标签"]', 'input[placeholder*="创建标签"]'],
    publishTexts: ['立即投稿']
  },
  xigua: {
    videoUrl: 'https://studio.ixigua.com/upload',
    imageUrl: 'https://mp.toutiao.com/profile_v4/weitoutiao/publish',
    maxTitleLen: 30,
    titleSelectors: ['input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  toutiao: {
    videoUrl: 'https://mp.toutiao.com/profile_v4/xigua/upload-video',
    imageUrl: 'https://mp.toutiao.com/profile_v4/weitoutiao/publish',
    richTextImageMode: true,
    maxTitleLen: 30,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '.ProseMirror[contenteditable="true"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  baijiahao: {
    videoUrl: 'https://baijiahao.baidu.com/builder/rc/edit?type=videoV2',
    imageUrl: 'https://baijiahao.baidu.com/builder/rc/edit?type=news',
    richTextImageMode: true,
    maxTitleLen: 40,
    titleSelectors: ['textarea[placeholder*="请输入标题"]', 'input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '.ProseMirror[contenteditable="true"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  qie: {
    videoUrl: 'https://om.qq.com/article/articlePublish#/video',
    imageUrl: 'https://om.qq.com/article/articlePublish#/article',
    richTextImageMode: true,
    imagePreClicks: ['发图文', '发布图文', '写文章', '图文'],
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'textarea[placeholder*="请输入标题"]', 'input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
    descSelectors: ['.ProseMirror[contenteditable="true"]', '.ql-editor[contenteditable="true"]', '[contenteditable="true"]', 'textarea[placeholder*="正文"]', 'textarea[placeholder*="简介"]'],
    publishTexts: ['发布']
  },
  wechat_mp: {
    videoUrl: 'https://mp.weixin.qq.com/',
    imageUrl: 'https://mp.weixin.qq.com/',
    richTextImageMode: true,
    videoPreClicks: ['视频'],
    imagePreClicks: ['图文', '图片/文字'],
    maxTitleLen: 64,
    titleSelectors: ['input[placeholder*="请在这里输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '.ProseMirror[contenteditable="true"]', '[contenteditable="true"]'],
    publishTexts: ['发表']
  },
  weibo: {
    videoUrl: 'https://weibo.com/upload/channel',
    imageUrl: 'https://weibo.com/',
    richTextImageMode: true,
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="填写标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="有什么新鲜事"]', 'textarea[placeholder*="微博正文"]', 'textarea[placeholder*="描述"]', '[contenteditable="true"]'],
    publishTexts: ['发布', '发送']
  },
  zhihu: {
    videoUrl: 'https://www.zhihu.com/creator/video-upload',
    imageUrl: 'https://zhuanlan.zhihu.com/write',
    richTextImageMode: true,
    maxTitleLen: 50,
    titleSelectors: ['input[placeholder*="输入视频标题"]', 'textarea[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="填写视频简介"]', '.DraftEditor-editorContainer [contenteditable="true"]', '[contenteditable="true"]'],
    publishTexts: ['发布视频', '发布']
  },
  sohu: {
    videoUrl: 'https://mp.sohu.com/mpfe/v4/contentManagement/news/addarticle?contentType=video',
    imageUrl: 'https://mp.sohu.com/mpfe/v4/contentManagement/news/addarticle',
    richTextImageMode: true,
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  netease: {
    videoUrl: 'https://mp.163.com/subscribe_v4/index.html#/video-publish',
    imageUrl: 'https://mp.163.com/subscribe_v4/index.html#/article-publish',
    richTextImageMode: true,
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  dayu: {
    videoUrl: 'https://mp.dayu.com/dashboard/video/write',
    imageUrl: 'https://mp.dayu.com/dashboard/article/write',
    richTextImageMode: true,
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发表', '发布']
  },
  iqiyi: {
    videoUrl: 'https://mp.iqiyi.com/publish/video',
    imageUrl: 'https://mp.iqiyi.com/publish/dynamic',
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  yidian: {
    videoUrl: 'https://mp.yidianzixun.com/#/Writing/videoEditor',
    imageUrl: 'https://mp.yidianzixun.com/#/Writing/shortContent',
    richTextImageMode: true,
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  youtube: {
    videoUrl: 'https://studio.youtube.com/',
    imageUrl: 'https://studio.youtube.com/',
    videoPreClicks: ['创建', 'Create', '上传视频', 'Upload videos'],
    maxTitleLen: 100,
    titleSelectors: ['#title-textarea #textbox', 'div#textbox[aria-label*="标题"]', 'div#textbox[aria-label*="title" i]'],
    descSelectors: ['#description-textarea #textbox', 'div#textbox[aria-label*="介绍"]', 'div#textbox[aria-label*="Tell viewers"]'],
    publishTexts: ['发布', 'Publish']
  },
  tiktok: {
    videoUrl: 'https://www.tiktok.com/tiktokstudio/upload',
    imageUrl: 'https://www.tiktok.com/tiktokstudio/upload',
    mergeTitleIntoDesc: true,
    descSelectors: ['.public-DraftEditor-content[contenteditable="true"]', 'div[contenteditable="true"]'],
    publishTexts: ['发布', 'Post']
  },
  x: {
    videoUrl: 'https://x.com/compose/post',
    imageUrl: 'https://x.com/compose/post',
    mergeTitleIntoDesc: true,
    descSelectors: ['[data-testid="tweetTextarea_0"]', 'div[role="textbox"][contenteditable="true"]'],
    publishTexts: ['发帖', 'Post']
  }
};

/**
 * 递归穿透 Shadow DOM 与 iframe 查找匹配类型的 <input type="file"> 节点（严格拒绝类型冲突的 input）
 */
function findFileInputNodeId(node, preferAccept = 'video') {
  if (!node) return null;
  let best = null;
  let bestScore = -999;

  const walk = (n) => {
    if (!n) return;
    if (n.nodeName === 'INPUT' && Array.isArray(n.attributes)) {
      const attrs = {};
      for (let i = 0; i < n.attributes.length; i += 2) {
        attrs[n.attributes[i].toLowerCase()] = (n.attributes[i + 1] || '').toLowerCase();
      }
      if (attrs.type === 'file' && attrs.disabled === undefined) {
        const accept = attrs.accept || '';
        const hasImg = accept.includes('image') || /\.jpg|\.jpeg|\.png|\.webp/.test(accept);
        const hasVid = accept.includes('video') || /\.mp4|\.mov|\.flv/.test(accept);
        let score = 0;
        if (preferAccept === 'image') {
          if (hasVid && !hasImg) score = -500; // 严格拒绝纯视频上传框
          else if (hasImg) score = 100;
          else score = 10;
        } else if (preferAccept === 'video') {
          if (hasImg && !hasVid) score = -500; // 严格拒绝纯图片/封面上传框
          else if (hasVid) score = 100;
          else score = 10;
        }
        if (attrs.multiple !== undefined) score += 20;
        if (score > bestScore && score > 0) {
          bestScore = score;
          best = n.nodeId;
        }
      }
    }
    if (n.shadowRoots) {
      for (const sr of n.shadowRoots) walk(sr);
    }
    if (n.contentDocument) walk(n.contentDocument);
    if (n.children) {
      for (const ch of n.children) walk(ch);
    }
  };

  walk(node);
  return best;
}

/**
 * 通过拦截 Chromium 原生文件选择弹窗（Page.setInterceptFileChooserDialog）+ 真实受信任鼠标点击上传按钮注入文件。
 * 专治快手等前端点击按钮时动态创建离屏 <input type="file"> 或在隐藏 Tab 保留多个 input 导致 DOM 直插不触发的问题！
 */
async function uploadViaFileChooser(wc, filePaths, triggerTexts = [], timeoutMs = 15000) {
  if (!triggerTexts || triggerTexts.length === 0) return false;
  for (const fp of filePaths) {
    if (!fp || !fs.existsSync(fp)) {
      throw new Error(`本地文件不存在：${fp}`);
    }
  }

  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (wc.isDestroyed()) throw new Error('发布窗口已关闭');

    // 先定位页面上可见的上传触发按钮坐标（优先匹配 <button> 或明确可点击按钮）
    const pt = await wc
      .executeJavaScript(`
        (() => {
          const targets = ${JSON.stringify(triggerTexts)};
          const els = [];
          const visited = new Set();
          const walk = (root) => {
            if (!root || visited.has(root) || !root.querySelectorAll) return;
            visited.add(root);
            for (const el of root.querySelectorAll('*')) {
              if (el.children.length <= 2) {
                const t = (el.innerText || '').trim();
                if (t && targets.includes(t)) {
                  const r = el.getBoundingClientRect();
                  if (r && r.width > 16 && r.height > 14) {
                    const tag = el.tagName;
                    const isBtn = tag === 'BUTTON' || el.getAttribute('role') === 'button' || Boolean(el.closest && el.closest('button'));
                    const inDropArea = r.top > 160;
                    els.push({ el, text: t, isBtn, inDropArea, area: r.width * r.height });
                  }
                }
              }
              if (el.shadowRoot) walk(el.shadowRoot);
            }
          };
          walk(document);
          if (els.length === 0) return null;
          // 按 triggerTexts 顺序 + 优先主内容区(避开顶部 Tab 栏) + 按钮优先排序
          els.sort((a, b) => {
            const ia = targets.indexOf(a.text);
            const ib = targets.indexOf(b.text);
            if (ia !== ib) return ia - ib;
            if (a.inDropArea !== b.inDropArea) return a.inDropArea ? -1 : 1;
            if (a.isBtn !== b.isBtn) return a.isBtn ? -1 : 1;
            return b.area - a.area;
          });
          const best = els[0].el;
          best.scrollIntoView({ block: 'center' });
          const r = best.getBoundingClientRect();
          return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), text: els[0].text };
        })()
      `)
      .catch(() => null);

    if (!pt) {
      await sleep(700);
      continue;
    }

    await sleep(150);
    let attached = false;
    let msgHandler = null;
    try {
      if (!wc.debugger.isAttached()) {
        wc.debugger.attach('1.3');
        attached = true;
      }
      await wc.debugger.sendCommand('Page.enable');
      await wc.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true });

      const chosenPromise = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (msgHandler) wc.debugger.removeListener('message', msgHandler);
          reject(new Error('file_chooser_timeout'));
        }, 4500);

        msgHandler = async (_e, method, params) => {
          if (method === 'Page.fileChooserOpened') {
            clearTimeout(timer);
            wc.debugger.removeListener('message', msgHandler);
            msgHandler = null;
            try {
              if (params && params.backendNodeId) {
                await wc.debugger.sendCommand('DOM.setFileInputFiles', {
                  backendNodeId: params.backendNodeId,
                  files: filePaths
                });
                resolve(true);
              } else {
                reject(new Error('missing_backend_node_id'));
              }
            } catch (err) {
              reject(err);
            }
          }
        };
        wc.debugger.on('message', msgHandler);
      });

      // 发送受信任的真实鼠标点击（Chromium 仅允许真实用户手势触发 file chooser）
      await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: pt.x,
        y: pt.y
      });
      await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: pt.x,
        y: pt.y,
        button: 'left',
        clickCount: 1
      });
      await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: pt.x,
        y: pt.y,
        button: 'left',
        clickCount: 1
      });

      const ok = await chosenPromise;
      if (ok) return true;
    } catch {
      // retry or fall back to DOM input injection
    } finally {
      if (msgHandler) {
        try {
          wc.debugger.removeListener('message', msgHandler);
        } catch {}
      }
      if (wc.debugger.isAttached()) {
        await wc.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: false }).catch(() => {});
        if (attached) {
          try {
            wc.debugger.detach();
          } catch {}
        }
      }
    }
    await sleep(800);
  }
  return false;
}

/**
 * 通过短暂 attach CDP debugger 注入本地文件（视频或多张图片），注入完毕立即 detach 零残留！
 * 核心优化：
 * 1) 优先使用 Runtime.evaluate 穿透任意深度 Shadow DOM（解决微信视频号 Wujie 多层嵌套）+ 同源 iframe；
 * 2) 智能评分选出最匹配且位于当前可见 Tab 的 <input type="file">，严格拒绝把图片塞进隐藏视频框（解决快手图文超时）；
 * 3) 直接通过 DOM.setFileInputFiles({ objectId, files }) 注入，不触发深层 DOM.getDocument 卡顿。
 */
async function setFilesViaShortDebugger(
  wc,
  filePaths,
  preferAccept = 'video',
  timeoutMs = 25000,
  { allowDeepDocFallback = true, onRetryPreClick = null } = {}
) {
  for (const fp of filePaths) {
    if (!fp || !fs.existsSync(fp)) {
      throw new Error(`本地文件不存在：${fp}`);
    }
  }

  const wantMultiple = filePaths.length > 1;
  const start = Date.now();
  let retriedPreClick = false;

  while (Date.now() - start < timeoutMs) {
    if (wc.isDestroyed()) throw new Error('发布窗口已关闭');
    let attached = false;
    try {
      if (!wc.debugger.isAttached()) {
        wc.debugger.attach('1.3');
        attached = true;
      }

      // 方案 1：Runtime.evaluate 穿透任意深度 Shadow DOM + 同源 iframe，按类型与可见性精准打分
      const evalExpr = `
        (() => {
          const prefer = ${JSON.stringify(preferAccept)};
          const wantMultiple = ${JSON.stringify(wantMultiple)};
          const inputs = [];
          const visited = new Set();

          const walk = (root) => {
            if (!root || visited.has(root)) return;
            visited.add(root);
            let all = [];
            try { all = root.querySelectorAll('*'); } catch { return; }
            for (const el of all) {
              if (el.tagName === 'INPUT' && (el.type || '').toLowerCase() === 'file' && !el.disabled) {
                inputs.push(el);
              }
              if (el.shadowRoot) walk(el.shadowRoot);
              if (el.tagName === 'IFRAME') {
                try {
                  if (el.contentDocument) walk(el.contentDocument);
                } catch {}
              }
            }
          };

          walk(document);

          const isBoxVisible = (el) => {
            let cur = el;
            for (let i = 0; i < 4 && cur; i++) {
              try {
                const st = getComputedStyle(cur);
                if (st.display === 'none' || st.visibility === 'hidden') {
                  if (i > 0) return false;
                }
                const r = cur.getBoundingClientRect();
                if (r && r.width > 12 && r.height > 12) return true;
              } catch {}
              cur = cur.parentElement;
            }
            return false;
          };

          let best = null;
          let bestScore = 0;

          for (const inp of inputs) {
            const accept = (inp.getAttribute('accept') || '').toLowerCase();
            const hasImg = accept.includes('image') || /\\.jpg|\\.jpeg|\\.png|\\.webp/.test(accept);
            const hasVid = accept.includes('video') || /\\.mp4|\\.mov|\\.flv/.test(accept);
            const hasAudio = accept.includes('audio') || /\\.mp3|\\.wav|\\.srt|\\.vtt/.test(accept);

            let score = 0;
            if (prefer === 'image') {
              if (hasVid && !hasImg) continue; // 绝对不能把图片注入视频框
              if (hasAudio && !hasImg) continue;
              score += hasImg ? 100 : 15;
            } else if (prefer === 'video') {
              if (hasImg && !hasVid) continue; // 绝对不能把视频注入封面图框
              if (hasAudio && !hasVid) continue;
              score += hasVid ? 100 : 15;
            } else {
              score += 10;
            }

            if (wantMultiple && inp.multiple) score += 40;
            if (isBoxVisible(inp)) score += 35;

            if (score > bestScore) {
              bestScore = score;
              best = inp;
            }
          }
          return best;
        })()
      `;

      const evalRes = await wc.debugger
        .sendCommand('Runtime.evaluate', {
          expression: evalExpr,
          returnByValue: false
        })
        .catch(() => null);

      const objectId = evalRes?.result?.objectId;
      if (objectId) {
        await wc.debugger.sendCommand('DOM.setFileInputFiles', {
          objectId,
          files: filePaths
        });
        return true;
      }

      // 方案 2（兜底跨域 iframe）：DOM.getDocument({ depth: 14, pierce: true })
      if (allowDeepDocFallback) {
        const deep = await wc.debugger
          .sendCommand('DOM.getDocument', { depth: 14, pierce: true })
          .catch(() => null);
        const nodeId = deep ? findFileInputNodeId(deep.root, preferAccept) : 0;
        if (nodeId) {
          await wc.debugger.sendCommand('DOM.setFileInputFiles', {
            nodeId,
            files: filePaths
          });
          return true;
        }
      }
    } catch {
      // page may still be loading
    } finally {
      if (attached && wc.debugger.isAttached()) {
        try {
          wc.debugger.detach();
        } catch {
          // ignore
        }
      }
    }

    // 若 4.5 秒后仍未出现上传框，尝试重新点一次前置 Tab（应对微前端延迟渲染）
    if (!retriedPreClick && typeof onRetryPreClick === 'function' && Date.now() - start > 4500) {
      retriedPreClick = true;
      await onRetryPreClick().catch(() => {});
    }

    await sleep(900);
  }
  return false;
}

async function clickByTextInPage(wc, texts = [], { preferLast = false } = {}) {
  if (!texts || texts.length === 0) return false;
  try {
    return await wc.executeJavaScript(`
      (() => {
        const targets = ${JSON.stringify(texts)};
        const preferLast = ${JSON.stringify(preferLast)};
        const els = [];
        const visited = new Set();

        const collectAll = (root) => {
          if (!root || visited.has(root) || !root.querySelectorAll) return;
          visited.add(root);
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.children.length <= 2) {
              const tag = el.tagName;
              if (tag === 'BUTTON' || tag === 'A' || tag === 'SPAN' || tag === 'LI' || tag === 'LABEL' || tag === 'DIV' || el.getAttribute('role') === 'tab') {
                els.push(el);
              }
            }
            if (el.shadowRoot) collectAll(el.shadowRoot);
            if (el.tagName === 'IFRAME') {
              try {
                if (el.contentDocument) collectAll(el.contentDocument);
              } catch {}
            }
          }
        };
        collectAll(document);

        for (const text of targets) {
          const matches = els.filter(el => {
            const t = (el.innerText || '').trim();
            if (t !== text) return false;
            const r = el.getBoundingClientRect();
            return r && r.width > 0 && r.height > 0;
          });
          if (matches.length > 0) {
            const target = preferLast ? matches[matches.length - 1] : matches[0];
            target.scrollIntoView({ block: 'center' });
            target.click();
            return true;
          }
        }
        return false;
      })()
    `);
  } catch {
    return false;
  }
}

async function clickToolbarImageButton(wc) {
  try {
    const clickedBySel = await wc.executeJavaScript(`
      (() => {
        const selectors = [
          '[title*="图片"]',
          '[aria-label*="图片"]',
          '[data-tooltip*="图片"]',
          '[title*="插图"]',
          '.ql-image',
          '.edui-for-simpleupload',
          '.edui-for-insertimage',
          'button[class*="image"]',
          '[class*="toolbar"] [class*="image"]'
        ];
        const visited = new Set();
        const search = (root) => {
          if (!root || visited.has(root)) return false;
          visited.add(root);
          for (const sel of selectors) {
            try {
              const el = root.querySelector(sel);
              if (el) {
                const r = el.getBoundingClientRect();
                if (r && r.width > 0 && r.height > 0) {
                  el.scrollIntoView({ block: 'center' });
                  el.click();
                  return true;
                }
              }
            } catch {}
          }
          const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
          for (const node of all) {
            if (node.shadowRoot && search(node.shadowRoot)) return true;
            if (node.tagName === 'IFRAME') {
              try {
                if (node.contentDocument && search(node.contentDocument)) return true;
              } catch {}
            }
          }
          return false;
        };
        return search(document);
      })()
    `);
    if (clickedBySel) return true;
  } catch {
    // ignore
  }
  return await clickByTextInPage(wc, ['插入图片', '上传图片', '添加图片', '本地上传', '图片']);
}

async function dismissCommonPopups(wc) {
  await clickByTextInPage(wc, ['我知道了', '知道了', '跳过', '暂不', '以后再说', '不再提示', '稍后再说']);
}

async function focusSelectorInPage(wc, selectors = []) {
  if (!selectors || selectors.length === 0) return null;
  try {
    return await wc.executeJavaScript(`
      (() => {
        const selectors = ${JSON.stringify(selectors)};
        const visited = new Set();
        const searchRoot = (root) => {
          if (!root || visited.has(root)) return null;
          visited.add(root);
          for (const sel of selectors) {
            try {
              const nodes = root.querySelectorAll(sel);
              for (const el of nodes) {
                const r = el.getBoundingClientRect();
                if (r && r.width > 20 && r.height > 14 && (el.offsetParent !== null || getComputedStyle(el).position === 'fixed' || root !== document)) {
                  el.scrollIntoView({ block: 'center' });
                  el.focus();
                  el.click();
                  return { tag: el.tagName, editable: el.isContentEditable };
                }
              }
            } catch {}
          }
          const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
          for (const node of all) {
            if (node.shadowRoot) {
              const found = searchRoot(node.shadowRoot);
              if (found) return found;
            }
            if (node.tagName === 'IFRAME') {
              try {
                if (node.contentDocument) {
                  const found = searchRoot(node.contentDocument);
                  if (found) return found;
                }
              } catch {}
            }
          }
          return null;
        };
        return searchRoot(document);
      })()
    `);
  } catch {
    return null;
  }
}

async function fillFocusedField(wc, text, isInputTag) {
  if (!text) return;
  if (isInputTag) {
    // 穿透 Shadow DOM 与同源 iframe 找到真正处于焦点的 INPUT / TEXTAREA，并触发 React/Vue 原生 setter
    await wc.executeJavaScript(`
      (() => {
        const getDeepActive = (doc) => {
          let el = doc && doc.activeElement;
          while (el) {
            if (el.shadowRoot && el.shadowRoot.activeElement) {
              el = el.shadowRoot.activeElement;
            } else if (el.tagName === 'IFRAME') {
              try {
                if (el.contentDocument && el.contentDocument.activeElement) {
                  el = el.contentDocument.activeElement;
                  continue;
                }
              } catch {}
              break;
            } else {
              break;
            }
          }
          return el;
        };
        const el = getDeepActive(document);
        if (!el) return;
        const val = ${JSON.stringify(text)};
        const win = el.ownerDocument?.defaultView || window;
        const proto = el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
  } else {
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'A', modifiers: ['control'] });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'A', modifiers: ['control'] });
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Backspace' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Backspace' });
    await sleep(120);
    await wc.insertText(text);
  }
}

async function fillContentFields({ wc, cfg, account, adapterMeta, payload, isImageMode, onLog }) {
  const effectiveTitleSelectors =
    isImageMode && cfg.imageTitleSelectors?.length ? cfg.imageTitleSelectors : cfg.titleSelectors;

  // 填写标题
  let titleFilled = false;
  if (payload.title && effectiveTitleSelectors?.length) {
    const titleHit = await focusSelectorInPage(wc, effectiveTitleSelectors);
    if (titleHit) {
      const finalTitle = cfg.maxTitleLen ? payload.title.slice(0, cfg.maxTitleLen) : payload.title;
      await fillFocusedField(wc, finalTitle, titleHit.tag === 'INPUT' || titleHit.tag === 'TEXTAREA');
      titleFilled = true;
      onLog('info', `已填写标题：${finalTitle}`);
      await sleep(400);
    }
  }

  // 填写简介/正文与话题标签（按平台规则格式化：微博用 #话题# 双井号，其余用 #话题）
  if (cfg.descSelectors?.length) {
    const descHit = await focusSelectorInPage(wc, cfg.descSelectors);
    if (descHit) {
      const rule = payload.rule || {};
      const shouldMergeTitle = !titleFilled && (cfg.mergeTitleIntoDesc || rule.hasTitle === false);
      const baseText = shouldMergeTitle
        ? [payload.title, payload.description].filter(Boolean).join('\n')
        : payload.description || payload.title || '';
      const tags = (payload.tags || []).map((t) => String(t).trim().replace(/^#+/, '')).filter(Boolean);
      const tagFmt = rule.tagFormat || 'single';
      const tagsStr =
        !cfg.tagInputSelectors && tags.length > 0
          ? tags.map((t) => (tagFmt === 'double' ? `#${t}#` : `#${t}`)).join(' ')
          : '';
      const combined = [baseText, tagsStr].filter(Boolean).join('\n');
      await fillFocusedField(wc, combined, descHit.tag === 'INPUT' || descHit.tag === 'TEXTAREA');
      onLog('info', `已按 ${adapterMeta.shortName} 规则填写正文描述${tags.length ? `与 ${tags.length} 个话题` : ''}`);
      await sleep(500);
    }
  }

  // 视频号短标题（视频模式下严格按 6~16 字无标点规则填写）
  if (!isImageMode && cfg.shortTitleSelectors?.length && payload.title) {
    const shortHit = await focusSelectorInPage(wc, cfg.shortTitleSelectors);
    if (shortHit) {
      const shortTitle = payload.title.replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s]/g, '').trim().slice(0, 16);
      if (shortTitle.length >= 6) {
        await fillFocusedField(wc, shortTitle, true);
        onLog('info', `已填写视频号短标题（${shortTitle.length}字）：${shortTitle}`);
      } else {
        onLog('warn', `短标题不足 6 字（当前“${shortTitle}”），已留空请手动补充`);
      }
    }
  }

  const params = payload.platformParams || {};

  // B站：自制 / 转载切换
  if (account.platform === 'bilibili' && params.copyright === 'reprint') {
    const clicked = await clickByTextInPage(wc, ['转载']);
    if (clicked) onLog('info', '已切换 B站稿件类型为：转载');
  }

  // 声明原创（视频号 / 头条 / 百家 / 西瓜 / 公众号 / 微博 / 知乎等）
  if (params.original === true) {
    const clicked = await clickByTextInPage(wc, ['声明原创', '原创声明', '原创']);
    if (clicked) onLog('info', `已尝试勾选 ${adapterMeta.shortName}「声明原创」`);
  }

  // 抖音同步头条/西瓜
  if (account.platform === 'douyin' && params.syncToutiao === true) {
    const clicked = await clickByTextInPage(wc, ['同步到今日头条', '同步至西瓜视频', '同步到西瓜视频']);
    if (clicked) onLog('info', '已尝试勾选抖音同步至头条/西瓜');
  }

  // YouTube：面向儿童 & 公开范围
  if (account.platform === 'youtube') {
    const kidsText =
      params.madeForKids === 'yes'
        ? ['是，内容面向儿童', "Yes, it's made for kids"]
        : ['不，内容不是面向儿童', "No, it's not made for kids"];
    await clickByTextInPage(wc, kidsText);
  }

  // 可见性设置
  if (payload.visibility === 'private') {
    const clicked = await clickByTextInPage(wc, ['仅自己可见', '私密', '仅我可见', 'Private', '私享', 'Only me']);
    if (clicked) onLog('info', '已设置可见范围为：仅自己可见');
  } else if (payload.visibility === 'friends') {
    const clicked = await clickByTextInPage(wc, ['好友可见', '互关朋友可见', '朋友可见', '好友圈', 'Friends']);
    if (clicked) onLog('info', '已设置可见范围为：好友可见');
  } else if (payload.visibility === 'unlisted') {
    const clicked = await clickByTextInPage(wc, ['不公开列出', 'Unlisted']);
    if (clicked) onLog('info', '已设置可见范围为：不公开列出');
  }

  // 创作声明
  if (payload.declaration) {
    await clickByTextInPage(wc, [payload.declaration]);
    onLog('info', `已应用创作声明设置：「${payload.declaration}」`);
  }

  if (payload.location || params.partition || params.category || params.collection) {
    onLog(
      'info',
      `平台专属参数记录：${[
        payload.location ? `位置「${payload.location}」` : '',
        params.partition ? `分区「${params.partition}」` : '',
        params.category ? `分类「${params.category}」` : '',
        params.collection ? `合集「${params.collection}」` : ''
      ]
        .filter(Boolean)
        .join('、')}`
    );
  }

  // 音乐/配乐自动唤起与关键词搜索
  if (payload.music && payload.music.query) {
    const clickedMusic = await clickByTextInPage(wc, ['选择音乐', '添加音乐', '配乐', '编辑音乐', 'Add sound'], {
      preferLast: true
    });
    if (clickedMusic) {
      onLog('info', `已打开 ${adapterMeta.shortName} 官方音乐选择面板，正在搜索：「${payload.music.query}」`);
      await sleep(1400);
      const searchHit = await focusSelectorInPage(wc, [
        'input[placeholder*="搜索音乐"]',
        'input[placeholder*="搜索歌名"]',
        'input[placeholder*="音乐"]',
        'input[placeholder*="Search"]'
      ]);
      if (searchHit) {
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'A', modifiers: ['control'] });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'A', modifiers: ['control'] });
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Backspace' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Backspace' });
        await sleep(100);
        await wc.insertText(payload.music.query);
        await sleep(200);
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
        await sleep(1800);
        const used = await clickByTextInPage(wc, ['使用', '使用音乐', '选用', 'Use']);
        if (used) {
          onLog('success', `已在 ${adapterMeta.shortName} 官方曲库自动选中配乐：「${payload.music.query}」`);
        } else {
          onLog('info', `已自动搜索音乐「${payload.music.query}」，可在窗口中直接试听并点选`);
        }
        await sleep(800);
      }
    } else {
      onLog('info', `已记录配乐偏好：「${payload.music.query}」（当前页面未直接展示选歌按钮，可在窗口手动点选）`);
    }
  } else if (payload.music && payload.music.fileName) {
    onLog('info', `已关联本地配乐文件：${payload.music.fileName}`);
  }

  // 自定义视频封面自动尝试注入
  if (!isImageMode && payload.coverPath && fs.existsSync(payload.coverPath)) {
    const openedCover = await clickByTextInPage(wc, ['选择封面', '上传封面', '更改封面', '设置封面', '编辑封面']);
    if (openedCover) {
      await sleep(1200);
      const coverInjected = await setFilesViaShortDebugger(wc, [payload.coverPath], 'image', 6000).catch(() => false);
      if (coverInjected) {
        onLog('info', '已自动注入自定义视频封面，请在窗口确认裁剪框（如有）');
        await sleep(1000);
      }
    }
  }

  // 独立标签框（如 B站）
  if (cfg.tagInputSelectors?.length && Array.isArray(payload.tags) && payload.tags.length > 0) {
    for (const rawTag of payload.tags.slice(0, 8)) {
      const tag = String(rawTag).trim().replace(/^#+/, '');
      if (!tag) continue;
      const tagHit = await focusSelectorInPage(wc, cfg.tagInputSelectors);
      if (tagHit) {
        await fillFocusedField(wc, tag, true);
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
        await sleep(300);
      }
    }
  }
}

async function waitForAnyFormField(wc, cfg, isImageMode, timeoutMs = 40000) {
  const titleSels = isImageMode && cfg.imageTitleSelectors?.length ? cfg.imageTitleSelectors : cfg.titleSelectors;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (wc.isDestroyed()) throw new Error('发布窗口被手动关闭');
    const hit =
      (titleSels?.length && (await focusSelectorInPage(wc, titleSels))) ||
      (cfg.descSelectors?.length && (await focusSelectorInPage(wc, cfg.descSelectors)));
    if (hit) return true;
    await sleep(1200);
  }
  return false;
}

/**
 * 在 Electron 原生同内核隔离窗口中执行视频或图文自动发布
 */
async function runNativePublish({
  openAccountWindow,
  closeAccountWindow,
  sendBarState,
  inspectPageLoginState,
  account,
  adapterMeta,
  payload,
  onLog
}) {
  const cfg = PLATFORM_PUBLISH_CONFIG[account.platform] || {
    videoUrl: adapterMeta.urls.upload,
    imageUrl: adapterMeta.urls.upload,
    titleSelectors: ['input[placeholder*="标题"]'],
    descSelectors: ['[contenteditable="true"]', 'textarea'],
    publishTexts: ['发布', '发表']
  };

  const isImageMode = payload.contentType === 'image_text';
  const isRichTextImage = isImageMode && Boolean(cfg.richTextImageMode);
  const targetUrl = isImageMode ? cfg.imageUrl || adapterMeta.urls.upload : cfg.videoUrl || adapterMeta.urls.upload;
  const filesToUpload = isImageMode
    ? (payload.images || []).map((img) => img.path).filter(Boolean)
    : [payload.videoPath].filter(Boolean);

  onLog('info', `正在使用 Electron 同内核隔离分区打开 ${adapterMeta.shortName}${isImageMode ? '图文' : '视频'}发布页...`);

  const entry = await openAccountWindow({
    account,
    adapterMeta,
    url: targetUrl,
    mode: 'publish'
  });

  const wc = entry.contentView.webContents;
  sendBarState(entry, {
    badge: `发布任务 · ${adapterMeta.shortName} (${account.nickname || account.remark})`,
    notice: `正在自动准备 ${isImageMode ? '图文素材' : '视频上传'}，请勿手动关闭窗口...`
  });

  // 等待页面与微前端框架加载
  await sleep(3400);
  if (wc.isDestroyed()) throw new Error('发布窗口被手动关闭');

  // 登录态校验
  const loginCheck = await inspectPageLoginState(wc, adapterMeta);
  if (loginCheck.isLoginUrl || loginCheck.hasLoginPrompt) {
    sendBarState(entry, {
      notice: `⚠️ ${adapterMeta.shortName} 登录态已过期，请直接在此窗口扫码登录后重新发起发布`
    });
    throw new Error(`${adapterMeta.shortName}登录态已过期，请先在“多账号矩阵”中重新扫码登录`);
  }

  await dismissCommonPopups(wc);

  const preClicks = isImageMode ? cfg.imagePreClicks : cfg.videoPreClicks;
  const runPreClicks = async () => {
    if (!preClicks || preClicks.length === 0) return false;
    let anyClicked = false;
    for (const label of preClicks) {
      const clicked = await clickByTextInPage(wc, [label]);
      if (clicked) {
        anyClicked = true;
        onLog('info', `已切换到「${label}」发布面板`);
        await sleep(1500);
      }
    }
    return anyClicked;
  };
  await runPreClicks();

  let filesUploaded = filesToUpload.length === 0;
  let formFound = false;

  if (isRichTextImage) {
    // 富文本图文平台（企鹅号/知乎/百家号/搜狐/网易/大鱼/头条/公众号/微博）：
    // 先等编辑器就绪并填好标题与正文，再自动查找或点工具栏「图片」按钮注入图片！
    onLog('info', `等待 ${adapterMeta.shortName} 图文编辑器就绪...`);
    formFound = await waitForAnyFormField(wc, cfg, true, 22000);
    if (formFound) {
      await sleep(800);
      await dismissCommonPopups(wc);
      await fillContentFields({ wc, cfg, account, adapterMeta, payload, isImageMode: true, onLog });
    }

    if (filesToUpload.length > 0) {
      onLog('info', `正在注入 ${filesToUpload.length} 张图片到 ${adapterMeta.shortName}...`);
      sendBarState(entry, { notice: `正在上传 ${filesToUpload.length} 张图片...` });
      // 先快查页面里是否已有图片上传框；若没有则尝试点击工具栏“图片”图标唤出上传框
      filesUploaded = await setFilesViaShortDebugger(wc, filesToUpload, 'image', 5000);
      if (!filesUploaded) {
        const clickedImgBtn = await clickToolbarImageButton(wc);
        if (clickedImgBtn) {
          onLog('info', `已点击 ${adapterMeta.shortName} 编辑器「插入图片」按钮，正在注入图片...`);
          await sleep(1200);
          filesUploaded = await setFilesViaShortDebugger(wc, filesToUpload, 'image', 10000);
        }
      }
      if (filesUploaded) {
        onLog('info', `${filesToUpload.length} 张图片已提交上传！`);
        await sleep(2500);
      } else {
        onLog('warn', `已保留 ${adapterMeta.shortName} 编辑窗口，未自动定位到图片上传框，请手动点击编辑器图片按钮插入素材`);
        sendBarState(entry, {
          notice: formFound
            ? '⚠️ 标题与正文已自动填好，请点击编辑器“图片”按钮补传图片后发布'
            : '⚠️ 未自动找到上传框，请在此窗口手动补充图文素材'
        });
        return {
          status: 'awaiting_confirm',
          message: formFound
            ? '已填好标题与正文，但未自动定位图片上传框，请在窗口手动插图后发布'
            : '未自动匹配编辑框与上传框，已在内嵌窗口保留页面供手动操作',
          keepOpen: true
        };
      }
    }
  } else {
    // 媒体先行平台（抖音/快手/微信视频号/小红书/B站/西瓜/YouTube/TikTok 等）：先注入视频/图片，再等表单就绪
    if (filesToUpload.length > 0) {
      onLog('info', `正在注入 ${isImageMode ? `${filesToUpload.length} 张图片` : '本地视频文件'}...`);
      sendBarState(entry, { notice: `正在上传${isImageMode ? ` ${filesToUpload.length} 张图片` : '视频文件'}...` });

      const triggerTexts = isImageMode ? cfg.imageUploadTriggerTexts : cfg.videoUploadTriggerTexts;
      if (triggerTexts && triggerTexts.length > 0) {
        filesUploaded = await uploadViaFileChooser(wc, filesToUpload, triggerTexts, 14000);
        if (filesUploaded) {
          onLog('info', `已通过真实点击「${triggerTexts[0]}」按钮提交 ${filesToUpload.length} 个文件`);
        }
      }

      if (!filesUploaded) {
        filesUploaded = await setFilesViaShortDebugger(
          wc,
          filesToUpload,
          isImageMode ? 'image' : 'video',
          22000,
          {
            allowDeepDocFallback: account.platform !== 'douyin',
            onRetryPreClick: runPreClicks
          }
        );
      }

      if (!filesUploaded) {
        // 最终兜底：尝试拦截常见中文上传按钮的文件选择弹窗
        const fallbackTriggers = isImageMode
          ? ['上传图片', '添加图片', '点击上传']
          : ['上传视频', '选择视频', '点击上传'];
        filesUploaded = await uploadViaFileChooser(wc, filesToUpload, fallbackTriggers, 6000);
      }

      if (!filesUploaded) {
        // 兜底：若页面上其实已经有表单框，也顺手把标题/正文填上再交由用户手动拖入文件
        const hasEarlyForm = await waitForAnyFormField(wc, cfg, isImageMode, 3000);
        if (hasEarlyForm) {
          await fillContentFields({ wc, cfg, account, adapterMeta, payload, isImageMode, onLog });
        }
        onLog('warn', `未能自动定位到文件上传框（当前页：${wc.getURL() || targetUrl}），已保留窗口，请手动拖入文件`);
        sendBarState(entry, { notice: '⚠️ 未自动找到上传框，请直接在此窗口手动拖入素材继续发布' });
        return {
          status: 'awaiting_confirm',
          message: '未自动匹配上传框，已在内嵌窗口保留页面供手动拖入素材',
          keepOpen: true
        };
      }
      onLog('info', '素材已提交上传，等待平台编辑表单就绪...');
    }

    formFound = await waitForAnyFormField(wc, cfg, isImageMode, 40000);
    if (formFound) {
      await sleep(1000);
      await dismissCommonPopups(wc);
      await fillContentFields({ wc, cfg, account, adapterMeta, payload, isImageMode, onLog });
    } else {
      onLog('warn', '等待编辑框超时，已为您保留发布窗口供手动核对（为防发出空内容，已暂停自动点击发布）');
      sendBarState(entry, { notice: '⚠️ 未检测到编辑框，已暂停自动发布并保留窗口，请核对页面后手动操作' });
      return {
        status: 'awaiting_confirm',
        message: '等待编辑表单超时，已保留窗口供手动核对（未自动点击发布）',
        keepOpen: true
      };
    }
  }

  if (!formFound) {
    sendBarState(entry, { notice: '⚠️ 未自动定位到文案编辑框，窗口已保留供手动核对' });
    return {
      status: 'awaiting_confirm',
      message: '未自动定位文案编辑框，已保留窗口供手动核对',
      keepOpen: true
    };
  }

  if (payload.publishMode === 'review') {
    sendBarState(entry, {
      notice: `✅ ${adapterMeta.shortName} 素材上传与文案填写已完成！请核对封面/可见性后手动点击发布按钮`
    });
    onLog('success', `已完成 ${adapterMeta.shortName} 自动填充！窗口已保持打开供您最终核对点击发布。`);
    return {
      status: 'awaiting_confirm',
      message: `已在软件内嵌窗口填好内容，请核对后点击发布`,
      keepOpen: true
    };
  }

  // 全自动模式：等待上传稳定再点发布
  onLog('info', `等待上传稳定后自动点击 ${adapterMeta.shortName} 发布按钮...`);
  await sleep(4500);
  const clickedPublish = await clickByTextInPage(wc, cfg.publishTexts || ['发布', '发表']);
  if (!clickedPublish) {
    sendBarState(entry, {
      notice: `⚠️ 未自动定位到 ${adapterMeta.shortName} 发布按钮，窗口已保留，请手动点一下发布`
    });
    return {
      status: 'awaiting_confirm',
      message: '已填好内容但未自动点到发布按钮，请在窗口手动点击发布',
      keepOpen: true
    };
  }

  await sleep(3500);
  onLog('success', `${adapterMeta.shortName} 发布已自动提交！`);
  setTimeout(() => closeAccountWindow(account.id), 2000);
  return {
    status: 'success',
    message: `已通过同内核隔离窗口成功提交至 ${adapterMeta.name}`,
    url: wc.getURL(),
    keepOpen: false
  };
}

module.exports = {
  runNativePublish
};

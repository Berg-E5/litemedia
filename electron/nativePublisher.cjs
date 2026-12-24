const fs = require('node:fs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 18 个平台的视频 & 图文发布元数据（在 Electron 同内核隔离分区中原生执行）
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
    imagePreClicks: ['发布图文', '上传图文'],
    mergeTitleIntoDesc: true,
    descSelectors: ['#work-description-edit', 'div[placeholder*="添加合适的话题和描述"]', 'div[contenteditable="true"]', 'textarea[placeholder*="描述"]'],
    publishTexts: ['发布']
  },
  channels: {
    videoUrl: 'https://channels.weixin.qq.com/platform/post/create',
    imageUrl: 'https://channels.weixin.qq.com/platform/post/finderNewLifeCreate',
    imagePreClicks: ['发表图文', '发图文'],
    mergeTitleIntoDesc: true,
    shortTitleSelectors: ['input[placeholder*="概括视频主要内容"]', 'input[placeholder*="短标题"]'],
    descSelectors: ['div.input-editor[contenteditable="true"]', '[data-placeholder*="添加描述"]', '[contenteditable="true"]'],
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
    maxTitleLen: 30,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '.ProseMirror[contenteditable="true"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  baijiahao: {
    videoUrl: 'https://baijiahao.baidu.com/builder/rc/edit?type=videoV2',
    imageUrl: 'https://baijiahao.baidu.com/builder/rc/edit?type=news',
    maxTitleLen: 40,
    titleSelectors: ['textarea[placeholder*="请输入标题"]', 'input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  qie: {
    videoUrl: 'https://om.qq.com/article/articlePublish#/video',
    imageUrl: 'https://om.qq.com/article/articlePublish#/article',
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  wechat_mp: {
    videoUrl: 'https://mp.weixin.qq.com/',
    imageUrl: 'https://mp.weixin.qq.com/',
    videoPreClicks: ['视频'],
    imagePreClicks: ['图文', '图片/文字'],
    maxTitleLen: 64,
    titleSelectors: ['input[placeholder*="请在这里输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发表']
  },
  weibo: {
    videoUrl: 'https://weibo.com/upload/channel',
    imageUrl: 'https://weibo.com/',
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="填写标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="有什么新鲜事"]', 'textarea[placeholder*="微博正文"]', 'textarea[placeholder*="描述"]', '[contenteditable="true"]'],
    publishTexts: ['发布', '发送']
  },
  zhihu: {
    videoUrl: 'https://www.zhihu.com/creator/video-upload',
    imageUrl: 'https://zhuanlan.zhihu.com/write',
    maxTitleLen: 50,
    titleSelectors: ['input[placeholder*="输入视频标题"]', 'textarea[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="填写视频简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布视频', '发布']
  },
  sohu: {
    videoUrl: 'https://mp.sohu.com/mpfe/v4/contentManagement/news/addarticle?contentType=video',
    imageUrl: 'https://mp.sohu.com/mpfe/v4/contentManagement/news/addarticle',
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  netease: {
    videoUrl: 'https://mp.163.com/subscribe_v4/index.html#/video-publish',
    imageUrl: 'https://mp.163.com/subscribe_v4/index.html#/article-publish',
    maxTitleLen: 40,
    titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
    descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
    publishTexts: ['发布']
  },
  dayu: {
    videoUrl: 'https://mp.dayu.com/dashboard/video/write',
    imageUrl: 'https://mp.dayu.com/dashboard/article/write',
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
 * 递归穿透 Shadow DOM 与 iframe 查找 <input type="file"> 节点
 */
function findFileInputNodeId(node, preferAccept = 'video') {
  if (!node) return null;
  let fallback = null;

  const walk = (n) => {
    if (!n) return null;
    if (n.nodeName === 'INPUT' && Array.isArray(n.attributes)) {
      const attrs = {};
      for (let i = 0; i < n.attributes.length; i += 2) {
        attrs[n.attributes[i].toLowerCase()] = (n.attributes[i + 1] || '').toLowerCase();
      }
      if (attrs.type === 'file') {
        const accept = attrs.accept || '';
        if (preferAccept && accept.includes(preferAccept)) {
          return n.nodeId;
        }
        if (!fallback) fallback = n.nodeId;
      }
    }
    if (n.shadowRoots) {
      for (const sr of n.shadowRoots) {
        const res = walk(sr);
        if (res) return res;
      }
    }
    if (n.contentDocument) {
      const res = walk(n.contentDocument);
      if (res) return res;
    }
    if (n.children) {
      for (const ch of n.children) {
        const res = walk(ch);
        if (res) return res;
      }
    }
    return null;
  };

  return walk(node) || fallback;
}

/**
 * 通过短暂 attach CDP debugger 注入本地文件（视频或多张图片），注入完毕立即 detach 零残留！
 */
async function setFilesViaShortDebugger(wc, filePaths, preferAccept = 'video', timeoutMs = 25000) {
  for (const fp of filePaths) {
    if (!fp || !fs.existsSync(fp)) {
      throw new Error(`本地文件不存在：${fp}`);
    }
  }

  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (wc.isDestroyed()) throw new Error('发布窗口已关闭');
    let attached = false;
    try {
      if (!wc.debugger.isAttached()) {
        wc.debugger.attach('1.3');
        attached = true;
      }
      const { root } = await wc.debugger.sendCommand('DOM.getDocument', { depth: 1 });
      let nodeId = 0;
      const fastSelectors =
        preferAccept === 'image'
          ? ['input[type="file"][accept*="image"]', 'input[type="file"]']
          : ['input[type="file"][accept*="video"]', 'input[type="file"]'];
      for (const sel of fastSelectors) {
        const found = await wc.debugger.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: sel }).catch(() => null);
        if (found && found.nodeId) {
          nodeId = found.nodeId;
          break;
        }
      }
      if (!nodeId) {
        const deep = await wc.debugger.sendCommand('DOM.getDocument', { depth: 6, pierce: true });
        nodeId = findFileInputNodeId(deep.root, preferAccept);
      }
      if (nodeId) {
        await wc.debugger.sendCommand('DOM.setFileInputFiles', {
          nodeId,
          files: filePaths
        });
        return true;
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
        const collectAll = (root, out = []) => {
          if (!root || !root.querySelectorAll) return out;
          const nodes = root.querySelectorAll('button, a, div[role="tab"], span, li, label, div');
          for (const el of nodes) {
            if (el.children.length <= 2) out.push(el);
            if (el.shadowRoot) collectAll(el.shadowRoot, out);
          }
          const allShadowHosts = root.querySelectorAll('*');
          for (const host of allShadowHosts) {
            if (host.shadowRoot) collectAll(host.shadowRoot, out);
          }
          return out;
        };
        const els = collectAll(document);
        for (const text of targets) {
          const matches = els.filter(el => (el.innerText || '').trim() === text && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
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

async function dismissCommonPopups(wc) {
  await clickByTextInPage(wc, ['我知道了', '知道了', '跳过', '暂不', '以后再说', '不再提示', '稍后再说']);
}

async function focusSelectorInPage(wc, selectors = []) {
  if (!selectors || selectors.length === 0) return null;
  try {
    return await wc.executeJavaScript(`
      (() => {
        const selectors = ${JSON.stringify(selectors)};
        const searchRoot = (root) => {
          for (const sel of selectors) {
            try {
              const el = root.querySelector(sel);
              if (el && (el.offsetParent !== null || el.getBoundingClientRect().height > 0)) {
                el.scrollIntoView({ block: 'center' });
                el.focus();
                el.click();
                return { tag: el.tagName, editable: el.isContentEditable };
              }
            } catch {}
          }
          // 穿透一层 shadowRoot
          const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
          for (const node of all) {
            if (node.shadowRoot) {
              const found = searchRoot(node.shadowRoot);
              if (found) return found;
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
    // React / Vue 受控输入框需要触发 native setter + input 事件
    await wc.executeJavaScript(`
      (() => {
        const el = document.activeElement;
        if (!el) return;
        const val = ${JSON.stringify(text)};
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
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
  const targetUrl = isImageMode ? (cfg.imageUrl || adapterMeta.urls.upload) : (cfg.videoUrl || adapterMeta.urls.upload);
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

  // 等待页面加载完成
  await sleep(3200);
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

  // 图文/视频前置 Tab 点击
  const preClicks = isImageMode ? cfg.imagePreClicks : cfg.videoPreClicks;
  if (preClicks && preClicks.length > 0) {
    for (const label of preClicks) {
      const clicked = await clickByTextInPage(wc, [label]);
      if (clicked) {
        onLog('info', `已切换到「${label}」发布面板`);
        await sleep(1400);
      }
    }
  }

  // 注入视频或多张图片
  if (filesToUpload.length > 0) {
    onLog('info', `正在注入 ${isImageMode ? `${filesToUpload.length} 张图片` : '本地视频文件'}...`);
    sendBarState(entry, { notice: `正在上传${isImageMode ? ` ${filesToUpload.length} 张图片` : '视频文件'}...` });
    const uploaded = await setFilesViaShortDebugger(wc, filesToUpload, isImageMode ? 'image' : 'video', 25000);
    if (!uploaded) {
      onLog('warn', '未能自动定位到文件上传框，已保留窗口，请手动拖入文件');
      sendBarState(entry, { notice: '⚠️ 未自动找到上传框，请直接在此窗口手动拖入素材继续发布' });
      return {
        status: 'awaiting_confirm',
        message: '未自动匹配上传框，已在内嵌窗口保留页面供手动拖入素材',
        keepOpen: true
      };
    }
    onLog('info', '素材已提交上传，等待平台编辑表单就绪...');
  }

  // 等待标题或描述编辑框出现（最多 40 秒）
  const waitStart = Date.now();
  let formFound = false;
  while (Date.now() - waitStart < 40000) {
    if (wc.isDestroyed()) throw new Error('发布窗口被手动关闭');
    const hit =
      (cfg.titleSelectors?.length && (await focusSelectorInPage(wc, cfg.titleSelectors))) ||
      (cfg.descSelectors?.length && (await focusSelectorInPage(wc, cfg.descSelectors)));
    if (hit) {
      formFound = true;
      break;
    }
    await sleep(1200);
  }

  if (formFound) {
    await sleep(1000);
    await dismissCommonPopups(wc);

    // 填写标题
    if (payload.title && cfg.titleSelectors?.length) {
      const titleHit = await focusSelectorInPage(wc, cfg.titleSelectors);
      if (titleHit) {
        const finalTitle = cfg.maxTitleLen ? payload.title.slice(0, cfg.maxTitleLen) : payload.title;
        await fillFocusedField(wc, finalTitle, titleHit.tag === 'INPUT' || titleHit.tag === 'TEXTAREA');
        onLog('info', `已填写标题：${finalTitle}`);
        await sleep(400);
      }
    }

    // 填写简介/正文与话题标签（按平台规则格式化：微博用 #话题# 双井号，其余用 #话题）
    if (cfg.descSelectors?.length) {
      const descHit = await focusSelectorInPage(wc, cfg.descSelectors);
      if (descHit) {
        const rule = payload.rule || {};
        const shouldMergeTitle = cfg.mergeTitleIntoDesc || rule.hasTitle === false;
        const baseText = shouldMergeTitle
          ? [payload.title, payload.description].filter(Boolean).join('\n')
          : (payload.description || payload.title || '');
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

    // 视频号短标题（严格按 6~16 字无标点规则填写）
    if (cfg.shortTitleSelectors?.length && payload.title) {
      const shortHit = await focusSelectorInPage(wc, cfg.shortTitleSelectors);
      if (shortHit) {
        let shortTitle = payload.title.replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s]/g, '').trim().slice(0, 16);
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
      const kidsText = params.madeForKids === 'yes' ? ['是，内容面向儿童', 'Yes, it\'s made for kids'] : ['不，内容不是面向儿童', 'No, it\'s not made for kids'];
      await clickByTextInPage(wc, kidsText);
    }

    // 可见性设置（仅自己可见 / 好友可见 / 不公开列出）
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

    // 创作声明（如 AI 生成 / 自行拍摄 / 虚构演绎）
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

    // 音乐/配乐自动唤起与关键词搜索（精准点击右侧真正的“选择音乐”按钮，避免点到左侧静态 label）
    if (payload.music && payload.music.query) {
      const clickedMusic = await clickByTextInPage(
        wc,
        ['选择音乐', '添加音乐', '配乐', '编辑音乐', 'Add sound'],
        { preferLast: true }
      );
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

    // 自定义视频封面自动尝试注入（视频模式下若用户截取/上传了封面）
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
  } else {
    onLog('warn', '等待编辑框超时，已为您保留发布窗口供手动核对');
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

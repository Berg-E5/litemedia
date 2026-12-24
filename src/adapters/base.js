import fs from 'node:fs';

export class BasePlatformAdapter {
  constructor(meta) {
    this.id = meta.id;
    this.name = meta.name;
    this.shortName = meta.shortName;
    this.category = meta.category || 'short_video'; // 'short_video' | 'media' | 'overseas'
    this.color = meta.color;
    this.badgeBg = meta.badgeBg;
    this.urls = meta.urls;
    this.loginUrlPatterns = meta.loginUrlPatterns || [];
    this.loggedInUrlPatterns = meta.loggedInUrlPatterns || [];
    this.tips = meta.tips || '';
  }

  getMetadata() {
    return {
      id: this.id,
      name: this.name,
      shortName: this.shortName,
      category: this.category,
      color: this.color,
      badgeBg: this.badgeBg,
      urls: this.urls,
      loginUrlPatterns: this.loginUrlPatterns,
      loggedInUrlPatterns: this.loggedInUrlPatterns,
      tips: this.tips
    };
  }

  isLoginUrl(url = '') {
    const lower = url.toLowerCase();
    return this.loginUrlPatterns.some((pat) => lower.includes(pat.toLowerCase()));
  }

  async sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  /**
   * 在主页面和所有子 frame 中查找第一个可见（或存在）的元素
   */
  async findFirstLocator(page, selectors, { visible = true, timeout = 3000 } = {}) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const scopes = [page, ...page.frames().filter((f) => f !== page.mainFrame())];
      for (const scope of scopes) {
        for (const selector of selectors) {
          try {
            const loc = scope.locator(selector).first();
            const count = await loc.count();
            if (count > 0) {
              if (!visible) return loc;
              if (await loc.isVisible().catch(() => false)) {
                return loc;
              }
            }
          } catch {
            // frame may be detached during navigation
          }
        }
      }
      await this.sleep(250);
    }
    return null;
  }

  async dismissPopups(page) {
    const dismissTexts = ['我知道了', '知道了', '跳过', '暂不', '关闭', '以后再说', '不再提示', '稍后再说'];
    for (const text of dismissTexts) {
      try {
        const btn = page.getByRole('button', { name: text }).first();
        if (await btn.isVisible({ timeout: 200 }).catch(() => false)) {
          await btn.click({ timeout: 500 }).catch(() => {});
        }
      } catch {
        // ignore
      }
    }
  }

  async setFileInput(page, filePath, selectors = ['input[type="file"][accept*="video"]', 'input[type="file"]'], timeout = 20000) {
    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error(`本地视频文件不存在：${filePath}`);
    }
    const fileInput = await this.findFirstLocator(page, selectors, { visible: false, timeout });
    if (!fileInput) {
      throw new Error('未找到视频上传控件（请确认账号已登录且处于上传页）');
    }
    await fileInput.setInputFiles(filePath);
    return fileInput;
  }

  async fillTextInput(locator, value) {
    if (!locator || !value) return false;
    try {
      await locator.click({ timeout: 3000 });
      await locator.fill('');
      await locator.fill(value);
      return true;
    } catch {
      try {
        await locator.click({ timeout: 3000 });
        await locator.press('Control+A');
        await locator.press('Backspace');
        await locator.type(value, { delay: 18 });
        return true;
      } catch {
        return false;
      }
    }
  }

  async fillRichEditor(page, locator, { text = '', tags = [], tagConfirmKey = 'Enter' } = {}) {
    if (!locator) return false;
    await locator.click({ timeout: 4000 });
    await page.keyboard.press('Control+A').catch(() => {});
    await page.keyboard.press('Backspace').catch(() => {});

    if (text) {
      await page.keyboard.insertText(text);
    }

    const cleanTags = (tags || [])
      .map((t) => String(t).trim().replace(/^#+/, ''))
      .filter(Boolean);

    if (cleanTags.length > 0) {
      if (text) {
        await page.keyboard.press('Enter');
      }
      for (const tag of cleanTags) {
        await page.keyboard.type(`#${tag}`, { delay: 35 });
        await this.sleep(650);
        await page.keyboard.press(tagConfirmKey);
        await page.keyboard.type(' ', { delay: 20 });
        await this.sleep(300);
      }
    }
    return true;
  }

  async extractProfileHints(page, nameSelectors = [], avatarSelectors = []) {
    let nickname = '';
    let avatar = '';

    for (const sel of nameSelectors) {
      try {
        const loc = page.locator(sel).first();
        if (await loc.isVisible({ timeout: 800 }).catch(() => false)) {
          const text = (await loc.innerText()).trim();
          if (text && text.length <= 40 && !/登录|注册|扫码/.test(text)) {
            nickname = text.split('\n')[0].trim();
            break;
          }
        }
      } catch {
        // ignore
      }
    }

    for (const sel of avatarSelectors) {
      try {
        const loc = page.locator(sel).first();
        if (await loc.isVisible({ timeout: 600 }).catch(() => false)) {
          const src = await loc.getAttribute('src');
          if (
            src &&
            (src.startsWith('http') || src.startsWith('//')) &&
            !/upload|banner|logo|icon|qrcode|qr_|static\/.*img\/upload/i.test(src)
          ) {
            avatar = src.startsWith('//') ? `https:${src}` : src;
            break;
          }
        }
      } catch {
        // ignore
      }
    }

    return { nickname, avatar };
  }

  async checkLogin(page) {
    const context = page.context();
    const cookiesBefore = await context.cookies().catch(() => []);
    if (cookiesBefore.length === 0) {
      return { loggedIn: false, currentUrl: '', nickname: '', avatar: '' };
    }

    await page.goto(this.urls.upload, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await this.sleep(3500);

    const currentUrl = page.url();
    const isLogin = this.isLoginUrl(currentUrl) || (await this.hasLoginPrompt(page));
    if (isLogin) {
      return { loggedIn: false, currentUrl, nickname: '', avatar: '' };
    }
    const profile = await this.getProfile(page);
    return { loggedIn: true, currentUrl, ...profile };
  }

  async hasLoginPrompt(page) {
    const url = (page.url() || '').toLowerCase();
    if (url.includes('login') || url.includes('signin') || url.includes('passport') || url.includes('auth')) {
      return true;
    }

    const passwordVisible = await page
      .locator('input[type="password"]')
      .first()
      .isVisible({ timeout: 250 })
      .catch(() => false);
    if (passwordVisible) return true;

    const loginHints = [
      'text=扫码登录',
      'text=微信扫码',
      'text=微信扫一扫',
      'text=手机号登录',
      'text=验证码登录',
      'text=密码登录',
      'text=立即登录',
      'text=登录/注册',
      'text=请登录',
      'text=我是创作者',
      'text=马上登录',
      'text=短信登录',
      'text=二维码登录',
      'text=Sign in',
      'text=Log in to TikTok'
    ];
    for (const sel of loginHints) {
      try {
        if (await page.locator(sel).first().isVisible({ timeout: 220 }).catch(() => false)) {
          return true;
        }
      } catch {
        // ignore
      }
    }
    return false;
  }

  async getProfile() {
    return { nickname: '', avatar: '' };
  }

  async openLoginPage(page) {
    const target = this.urls.login || this.urls.home;
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await this.sleep(1800);
  }

  /**
   * 等待用户扫码登录（严格模式：必须有新 Cookie 产生且稳定离开登录页才自动通过，
   * 绝不会在打开瞬间误判关窗；同时支持通过 signal.confirmed 由用户手动确认）
   */
  async waitForLogin(page, timeoutMs = 300000, onTick = () => {}, signal = {}) {
    await this.openLoginPage(page);

    const context = page.context();
    const initialCookies = await context.cookies().catch(() => []);
    const initialCookieSig = new Set(initialCookies.map((c) => `${c.domain}|${c.name}|${c.value}`));
    const initialUrl = page.url();

    const start = Date.now();
    let lastLogged = 0;
    let consecutiveReady = 0;

    while (Date.now() - start < timeoutMs) {
      if (signal.cancelled) {
        throw new Error('已取消登录');
      }

      // 用户点击了控制台上的“我已登录完成”按钮
      if (signal.confirmed) {
        await this.sleep(800);
        const check = await this.checkLogin(page);
        if (check.loggedIn) {
          return check;
        }
        // 即便 checkLogin 偏严格，如果页面确实不在登录页且已有新增 Cookie，也信任用户确认
        const currCookies = await context.cookies().catch(() => []);
        const hasNewCookie = currCookies.some((c) => !initialCookieSig.has(`${c.domain}|${c.name}|${c.value}`));
        if (hasNewCookie && !this.isLoginUrl(page.url())) {
          const profile = await this.getProfile(page);
          return { loggedIn: true, currentUrl: page.url(), ...profile };
        }
        signal.confirmed = false;
        onTick('检测到浏览器似乎还未完成登录，请在弹出窗口扫码进入后台后再点“确认已登录”');
      }

      if (page.isClosed()) {
        throw new Error('登录窗口已关闭，如需登录请重新点击“扫码登录”');
      }

      await this.sleep(2000);

      // 至少等待 5 秒后才允许自动检测，防止页面刚打开还没跳转时误判
      if (Date.now() - start < 5000) continue;

      const url = page.url();
      const currCookies = await context.cookies().catch(() => []);
      const newCookiesCount = currCookies.filter(
        (c) => !initialCookieSig.has(`${c.domain}|${c.name}|${c.value}`)
      ).length;

      const loginPrompt = await this.hasLoginPrompt(page);
      const leftInitialLoginPage = url !== initialUrl || !this.isLoginUrl(url);
      const matchesLoggedInUrl =
        this.loggedInUrlPatterns.length > 0 &&
        this.loggedInUrlPatterns.some((p) => url.toLowerCase().includes(p.toLowerCase()));

      // 严格自动判定：必须有新增 Cookie + 不在登录页 + 无登录提示 + URL 命中后台特征
      if (newCookiesCount >= 2 && leftInitialLoginPage && !loginPrompt && matchesLoggedInUrl) {
        consecutiveReady += 1;
        // 连续 2 次检测（约 4 秒）稳定在后台，才认定真正登录成功
        if (consecutiveReady >= 2) {
          const profile = await this.getProfile(page);
          return { loggedIn: true, currentUrl: url, ...profile };
        }
      } else {
        consecutiveReady = 0;
      }

      if (Date.now() - lastLogged > 15000) {
        lastLogged = Date.now();
        onTick('请在弹出的浏览器中扫码登录，登录进入后台后将自动保存（也可点“确认已登录”）');
      }
    }

    throw new Error('等待扫码登录超时（5分钟），请重试');
  }

  async waitUntilUploaded(page, ctx, { maxWaitMs = 240000, readySelectors = [] } = {}) {
    const start = Date.now();
    let lastNotice = 0;
    while (Date.now() - start < maxWaitMs) {
      if (page.isClosed()) throw new Error('浏览器窗口被关闭，发布中断');

      // 检测上传进度文案
      const uploading = await page
        .locator('text=/上传中|正在上传|转码中|处理中|%/')
        .first()
        .isVisible({ timeout: 300 })
        .catch(() => false);

      const readyEl =
        readySelectors.length > 0
          ? await this.findFirstLocator(page, readySelectors, { visible: true, timeout: 500 })
          : null;

      if (readyEl && !uploading) {
        return true;
      }

      if (Date.now() - lastNotice > 6000) {
        lastNotice = Date.now();
        ctx.log('info', '正在等待视频上传与平台解析完成...');
      }
      await this.sleep(1500);
    }
    ctx.log('warn', '等待视频上传超时，尝试继续填写表单信息...');
    return false;
  }

  async tryClickPublishButton(page, selectors, ctx) {
    for (const sel of selectors) {
      const btn = await this.findFirstLocator(page, [sel], { visible: true, timeout: 2500 });
      if (btn) {
        const disabled = await btn.isDisabled().catch(() => false);
        if (disabled) {
          ctx.log('warn', '检测到发布按钮暂不可用（视频可能仍在上传/转码），等待 5 秒后重试...');
          await this.sleep(5000);
        }
        await btn.scrollIntoViewIfNeeded().catch(() => {});
        await btn.click({ timeout: 5000 });
        return true;
      }
    }
    return false;
  }

  async tryClickTriggerSelectors(page, selectors = []) {
    for (const sel of selectors) {
      const el = await this.findFirstLocator(page, [sel], { visible: true, timeout: 2200 });
      if (el) {
        await el.click({ timeout: 3000 }).catch(() => {});
        await this.sleep(1200);
        return true;
      }
    }
    return false;
  }

  /**
   * 通用视频发布流程引擎：供各平台适配器按配置复用或覆写
   */
  async runStandardVideoFlow(page, payload, ctx, config) {
    ctx.log('info', `正在打开 ${this.name} 上传页面...`);
    await page.goto(this.urls.upload, { waitUntil: 'domcontentloaded', timeout: 40000 });
    await this.sleep(2800);

    if (this.isLoginUrl(page.url()) || (await this.hasLoginPrompt(page))) {
      throw new Error(`${this.shortName}登录态已过期，请先在“多账号矩阵”中重新扫码/登录`);
    }

    await this.dismissPopups(page);

    // 如果需要先点入口按钮（如“发视频”、“上传视频”Tab或菜单）
    if (config.preUploadTriggers && config.preUploadTriggers.length > 0) {
      const hasFileNow = await this.findFirstLocator(
        page,
        config.fileSelectors || ['input[type="file"]'],
        { visible: false, timeout: 2500 }
      );
      if (!hasFileNow) {
        ctx.log('info', `正在切换至 ${this.shortName} 视频发布面板...`);
        await this.tryClickTriggerSelectors(page, config.preUploadTriggers);
      }
    }

    ctx.log('info', `正在注入视频文件：${payload.videoPath}`);
    await this.setFileInput(
      page,
      payload.videoPath,
      config.fileSelectors || ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      28000
    );

    ctx.log('info', `视频已提交上传，等待 ${this.shortName} 编辑表单就绪...`);
    const waitSelectors = [
      ...(config.titleSelectors || []),
      ...(config.descSelectors || [])
    ];
    if (waitSelectors.length > 0) {
      await this.findFirstLocator(page, waitSelectors, { visible: true, timeout: 45000 });
    }
    await this.sleep(1500);
    await this.dismissPopups(page);

    // 标题
    if (payload.title && config.titleSelectors?.length) {
      const titleEl = await this.findFirstLocator(page, config.titleSelectors, { visible: true, timeout: 6000 });
      if (titleEl) {
        const titleText = config.maxTitleLen ? payload.title.slice(0, config.maxTitleLen) : payload.title;
        await this.fillTextInput(titleEl, titleText);
        ctx.log('info', `已填写标题：${titleText}`);
      }
    }

    // 简介与话题
    if (config.descSelectors?.length) {
      const descEl = await this.findFirstLocator(page, config.descSelectors, { visible: true, timeout: 6000 });
      if (descEl) {
        const text = config.mergeTitleIntoDesc
          ? [payload.title, payload.description].filter(Boolean).join('\n')
          : (payload.description || payload.title || '');
        const tagKey = config.tagConfirmKey || 'Enter';
        const isTextarea = await descEl.evaluate((el) => el.tagName === 'TEXTAREA' || el.tagName === 'INPUT').catch(() => false);
        if (isTextarea) {
          const tagsStr = (payload.tags || []).map((t) => `#${t}`).join(' ');
          await this.fillTextInput(descEl, [text, tagsStr].filter(Boolean).join('\n'));
        } else {
          await this.fillRichEditor(page, descEl, {
            text,
            tags: config.separateTagInput ? [] : (payload.tags || []),
            tagConfirmKey: tagKey
          });
        }
        ctx.log('info', '已填写视频简介/描述');
      }
    }

    // 独立标签输入框（如头条/百家号/知乎/大鱼号等）
    if (config.tagInputSelectors?.length && Array.isArray(payload.tags) && payload.tags.length > 0) {
      const tagEl = await this.findFirstLocator(page, config.tagInputSelectors, { visible: true, timeout: 4000 });
      if (tagEl) {
        for (const rawTag of payload.tags.slice(0, config.maxTags || 8)) {
          const tag = String(rawTag).trim().replace(/^#+/, '');
          if (!tag) continue;
          await tagEl.click().catch(() => {});
          await tagEl.fill(tag).catch(() => {});
          await tagEl.press('Enter').catch(() => {});
          await this.sleep(350);
        }
        ctx.log('info', `已填入 ${Math.min(payload.tags.length, config.maxTags || 8)} 个标签`);
      }
    }

    await this.waitUntilUploaded(page, ctx, {
      maxWaitMs: 240000,
      readySelectors: config.readySelectors || config.publishSelectors || []
    });

    if (payload.publishMode === 'review') {
      ctx.log('success', `已完成 ${this.shortName} 视频上传与文案填写！请在弹出的浏览器窗口核对封面/分类后手动点击发布。`);
      return {
        status: 'awaiting_confirm',
        message: `已自动填完内容，请在弹出的 ${this.shortName} 浏览器窗口确认后点击发布`,
        keepOpen: true
      };
    }

    ctx.log('info', `正在尝试点击 ${this.shortName} 发布按钮...`);
    const clicked = await this.tryClickPublishButton(page, config.publishSelectors || ['button:has-text("发布")'], ctx);
    if (!clicked) {
      throw new Error(`未找到 ${this.shortName} 发布按钮，已保留浏览器窗口供您手动点击发布`);
    }

    await this.sleep(4000);
    ctx.log('success', `${this.shortName} 发布操作已提交！`);
    return {
      status: 'success',
      message: `已成功提交发布至 ${this.name}`,
      url: page.url(),
      keepOpen: false
    };
  }

  async publishVideo() {
    throw new Error(`${this.name} 适配器未实现 publishVideo`);
  }
}

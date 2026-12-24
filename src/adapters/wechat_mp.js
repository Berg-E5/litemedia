import { BasePlatformAdapter } from './base.js';

export class WechatMpAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'wechat_mp',
      name: '微信公众号平台',
      shortName: '公众号',
      category: 'media',
      color: '#07c160',
      badgeBg: '#ecfdf5',
      urls: {
        home: 'https://mp.weixin.qq.com/',
        login: 'https://mp.weixin.qq.com/',
        upload: 'https://mp.weixin.qq.com/',
        works: 'https://mp.weixin.qq.com/',
        data: 'https://mp.weixin.qq.com/',
        messages: 'https://mp.weixin.qq.com/'
      },
      loginUrlPatterns: [],
      loggedInUrlPatterns: ['cgi-bin/home', 'token='],
      tips: '公众号每次打开后台会携带动态 token，适合通过独立隔离工作台一键进入群发/视频消息页，并支持自动点开“视频”入口上传。'
    });
  }

  async hasLoginPrompt(page) {
    const hasQr = await page.locator('text=/微信扫一扫|使用账号登录|扫码登录/').first().isVisible({ timeout: 400 }).catch(() => false);
    const hasToken = page.url().includes('token=');
    return hasQr || !hasToken;
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['.weui-desktop-account__nickname', '.account_name'],
      ['.weui-desktop-account__img', '.weui-desktop-account__thumb']
    );
  }

  async publishVideo(page, payload, ctx) {
    ctx.log('info', '正在打开微信公众号后台...');
    await page.goto(this.urls.home, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await this.sleep(2500);

    if (await this.hasLoginPrompt(page)) {
      throw new Error('微信公众号登录态已过期，请先在“多账号矩阵”中微信扫码登录');
    }

    // 尝试点击首页的“视频”创作入口（会打开新 tab 或跳转）
    ctx.log('info', '正在进入公众号“视频消息”发布界面...');
    const videoBtn = await this.findFirstLocator(
      page,
      ['.new-creation__menu-item:has-text("视频")', 'a:has-text("视频")', 'text=发视频'],
      { visible: true, timeout: 6000 }
    );

    let targetPage = page;
    if (videoBtn) {
      const [popup] = await Promise.all([
        page.context().waitForEvent('page', { timeout: 5000 }).catch(() => null),
        videoBtn.click().catch(() => {})
      ]);
      if (popup) {
        targetPage = popup;
        await targetPage.waitForLoadState('domcontentloaded').catch(() => {});
      }
      await this.sleep(2000);
    }

    const fileInput = await this.findFirstLocator(
      targetPage,
      ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      { visible: false, timeout: 15000 }
    );
    if (fileInput) {
      ctx.log('info', `正在注入视频文件：${payload.videoPath}`);
      await fileInput.setInputFiles(payload.videoPath);
      await this.sleep(2000);
    } else {
      ctx.log('warn', '未自动匹配到视频上传框，已停留在公众号创作页面，请手动点击“视频”并上传。');
    }

    if (payload.title) {
      const titleEl = await this.findFirstLocator(
        targetPage,
        ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
        { visible: true, timeout: 6000 }
      );
      if (titleEl) {
        await this.fillTextInput(titleEl, payload.title.slice(0, 64));
        ctx.log('info', `已填写公众号视频标题：${payload.title.slice(0, 64)}`);
      }
    }

    if (payload.description) {
      const descEl = await this.findFirstLocator(
        targetPage,
        ['textarea[placeholder*="简介"]', 'textarea[placeholder*="介绍"]', '[contenteditable="true"]'],
        { visible: true, timeout: 4000 }
      );
      if (descEl) {
        await this.fillTextInput(descEl, payload.description);
        ctx.log('info', '已填写视频简介');
      }
    }

    ctx.log('success', '公众号发表通常需要微信管理员扫码确认，已为您保留浏览器窗口核对后点击“发表”！');
    return {
      status: 'awaiting_confirm',
      message: '已填好基础信息，公众号发表需微信扫码确认，请在浏览器窗口完成发表',
      keepOpen: true
    };
  }
}

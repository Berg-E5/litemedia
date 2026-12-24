import { BasePlatformAdapter } from './base.js';

export class ChannelsAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'channels',
      name: '微信视频号助手',
      shortName: '视频号',
      color: '#07c160',
      badgeBg: '#ecfdf3',
      urls: {
        home: 'https://channels.weixin.qq.com/platform',
        login: 'https://channels.weixin.qq.com/login.html',
        upload: 'https://channels.weixin.qq.com/platform/post/create',
        works: 'https://channels.weixin.qq.com/platform/post/list',
        data: 'https://channels.weixin.qq.com/platform/statistic/post',
        messages: 'https://channels.weixin.qq.com/platform/comment'
      },
      loginUrlPatterns: ['login.html', '/login'],
      loggedInUrlPatterns: ['/platform'],
      tips: '微信视频号安全策略较严格，登录态隔几天可能需重新扫码；短标题要求 6~16 个字，系统会自动裁剪。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['.finder-nickname', '[class*="nickname"]', '.account-name'],
      ['.finder-avatar img', '[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    ctx.log('info', '正在打开微信视频号助手发表页面...');
    await page.goto(this.urls.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await this.sleep(3000);

    if (this.isLoginUrl(page.url()) || (await this.hasLoginPrompt(page))) {
      throw new Error('微信视频号登录态已过期，请先在“账号管理”中重新使用微信扫码登录');
    }

    await this.dismissPopups(page);

    ctx.log('info', `正在注入视频文件：${payload.videoPath}`);
    // 视频号后台可能嵌套 Wujie ShadowDOM/iframe，findFirstLocator 自动兼容
    await this.setFileInput(
      page,
      payload.videoPath,
      ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      25000
    );

    ctx.log('info', '视频已提交至视频号助手，等待描述编辑框就绪...');
    const descSelectors = [
      'div.input-editor[contenteditable="true"]',
      '[data-placeholder*="添加描述"]',
      '[contenteditable="true"]'
    ];
    const descEl = await this.findFirstLocator(page, descSelectors, { visible: true, timeout: 45000 });
    if (!descEl) {
      throw new Error('未找到视频号描述输入框，请检查浏览器窗口');
    }

    await this.sleep(1500);
    const fullDesc = [payload.title, payload.description].filter(Boolean).join(' ');
    await this.fillRichEditor(page, descEl, {
      text: fullDesc,
      tags: payload.tags || [],
      tagConfirmKey: 'Enter'
    });
    ctx.log('info', `已填写视频号描述与 ${(payload.tags || []).length} 个话题标签`);

    // 填写短标题（视频号要求 6~16 字符）
    if (payload.title) {
      const shortTitleEl = await this.findFirstLocator(
        page,
        ['input[placeholder*="概括视频主要内容"]', 'input[placeholder*="短标题"]'],
        { visible: true, timeout: 4000 }
      );
      if (shortTitleEl) {
        let shortTitle = payload.title.replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s]/g, '').trim();
        if (shortTitle.length > 16) shortTitle = shortTitle.slice(0, 16);
        if (shortTitle.length >= 6) {
          await this.fillTextInput(shortTitleEl, shortTitle);
          ctx.log('info', `已填写视频号短标题：${shortTitle}`);
        }
      }
    }

    await this.waitUntilUploaded(page, ctx, {
      maxWaitMs: 240000,
      readySelectors: ['text=删除', 'button:has-text("发表")']
    });

    if (payload.publishMode === 'review') {
      ctx.log('success', '已完成微信视频号上传与文案填写！请在浏览器窗口检查封面/原创声明后点击“发表”。');
      return {
        status: 'awaiting_confirm',
        message: '已自动填完内容，请在弹出的浏览器窗口确认后点击“发表”',
        keepOpen: true
      };
    }

    ctx.log('info', '正在点击视频号“发表”按钮...');
    const clicked = await this.tryClickPublishButton(
      page,
      ['button:text-is("发表")', 'button:has-text("发表")'],
      ctx
    );
    if (!clicked) {
      throw new Error('未找到视频号“发表”按钮，浏览器已保留打开，请手动点击发表');
    }

    await this.sleep(4000);
    ctx.log('success', '微信视频号发表动作已提交！');
    return {
      status: 'success',
      message: '已成功提交发表至微信视频号',
      url: page.url(),
      keepOpen: false
    };
  }
}

import { BasePlatformAdapter } from './base.js';

export class KuaishouAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'kuaishou',
      name: '快手创作者服务平台',
      shortName: '快手',
      color: '#ff4906',
      badgeBg: '#fff1eb',
      urls: {
        home: 'https://cp.kuaishou.com/profile',
        login: 'https://cp.kuaishou.com/article/publish/video',
        upload: 'https://cp.kuaishou.com/article/publish/video',
        works: 'https://cp.kuaishou.com/article/manage/video',
        data: 'https://cp.kuaishou.com/statistics/overview',
        messages: 'https://cp.kuaishou.com/interaction/comment'
      },
      loginUrlPatterns: ['passport.kuaishou.com', '/login'],
      loggedInUrlPatterns: ['cp.kuaishou.com'],
      tips: '快手将标题与描述合为作品描述栏，OpenPost 会自动把标题、简介与话题标签整理后填入。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="user-name"]', '[class*="nickName"]', '.header-user-name', '.user-info-name'],
      ['[class*="avatar"] img', '.header-avatar img']
    );
  }

  async publishVideo(page, payload, ctx) {
    ctx.log('info', '正在打开快手创作者服务平台上传页...');
    await page.goto(this.urls.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await this.sleep(2500);

    if (this.isLoginUrl(page.url()) || (await this.hasLoginPrompt(page))) {
      throw new Error('快手登录态已过期，请先在“账号管理”中重新扫码登录');
    }

    await this.dismissPopups(page);

    ctx.log('info', `正在注入视频文件：${payload.videoPath}`);
    await this.setFileInput(
      page,
      payload.videoPath,
      ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      25000
    );

    ctx.log('info', '快手视频已开始上传，等待作品信息表单加载...');
    const descSelectors = [
      '#work-description-edit',
      'div[placeholder*="添加合适的话题和描述"]',
      'div[contenteditable="true"]',
      'textarea[placeholder*="描述"]'
    ];

    const descEl = await this.findFirstLocator(page, descSelectors, { visible: true, timeout: 45000 });
    if (!descEl) {
      throw new Error('未能定位到快手作品描述框，请检查浏览器页面状态');
    }

    await this.sleep(1200);
    await this.dismissPopups(page);

    const combinedText = [payload.title, payload.description].filter(Boolean).join('\n');
    await this.fillRichEditor(page, descEl, {
      text: combinedText,
      tags: payload.tags || [],
      tagConfirmKey: 'Enter'
    });
    ctx.log('info', `已填写快手作品描述与 ${(payload.tags || []).length} 个话题标签`);

    await this.waitUntilUploaded(page, ctx, {
      maxWaitMs: 240000,
      readySelectors: ['text=上传成功', 'button:has-text("发布")']
    });

    if (payload.publishMode === 'review') {
      ctx.log('success', '已完成快手视频上传与文案填写！请在弹出的浏览器窗口中核对封面与设置后点击“发布”。');
      return {
        status: 'awaiting_confirm',
        message: '已自动填完内容，请在弹出的浏览器窗口确认后点击“发布”',
        keepOpen: true
      };
    }

    ctx.log('info', '正在点击快手“发布”按钮...');
    const clicked = await this.tryClickPublishButton(
      page,
      ['button:text-is("发布")', 'div:text-is("发布")', 'button:has-text("发布")'],
      ctx
    );
    if (!clicked) {
      throw new Error('未找到快手发布按钮，浏览器已保留打开，请手动点击发布');
    }

    await this.sleep(4000);
    ctx.log('success', '快手作品发布已提交！');
    return {
      status: 'success',
      message: '已成功提交发布至快手创作者平台',
      url: page.url(),
      keepOpen: false
    };
  }
}

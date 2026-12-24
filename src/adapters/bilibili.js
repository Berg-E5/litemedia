import { BasePlatformAdapter } from './base.js';

export class BilibiliAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'bilibili',
      name: '哔哩哔哩创作中心',
      shortName: 'B站',
      color: '#fb7299',
      badgeBg: '#fff1f5',
      urls: {
        home: 'https://member.bilibili.com/platform/home',
        login: 'https://passport.bilibili.com/login',
        upload: 'https://member.bilibili.com/platform/upload/video/frame',
        works: 'https://member.bilibili.com/platform/upload-manager/article',
        data: 'https://member.bilibili.com/platform/data-up/index',
        messages: 'https://member.bilibili.com/platform/comment/article'
      },
      loginUrlPatterns: ['passport.bilibili.com', '/login'],
      loggedInUrlPatterns: ['member.bilibili.com/platform'],
      tips: 'B站投稿需选择分区，建议初次使用“核对后手动发布”模式快速确认分区后点“立即投稿”。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['.header-entry-mini', '.user-name', '[class*="uname"]'],
      ['.avatar img', '.header-avatar-wrap img']
    );
  }

  async publishVideo(page, payload, ctx) {
    ctx.log('info', '正在打开 B站创作中心投稿页...');
    await page.goto(this.urls.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await this.sleep(3000);

    if (this.isLoginUrl(page.url()) || (await this.hasLoginPrompt(page))) {
      throw new Error('B站登录态已过期，请先在“账号管理”中重新扫码登录');
    }

    await this.dismissPopups(page);

    ctx.log('info', `正在注入视频文件：${payload.videoPath}`);
    await this.setFileInput(
      page,
      payload.videoPath,
      ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      25000
    );

    ctx.log('info', '视频已开始上传，等待 B站稿件信息表单加载...');
    const titleSelectors = [
      'input[placeholder*="请输入稿件标题"]',
      'input[placeholder*="标题"]',
      '.video-title input'
    ];
    const titleInput = await this.findFirstLocator(page, titleSelectors, { visible: true, timeout: 45000 });
    if (!titleInput) {
      throw new Error('未能加载 B站稿件编辑页面，请检查浏览器窗口');
    }

    await this.sleep(1200);
    if (payload.title) {
      await this.fillTextInput(titleInput, payload.title.slice(0, 80));
      ctx.log('info', `已填写 B站稿件标题：${payload.title.slice(0, 80)}`);
    }

    // 填写标签
    const tagInput = await this.findFirstLocator(
      page,
      ['input[placeholder*="按回车键Enter创建标签"]', 'input[placeholder*="创建标签"]'],
      { visible: true, timeout: 4000 }
    );
    if (tagInput && Array.isArray(payload.tags) && payload.tags.length > 0) {
      for (const rawTag of payload.tags.slice(0, 10)) {
        const tag = String(rawTag).trim().replace(/^#+/, '');
        if (!tag) continue;
        await tagInput.click().catch(() => {});
        await tagInput.fill(tag).catch(() => {});
        await tagInput.press('Enter').catch(() => {});
        await this.sleep(350);
      }
      ctx.log('info', `已添加 ${Math.min(payload.tags.length, 10)} 个 B站标签`);
    }

    // 填写简介
    if (payload.description) {
      const descEl = await this.findFirstLocator(
        page,
        ['.ql-editor[contenteditable="true"]', 'textarea[placeholder*="填写更全面的相关信息"]'],
        { visible: true, timeout: 4000 }
      );
      if (descEl) {
        await this.fillRichEditor(page, descEl, { text: payload.description, tags: [] });
        ctx.log('info', '已填写 B站稿件简介');
      }
    }

    await this.waitUntilUploaded(page, ctx, {
      maxWaitMs: 240000,
      readySelectors: ['text=上传完成', 'span.submit-add', 'button:has-text("立即投稿")']
    });

    if (payload.publishMode === 'review') {
      ctx.log('success', '已完成 B站视频上传与信息填写！请在浏览器窗口确认分区与封面后点击“立即投稿”。');
      return {
        status: 'awaiting_confirm',
        message: '已自动填完内容，请在弹出的浏览器窗口确认分区后点击“立即投稿”',
        keepOpen: true
      };
    }

    ctx.log('info', '正在点击 B站“立即投稿”按钮...');
    const clicked = await this.tryClickPublishButton(
      page,
      ['span.submit-add', 'button:has-text("立即投稿")', 'text=立即投稿'],
      ctx
    );
    if (!clicked) {
      throw new Error('未找到 B站投稿按钮，浏览器已保留打开，请手动点击立即投稿');
    }

    await this.sleep(4000);
    ctx.log('success', 'B站稿件已提交投稿！');
    return {
      status: 'success',
      message: '已成功提交投稿至哔哩哔哩',
      url: page.url(),
      keepOpen: false
    };
  }
}

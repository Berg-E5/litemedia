import { BasePlatformAdapter } from './base.js';

export class XiaohongshuAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'xiaohongshu',
      name: '小红书创作服务平台',
      shortName: '小红书',
      color: '#ff2442',
      badgeBg: '#fff0f2',
      urls: {
        home: 'https://creator.xiaohongshu.com/new/home',
        login: 'https://creator.xiaohongshu.com/login',
        upload: 'https://creator.xiaohongshu.com/publish/publish?source=official',
        works: 'https://creator.xiaohongshu.com/new/note-manager',
        data: 'https://creator.xiaohongshu.com/statistics/data-analysis',
        messages: 'https://creator.xiaohongshu.com/creator/comment'
      },
      loginUrlPatterns: ['/login'],
      loggedInUrlPatterns: ['creator.xiaohongshu.com/new', 'creator.xiaohongshu.com/publish'],
      tips: '小红书标题限 20 字内，系统会自动截取前 20 字，完整简介和话题写入正文栏。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['.account-name', '[class*="user-name"]', '.name-box'],
      ['.avatar img', '[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    ctx.log('info', '正在打开小红书创作服务平台上传页...');
    await page.goto(this.urls.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await this.sleep(2500);

    if (this.isLoginUrl(page.url()) || (await this.hasLoginPrompt(page))) {
      throw new Error('小红书登录态已过期，请先在“账号管理”中重新扫码登录');
    }

    await this.dismissPopups(page);

    // 尝试切换到“上传视频”Tab
    const videoTab = await this.findFirstLocator(page, ['text=上传视频'], { visible: true, timeout: 3000 });
    if (videoTab) {
      await videoTab.click().catch(() => {});
      await this.sleep(800);
    }

    ctx.log('info', `正在注入视频文件：${payload.videoPath}`);
    await this.setFileInput(
      page,
      payload.videoPath,
      ['input.upload-input[type="file"]', 'input[type="file"][accept*="video"]', 'input[type="file"]'],
      25000
    );

    ctx.log('info', '视频已开始上传，等待小红书笔记编辑页加载...');
    const titleSelectors = [
      'input[placeholder*="填写标题"]',
      '.c-input_inner',
      'input.d-text'
    ];
    const editorSelectors = [
      '#post-textarea',
      '.ql-editor[contenteditable="true"]',
      '[contenteditable="true"]'
    ];

    const ready = await this.findFirstLocator(page, [...titleSelectors, ...editorSelectors], {
      visible: true,
      timeout: 45000
    });
    if (!ready) {
      throw new Error('未进入小红书笔记编辑界面，请检查浏览器窗口');
    }

    await this.sleep(1200);
    if (payload.title) {
      const titleInput = await this.findFirstLocator(page, titleSelectors, { visible: true, timeout: 5000 });
      if (titleInput) {
        const shortTitle = payload.title.slice(0, 20);
        await this.fillTextInput(titleInput, shortTitle);
        ctx.log('info', `已填写小红书标题：${shortTitle}`);
      }
    }

    const editor = await this.findFirstLocator(page, editorSelectors, { visible: true, timeout: 5000 });
    if (editor) {
      await this.fillRichEditor(page, editor, {
        text: payload.description || payload.title || '',
        tags: payload.tags || [],
        tagConfirmKey: 'Enter'
      });
      ctx.log('info', `已填写小红书正文与 ${(payload.tags || []).length} 个话题标签`);
    }

    await this.waitUntilUploaded(page, ctx, {
      maxWaitMs: 240000,
      readySelectors: ['text=上传成功', 'button:has-text("发布")']
    });

    if (payload.publishMode === 'review') {
      ctx.log('success', '已完成小红书视频上传与文案填写！请在浏览器窗口确认封面和商品/地点后点击“发布”。');
      return {
        status: 'awaiting_confirm',
        message: '已自动填完内容，请在弹出的浏览器窗口确认后点击“发布”',
        keepOpen: true
      };
    }

    ctx.log('info', '正在点击小红书“发布”按钮...');
    const clicked = await this.tryClickPublishButton(
      page,
      ['button:text-is("发布")', 'button:has-text("发布")'],
      ctx
    );
    if (!clicked) {
      throw new Error('未找到小红书发布按钮，浏览器已保留打开，请手动点击发布');
    }

    await this.sleep(4000);
    ctx.log('success', '小红书笔记发布已提交！');
    return {
      status: 'success',
      message: '已成功提交发布至小红书',
      url: page.url(),
      keepOpen: false
    };
  }
}

import { BasePlatformAdapter } from './base.js';

export class YoutubeAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'youtube',
      name: 'YouTube Studio',
      shortName: 'YouTube',
      category: 'overseas',
      color: '#ff0000',
      badgeBg: '#fef2f2',
      urls: {
        home: 'https://studio.youtube.com/',
        login: 'https://accounts.google.com/ServiceLogin?service=youtube',
        upload: 'https://studio.youtube.com/',
        works: 'https://studio.youtube.com/channel/UC/videos',
        data: 'https://studio.youtube.com/channel/UC/analytics',
        messages: 'https://studio.youtube.com/channel/UC/comments'
      },
      loginUrlPatterns: ['accounts.google.com', 'ServiceLogin'],
      loggedInUrlPatterns: ['studio.youtube.com'],
      tips: '海外出海必备！支持竖屏 Shorts 与横屏长视频（需本机网络可访问 YouTube）；标题限 100 字符。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['#entity-name', '.entity-name', '[id*="channel-name"]'],
      ['#avatar-btn img', 'yt-img-shadow img']
    );
  }

  async publishVideo(page, payload, ctx) {
    ctx.log('info', '正在打开 YouTube Studio...');
    await page.goto(this.urls.home, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await this.sleep(3000);

    if (this.isLoginUrl(page.url()) || (await this.hasLoginPrompt(page))) {
      throw new Error('YouTube 账号未登录或会话失效，请在“多账号矩阵”中先登录 Google/YouTube 账号');
    }

    // 点击右上角“创建 / Create” -> “上传视频 / Upload videos”
    const hasFileAlready = await this.findFirstLocator(page, ['input[type="file"]'], { visible: false, timeout: 2500 });
    if (!hasFileAlready) {
      ctx.log('info', '正在点击 YouTube Studio“创建 -> 上传视频”...');
      await this.tryClickTriggerSelectors(page, [
        '#create-icon',
        'ytcp-button#create-icon',
        'button[aria-label*="Create"]',
        'button[aria-label*="创建"]'
      ]);
      await this.tryClickTriggerSelectors(page, [
        '#text-item-0',
        'tp-yt-paper-item:has-text("上传视频")',
        'tp-yt-paper-item:has-text("Upload videos")'
      ]);
    }

    ctx.log('info', `正在注入视频文件：${payload.videoPath}`);
    await this.setFileInput(page, payload.videoPath, ['input[type="file"]'], 25000);

    ctx.log('info', '视频已开始上传，等待 YouTube 详情表单出现...');
    const titleSelectors = [
      '#title-textarea #textbox',
      'ytcp-social-suggestions-textbox#title-textarea div#textbox',
      'div#textbox[aria-label*="title" i]',
      'div#textbox[aria-label*="标题"]'
    ];
    const descSelectors = [
      '#description-textarea #textbox',
      'ytcp-social-suggestions-textbox#description-textarea div#textbox',
      'div#textbox[aria-label*="Tell viewers"]',
      'div#textbox[aria-label*="向观众介绍"]'
    ];

    const titleEl = await this.findFirstLocator(page, titleSelectors, { visible: true, timeout: 45000 });
    if (titleEl && payload.title) {
      await this.fillRichEditor(page, titleEl, { text: payload.title.slice(0, 100), tags: [] });
      ctx.log('info', `已填写 YouTube 标题：${payload.title.slice(0, 100)}`);
    }

    const descEl = await this.findFirstLocator(page, descSelectors, { visible: true, timeout: 6000 });
    if (descEl) {
      const tagsLine = (payload.tags || []).map((t) => `#${t}`).join(' ');
      const fullDesc = [payload.description, tagsLine].filter(Boolean).join('\n\n');
      if (fullDesc) {
        await this.fillRichEditor(page, descEl, { text: fullDesc, tags: [] });
        ctx.log('info', '已填写 YouTube 简介与话题标签');
      }
    }

    // 默认勾选“内容不是面向儿童”方便后续点击下一步
    const notForKids = await this.findFirstLocator(
      page,
      ['tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]'],
      { visible: true, timeout: 4000 }
    );
    if (notForKids) {
      await notForKids.click().catch(() => {});
    }

    if (payload.publishMode === 'review') {
      ctx.log('success', '已完成 YouTube 视频上传与标题简介填写！请在弹窗中核对公开范围后点击发布。');
      return {
        status: 'awaiting_confirm',
        message: '已填完 YouTube 视频信息，请在弹出的窗口核对公开状态并发布',
        keepOpen: true
      };
    }

    // 自动点击 3 次“下一步 / Next”，选择公开并点击“发布 / Publish”
    for (let step = 0; step < 3; step++) {
      const nextBtn = await this.findFirstLocator(page, ['#next-button'], { visible: true, timeout: 4000 });
      if (nextBtn) {
        await nextBtn.click().catch(() => {});
        await this.sleep(1000);
      }
    }

    const publicRadio = await this.findFirstLocator(
      page,
      ['tp-yt-paper-radio-button[name="PUBLIC"]'],
      { visible: true, timeout: 4000 }
    );
    if (publicRadio) {
      await publicRadio.click().catch(() => {});
      await this.sleep(800);
    }

    const doneClicked = await this.tryClickPublishButton(page, ['#done-button'], ctx);
    if (!doneClicked) {
      throw new Error('未找到 YouTube 最终发布按钮，已保留浏览器窗口供您手动完成');
    }

    await this.sleep(4000);
    ctx.log('success', 'YouTube 视频已提交发布！');
    return {
      status: 'success',
      message: '已成功提交发布至 YouTube Studio',
      url: page.url(),
      keepOpen: false
    };
  }
}

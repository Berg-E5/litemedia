import { BasePlatformAdapter } from './base.js';

export class XiguaAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'xigua',
      name: '西瓜视频创作平台',
      shortName: '西瓜视频',
      category: 'short_video',
      color: '#ff3b30',
      badgeBg: '#fff1f0',
      urls: {
        home: 'https://studio.ixigua.com/',
        login: 'https://studio.ixigua.com/',
        upload: 'https://studio.ixigua.com/upload',
        works: 'https://studio.ixigua.com/content',
        data: 'https://studio.ixigua.com/analytics',
        messages: 'https://studio.ixigua.com/comment'
      },
      loginUrlPatterns: ['sso.toutiao.com', 'login'],
      loggedInUrlPatterns: ['studio.ixigua.com'],
      tips: '适合横屏中长视频分发，账号与今日头条/抖音体系互通，支持 30 字内标题和简介。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="user-name"]', '[class*="author-name"]', '.header-user-name'],
      ['[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 30,
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: [
        'input[placeholder*="标题"]',
        '[class*="title-input"] input',
        '[contenteditable="true"]'
      ],
      descSelectors: [
        'textarea[placeholder*="简介"]',
        'textarea[placeholder*="描述"]',
        '[data-placeholder*="简介"]'
      ],
      tagInputSelectors: ['input[placeholder*="标签"]', 'input[placeholder*="回车"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

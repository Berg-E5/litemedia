import { BasePlatformAdapter } from './base.js';

export class DayuAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'dayu',
      name: '大鱼号（UC/优酷）',
      shortName: '大鱼号',
      category: 'media',
      color: '#ff6a00',
      badgeBg: '#fff7ed',
      urls: {
        home: 'https://mp.dayu.com/dashboard/index',
        login: 'https://mp.dayu.com/',
        upload: 'https://mp.dayu.com/dashboard/video/write',
        works: 'https://mp.dayu.com/dashboard/content/list',
        data: 'https://mp.dayu.com/dashboard/stat/content',
        messages: 'https://mp.dayu.com/dashboard/comment/list'
      },
      loginUrlPatterns: ['login', 'passport'],
      loggedInUrlPatterns: ['mp.dayu.com/dashboard'],
      tips: '阿里大鱼号创作者平台，一次发布可同时分发至 UC 浏览器、优酷、夸克等阿里系渠道。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="account-name"]', '.user-name', '.wm-header-name'],
      ['[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 40,
      preUploadTriggers: ['text=短视频', 'text=发视频', 'text=视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
      descSelectors: ['textarea[placeholder*="简介"]', 'textarea[placeholder*="描述"]', '[contenteditable="true"]'],
      tagInputSelectors: ['input[placeholder*="标签"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发表")', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发表")', 'button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

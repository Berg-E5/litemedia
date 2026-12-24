import { BasePlatformAdapter } from './base.js';

export class ToutiaoAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'toutiao',
      name: '头条号（今日头条）',
      shortName: '头条号',
      category: 'media',
      color: '#f04142',
      badgeBg: '#fff1f2',
      urls: {
        home: 'https://mp.toutiao.com/profile_v4/index',
        login: 'https://mp.toutiao.com/auth/page/login',
        upload: 'https://mp.toutiao.com/profile_v4/xigua/upload-video',
        works: 'https://mp.toutiao.com/profile_v4/manage/content/all',
        data: 'https://mp.toutiao.com/profile_v4/analysis/overview',
        messages: 'https://mp.toutiao.com/profile_v4/manage/comment'
      },
      loginUrlPatterns: ['/auth/page/login', 'sso.toutiao.com'],
      loggedInUrlPatterns: ['mp.toutiao.com/profile_v4'],
      tips: '今日头条创作者后台，支持横竖屏视频同步发至头条与西瓜视频。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['.auth-avator-name', '[class*="user-name"]', '.garr-header-user-name'],
      ['.auth-avator-img', '[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 30,
      preUploadTriggers: ['text=发视频', 'text=上传视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: [
        'input[placeholder*="请输入标题"]',
        'input[placeholder*="标题"]',
        '.title-input input'
      ],
      descSelectors: [
        'textarea[placeholder*="简介"]',
        'textarea[placeholder*="视频简介"]',
        '[contenteditable="true"]'
      ],
      tagInputSelectors: ['input[placeholder*="输入标签"]', 'input[placeholder*="添加标签"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

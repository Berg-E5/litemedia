import { BasePlatformAdapter } from './base.js';

export class SohuAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'sohu',
      name: '搜狐号',
      shortName: '搜狐号',
      category: 'media',
      color: '#f59e0b',
      badgeBg: '#fffbeb',
      urls: {
        home: 'https://mp.sohu.com/mpfe/v4/contentManagement/first/page',
        login: 'https://mp.sohu.com/mpfe/v4/login',
        upload: 'https://mp.sohu.com/mpfe/v4/contentManagement/news/addarticle?contentType=video',
        works: 'https://mp.sohu.com/mpfe/v4/contentManagement/news/list',
        data: 'https://mp.sohu.com/mpfe/v4/dataAnalysis/overview',
        messages: 'https://mp.sohu.com/mpfe/v4/interaction/comment'
      },
      loginUrlPatterns: ['/login'],
      loggedInUrlPatterns: ['mp.sohu.com/mpfe'],
      tips: '搜狐号视频发布入口，发布内容同步分发至搜狐新闻、搜狐视频与搜狐网。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['.user-name', '[class*="account-name"]', '.author-name'],
      ['.user-avatar img', '[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 40,
      preUploadTriggers: ['text=发视频', 'text=发布视频', 'text=视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
      descSelectors: ['textarea[placeholder*="简介"]', 'textarea[placeholder*="描述"]', '[contenteditable="true"]'],
      tagInputSelectors: ['input[placeholder*="标签"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

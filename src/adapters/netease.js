import { BasePlatformAdapter } from './base.js';

export class NeteaseAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'netease',
      name: '网易号',
      shortName: '网易号',
      category: 'media',
      color: '#d43c33',
      badgeBg: '#fef2f2',
      urls: {
        home: 'https://mp.163.com/subscribe_v4/index.html#/home',
        login: 'https://mp.163.com/login.html',
        upload: 'https://mp.163.com/subscribe_v4/index.html#/video-publish',
        works: 'https://mp.163.com/subscribe_v4/index.html#/content-manage',
        data: 'https://mp.163.com/subscribe_v4/index.html#/data-overview',
        messages: 'https://mp.163.com/subscribe_v4/index.html#/comment-manage'
      },
      loginUrlPatterns: ['login.html', '/login'],
      loggedInUrlPatterns: ['mp.163.com/subscribe_v4'],
      tips: '网易号自媒体后台，视频内容将同步分发至网易新闻客户端及网易云生态。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="user-name"]', '.account-name', '.header-name'],
      ['[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 40,
      preUploadTriggers: ['text=发视频', 'text=发布视频', 'text=视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
      descSelectors: ['textarea[placeholder*="简介"]', 'textarea[placeholder*="介绍"]', '[contenteditable="true"]'],
      tagInputSelectors: ['input[placeholder*="标签"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

import { BasePlatformAdapter } from './base.js';

export class YidianAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'yidian',
      name: '一点号（一点资讯）',
      shortName: '一点号',
      category: 'media',
      color: '#2563eb',
      badgeBg: '#eff6ff',
      urls: {
        home: 'https://mp.yidianzixun.com/',
        login: 'https://mp.yidianzixun.com/login',
        upload: 'https://mp.yidianzixun.com/#/Writing/videoEditor',
        works: 'https://mp.yidianzixun.com/#/ArticleList/all',
        data: 'https://mp.yidianzixun.com/#/DataStat/overview',
        messages: 'https://mp.yidianzixun.com/#/CommentManage'
      },
      loginUrlPatterns: ['/login'],
      loggedInUrlPatterns: ['mp.yidianzixun.com'],
      tips: '一点资讯创作者后台，支持短视频和短内容动态分发。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="user-name"]', '.account-name'],
      ['[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 40,
      preUploadTriggers: ['text=发视频', 'text=视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: ['input[placeholder*="标题"]'],
      descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

import { BasePlatformAdapter } from './base.js';

export class WeiboAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'weibo',
      name: '微博创作者中心',
      shortName: '微博',
      category: 'media',
      color: '#e6162d',
      badgeBg: '#fff1f2',
      urls: {
        home: 'https://me.weibo.com/',
        login: 'https://passport.weibo.com/sso/signin',
        upload: 'https://weibo.com/upload/channel',
        works: 'https://me.weibo.com/content/manage',
        data: 'https://me.weibo.com/data/overview',
        messages: 'https://weibo.com/at/weibo'
      },
      loginUrlPatterns: ['passport.weibo.com', 'login.sina.com'],
      loggedInUrlPatterns: ['weibo.com', 'me.weibo.com'],
      tips: '微博视频号/创作者视频上传后台，自动把话题按 #话题# 形式填入微博正文。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="nick"]', '[class*="user-name"]', '.gn_name'],
      ['[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 40,
      preUploadTriggers: ['text=上传视频', 'text=发视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: ['input[placeholder*="填写标题"]', 'input[placeholder*="标题"]'],
      descSelectors: [
        'textarea[placeholder*="有什么新鲜事"]',
        'textarea[placeholder*="微博正文"]',
        'textarea[placeholder*="描述"]',
        '[contenteditable="true"]'
      ],
      mergeTitleIntoDesc: false,
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

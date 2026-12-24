import { BasePlatformAdapter } from './base.js';

export class BaijiahaoAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'baijiahao',
      name: '百家号（百度）',
      shortName: '百家号',
      category: 'media',
      color: '#2932e1',
      badgeBg: '#eef2ff',
      urls: {
        home: 'https://baijiahao.baidu.com/builder/rc/home',
        login: 'https://baijiahao.baidu.com/builder/theme/bjh/login',
        upload: 'https://baijiahao.baidu.com/builder/rc/edit?type=videoV2',
        works: 'https://baijiahao.baidu.com/builder/rc/content',
        data: 'https://baijiahao.baidu.com/builder/rc/analysis/content',
        messages: 'https://baijiahao.baidu.com/builder/rc/comment'
      },
      loginUrlPatterns: ['/login', 'passport.baidu.com'],
      loggedInUrlPatterns: ['baijiahao.baidu.com/builder/rc'],
      tips: '百度百家号视频发布后台，支持标题、视频简介、分类与话题标签，发布后同步触达百度 App 搜索与信息流。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="author-name"]', '[class*="user-name"]', '.mp-header-name'],
      ['[class*="avatar"] img', '.mp-header-avatar img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 40,
      preUploadTriggers: ['text=发视频', 'text=视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: [
        'textarea[placeholder*="请输入标题"]',
        'input[placeholder*="请输入标题"]',
        'input[placeholder*="标题"]'
      ],
      descSelectors: [
        'textarea[placeholder*="视频简介"]',
        'textarea[placeholder*="简介"]',
        '[contenteditable="true"]'
      ],
      tagInputSelectors: ['input[placeholder*="输入标签"]', 'input[placeholder*="话题"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

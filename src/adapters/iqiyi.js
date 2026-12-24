import { BasePlatformAdapter } from './base.js';

export class IqiyiAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'iqiyi',
      name: '爱奇艺号',
      shortName: '爱奇艺',
      category: 'media',
      color: '#00be06',
      badgeBg: '#ecfdf5',
      urls: {
        home: 'https://mp.iqiyi.com/',
        login: 'https://mp.iqiyi.com/',
        upload: 'https://mp.iqiyi.com/publish/video',
        works: 'https://mp.iqiyi.com/content/video',
        data: 'https://mp.iqiyi.com/analysis/overview',
        messages: 'https://mp.iqiyi.com/interaction/comment'
      },
      loginUrlPatterns: ['login', 'passport'],
      loggedInUrlPatterns: ['mp.iqiyi.com'],
      tips: '爱奇艺号创作者平台，支持横竖屏视频与动态发布，内容分发至爱奇艺主站与随刻。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="user-name"]', '.account-name', '.mp-header-name'],
      ['[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 40,
      preUploadTriggers: ['text=发布视频', 'text=发视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: ['input[placeholder*="请输入标题"]', 'input[placeholder*="标题"]'],
      descSelectors: ['textarea[placeholder*="简介"]', '[contenteditable="true"]'],
      tagInputSelectors: ['input[placeholder*="标签"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

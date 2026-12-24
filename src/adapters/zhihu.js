import { BasePlatformAdapter } from './base.js';

export class ZhihuAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'zhihu',
      name: '知乎创作中心',
      shortName: '知乎',
      category: 'media',
      color: '#0066ff',
      badgeBg: '#eff6ff',
      urls: {
        home: 'https://www.zhihu.com/creator',
        login: 'https://www.zhihu.com/signin',
        upload: 'https://www.zhihu.com/creator/video-upload',
        works: 'https://www.zhihu.com/creator/manage/creation/zvideo',
        data: 'https://www.zhihu.com/creator/analytics/work/zvideo',
        messages: 'https://www.zhihu.com/creator/manage/comment'
      },
      loginUrlPatterns: ['/signin', '/login'],
      loggedInUrlPatterns: ['zhihu.com/creator'],
      tips: '知乎视频（Zvideo）发布后台，建议发布干货、科普、评测类横竖屏视频并绑定知乎话题。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="AuthorName"]', '[class*="UserName"]', '.AppHeader-profileAvatar'],
      ['.AppHeader-profileAvatar', '[class*="Avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 50,
      preUploadTriggers: ['text=发视频', 'text=上传视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: ['input[placeholder*="输入视频标题"]', 'input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
      descSelectors: ['textarea[placeholder*="填写视频简介"]', 'textarea[placeholder*="简介"]', '[contenteditable="true"]'],
      tagInputSelectors: ['input[placeholder*="绑定话题"]', 'input[placeholder*="话题"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发布视频")', 'button:has-text("发布")'],
      publishSelectors: ['button:has-text("发布视频")', 'button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

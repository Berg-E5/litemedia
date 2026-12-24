import { BasePlatformAdapter } from './base.js';

export class QieAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'qie',
      name: '企鹅号（腾讯内容开放平台）',
      shortName: '企鹅号',
      category: 'media',
      color: '#0066ff',
      badgeBg: '#eff6ff',
      urls: {
        home: 'https://om.qq.com/main',
        login: 'https://om.qq.com/userAuth/index',
        upload: 'https://om.qq.com/article/articlePublish#/video',
        works: 'https://om.qq.com/article/articleManage',
        data: 'https://om.qq.com/statistic/content',
        messages: 'https://om.qq.com/comment/index'
      },
      loginUrlPatterns: ['userAuth', 'login'],
      loggedInUrlPatterns: ['om.qq.com/main', 'om.qq.com/article'],
      tips: '腾讯内容开放平台（企鹅号），内容可分发至腾讯新闻、腾讯视频、QQ 浏览器等生态。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[class*="user-name"]', '.om-header-name', '.account-name'],
      ['[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      maxTitleLen: 40,
      preUploadTriggers: ['text=视频', 'text=发视频', 'text=上传视频'],
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      titleSelectors: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
      descSelectors: ['textarea[placeholder*="简介"]', 'textarea[placeholder*="描述"]', '[contenteditable="true"]'],
      tagInputSelectors: ['input[placeholder*="标签"]'],
      separateTagInput: true,
      readySelectors: ['text=上传成功', 'button:has-text("发布")'],
      publishSelectors: ['button:text-is("发布")', 'button:has-text("发布")']
    });
  }
}

import { BasePlatformAdapter } from './base.js';

export class XAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'x',
      name: 'X (Twitter)',
      shortName: 'X / Twitter',
      category: 'overseas',
      color: '#0f172a',
      badgeBg: '#f1f5f9',
      urls: {
        home: 'https://x.com/home',
        login: 'https://x.com/i/flow/login',
        upload: 'https://x.com/compose/post',
        works: 'https://x.com/home',
        data: 'https://analytics.x.com/',
        messages: 'https://x.com/notifications'
      },
      loginUrlPatterns: ['/i/flow/login', '/login'],
      loggedInUrlPatterns: ['x.com/home', 'x.com/compose'],
      tips: '支持直接发带视频的推文（普通账号视频建议 ≤ 2分20秒，Premium 账号支持长视频）。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[data-testid="SideNav_AccountSwitcher_Button"] span'],
      ['[data-testid="SideNav_AccountSwitcher_Button"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      fileSelectors: ['input[data-testid="fileInput"]', 'input[type="file"]'],
      descSelectors: ['[data-testid="tweetTextarea_0"]', 'div[role="textbox"][contenteditable="true"]'],
      mergeTitleIntoDesc: true,
      tagConfirmKey: 'Space',
      readySelectors: ['[data-testid="tweetButton"]', '[data-testid="tweetButtonInline"]'],
      publishSelectors: ['[data-testid="tweetButton"]', '[data-testid="tweetButtonInline"]']
    });
  }
}

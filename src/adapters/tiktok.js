import { BasePlatformAdapter } from './base.js';

export class TiktokAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'tiktok',
      name: 'TikTok Studio',
      shortName: 'TikTok',
      category: 'overseas',
      color: '#111827',
      badgeBg: '#f0fdfa',
      urls: {
        home: 'https://www.tiktok.com/tiktokstudio',
        login: 'https://www.tiktok.com/login',
        upload: 'https://www.tiktok.com/tiktokstudio/upload',
        works: 'https://www.tiktok.com/tiktokstudio/content',
        data: 'https://www.tiktok.com/tiktokstudio/analytics',
        messages: 'https://www.tiktok.com/tiktokstudio/comment'
      },
      loginUrlPatterns: ['/login'],
      loggedInUrlPatterns: ['tiktokstudio'],
      tips: '海外 TikTok 创作者后台（需本机网络可访问 TikTok），自动填入 Caption 文案与 #Hashtag。'
    });
  }

  async getProfile(page) {
    return this.extractProfileHints(
      page,
      ['[data-e2e="profile-name"]', '[class*="UserName"]', '[class*="nickname"]'],
      ['[data-e2e="profile-avatar"] img', '[class*="avatar"] img']
    );
  }

  async publishVideo(page, payload, ctx) {
    return this.runStandardVideoFlow(page, payload, ctx, {
      fileSelectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      descSelectors: [
        '.public-DraftEditor-content[contenteditable="true"]',
        'div[contenteditable="true"]'
      ],
      mergeTitleIntoDesc: true,
      tagConfirmKey: 'Enter',
      readySelectors: ['text=Uploaded', 'text=已上传', 'button:has-text("Post")', 'button:has-text("发布")'],
      publishSelectors: [
        'button[data-e2e="post_video_button"]',
        'button:text-is("Post")',
        'button:text-is("发布")',
        'button:has-text("Post")'
      ]
    });
  }
}

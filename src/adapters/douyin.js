import { BasePlatformAdapter } from './base.js';

export class DouyinAdapter extends BasePlatformAdapter {
  constructor() {
    super({
      id: 'douyin',
      name: '抖音创作者中心',
      shortName: '抖音',
      color: '#111827',
      badgeBg: '#f3f4f6',
      urls: {
        home: 'https://creator.douyin.com/creator-micro/home',
        login: 'https://creator.douyin.com/',
        upload: 'https://creator.douyin.com/creator-micro/content/upload',
        works: 'https://creator.douyin.com/creator-micro/content/manage',
        data: 'https://creator.douyin.com/creator-micro/data/stats/overview',
        messages: 'https://creator.douyin.com/creator-micro/interactive/comment'
      },
      loginUrlPatterns: ['login', 'passport', 'creator.douyin.com/?'],
      loggedInUrlPatterns: ['creator-micro'],
      tips: '支持视频标题（30字内）、作品描述、话题标签、封面与半自动/全自动发布；若触发手机验证可直接在弹窗完成。'
    });
  }

  async getProfile(page) {
    // 优先通过抖音创作者中心同源接口读取当前登录账号本人信息，避免误抓首页推荐创作者
    try {
      const apiProfile = await page.evaluate(async () => {
        for (const ep of ['/web/api/media/user/info/', '/aweme/v1/creator/user/info/']) {
          try {
            const res = await fetch(ep, { credentials: 'include' });
            if (!res.ok) continue;
            const j = await res.json();
            const u = j?.user || j?.user_info || j?.data?.user || j?.data?.user_info || j?.data;
            if (u && typeof u.nickname === 'string' && u.nickname.trim()) {
              return {
                nickname: u.nickname.trim(),
                avatar:
                  u.avatar_larger?.url_list?.[0] ||
                  u.avatar_medium?.url_list?.[0] ||
                  u.avatar_thumb?.url_list?.[0] ||
                  u.avatar_url ||
                  ''
              };
            }
          } catch {
            // ignore
          }
        }
        return null;
      });
      if (apiProfile && apiProfile.nickname) return apiProfile;
    } catch {
      // fallback to scoped DOM
    }
    return this.extractProfileHints(
      page,
      ['header [class*="name-"]', '[class*="header"] [class*="name-"]', '[class*="baseinfo"] [class*="name"]', '.header-right-name'],
      ['header [class*="avatar"] img', '[class*="header"] [class*="avatar"] img', '[class*="baseinfo"] img', 'header img']
    );
  }

  async publishVideo(page, payload, ctx) {
    ctx.log('info', '正在打开抖音创作者中心上传页...');
    await page.goto(this.urls.upload, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await this.sleep(2500);

    if (this.isLoginUrl(page.url()) || (await this.hasLoginPrompt(page))) {
      throw new Error('抖音登录态已过期，请先在“账号管理”中重新扫码登录');
    }

    await this.dismissPopups(page);

    ctx.log('info', `正在注入视频文件：${payload.videoPath}`);
    await this.setFileInput(
      page,
      payload.videoPath,
      ['input[type="file"][accept*="video"]', 'input[type="file"]'],
      25000
    );

    ctx.log('info', '视频已开始上传，等待进入抖音作品编辑页...');
    // 等待标题框或发布页出现
    const titleSelectors = [
      'input[placeholder*="填写作品标题"]',
      'input[placeholder*="好的标题"]',
      'input[placeholder*="标题"]',
      '.semi-input-wrapper input'
    ];
    const editorSelectors = [
      '.zone-container[contenteditable="true"]',
      '[data-placeholder*="作品简介"]',
      '[contenteditable="true"]'
    ];

    const ready = await this.findFirstLocator(page, [...titleSelectors, ...editorSelectors], {
      visible: true,
      timeout: 45000
    });
    if (!ready) {
      throw new Error('未能进入抖音发布编辑页（可能网络较慢或遇到风控弹窗，请检查浏览器窗口）');
    }

    await this.sleep(1500);
    await this.dismissPopups(page);

    // 填写标题
    if (payload.title) {
      const titleInput = await this.findFirstLocator(page, titleSelectors, { visible: true, timeout: 6000 });
      if (titleInput) {
        const shortTitle = payload.title.slice(0, 30);
        await this.fillTextInput(titleInput, shortTitle);
        ctx.log('info', `已填写作品标题：${shortTitle}`);
      }
    }

    // 填写简介与话题
    const editor = await this.findFirstLocator(page, editorSelectors, { visible: true, timeout: 6000 });
    if (editor) {
      await this.fillRichEditor(page, editor, {
        text: payload.description || payload.title || '',
        tags: payload.tags || [],
        tagConfirmKey: 'Enter'
      });
      ctx.log('info', `已填写简介与 ${(payload.tags || []).length} 个话题标签`);
    } else {
      ctx.log('warn', '未定位到简介输入框，已跳过简介填写');
    }

    // 等待视频上传完毕（如出现“重新上传”说明视频已传完）
    await this.waitUntilUploaded(page, ctx, {
      maxWaitMs: 240000,
      readySelectors: ['text=重新上传', 'button:has-text("发布")']
    });

    if (payload.publishMode === 'review') {
      ctx.log('success', '已完成抖音视频上传与文案填写！当前处于“核对后手动发布”模式，请在浏览器中确认封面/挂载后点击发布。');
      return {
        status: 'awaiting_confirm',
        message: '已自动填完内容，请在弹出的浏览器窗口确认后点击“发布”',
        keepOpen: true
      };
    }

    ctx.log('info', '正在点击抖音“发布”按钮...');
    const clicked = await this.tryClickPublishButton(
      page,
      ['button:text-is("发布")', 'button:has-text("发布")'],
      ctx
    );
    if (!clicked) {
      throw new Error('未找到抖音发布按钮，浏览器已保留打开，请手动点击发布');
    }

    await this.sleep(4000);
    // 检查是否触发短信/扫码验证
    const needVerify = await page
      .locator('text=/验证码|安全验证|身份验证|手机验证/')
      .first()
      .isVisible({ timeout: 2000 })
      .catch(() => false);
    if (needVerify) {
      ctx.log('warn', '检测到抖音触发了安全验证弹窗，请在浏览器窗口完成验证！');
      return {
        status: 'awaiting_confirm',
        message: '触发抖音安全验证，请在浏览器窗口手动完成验证',
        keepOpen: true
      };
    }

    ctx.log('success', '抖音发布动作已提交！');
    return {
      status: 'success',
      message: '已成功提交发布至抖音创作者中心',
      url: page.url(),
      keepOpen: false
    };
  }
}

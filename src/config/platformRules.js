/**
 * 20 大平台专属发布规则、字数/话题限制、动态专属配置字段
 * 前后端共享同一份定义，确保右侧面板展示与底层自动填充 100% 同步！
 */
export const PLATFORM_RULES = {
  douyin: {
    hasTitle: true,
    supportsImageText: true,
    preferredAspect: 'both',
    aspectLabel: '横竖均可',
    supportsMusic: true,
    titleLabel: '作品标题（选填）',
    titleMin: 0,
    titleMax: 30,
    descMax: 1000,
    maxTags: 5,
    tagFormat: 'single', // #话题
    coverHint: '支持 3:4 竖屏或 16:9 横屏封面',
    rules: [
      '标题最多 30 字，简介最多 1000 字，建议话题不超过 5 个。',
      '支持在下方设置谁可以看、创作声明、位置以及是否同步西瓜/头条。'
    ],
    fields: [
      { key: 'location', type: 'text', label: '添加位置 / POI', placeholder: '输入城市或门店名称（如：杭州·西湖）' },
      {
        key: 'visibility',
        type: 'radio',
        label: '谁可以看',
        defaultValue: 'public',
        options: [
          { value: 'public', label: '公开' },
          { value: 'friends', label: '好友可见' },
          { value: 'private', label: '仅自己可见' }
        ]
      },
      {
        key: 'declaration',
        type: 'select',
        label: '自主声明',
        defaultValue: '',
        options: [
          { value: '', label: '无声明' },
          { value: '内容由AI生成', label: '内容由AI生成' },
          { value: '内容自行拍摄', label: '内容自行拍摄' },
          { value: '虚构演绎，仅供娱乐', label: '虚构演绎，仅供娱乐' },
          { value: '可能引人不适', label: '可能引人不适' }
        ]
      },
      { key: 'allowDownload', type: 'checkbox', label: '允许他人保存视频', defaultValue: true },
      { key: 'syncToutiao', type: 'checkbox', label: '同步发布到今日头条 / 西瓜视频', defaultValue: false }
    ]
  },

  channels: {
    hasTitle: true,
    supportsImageText: true,
    preferredAspect: 'both',
    aspectLabel: '横竖均可',
    supportsMusic: false,
    titleLabel: '视频号短标题（6~16字，禁止标点）',
    titleMin: 6,
    titleMax: 16,
    noPunctuationTitle: true,
    descMax: 1000,
    maxTags: 5,
    tagFormat: 'single',
    coverHint: '竖屏推荐 6:7，横屏推荐 16:9',
    rules: [
      '视频号“短标题”严格要求 6~16 个字，且不能包含特殊标点，系统发布时会自动校验裁剪。',
      '视频号助手网页版官方不支持在线选背景音乐（如需配乐请提前混音入视频或使用手机微信发表）。'
    ],
    fields: [
      { key: 'original', type: 'checkbox', label: '声明原创（勾选后自动尝试开启视频号原创声明）', defaultValue: false },
      {
        key: 'originalType',
        type: 'select',
        label: '原创领域分类',
        defaultValue: '生活',
        options: [
          { value: '生活', label: '生活' },
          { value: '科技', label: '科技' },
          { value: '科普', label: '科普' },
          { value: '游戏', label: '游戏' },
          { value: '美食', label: '美食' },
          { value: '知识', label: '知识' },
          { value: '情感', label: '情感' },
          { value: '时尚', label: '时尚' },
          { value: '影视', label: '影视' },
          { value: '旅游', label: '旅游' },
          { value: '财经', label: '财经' },
          { value: '教育', label: '教育' },
          { value: '职场', label: '职场' },
          { value: '音乐', label: '音乐' },
          { value: '体育', label: '体育' },
          { value: '汽车', label: '汽车' },
          { value: '萌宠', label: '萌宠' },
          { value: '母婴', label: '母婴' }
        ]
      },
      { key: 'collection', type: 'text', label: '添加到合集（选填）', placeholder: '输入已有合集名称' },
      { key: 'location', type: 'text', label: '所在位置（选填）', placeholder: '输入城市或地点' }
    ]
  },

  xiaohongshu: {
    hasTitle: true,
    supportsImageText: true,
    preferredAspect: 'both',
    aspectLabel: '横竖均可',
    supportsMusic: false,
    titleLabel: '笔记标题（严格 ≤ 20 字）',
    titleMin: 0,
    titleMax: 20,
    descMax: 1000,
    maxTags: 10,
    tagFormat: 'single',
    coverHint: '推荐 3:4 竖屏封面，图集最多 18 张',
    rules: [
      '小红书标题严格限制 20 字以内，超长会自动截断；正文限 1000 字，建议 5~8 个高搜索话题。',
      '小红书网页版官方暂不提供在线选配乐功能，图文如需带 BGM 建议通过小红书 App 发布。'
    ],
    fields: [
      { key: 'location', type: 'text', label: '添加地点（选填）', placeholder: '输入城市、商圈或打卡地' },
      {
        key: 'visibility',
        type: 'radio',
        label: '可见范围',
        defaultValue: 'public',
        options: [
          { value: 'public', label: '公开可见' },
          { value: 'private', label: '仅自己可见' }
        ]
      },
      {
        key: 'declaration',
        type: 'select',
        label: '内容声明',
        defaultValue: '',
        options: [
          { value: '', label: '无声明' },
          { value: 'AI合成声明', label: 'AI 合成 / 生成声明' },
          { value: '虚构演绎', label: '虚构演绎' }
        ]
      }
    ]
  },

  kuaishou: {
    hasTitle: false,
    supportsImageText: true,
    preferredAspect: 'both',
    aspectLabel: '横竖均可',
    supportsMusic: false,
    titleLabel: '',
    titleMin: 0,
    titleMax: 0,
    descMax: 500,
    maxTags: 4,
    tagFormat: 'single',
    coverHint: '支持竖屏 9:16 或横屏 16:9',
    rules: [
      '快手没有独立标题框：发布时会自动把“默认标题 + 简介”合并填入作品描述栏（总长 ≤ 500 字），最多 4 个 #话题。',
      '快手电脑网页版侧重上传已混音成片，不支持像手机 App 那样在线配乐。'
    ],
    fields: [
      {
        key: 'category',
        type: 'select',
        label: '所属领域 / 分类',
        defaultValue: '',
        options: [
          { value: '', label: '默认不指定' },
          { value: '生活', label: '生活' },
          { value: '游戏', label: '游戏' },
          { value: '科技', label: '科技' },
          { value: '美食', label: '美食' },
          { value: '知识', label: '知识' },
          { value: '搞笑', label: '搞笑' },
          { value: '影视', label: '影视' }
        ]
      },
      { key: 'location', type: 'text', label: '所在位置（选填）', placeholder: '输入城市或位置' },
      {
        key: 'visibility',
        type: 'radio',
        label: '谁可以看',
        defaultValue: 'public',
        options: [
          { value: 'public', label: '所有人可见' },
          { value: 'friends', label: '好友可见' },
          { value: 'private', label: '仅自己可见' }
        ]
      },
      {
        key: 'declaration',
        type: 'select',
        label: '作品声明',
        defaultValue: '',
        options: [
          { value: '', label: '无声明' },
          { value: 'AI生成', label: 'AI 生成' },
          { value: '个人观点', label: '个人观点，仅供参考' }
        ]
      }
    ]
  },

  bilibili: {
    hasTitle: true,
    supportsImageText: false,
    preferredAspect: 'landscape',
    aspectLabel: '横屏 16:9',
    titleLabel: '稿件标题（≤ 80 字）',
    titleMin: 1,
    titleMax: 80,
    descMax: 2000,
    maxTags: 10,
    minTags: 1,
    tagFormat: 'enter',
    coverHint: '推荐 16:10 或 16:9 横屏高清封面',
    rules: [
      'B站投稿必须选择「自制/转载」和「分区」，且至少填写 1 个标签（最多 10 个）。',
      '标题最长支持 80 字，简介最长 2000 字。'
    ],
    fields: [
      {
        key: 'copyright',
        type: 'radio',
        label: '稿件类型',
        defaultValue: 'original',
        options: [
          { value: 'original', label: '自制（原创）' },
          { value: 'reprint', label: '转载' }
        ]
      },
      { key: 'reprintSource', type: 'text', label: '转载来源（仅“转载”时填写）', placeholder: '填写原作者或原视频链接' },
      {
        key: 'partition',
        type: 'select',
        label: '投稿分区',
        defaultValue: '生活',
        options: [
          { value: '生活', label: '生活' },
          { value: '知识', label: '知识' },
          { value: '科技', label: '科技' },
          { value: '游戏', label: '游戏' },
          { value: '影视', label: '影视' },
          { value: '美食', label: '美食' },
          { value: '动画', label: '动画' },
          { value: '音乐', label: '音乐' },
          { value: '舞蹈', label: '舞蹈' },
          { value: '运动', label: '运动' },
          { value: '汽车', label: '汽车' },
          { value: '动物圈', label: '动物圈' },
          { value: '鬼畜', label: '鬼畜' },
          { value: '时尚', label: '时尚' },
          { value: '娱乐', label: '娱乐' },
          { value: '纪录片', label: '纪录片' },
          { value: '资讯', label: '资讯' }
        ]
      },
      { key: 'original', type: 'checkbox', label: '开启自制声明（未经作者授权禁止转载）', defaultValue: true }
    ]
  },

  xigua: {
    hasTitle: true,
    supportsImageText: false,
    preferredAspect: 'landscape',
    aspectLabel: '横屏 16:9',
    titleLabel: '视频标题（5~30字）',
    titleMin: 5,
    titleMax: 30,
    descMax: 1000,
    maxTags: 5,
    tagFormat: 'enter',
    coverHint: '横屏推荐 16:9 高清封面',
    rules: ['西瓜视频标题要求 5~30 字，适合横屏中长视频；可勾选同步发布至抖音/头条。'],
    fields: [
      { key: 'original', type: 'checkbox', label: '声明原创', defaultValue: true },
      { key: 'syncDouyin', type: 'checkbox', label: '同步到抖音', defaultValue: false }
    ]
  },

  toutiao: {
    hasTitle: true,
    supportsImageText: true,
    preferredAspect: 'both',
    aspectLabel: '横竖均可',
    titleLabel: '头条标题（5~30字）',
    titleMin: 5,
    titleMax: 30,
    descMax: 1000,
    maxTags: 5,
    tagFormat: 'enter',
    coverHint: '推荐 16:9 横屏封面',
    rules: ['头条号标题要求 5~30 字（少于 5 字会被拦截）；建议勾选原创与投放广告。'],
    fields: [
      { key: 'original', type: 'checkbox', label: '声明原创', defaultValue: true },
      { key: 'adEnabled', type: 'checkbox', label: '投放头条广告（获取收益）', defaultValue: true }
    ]
  },

  baijiahao: {
    hasTitle: true,
    supportsImageText: true,
    preferredAspect: 'both',
    aspectLabel: '横竖均可',
    titleLabel: '百家号标题（6~40字）',
    titleMin: 6,
    titleMax: 40,
    descMax: 1000,
    maxTags: 3,
    tagFormat: 'enter',
    coverHint: '推荐 16:9 横屏或 3:4 竖屏封面',
    rules: [
      '百家号标题需 6~40 字；官方强烈建议话题不超过 3 个（超出易影响推荐，系统会自动截取前 3 个）。'
    ],
    fields: [
      {
        key: 'category',
        type: 'select',
        label: '内容分类',
        defaultValue: '生活',
        options: [
          { value: '生活', label: '生活' },
          { value: '科技', label: '科技' },
          { value: '游戏', label: '游戏' },
          { value: '教育', label: '教育' },
          { value: '影视', label: '影视' },
          { value: '美食', label: '美食' },
          { value: '财经', label: '财经' },
          { value: '职场', label: '职场' }
        ]
      },
      { key: 'original', type: 'checkbox', label: '声明原创', defaultValue: true }
    ]
  },

  weibo: {
    hasTitle: true,
    supportsImageText: true,
    preferredAspect: 'both',
    aspectLabel: '横竖均可',
    titleLabel: '微博视频标题（≤ 40 字）',
    titleMin: 0,
    titleMax: 40,
    descMax: 2000,
    maxTags: 5,
    tagFormat: 'double', // #话题#
    coverHint: '支持自定义 16:9 封面',
    rules: [
      '微博正文话题采用「#话题#」双井号格式，系统发布时会自动为你将标签包裹成 #话题#！',
      '可设置公开、粉丝可见、好友圈或仅自己可见。'
    ],
    fields: [
      {
        key: 'visibility',
        type: 'radio',
        label: '可见范围',
        defaultValue: 'public',
        options: [
          { value: 'public', label: '公开' },
          { value: 'friends', label: '好友圈' },
          { value: 'private', label: '仅自己可见' }
        ]
      },
      { key: 'original', type: 'checkbox', label: '声明原创视频', defaultValue: true }
    ]
  },

  zhihu: {
    hasTitle: true,
    supportsImageText: true,
    preferredAspect: 'landscape',
    aspectLabel: '推荐横屏',
    titleLabel: '知乎标题（≤ 50 字）',
    titleMin: 2,
    titleMax: 50,
    descMax: 1000,
    maxTags: 5,
    tagFormat: 'enter',
    coverHint: '推荐 16:9 封面',
    rules: ['知乎视频建议绑定 3~5 个知乎领域话题，内容偏干货/科普/评测表现更佳。'],
    fields: [
      {
        key: 'declaration',
        type: 'select',
        label: '创作声明',
        defaultValue: '',
        options: [
          { value: '', label: '无声明' },
          { value: '包含AI辅助创作', label: '包含 AI 辅助创作' },
          { value: '虚构创作', label: '虚构创作' },
          { value: '包含剧透', label: '包含剧透' }
        ]
      },
      { key: 'original', type: 'checkbox', label: '开启原创保护', defaultValue: true }
    ]
  },

  wechat_mp: {
    hasTitle: true,
    supportsImageText: true,
    preferredAspect: 'landscape',
    aspectLabel: '推荐横屏',
    titleLabel: '公众号标题（≤ 64 字）',
    titleMin: 1,
    titleMax: 64,
    descMax: 1200,
    maxTags: 5,
    tagFormat: 'single',
    coverHint: '主图推荐 2.35:1 宽屏封面',
    rules: ['微信公众号发表需要管理员微信扫码确认，系统会自动填好素材后保留窗口供扫码发表。'],
    fields: [
      { key: 'author', type: 'text', label: '作者名称（选填）', placeholder: '输入文章/视频作者署名' },
      { key: 'original', type: 'checkbox', label: '声明原创', defaultValue: false },
      { key: 'collection', type: 'text', label: '合集标签（选填）', placeholder: '输入公众号合集名' }
    ]
  },

  youtube: {
    hasTitle: true,
    supportsImageText: false,
    preferredAspect: 'both',
    aspectLabel: '16:9 / Shorts',
    titleLabel: 'YouTube Title (≤ 100 chars)',
    titleMin: 1,
    titleMax: 100,
    descMax: 5000,
    maxTags: 15,
    tagFormat: 'single',
    coverHint: '横屏 16:9 (1280×720)；60秒内竖屏自动识别为 Shorts',
    rules: [
      'YouTube 必须指定“是否面向儿童”，否则无法进入下一步发布；60 秒以内竖屏视频自动成为 YouTube Shorts。'
    ],
    fields: [
      {
        key: 'madeForKids',
        type: 'radio',
        label: '观众设置（必填）',
        defaultValue: 'no',
        options: [
          { value: 'no', label: '不，内容不是面向儿童' },
          { value: 'yes', label: '是，内容面向儿童' }
        ]
      },
      {
        key: 'visibility',
        type: 'radio',
        label: '公开范围',
        defaultValue: 'public',
        options: [
          { value: 'public', label: '公开 (Public)' },
          { value: 'unlisted', label: '不公开列出 (Unlisted)' },
          { value: 'private', label: '私享 (Private)' }
        ]
      }
    ]
  },

  tiktok: {
    hasTitle: false,
    supportsImageText: false,
    preferredAspect: 'portrait',
    aspectLabel: '竖屏 9:16',
    supportsMusic: true,
    titleLabel: '',
    titleMin: 0,
    titleMax: 0,
    descMax: 2200,
    maxTags: 8,
    tagFormat: 'single',
    coverHint: '竖屏 9:16 最佳',
    rules: ['TikTok 无独立标题框，系统会自动将标题、描述与 #Hashtag 合并填入 Caption（≤ 2200 字符）。'],
    fields: [
      {
        key: 'visibility',
        type: 'radio',
        label: 'Who can watch',
        defaultValue: 'public',
        options: [
          { value: 'public', label: 'Public (所有人)' },
          { value: 'friends', label: 'Friends (好友)' },
          { value: 'private', label: 'Only me (仅自己)' }
        ]
      },
      { key: 'aiLabel', type: 'checkbox', label: '标记为 AI 生成内容 (AI-generated content)', defaultValue: false }
    ]
  },

  x: {
    hasTitle: false,
    supportsImageText: true,
    preferredAspect: 'both',
    aspectLabel: '横竖均可',
    titleLabel: '',
    titleMin: 0,
    titleMax: 0,
    descMax: 280,
    maxTags: 4,
    tagFormat: 'single',
    coverHint: '普通账号视频建议 ≤ 2分20秒',
    rules: ['X (Twitter) 普通账号单条推文建议 ≤ 280 字符，Premium 账号支持长文与长视频。'],
    fields: [
      {
        key: 'replyScope',
        type: 'select',
        label: '谁可以回复',
        defaultValue: 'everyone',
        options: [
          { value: 'everyone', label: '所有人均可回复' },
          { value: 'following', label: '你关注的账号' },
          { value: 'mentioned', label: '仅你提及的账号' }
        ]
      }
    ]
  }
};

// 其余综合资讯自媒体（企鹅号/搜狐号/网易号/大鱼号/爱奇艺号/一点号）共享标准资讯平台规则模板
const STANDARD_MEDIA_RULE = {
  hasTitle: true,
  supportsImageText: true,
  preferredAspect: 'landscape',
  aspectLabel: '推荐横屏',
  titleLabel: '平台独立标题（5~40字）',
  titleMin: 5,
  titleMax: 40,
  descMax: 1000,
  maxTags: 5,
  tagFormat: 'enter',
  coverHint: '推荐 16:9 横屏清晰封面',
  rules: ['标题建议 5~40 字，信息明确无标题党；建议选择对应垂直分类并勾选原创声明。'],
  fields: [
    {
      key: 'category',
      type: 'select',
      label: '内容分类',
      defaultValue: '生活',
      options: [
        { value: '生活', label: '生活' },
        { value: '科技', label: '科技' },
        { value: '游戏', label: '游戏' },
        { value: '影视', label: '影视' },
        { value: '美食', label: '美食' },
        { value: '娱乐', label: '娱乐' },
        { value: '社会', label: '社会' },
        { value: '财经', label: '财经' }
      ]
    },
    { key: 'original', type: 'checkbox', label: '声明原创', defaultValue: true }
  ]
};

for (const pid of ['qie', 'sohu', 'netease', 'dayu', 'iqiyi', 'yidian']) {
  PLATFORM_RULES[pid] = {
    ...STANDARD_MEDIA_RULE,
    supportsImageText: pid !== 'iqiyi',
    aspectLabel: pid === 'iqiyi' ? '横屏 16:9' : '推荐横屏'
  };
}

export function getPlatformRule(platformId) {
  return PLATFORM_RULES[platformId] || STANDARD_MEDIA_RULE;
}

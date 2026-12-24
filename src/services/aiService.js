import { store } from './store.js';

const PLATFORM_STYLE_GUIDES = {
  douyin: '抖音风格：标题≤28字，短平快有悬念或强痛点钩子；简介精炼带互动提问；3~5个热门话题词。',
  kuaishou: '快手风格：接地气、真诚直接、有情绪共鸣，标题≤30字；简介通俗易懂；3~5个话题词。',
  channels: '微信视频号风格：标题必须精简为6~16个中文字（用于短标题），温情、干货或实用价值导向，适合转发分享；3~4个话题词。',
  xiaohongshu: '小红书风格：标题≤20字且巧用1~2个Emoji，种草/清单/避坑感强；正文分段清晰带Emoji；5~6个高搜索话题词。',
  bilibili: 'B站风格：标题有信息量、有趣味或干货感（≤50字）；简介自然真诚可引导一键三连；4~6个分区/内容标签。',
  toutiao: '头条号风格：信息量足、观点明确、吸引点击（≤30字）；简介概括核心看点；3~5个关键词标签。',
  baijiahao: '百家号风格：贴合百度搜索关键词、清晰解答问题（≤35字）；简介结构清晰；3~5个标签。',
  weibo: '微博风格：话题感强、易引发评论转发讨论；简介简洁带话题；3~4个话题词。',
  zhihu: '知乎风格：专业、理性、干货感强，直击问题本质；简介提炼核心方法论；3~5个话题标签。',
  youtube: 'YouTube风格：标题吸引点击且富含核心关键词（≤70字）；简介包含内容亮点与行动号召；4~6个标签。',
  tiktok: 'TikTok风格：简短吸睛、节奏感强、适合国际化或潮流受众；4~6个热门Hashtag。'
};

export async function rewriteForPlatforms({ title = '', description = '', tags = [], platforms = [] }) {
  const settings = store.getSettings();
  const ai = settings.aiConfig || {};
  const apiKey = String(ai.apiKey || '').trim();
  const baseUrl = String(ai.baseUrl || 'https://api.deepseek.com/v1').trim().replace(/\/+$/, '');
  const model = String(ai.model || 'deepseek-chat').trim();

  if (!apiKey) {
    throw new Error('请先在「系统设置 -> AI 文案改写配置」中填写你的 API Key（支持 DeepSeek、通义千问、Kimi、智谱、OpenAI 等兼容接口）');
  }

  const targetPlatforms = [...new Set(platforms)].filter(Boolean);
  if (targetPlatforms.length === 0) {
    throw new Error('请先勾选至少一个发布目标平台');
  }

  const guideLines = targetPlatforms
    .map((pid) => `- ${pid}: ${PLATFORM_STYLE_GUIDES[pid] || '符合该平台特点的优质标题、简介与3~5个话题词。'}`)
    .join('\n');

  const prompt = `你是一名资深多平台新媒体运营专家。请将以下原始素材文案，分别改写成适配各个目标平台的专属版本。

【原始素材】
标题：${title || '（无）'}
简介/正文：${description || '（无）'}
原始标签：${(tags || []).join('、') || '（无）'}

【目标平台与风格要求】
${guideLines}

【严格输出格式】
请仅返回一个合法的 JSON 对象，不要包含 Markdown 代码块或任何解释文字。JSON 的键为平台 ID（${targetPlatforms.join(', ')}），每个值包含：
{
  "title": "改写后的标题",
  "description": "改写后的简介/正文（不含#标签）",
  "tags": ["话题1", "话题2", "话题3"]
}`;

  const endpoint = `${baseUrl}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      messages: [
        { role: 'system', content: '你是专业的新媒体文案运营专家，严格输出纯 JSON 格式。' },
        { role: 'user', content: prompt }
      ]
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`AI 接口返回错误 (${resp.status})：${errText.slice(0, 200)}`);
  }

  const json = await resp.json();
  const content = json?.choices?.[0]?.message?.content || '';
  const cleaned = content.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('AI 返回内容未能解析为 JSON，请检查模型配置或重试');
    parsed = JSON.parse(match[0]);
  }

  const result = {};
  for (const pid of targetPlatforms) {
    const item = parsed[pid];
    if (item && typeof item === 'object') {
      result[pid] = {
        title: String(item.title || title || '').trim(),
        description: String(item.description || description || '').trim(),
        tags: Array.isArray(item.tags)
          ? item.tags.map((t) => String(t).trim().replace(/^#+/, '')).filter(Boolean)
          : tags
      };
    }
  }
  return result;
}

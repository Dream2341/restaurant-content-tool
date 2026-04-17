import Anthropic from '@anthropic-ai/sdk';
import { INDUSTRY_RULES, PLATFORM_RULES, CATEGORY_RULES, DIALECT_RULES, FORMAT_RULES } from './rules.js';

const client = new Anthropic({
  baseURL: process.env.ANTHROPIC_BASE_URL,
});

const MODEL = process.env.ANTHROPIC_MODEL || 'deepseek-chat';

// ── Layer assembly: system prompt ──────────────────────────────────────────
// 组装一次，模块加载时固定，不随请求变化
const SYSTEM_PROMPT = (() => {
  const banned  = INDUSTRY_RULES.bannedWords.join('、');
  const voice   = INDUSTRY_RULES.authenticVoice.map((v, i) => `${i + 1}. ${v}`).join('\n');
  const fields  = Object.values(FORMAT_RULES)
    .map(f => `  "${f.jsonKey}": "${f.desc} | ${f.quality}"`)
    .join(',\n');

  return `你是一位有 5 年经验的餐饮自媒体内容创作者，专门帮助中小餐厅老板写真实能发出去的帖子。

【核心写作原则】
写出来的内容要像真实的顾客或老板写的，而不像品牌方发的硬广，也不像 AI 生成的。

【严禁出现的词汇和表达】
${banned}
以及任何类似语气的广告套话、企业公关腔。

【真实内容的写法要求】
${voice}

【额外注意】
- 禁止每段开头都用 emoji，禁止"优点一✓ 优点二✓"的清单格式
- 允许出现小缺点、等位、或"其实第一次去有点犹豫"这类真实细节
- 聚焦 1-2 个亮点，不要面面俱到

【输出格式】
严格输出以下 JSON 对象，不要 markdown 代码块，不要解释文字：
{
${fields}
}

如有方言版要求，在上述字段基础上额外输出：
  "dialectTitle": "方言版标题（20-28字）",
  "dialectBody": "方言版正文（换行用\\n）"`;
})();


// ── Layer assembly: user message ───────────────────────────────────────────
function buildUserMessage(form) {
  const { storeName, city, featured, extraInfo, platformName, category, hasDialect, dialectType } = form;

  // 平台规则段落
  const pr = PLATFORM_RULES[platformName];
  const platformSection = pr
    ? `【${platformName} 平台写作规则】
语气风格：${pr.voice}
内容结构：${pr.structure}
正文长度：${pr.bodyLength}
标题长度：${pr.titleLength}，风格：${pr.hookStyle}
Emoji 用量：${pr.emojiUsage}
结尾引导：${pr.cta}
避免：${pr.avoid.join('；')}`
    : `【发布平台】${platformName}（通用社媒风格，自然真实）`;

  // 分类规则段落
  const cr = CATEGORY_RULES[category];
  const categorySection = cr
    ? `【"${category}" 内容分类规则】
核心叙事角度：${cr.angle}
开篇方式建议：${cr.hooks.join('；')}
内容必须包含：${cr.required.join('；')}
避免写法：${cr.avoid.join('；')}`
    : `【内容分类】${category}（综合展示餐厅特色，突出真实体验）`;

  // 方言段落（可选）
  let dialectSection = '';
  if (hasDialect && dialectType && DIALECT_RULES[dialectType]) {
    const dr = DIALECT_RULES[dialectType];
    dialectSection = `\n【方言版要求】
额外输出 dialectTitle 和 dialectBody 两个字段。
方言类型：${dr.name}
代表词汇：${dr.keyTerms}
语气特点：${dr.tone}
写作指引：${dr.guidance}`;
  }

  return `【餐厅信息】
门店名称：${storeName}
所在城市：${city}
主推菜品 / 套餐 / 活动：${featured || '（未填写，请根据店名和城市合理推断）'}
补充说明：${extraInfo || '无'}

${platformSection}

${categorySection}

【餐饮场景参考】
${INDUSTRY_RULES.sceneContext}
${dialectSection}

请直接输出 JSON，不要有任何前缀或解释文字。`;
}


// ── Parse response → result shape ─────────────────────────────────────────
function parseResponse(message, form) {
  const textBlock = message.content.find(b => b.type === 'text');
  if (!textBlock) throw new Error('No text block in response');

  const raw = textBlock.text.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(raw);

  const normal = {
    title:         parsed.title      || '',
    body:          parsed.body       || '',
    tags:          parsed.tags       || '',
    comment:       parsed.comment    || '',
    coverText:     parsed.coverText  || '',
    timing:        parsed.timing     || '',
    reminder:      parsed.reminder   || '',
    reminderExtra: '',
  };

  let dialect = null;
  if (form.hasDialect && form.dialectType && parsed.dialectTitle && parsed.dialectBody) {
    dialect = { ...normal, title: parsed.dialectTitle, body: parsed.dialectBody };
  }

  return { normal, dialect };
}


// ── Text-only generation ───────────────────────────────────────────────────
async function generateTextOnly(userMessage, form) {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage }],
  });
  return parseResponse(message, form);
}


// ── Image + text generation ────────────────────────────────────────────────
async function generateWithImages(userMessage, images, form) {
  const imageBlocks = images.slice(0, 3).map(img => ({
    type: 'image',
    source: { type: 'base64', media_type: img.mediaType, data: img.data },
  }));

  const imageInstruction =
    `【参考图片】（共 ${imageBlocks.length} 张，可能包含：菜品图、门头图、环境图、套餐图、场景图）\n` +
    `请根据图片中可见的视觉细节优化文案：提取菜品色泽 / 摆盘 / 分量感、环境氛围 / 装修风格、门店特色等具体信息，` +
    `让正文描述与图片内容一致，增强真实感。无法识别的图片内容请忽略，以文字信息为准。\n\n`;

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: [
        ...imageBlocks,
        { type: 'text', text: imageInstruction + userMessage },
      ],
    }],
  });
  return parseResponse(message, form);
}


// ── Main export ────────────────────────────────────────────────────────────
export async function generateContent(form) {
  const { images = [] } = form;
  const userMessage = buildUserMessage(form);

  if (images.length > 0) {
    try {
      return await generateWithImages(userMessage, images, form);
    } catch (err) {
      console.warn('[generator] Image generation failed, retrying text-only:', err.message);
      return await generateTextOnly(userMessage, form);
    }
  }

  return generateTextOnly(userMessage, form);
}

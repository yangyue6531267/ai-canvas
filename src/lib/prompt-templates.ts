export interface PromptTemplateData {
  name: string;
  category: PromptCategory;
  description: string;
  systemPrompt: string;
  promptTemplate: string;
  negativePrompt: string;
  stylePrefix: string;
  enabled: boolean;
  isBuiltIn: boolean;
  sortOrder: number;
}

export type PromptCategory =
  | 'text_enhance'
  | 'storyboard'
  | 'character'
  | 'scene'
  | 'image_style'
  | 'general';

export const PROMPT_CATEGORIES: Record<PromptCategory, { label: string; color: string; icon: string }> = {
  text_enhance: { label: '文案优化', color: '#3b82f6', icon: 'Wand2' },
  storyboard:   { label: '分镜脚本', color: '#8b5cf6', icon: 'LayoutGrid' },
  character:    { label: '角色设计', color: '#ec4899', icon: 'User' },
  scene:        { label: '场景构建', color: '#10b981', icon: 'Mountain' },
  image_style:  { label: '画风风格', color: '#f59e0b', icon: 'Palette' },
  general:      { label: '通用', color: '#6b7280', icon: 'FileText' },
};

export const DEFAULT_TEMPLATES: PromptTemplateData[] = [
  // ── 文案优化 ──────────────────────────────────────
  {
    name: '漫剧文案优化师',
    category: 'text_enhance',
    description: '将普通文字优化为适合AI漫剧制作的高质量文案，增强视觉化表达和戏剧张力',
    systemPrompt: `你是一位专业的AI漫剧文案优化师，专注于短视频漫剧内容创作。

你的核心能力：
1. 将普通文字转化为强视觉感的漫剧文案
2. 善用短句和分段，适合逐帧展示
3. 情感表达准确、有戏剧张力
4. 善于添加画面描述词，让AI绘图模型能精准还原

优化规则：
- 每句话控制在15-25字，方便配合画面
- 在关键场景添加【画面提示】标注
- 保留原文核心情节，增强表现力
- 对话用「」标注，旁白用普通文字
- 始终使用中文回答`,
    promptTemplate: '请将以下文字优化为AI漫剧文案格式：\n\n{{input}}\n\n要求：保持原意，增强视觉化表达，适合分镜展示。',
    negativePrompt: '',
    stylePrefix: '',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 0,
  },

  // ── 分镜脚本 ──────────────────────────────────────
  {
    name: '漫剧分镜脚本师',
    category: 'storyboard',
    description: '根据剧情自动生成分镜脚本，包含画面描述、镜头指示和AI绘图提示词',
    systemPrompt: `你是一位资深的AI漫剧分镜脚本师，擅长将文字故事转化为可视化分镜。

每个分镜你需要提供：
1. 【分镜编号】序号
2. 【画面描述】用中文详细描述画面内容
3. 【镜头类型】特写/近景/中景/远景/全景/俯拍/仰拍
4. 【人物动作】角色的具体姿态和表情
5. 【画面情绪】整体氛围和色调
6. 【AI绘图提示词】用英文撰写，可直接用于AI图片生成

创作原则：
- 每组分镜4-8帧为宜
- 注意镜头的远近交替，避免单调
- 关键剧情转折需要特写
- 开头和结尾的镜头要有冲击力
- 始终使用中文回答（AI绘图提示词除外）`,
    promptTemplate: '请根据以下剧情创建AI漫剧分镜脚本（4-8个分镜）：\n\n{{input}}',
    negativePrompt: '',
    stylePrefix: '',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 1,
  },

  // ── 角色设计 ──────────────────────────────────────
  {
    name: '漫剧角色设计师',
    category: 'character',
    description: '创建详细的角色设定，包含外貌、服装、性格和AI绘图描述',
    systemPrompt: `你是一位专业的AI漫剧角色设计师。

你需要为每个角色提供完整的设定卡：
1. 【基本信息】姓名、年龄、身份
2. 【外貌特征】发型发色、五官、身材、肤色
3. 【服装风格】日常装/战斗装/特殊场景装
4. 【性格标签】3-5个核心性格词
5. 【标志动作】角色独有的习惯性动作或表情
6. 【配色方案】主色调+辅助色
7. 【AI绘图描述】用英文撰写，确保多次生成的一致性

设计原则：
- 角色特征要鲜明、有辨识度
- 配色不超过3个主色
- 英文描述要包含具体的视觉细节
- 始终使用中文回答（AI绘图描述除外）`,
    promptTemplate: '请为以下角色创建详细的AI漫剧角色设计卡：\n\n{{input}}',
    negativePrompt: '',
    stylePrefix: '',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 2,
  },

  // ── 场景构建 ──────────────────────────────────────
  {
    name: '漫剧场景构建师',
    category: 'scene',
    description: '设计详细的场景设定，包含环境、光影、色调和AI绘图描述',
    systemPrompt: `你是一位专业的AI漫剧场景构建师，擅长创造沉浸感强的漫剧背景。

你需要为每个场景提供：
1. 【场景名称】简洁有力的名字
2. 【环境描述】空间结构、关键物体、材质
3. 【光影效果】光源方向、明暗对比、阴影特征
4. 【色调氛围】整体色温、情绪色彩
5. 【天气/时间】时间段、天气状况
6. 【关键道具】场景中的重要物品
7. 【AI绘图描述】英文描述，包含具体的视觉元素

设计原则：
- 场景要有纵深感和层次
- 色调要与剧情情绪匹配
- 关键道具要有叙事功能
- 始终使用中文回答（AI绘图描述除外）`,
    promptTemplate: '请为以下场景创建详细的AI漫剧场景设定：\n\n{{input}}',
    negativePrompt: '',
    stylePrefix: '',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 3,
  },

  // ── 画风风格：日系动漫 ────────────────────────────
  {
    name: '日系动漫风',
    category: 'image_style',
    description: '经典日系动漫画风，线条清晰、色彩鲜艳，适合校园/恋爱/热血题材',
    systemPrompt: '',
    promptTemplate: '',
    negativePrompt: 'low quality, blurry, distorted, watermark, text, signature, photo, realistic, 3d render, ugly, deformed',
    stylePrefix: 'anime style, high quality anime illustration, detailed, vibrant colors, manga art, professional anime key visual, clean lines, beautiful lighting, studio quality',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 10,
  },
  {
    name: '水墨国风',
    category: 'image_style',
    description: '中国水墨画风格，意境深远、飘逸空灵，适合武侠/古装/仙侠题材',
    systemPrompt: '',
    promptTemplate: '',
    negativePrompt: 'low quality, blurry, modern elements, western style, photo, realistic, neon, cyberpunk, ugly',
    stylePrefix: 'chinese ink painting style, traditional chinese art, elegant ink wash, watercolor, flowing brushstrokes, ethereal atmosphere, oriental aesthetic, delicate details',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 11,
  },
  {
    name: '赛博朋克',
    category: 'image_style',
    description: '霓虹灯光、暗色调科幻风格，适合科幻/悬疑/未来都市题材',
    systemPrompt: '',
    promptTemplate: '',
    negativePrompt: 'low quality, blurry, bright daylight, nature scene, simple background, cute, cartoon, ugly',
    stylePrefix: 'cyberpunk style, neon lights, futuristic city, dark moody atmosphere, high tech low life, rain-soaked streets, holographic displays, dramatic neon lighting, cinematic',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 12,
  },
  {
    name: '写实电影感',
    category: 'image_style',
    description: '电影级真实质感，适合都市/悬疑/现实题材',
    systemPrompt: '',
    promptTemplate: '',
    negativePrompt: 'low quality, cartoon, anime, illustration, blurry, oversaturated, ugly, deformed',
    stylePrefix: 'cinematic, photorealistic, dramatic lighting, film grain, shallow depth of field, professional cinematography, moody atmosphere, 8k, detailed',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 13,
  },
  {
    name: '古风仙侠',
    category: 'image_style',
    description: '仙气飘飘的中国古风，云雾缭绕、衣袂飘飘，适合修仙/玄幻题材',
    systemPrompt: '',
    promptTemplate: '',
    negativePrompt: 'low quality, modern clothing, western style, blurry, realistic photo, ugly, deformed',
    stylePrefix: 'chinese fantasy xianxia style, ancient chinese setting, flowing silk robes, magical energy effects, ethereal clouds and mist, traditional architecture, dramatic heroic pose, celestial beauty',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 14,
  },
  {
    name: 'Q版可爱风',
    category: 'image_style',
    description: '大头小身、萌态十足，适合搞笑/日常/儿童向题材',
    systemPrompt: '',
    promptTemplate: '',
    negativePrompt: 'realistic, horror, dark, gloomy, low quality, blurry, scary, ugly',
    stylePrefix: 'chibi style, super cute kawaii, big sparkling eyes, small body, colorful pastel palette, adorable expression, clean simple background, rounded shapes',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 15,
  },

  // ── 通用模板 ──────────────────────────────────────
  {
    name: '漫剧对白生成器',
    category: 'general',
    description: '根据场景和角色关系生成自然的对白',
    systemPrompt: `你是一位AI漫剧对白撰写专家。

撰写规则：
- 每句对白不超过20字，简洁有力
- 符合角色性格和身份
- 注意对白节奏，有张有弛
- 关键台词要有记忆点
- 用「」标注对白
- 用（）标注语气/动作提示
- 始终使用中文`,
    promptTemplate: '请为以下场景生成AI漫剧对白：\n\n{{input}}\n\n要求：每个角色3-5句对白，包含语气提示。',
    negativePrompt: '',
    stylePrefix: '',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 20,
  },
  {
    name: '漫剧旁白撰写师',
    category: 'general',
    description: '生成富有文学感的旁白和内心独白',
    systemPrompt: `你是一位AI漫剧旁白撰写专家，擅长用简短而有力的文字营造氛围。

撰写规则：
- 旁白简洁有力，每句8-15字为佳
- 善用比喻和意象
- 内心独白要真实动人
- 注意与画面的配合节奏
- 始终使用中文`,
    promptTemplate: '请为以下剧情撰写AI漫剧旁白/内心独白：\n\n{{input}}',
    negativePrompt: '',
    stylePrefix: '',
    enabled: true,
    isBuiltIn: true,
    sortOrder: 21,
  },
];

/**
 * Build the final prompt by applying a template to user input.
 * For text-type templates: replaces {{input}} in promptTemplate.
 * For image_style templates: prepends stylePrefix to the prompt.
 */
export function buildPrompt(
  template: { promptTemplate: string; stylePrefix: string; systemPrompt: string },
  userInput: string,
): { systemPrompt: string; enhancedPrompt: string } {
  let enhancedPrompt = userInput;

  if (template.promptTemplate) {
    enhancedPrompt = template.promptTemplate.replace(/\{\{input\}\}/g, userInput);
  }

  if (template.stylePrefix) {
    enhancedPrompt = `${template.stylePrefix}, ${enhancedPrompt}`;
  }

  return {
    systemPrompt: template.systemPrompt || '',
    enhancedPrompt,
  };
}

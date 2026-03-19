import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { wrapFetchError } from '@/lib/ai/fetch-error';
import { normalizeProviderBaseUrl, resolveProviderRequestBaseUrl } from '@/lib/ai/provider-base-url';
import {
  buildStoryboardCharacterAnchor,
  buildStoryboardStyleAnchor,
  clampStoryboardSegmentLimit,
  fallbackSplitStoryboardSegments,
  normalizeStoryboardCharacterProfiles,
  normalizeStoryboardStyleSettings,
  parseStoryboardPlanText,
  type StoryboardCharacterProfile,
  type StoryboardStyleSettings,
} from '@/lib/storyboard-plan';

interface TextProviderConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode: string;
  extra: Record<string, any>;
}

async function getTextProviderConfig(): Promise<TextProviderConfig | null> {
  const row = await prisma.aiProvider.findUnique({ where: { id: 'text' } });
  if (!row || !row.enabled) {
    return null;
  }

  let extra: Record<string, any> = {};
  try {
    extra = JSON.parse(row.extraJson);
  } catch {
    extra = {};
  }

  return {
    baseUrl: resolveProviderRequestBaseUrl(normalizeProviderBaseUrl(row.baseUrl, row.apiMode), row.apiMode),
    apiKey: row.apiKey,
    model: row.model,
    apiMode: row.apiMode,
    extra,
  };
}

function extractAssistantText(payload: any): string {
  const content = payload?.choices?.[0]?.message?.content
    ?? payload?.choices?.[0]?.delta?.content
    ?? payload?.content
    ?? payload?.text
    ?? '';

  if (typeof content === 'string') {
    return content.trim();
  }

  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item?.text === 'string') {
          return item.text;
        }
        return typeof item === 'string' ? item : '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }

  return '';
}

function buildPlannerMessages(
  storyText: string,
  segmentLimit: number,
  styleSettings: StoryboardStyleSettings,
  characterProfiles: StoryboardCharacterProfile[],
): Array<{ role: 'system' | 'user'; content: string }> {
  const styleAnchor = buildStoryboardStyleAnchor(styleSettings);
  const characterAnchor = buildStoryboardCharacterAnchor(characterProfiles, [], { fallbackToAll: true });
  const characterNames = characterProfiles
    .map((profile) => profile.name.trim())
    .filter(Boolean);

  return [
    {
      role: 'system',
      content: [
        '你是一名专业的小说分镜规划师。',
        '你必须把用户给出的中文小说拆成适合 AI 图像和视频生成的分镜段落。',
        '你必须只返回 JSON，不要解释，不要 markdown，不要代码块。',
        '返回格式必须是：{"segments":[...]}。',
        '每个 segment 必须包含字段：index、title、sourceText、characters、scene、imagePrompt、videoPrompt。',
        'characters 必须是字符串数组。',
        'imagePrompt 和 videoPrompt 必须使用中文，且适合直接给下游生成模型使用。',
        '如果用户提供了章节统一风格和角色设定，你必须严格沿用，不要擅自改变时代、服装、画风和人物外观。',
        characterNames.length > 0
          ? `characters 字段必须尽量从这些角色名中选择：${characterNames.join('、')}。`
          : 'characters 字段需要尽量提取当前分镜里最关键的出场人物。',
      ].join(' '),
    },
    {
      role: 'user',
      content: [
        `请把下面这段小说拆成不超过 ${segmentLimit} 段的分镜卡片。`,
        '要求：',
        '1. 保持剧情顺序，不要跳段。',
        '2. 每段 sourceText 保留该段核心剧情，尽量贴近原文，但更利于卡片展示。',
        '3. title 要短，适合作为卡片标题。',
        '4. scene 要概括地点、时间、氛围。',
        '5. imagePrompt 重点写人物、服装、构图、场景、灯光、情绪。',
        '6. videoPrompt 重点写镜头运动、人物动作、表情变化、节奏。',
        '7. 如果原文内容很多，请优先提炼关键剧情，不要超过要求段数。',
        styleAnchor ? `8. 本章统一风格必须始终保持一致，不要在不同分镜里擅自换时代、换画风或换服饰。\n${styleAnchor}` : '',
        characterAnchor ? `9. 下列角色设定必须持续保持一致，尤其是脸部、发型、服装和识别物。\n${characterAnchor}` : '',
        '',
        '小说原文：',
        storyText,
      ].join('\n'),
    },
  ];
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const storyText = typeof body.storyText === 'string' ? body.storyText.trim() : '';
    const segmentLimit = clampStoryboardSegmentLimit(body.segmentLimit);
    const styleSettings = normalizeStoryboardStyleSettings(body.styleSettings);
    const characterProfiles = normalizeStoryboardCharacterProfiles(body.characterProfiles);

    if (!storyText) {
      return NextResponse.json({ success: false, error: '请先粘贴小说内容' }, { status: 400 });
    }

    if (storyText.length < 20) {
      return NextResponse.json({ success: false, error: '小说内容太短，至少提供 20 个字' }, { status: 400 });
    }

    const fallbackSegments = fallbackSplitStoryboardSegments(storyText, segmentLimit);
    const providerConfig = await getTextProviderConfig();

    if (!providerConfig || !providerConfig.baseUrl || !providerConfig.model) {
      return NextResponse.json({
        success: true,
        segments: fallbackSegments,
        usedFallback: true,
        warning: '文本 AI 未配置完成，已使用本地兜底拆行。',
        model: 'local-fallback',
      });
    }

    const endpoint = `${providerConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const requestBody: Record<string, any> = {
      model: providerConfig.model,
      messages: buildPlannerMessages(storyText, segmentLimit, styleSettings, characterProfiles),
      stream: false,
      max_tokens: providerConfig.extra.maxTokens || 4096,
      temperature: typeof providerConfig.extra.temperature === 'number' ? providerConfig.extra.temperature : 0.4,
    };

    let responseText = '';
    let warning = '';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${providerConfig.apiKey}`,
          'Accept': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      responseText = await res.text();

      if (!res.ok) {
        let message = responseText;
        try {
          const payload = JSON.parse(responseText);
          message = payload?.error?.message || payload?.message || responseText;
        } catch {
          message = responseText;
        }

        warning = `文本 AI 拆行失败，已改用本地兜底拆行：API ${res.status} ${message.slice(0, 180)}`;
      }
    } catch (error) {
      warning = `${wrapFetchError(error, endpoint, '请求小说拆行失败').message}，已改用本地兜底拆行。`;
    }

    if (warning) {
      return NextResponse.json({
        success: true,
        segments: fallbackSegments,
        usedFallback: true,
        warning,
        model: providerConfig.model,
      });
    }

    let parsedPayload: any = null;
    try {
      parsedPayload = JSON.parse(responseText);
    } catch {
      parsedPayload = null;
    }

    const assistantText = extractAssistantText(parsedPayload) || responseText;
    const segments = parseStoryboardPlanText(assistantText);

    if (segments.length === 0) {
      return NextResponse.json({
        success: true,
        segments: fallbackSegments,
        usedFallback: true,
        warning: '文本 AI 返回内容无法解析为结构化分镜，已改用本地兜底拆行。',
        model: providerConfig.model,
      });
    }

    return NextResponse.json({
      success: true,
      segments,
      usedFallback: false,
      warning: '',
      model: providerConfig.model,
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: `分镜拆行失败: ${error?.message || 'Unknown'}`,
    }, { status: 500 });
  }
}

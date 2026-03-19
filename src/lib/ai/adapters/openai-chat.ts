import type { ProviderAdapter, GenerateInput, GenerateOutput } from '../types';
import { saveBase64, resolveRemoteMedia, localPathToDataUrl } from '../file-utils';
import { wrapFetchError } from '../fetch-error';
import { resolveProviderRequestBaseUrl } from '../provider-base-url';

const IMAGE_URL_PATTERN = /https?:\/\/[^\s\])"'<]+\.(png|jpg|jpeg|gif|webp)[^\s\])"'<]*/i;
const VIDEO_URL_PATTERN = /https?:\/\/[^\s\])"'<]+\.(mp4|webm|mov)[^\s\])"'<]*/i;
const IMAGE_BASE64_PATTERN = /data:image\/([^;]+);base64,([A-Za-z0-9+/=]+)/i;
// 匹配 markdown 图片语法，如 ![image](/v1/files/image/xxx.jpg)
const MARKDOWN_IMAGE_PATTERN = /!\[[^\]]*\]\(([^)]+\.(png|jpg|jpeg|gif|webp)[^)]*)\)/i;
// 匹配以 / 开头的相对路径图片，如 /v1/files/image/xxx.jpg
const RELATIVE_IMAGE_PATTERN = /(\/[^\s\])"'<]+\.(png|jpg|jpeg|gif|webp))/i;
// 匹配 markdown 视频语法，如 ![video](/v1/files/video/xxx.mp4)
const MARKDOWN_VIDEO_PATTERN = /!\[[^\]]*\]\(([^)]+\.(mp4|webm|mov)[^)]*)\)/i;
// 匹配以 / 开头的相对路径视频，如 /v1/files/video/xxx.mp4
const RELATIVE_VIDEO_PATTERN = /(\/[^\s\])"'<]+\.(mp4|webm|mov))/i;

async function resolveImagePayload(url: string): Promise<string> {
  if (url.startsWith('/uploads/')) {
    return localPathToDataUrl(url);
  }
  if (url.startsWith('http') || url.startsWith('data:')) {
    return url;
  }
  return localPathToDataUrl(url);
}

function shouldUseStreamingChat(provider: GenerateInput['provider']): boolean {
  if (provider.extra.stream === true) {
    return true;
  }
  if (provider.extra.stream === false) {
    return false;
  }
  return provider.id === 'video';
}

function createTokenUsage(usage: any) {
  return {
    inputTokens: usage?.prompt_tokens || usage?.input_tokens || 0,
    outputTokens: usage?.completion_tokens || usage?.output_tokens || 0,
  };
}

function normalizeResponseText(text: string): string {
  return text.replace(/<\/?think>\s*/gi, '').trim();
}

function looksLikeHtmlDocument(text: string): boolean {
  const normalizedText = text.trim().toLowerCase();
  return normalizedText.startsWith('<!doctype html') || normalizedText.startsWith('<html');
}

function ensureNotHtmlDocument(text: string): void {
  if (looksLikeHtmlDocument(text)) {
    throw new Error('接口返回了网页页面，不是模型结果，请检查 baseUrl、端点路径或网关配置');
  }
}

function collectJsonObjects(text: string): string[] {
  const objects: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{') {
      if (depth === 0) {
        start = index;
      }
      depth += 1;
      continue;
    }

    if (char === '}') {
      if (depth === 0) {
        continue;
      }
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(text.slice(start, index + 1));
        start = -1;
      }
    }
  }

  return objects;
}

function extractStreamPayloads(rawText: string): string[] {
  const ssePayloads = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter((line) => line && line !== '[DONE]');

  if (ssePayloads.length > 0) {
    return ssePayloads;
  }

  return collectJsonObjects(rawText);
}

// 将相对路径图片 URL 解析为完整的可下载 URL
function resolveRelativeMediaUrl(relativePath: string, baseUrl: string): string {
  if (!baseUrl || relativePath.startsWith('http')) {
    return relativePath;
  }
  // 从 baseUrl 提取协议+主机部分（如 http://127.0.0.1:8000/v1 → http://127.0.0.1:8000）
  try {
    const urlObj = new URL(baseUrl);
    return `${urlObj.protocol}//${urlObj.host}${relativePath}`;
  } catch {
    // baseUrl 解析失败，尝试直接拼接
    const host = baseUrl.replace(/\/v1\/?$/, '').replace(/\/+$/, '');
    return `${host}${relativePath}`;
  }
}

async function assignRemoteMedia(output: GenerateOutput, url: string, mediaKind: 'image' | 'video'): Promise<void> {
  Object.assign(output, await resolveRemoteMedia(url, mediaKind));
}

async function applyMediaFromText(output: GenerateOutput, text: string, baseUrl?: string): Promise<boolean> {
  const normalizedText = normalizeResponseText(text);
  console.log('[Debug] applyMediaFromText input text:', normalizedText.slice(0, 200), baseUrl ? `(baseUrl: ${baseUrl})` : '');

  const videoUrl = normalizedText.match(VIDEO_URL_PATTERN);
  if (videoUrl) {
    console.log('[Debug] Matched videoUrl:', videoUrl[0]);
    await assignRemoteMedia(output, videoUrl[0], 'video');
    output.text = normalizedText;
    return true;
  }

  const imageUrl = normalizedText.match(IMAGE_URL_PATTERN);
  if (imageUrl) {
    console.log('[Debug] Matched imageUrl:', imageUrl[0]);
    await assignRemoteMedia(output, imageUrl[0], 'image');
    output.text = normalizedText;
    return true;
  }

  const base64Image = normalizedText.match(IMAGE_BASE64_PATTERN);
  if (base64Image) {
    output.mediaUrl = await saveBase64(base64Image[2], base64Image[1] || 'png');
    output.text = normalizedText;
    return true;
  }

  // 匹配 markdown 视频语法
  const markdownVideo = normalizedText.match(MARKDOWN_VIDEO_PATTERN);
  if (markdownVideo) {
    const videoPath = markdownVideo[1];
    const fullUrl = videoPath.startsWith('http') ? videoPath : resolveRelativeMediaUrl(videoPath, baseUrl || '');
    console.log('[Debug] Matched markdownVideo:', videoPath, '→', fullUrl);
    await assignRemoteMedia(output, fullUrl, 'video');
    output.text = normalizedText;
    return true;
  }

  // 匹配相对路径视频
  if (baseUrl) {
    const relativeVideo = normalizedText.match(RELATIVE_VIDEO_PATTERN);
    if (relativeVideo) {
      const fullUrl = resolveRelativeMediaUrl(relativeVideo[1], baseUrl);
      console.log('[Debug] Matched relativeVideo:', relativeVideo[1], '→', fullUrl);
      await assignRemoteMedia(output, fullUrl, 'video');
      output.text = normalizedText;
      return true;
    }
  }

  // 匹配 markdown 图片语法：![xxx](/v1/files/image/xxx.jpg)
  const markdownImage = normalizedText.match(MARKDOWN_IMAGE_PATTERN);
  if (markdownImage) {
    const imgPath = markdownImage[1];
    const fullUrl = imgPath.startsWith('http') ? imgPath : resolveRelativeMediaUrl(imgPath, baseUrl || '');
    console.log('[Debug] Matched markdownImage:', imgPath, '→', fullUrl);
    await assignRemoteMedia(output, fullUrl, 'image');
    output.text = normalizedText;
    return true;
  }

  // 匹配相对路径图片：/v1/files/image/xxx.jpg
  if (baseUrl) {
    const relativeImage = normalizedText.match(RELATIVE_IMAGE_PATTERN);
    if (relativeImage) {
      const fullUrl = resolveRelativeMediaUrl(relativeImage[1], baseUrl);
      console.log('[Debug] Matched relativeImage:', relativeImage[1], '→', fullUrl);
      await assignRemoteMedia(output, fullUrl, 'image');
      output.text = normalizedText;
      return true;
    }
  }

  return false;
}

function parseImageDataUrl(payload: string): { ext: string; base64: string } | null {
  const matched = payload.match(/^data:image\/([^;]+);base64,(.+)$/i);
  if (!matched) {
    return null;
  }

  return {
    ext: matched[1] || 'png',
    base64: matched[2],
  };
}

async function applyMediaFromStructuredImages(output: GenerateOutput, images: any[]): Promise<boolean> {
  for (const image of images) {
    const imageUrl = typeof image?.image_url?.url === 'string'
      ? image.image_url.url
      : (typeof image?.url === 'string' ? image.url : '');

    if (imageUrl) {
      const dataUrl = parseImageDataUrl(imageUrl);
      if (dataUrl) {
        output.mediaUrl = await saveBase64(dataUrl.base64, dataUrl.ext);
        return true;
      }

      if (imageUrl.startsWith('/uploads/')) {
        output.mediaUrl = imageUrl;
      } else {
        await assignRemoteMedia(output, imageUrl, 'image');
      }
      return true;
    }

    const base64Payload = typeof image?.b64_json === 'string'
      ? image.b64_json
      : (typeof image?.image_base64 === 'string' ? image.image_base64 : '');
    if (base64Payload) {
      output.mediaUrl = await saveBase64(base64Payload);
      return true;
    }
  }

  return false;
}

async function buildOutputFromContent(content: any, usage: any, rawResponse: unknown, baseUrl?: string): Promise<GenerateOutput> {
  const output: GenerateOutput = {
    ...createTokenUsage(usage),
    rawResponse,
  };

  if (typeof content === 'string') {
    ensureNotHtmlDocument(content);
    if (await applyMediaFromText(output, content, baseUrl)) {
      return output;
    }
    output.text = normalizeResponseText(content);
    return output;
  }

  if (Array.isArray(content)) {
    const textBlocks: string[] = [];

    for (const block of content) {
      if (typeof block?.text === 'string') {
        textBlocks.push(block.text);
      }

      if (block?.type === 'image_url' && block.image_url?.url) {
        const imageUrl = block.image_url.url;
        if (imageUrl.startsWith('data:image')) {
          output.mediaUrl = await saveBase64(imageUrl.split(',')[1]);
        } else {
          await assignRemoteMedia(output, imageUrl, 'image');
        }
        return output;
      }

      if (block?.type === 'image' && block.source?.data) {
        output.mediaUrl = await saveBase64(block.source.data);
        return output;
      }
    }

    const joinedText = textBlocks.join('\n');
    ensureNotHtmlDocument(joinedText);
    if (joinedText && await applyMediaFromText(output, joinedText, baseUrl)) {
      return output;
    }
    output.text = normalizeResponseText(joinedText);
    return output;
  }

  const fallbackText = typeof content === 'string'
    ? content
    : (content == null ? '' : JSON.stringify(content));
  ensureNotHtmlDocument(fallbackText);
  if (fallbackText && await applyMediaFromText(output, fallbackText, baseUrl)) {
    return output;
  }
  output.text = normalizeResponseText(fallbackText);
  return output;
}

async function buildOutputFromChoice(choice: any, usage: any, rawResponse: unknown, baseUrl?: string): Promise<GenerateOutput> {
  const output: GenerateOutput = {
    ...createTokenUsage(usage),
    rawResponse,
  };

  const structuredImages = [
    ...(Array.isArray(choice?.message?.images) ? choice.message.images : []),
    ...(Array.isArray(choice?.delta?.images) ? choice.delta.images : []),
  ];
  if (structuredImages.length > 0 && await applyMediaFromStructuredImages(output, structuredImages)) {
    return output;
  }

  const content = choice?.message?.content ?? choice?.delta?.content;
  return buildOutputFromContent(content, usage, rawResponse, baseUrl);
}

async function buildOutputFromStream(rawText: string, baseUrl?: string): Promise<GenerateOutput> {
  const payloads = extractStreamPayloads(rawText);
  const fragments: string[] = [];
  const streamImages: any[] = [];
  let usage: any;

  for (const payload of payloads) {
    try {
      const data = JSON.parse(payload);
      if (data?.usage) {
        usage = data.usage;
      }

      for (const choice of data?.choices || []) {
        const deltaContent = choice?.delta?.content;
        if (typeof deltaContent === 'string') {
          fragments.push(deltaContent);
        }

        const messageContent = choice?.message?.content;
        if (typeof messageContent === 'string') {
          fragments.push(messageContent);
        }

        if (Array.isArray(messageContent)) {
          for (const block of messageContent) {
            if (typeof block?.text === 'string') {
              fragments.push(block.text);
            }
          }
        }

        if (Array.isArray(choice?.message?.images)) {
          streamImages.push(...choice.message.images);
        }

        if (Array.isArray(choice?.delta?.images)) {
          streamImages.push(...choice.delta.images);
        }
      }
    } catch {
      continue;
    }
  }

  if (streamImages.length > 0) {
    const output: GenerateOutput = {
      ...createTokenUsage(usage),
      rawResponse: rawText,
    };
    if (await applyMediaFromStructuredImages(output, streamImages)) {
      return output;
    }
  }

  const mergedText = fragments.join('');
  return buildOutputFromContent(mergedText || rawText, usage, rawText, baseUrl);
}

export class OpenAIChatAdapter implements ProviderAdapter {
  readonly name = 'openai-chat';

  async generate(input: GenerateInput): Promise<GenerateOutput> {
    const { provider: cfg, prompt, referenceImageUrl, referenceImageUrls } = input;
    const endpointBaseUrl = resolveProviderRequestBaseUrl(cfg.baseUrl, cfg.apiMode);
    const endpoint = `${endpointBaseUrl.replace(/\/+$/, '')}/chat/completions`;
    const useStreaming = shouldUseStreamingChat(cfg);

    const messages: any[] = [];
    const systemPrompt = cfg.extra.systemPrompt;
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }

    const prefix = cfg.extra.promptPrefix || '';
    const promptText = prefix ? `${prefix}${prompt}` : prompt;

    const imageRefs = [
      ...((referenceImageUrls || []).filter(Boolean)),
      ...(referenceImageUrl ? [referenceImageUrl] : []),
    ].filter((item, index, arr) => arr.indexOf(item) === index);

    const userContent: any[] = [];
    for (const imageRef of imageRefs) {
      const imagePayload = await resolveImagePayload(imageRef);
      userContent.push({ type: 'image_url', image_url: { url: imagePayload } });
    }

    if (userContent.length > 0) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: promptText },
          ...userContent,
        ],
      });
    } else {
      messages.push({ role: 'user', content: promptText });
    }

    const requestBody: Record<string, any> = {
      model: cfg.model,
      messages,
    };

    if (useStreaming) {
      requestBody.stream = true;
    }

    if (cfg.id !== 'video') {
      requestBody.max_tokens = cfg.extra.maxTokens || 4096;
    } else if (cfg.extra.maxTokens) {
      requestBody.max_tokens = cfg.extra.maxTokens;
    }

    if (cfg.extra.duration) {
      requestBody.duration = cfg.extra.duration;
    }
    if (cfg.extra.resolution) {
      requestBody.resolution = cfg.extra.resolution;
    }
    if (cfg.extra.group) {
      requestBody.group = cfg.extra.group;
    }
    if (typeof cfg.extra.temperature === 'number') {
      requestBody.temperature = cfg.extra.temperature;
    }
    if (typeof cfg.extra.topP === 'number') {
      requestBody.top_p = cfg.extra.topP;
    }
    if (typeof cfg.extra.frequencyPenalty === 'number') {
      requestBody.frequency_penalty = cfg.extra.frequencyPenalty;
    }
    if (typeof cfg.extra.presencePenalty === 'number') {
      requestBody.presence_penalty = cfg.extra.presencePenalty;
    }

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json, text/event-stream',
          'Authorization': `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify(requestBody),
      });
    } catch (error) {
      throw wrapFetchError(error, endpoint, '请求 Chat Completions 失败');
    }

    if (!res.ok) {
      const t = await res.text().catch(() => '');
      let msg: string;
      try {
        const j = JSON.parse(t);
        msg = j.error?.message || j.message || t;
      } catch { msg = t; }
      throw new Error(`API ${res.status}: ${msg.slice(0, 400)}`);
    }

    const rawText = await res.text();
    ensureNotHtmlDocument(rawText);

    try {
      const data = JSON.parse(rawText);
      const choice = data?.choices?.[0];
      return buildOutputFromChoice(choice, data?.usage, data, endpointBaseUrl);
    } catch {
      return buildOutputFromStream(rawText, endpointBaseUrl);
    }
  }
}

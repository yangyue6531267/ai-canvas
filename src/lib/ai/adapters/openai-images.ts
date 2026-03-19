import type { ProviderAdapter, GenerateInput, GenerateOutput } from '../types';
import { readFile } from 'fs/promises';
import path from 'path';
import { wrapFetchError } from '../fetch-error';
import { saveBase64, resolveRemoteMedia, buildMediaRequestHeaders } from '../file-utils';
import { resolveProviderRequestBaseUrl } from '../provider-base-url';

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

type ImageUploadPayload = {
  blob: Blob;
  filename: string;
};

function inferImageExt(url: string, contentType?: string | null): string {
  const normalizedType = contentType?.split(';')[0].trim().toLowerCase() || '';
  if (MIME_EXT[normalizedType]) {
    return MIME_EXT[normalizedType];
  }

  try {
    const pathname = new URL(url).pathname;
    const matched = pathname.match(/\.([a-z0-9]+)$/i);
    if (matched?.[1]) {
      return matched[1].toLowerCase();
    }
  } catch {
    // ignore
  }

  return 'png';
}

async function createImageFile(imageUrl: string, index: number): Promise<ImageUploadPayload> {
  if (imageUrl.startsWith('/uploads/')) {
    const filePath = path.join(process.cwd(), 'public', imageUrl);
    const buffer = await readFile(filePath);
    const ext = path.extname(filePath).slice(1).toLowerCase() || 'png';
    return {
      blob: new Blob([new Uint8Array(buffer)], { type: IMAGE_MIME[ext] || 'image/png' }),
      filename: `reference-${index}.${ext}`,
    };
  }

  const dataUrl = imageUrl.match(/^data:(image\/[^;]+);base64,(.+)$/i);
  if (dataUrl) {
    const mime = dataUrl[1].toLowerCase();
    const ext = MIME_EXT[mime] || 'png';
    const buffer = Buffer.from(dataUrl[2], 'base64');
    return {
      blob: new Blob([new Uint8Array(buffer)], { type: mime }),
      filename: `reference-${index}.${ext}`,
    };
  }

  let res: Response;
  try {
    res = await fetch(imageUrl, {
      headers: buildMediaRequestHeaders(imageUrl),
      redirect: 'follow',
      cache: 'no-store',
    });
  } catch (error) {
    throw wrapFetchError(error, imageUrl, '下载参考图失败');
  }

  if (!res.ok) {
    throw new Error(`参考图下载失败，状态码 ${res.status}: ${imageUrl}`);
  }

  const contentType = res.headers.get('content-type');
  const normalizedType = contentType?.split(';')[0].trim().toLowerCase() || '';
  if (normalizedType && !normalizedType.startsWith('image/')) {
    throw new Error(`参考图内容类型异常: ${normalizedType} (${imageUrl})`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new Error(`参考图内容为空: ${imageUrl}`);
  }

  const ext = inferImageExt(imageUrl, contentType);
  return {
    blob: new Blob(
      [new Uint8Array(buffer)],
      { type: normalizedType || IMAGE_MIME[ext] || 'image/png' },
    ),
    filename: `reference-${index}.${ext}`,
  };
}

async function parseImageOutput(data: any): Promise<GenerateOutput> {
  const item = data.data?.[0];

  if (item?.b64_json) {
    return { mediaUrl: await saveBase64(item.b64_json) };
  }
  if (item?.url) {
    return resolveRemoteMedia(item.url, 'image');
  }

  throw new Error('Images API 未返回图片数据');
}

export class OpenAIImagesAdapter implements ProviderAdapter {
  readonly name = 'openai-images';

  async generate(input: GenerateInput): Promise<GenerateOutput> {
    const { provider: cfg, prompt, referenceImageUrl, referenceImageUrls } = input;
    const endpointBaseUrl = resolveProviderRequestBaseUrl(cfg.baseUrl, cfg.apiMode);
    const mergedImageUrls = [
      ...((referenceImageUrls || []).filter(Boolean)),
      ...(referenceImageUrl ? [referenceImageUrl] : []),
    ].filter((item, index, arr) => arr.indexOf(item) === index);
    const useImageEdits = mergedImageUrls.length > 0;
    const endpoint = `${endpointBaseUrl.replace(/\/+$/, '')}/images/${useImageEdits ? 'edits' : 'generations'}`;

    const requestBody = useImageEdits
      ? (() => {
          const formData = new FormData();
          formData.append('model', cfg.model);
          formData.append('prompt', prompt);
          formData.append('n', '1');
          formData.append('size', cfg.extra.imageSize || '1024x1024');
          formData.append('quality', cfg.extra.quality || 'standard');
          formData.append('response_format', 'b64_json');
          return formData;
        })()
      : JSON.stringify({
          model: cfg.model,
          prompt,
          n: 1,
          size: cfg.extra.imageSize || '1024x1024',
          quality: cfg.extra.quality || 'standard',
          response_format: 'b64_json',
        });

    if (useImageEdits) {
      const formData = requestBody as FormData;
      const files = await Promise.all(
        mergedImageUrls.map((imageUrl, index) => createImageFile(imageUrl, index + 1))
      );
      for (const file of files) {
        formData.append('image', file.blob, file.filename);
      }
    }

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: useImageEdits
          ? { 'Authorization': `Bearer ${cfg.apiKey}` }
          : {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${cfg.apiKey}`,
            },
        body: requestBody,
      });
    } catch (error) {
      throw wrapFetchError(error, endpoint, '请求 Images API 失败');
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

    const data = await res.json();
    return parseImageOutput(data);
  }
}

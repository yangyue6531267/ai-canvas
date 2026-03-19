import type { ProviderAdapter, GenerateInput, GenerateOutput } from '../types';
import { wrapFetchError } from '../fetch-error';
import { resolveRemoteMedia } from '../file-utils';
import { resolveProviderRequestBaseUrl, resolveProviderRequestUrl } from '../provider-base-url';

export class CustomEndpointAdapter implements ProviderAdapter {
  readonly name = 'custom-endpoint';

  async generate(input: GenerateInput): Promise<GenerateOutput> {
    const { provider: cfg, prompt, negativePrompt, referenceImageUrl, referenceImageUrls } = input;
    const endpoint = cfg.extra.customEndpoint
      ? resolveProviderRequestUrl(cfg.extra.customEndpoint)
      : `${resolveProviderRequestBaseUrl(cfg.baseUrl, cfg.apiMode).replace(/\/+$/, '')}/generate`;
    const mergedImageUrls = [
      ...((referenceImageUrls || []).filter(Boolean)),
      ...(referenceImageUrl ? [referenceImageUrl] : []),
    ].filter((item, index, arr) => arr.indexOf(item) === index);

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          prompt,
          ...(negativePrompt ? { negative_prompt: negativePrompt } : {}),
          ...(mergedImageUrls[0] ? { image_url: mergedImageUrls[0] } : {}),
          ...(mergedImageUrls.length > 0 ? { image_urls: mergedImageUrls } : {}),
          ...(cfg.extra.duration ? { duration: cfg.extra.duration } : {}),
          ...(cfg.extra.resolution ? { resolution: cfg.extra.resolution } : {}),
          ...(cfg.extra.imageSize ? { size: cfg.extra.imageSize } : {}),
        }),
      });
    } catch (error) {
      throw wrapFetchError(error, endpoint, '请求自定义端点失败');
    }

    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`Custom API ${res.status}: ${t.slice(0, 400)}`);
    }

    const data = await res.json();

    const url = data.url || data.video_url || data.image_url
      || data.data?.[0]?.url || data.output?.url;

    if (url) {
      const isVideoUrl = Boolean(data.video_url) || /\.(mp4|webm|mov)(\?|$)/i.test(url);
      const media = url.startsWith('http')
        ? await resolveRemoteMedia(url, isVideoUrl ? 'video' : 'image')
        : { mediaUrl: url, mediaFetchMode: 'local' as const };
      return { ...media, rawResponse: data };
    }

    if (data.text || data.content || data.message) {
      return { text: data.text || data.content || data.message, rawResponse: data };
    }

    throw new Error('自定义端点未返回可识别的结果');
  }
}

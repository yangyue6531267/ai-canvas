import { writeFile, mkdir, readFile } from 'fs/promises';
import path from 'path';
import { nanoid } from 'nanoid';
import type { MediaFetchMode } from './types';
import { canProxyMediaUrl, buildMediaProxyUrl } from '@/lib/media-proxy';

const UPLOAD_DIR = () => path.join(process.cwd(), 'public', 'uploads');
const GROK_REFERER = 'https://grok.com/';
const GROK_ORIGIN = 'https://grok.com';

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
};

const CONTENT_TYPE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

export async function localPathToDataUrl(urlPath: string): Promise<string> {
  const filePath = path.join(process.cwd(), 'public', urlPath);
  const buffer = await readFile(filePath);
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const mime = MIME[ext] || 'image/png';
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

export async function saveBase64(base64: string, ext = 'png'): Promise<string> {
  const buffer = Buffer.from(base64, 'base64');
  const filename = `ai_${nanoid(12)}.${ext}`;
  const dir = UPLOAD_DIR();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), new Uint8Array(buffer));
  return `/uploads/${filename}`;
}

export interface ResolvedMediaResult {
  mediaUrl: string;
  originMediaUrl?: string;
  mediaFetchMode: MediaFetchMode;
}

function buildMediaRequestHeaders(url: string, range?: string | null): HeadersInit {
  const target = new URL(url);
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  };

  if (target.hostname === 'assets.grok.com' || target.hostname.endsWith('.grok.com')) {
    headers.Referer = GROK_REFERER;
    headers.Origin = GROK_ORIGIN;
  }

  if (range) {
    headers.Range = range;
  }

  return headers;
}

function getUrlExtension(url: string): string | null {
  try {
    const pathname = new URL(url).pathname;
    const matched = pathname.match(/\.([a-z0-9]+)$/i);
    return matched?.[1]?.toLowerCase() || null;
  } catch {
    return null;
  }
}

function getFileExtension(url: string, contentType: string | null): string {
  const normalizedType = contentType?.split(';')[0].trim().toLowerCase() || '';
  const mappedExt = CONTENT_TYPE_EXT[normalizedType];
  if (mappedExt) {
    return mappedExt;
  }

  const urlExt = getUrlExtension(url);
  if (urlExt) {
    return urlExt;
  }

  throw new Error(`无法根据响应头或 URL 推断文件扩展名: ${url}`);
}

function assertMediaResponse(url: string, res: Response): string | null {
  if (!res.ok) {
    throw new Error(`下载媒体失败，状态码 ${res.status}: ${url}`);
  }

  const contentType = res.headers.get('content-type');
  const normalizedType = contentType?.split(';')[0].trim().toLowerCase() || '';
  if (normalizedType && normalizedType !== 'application/octet-stream'
    && !normalizedType.startsWith('image/')
    && !normalizedType.startsWith('video/')) {
    throw new Error(`媒体响应内容类型异常: ${normalizedType} (${url})`);
  }

  return contentType;
}

export async function downloadToLocal(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: buildMediaRequestHeaders(url),
    redirect: 'follow',
    cache: 'no-store',
  });

  const contentType = assertMediaResponse(url, res);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new Error(`媒体响应为空: ${url}`);
  }

  const ext = getFileExtension(url, contentType);
  const filename = `ai_${nanoid(12)}.${ext}`;
  const dir = UPLOAD_DIR();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), new Uint8Array(buffer));
  console.log(`[Success] Saved media to local: /uploads/${filename}`);
  return `/uploads/${filename}`;
}

export async function resolveRemoteMedia(url: string, mediaKind: 'image' | 'video'): Promise<ResolvedMediaResult> {
  try {
    const localUrl = await downloadToLocal(url);
    return {
      mediaUrl: localUrl,
      originMediaUrl: url,
      mediaFetchMode: 'local',
    };
  } catch (err: any) {
    console.error(`[Error] resolveRemoteMedia failed for URL ${url}:`, err?.message || err);

    if (mediaKind === 'video' && canProxyMediaUrl(url)) {
      return {
        mediaUrl: buildMediaProxyUrl(url),
        originMediaUrl: url,
        mediaFetchMode: 'proxy',
      };
    }

    throw err;
  }
}

export { buildMediaRequestHeaders };

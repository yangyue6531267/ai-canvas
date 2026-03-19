import { buildMediaRequestHeaders } from '@/lib/ai/file-utils';
import { canProxyMediaUrl } from '@/lib/media-proxy';

const PASSTHROUGH_HEADERS = [
  'content-type',
  'content-length',
  'content-range',
  'accept-ranges',
  'etag',
  'last-modified',
  'cache-control',
] as const;

function buildProxyResponseHeaders(upstream: Response): Headers {
  const headers = new Headers();

  for (const headerName of PASSTHROUGH_HEADERS) {
    const value = upstream.headers.get(headerName);
    if (value) {
      headers.set(headerName, value);
    }
  }

  if (!headers.has('cache-control')) {
    headers.set('cache-control', 'private, no-store');
  }

  headers.set('content-disposition', 'inline');
  return headers;
}

function buildErrorResponse(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function proxyMedia(request: Request, method: 'GET' | 'HEAD'): Promise<Response> {
  const currentUrl = new URL(request.url);
  const targetUrl = currentUrl.searchParams.get('url')?.trim();

  if (!targetUrl) {
    return buildErrorResponse('缺少 url 参数', 400);
  }

  if (!canProxyMediaUrl(targetUrl)) {
    return buildErrorResponse('当前媒体地址不允许代理', 403);
  }

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers: buildMediaRequestHeaders(targetUrl, request.headers.get('range')),
      redirect: 'follow',
      cache: 'no-store',
    });

    if (!upstream.ok && upstream.status !== 206) {
      const message = method === 'HEAD'
        ? '上游媒体请求失败'
        : await upstream.text().catch(() => '上游媒体请求失败');
      return buildErrorResponse(message, upstream.status);
    }

    return new Response(method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers: buildProxyResponseHeaders(upstream),
    });
  } catch (err: any) {
    return buildErrorResponse(`媒体代理失败: ${err?.message || 'Unknown error'}`, 502);
  }
}

export async function GET(request: Request): Promise<Response> {
  return proxyMedia(request, 'GET');
}

export async function HEAD(request: Request): Promise<Response> {
  return proxyMedia(request, 'HEAD');
}

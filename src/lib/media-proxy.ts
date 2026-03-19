const PROXY_ALLOWED_HOSTS = new Set(['assets.grok.com']);

export function canProxyMediaUrl(url: string): boolean {
  try {
    const target = new URL(url);
    return PROXY_ALLOWED_HOSTS.has(target.hostname);
  } catch {
    return false;
  }
}

export function buildMediaProxyUrl(url: string): string {
  return `/api/media/proxy?url=${encodeURIComponent(url)}`;
}

export function normalizePlayableMediaUrl(url?: string | null): string | null {
  if (!url) {
    return null;
  }

  if (url.startsWith('/uploads/') || url.startsWith('/api/media/proxy') || url.startsWith('data:')) {
    return url;
  }

  if (canProxyMediaUrl(url)) {
    return buildMediaProxyUrl(url);
  }

  return url;
}

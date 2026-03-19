const DOCKER_LOOPBACK_HOSTS = new Set(['127.0.0.1', '0.0.0.0', 'localhost', '::1']);

export function normalizeProviderBaseUrl(baseUrl: string, apiMode: string): string {
  const normalizedBaseUrl = baseUrl.trim().replace(/\/+$/, '');
  if (!normalizedBaseUrl) {
    return normalizedBaseUrl;
  }

  if (apiMode !== 'chat' && apiMode !== 'images') {
    return normalizedBaseUrl;
  }

  try {
    const url = new URL(normalizedBaseUrl);
    const hostname = url.hostname.toLowerCase();
    const pathname = url.pathname.replace(/\/+$/, '');

    if (hostname === 'api.67.si' && (!pathname || pathname === '/')) {
      url.pathname = '/v1';
      return url.toString().replace(/\/+$/, '');
    }

    return normalizedBaseUrl;
  } catch {
    return normalizedBaseUrl;
  }
}

function shouldRewriteDockerLoopback(): boolean {
  return process.env.AI_CANVAS_RUNNING_IN_DOCKER === 'true';
}

function getDockerHostAlias(): string {
  return (process.env.AI_CANVAS_DOCKER_HOST_ALIAS || 'host.docker.internal').trim() || 'host.docker.internal';
}

function rewriteLoopbackHostname(rawUrl: string): string {
  if (!rawUrl || !shouldRewriteDockerLoopback()) {
    return rawUrl;
  }

  try {
    const url = new URL(rawUrl);
    if (!DOCKER_LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
      return rawUrl;
    }

    url.hostname = getDockerHostAlias();
    return url.toString().replace(/\/+$/, '');
  } catch {
    return rawUrl;
  }
}

export function resolveProviderRequestBaseUrl(baseUrl: string, apiMode: string): string {
  return rewriteLoopbackHostname(normalizeProviderBaseUrl(baseUrl, apiMode));
}

export function resolveProviderRequestUrl(url: string): string {
  return rewriteLoopbackHostname(url.trim());
}

export function shouldWarnMissingV1(baseUrl: string, apiMode: string): boolean {
  if (apiMode !== 'chat' && apiMode !== 'images') {
    return false;
  }

  try {
    const url = new URL(baseUrl.trim());
    return url.hostname.toLowerCase() === 'api.67.si' && (!url.pathname || url.pathname === '/');
  } catch {
    return false;
  }
}

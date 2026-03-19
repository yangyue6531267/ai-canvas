import type { ProviderConfig } from './types';
import { normalizeProviderBaseUrl, resolveProviderRequestBaseUrl } from './provider-base-url';

export interface ProviderCandidate {
  config: ProviderConfig;
  label: '主地址' | '备用地址';
  isBackup: boolean;
}

export function normalizeProviderExtra(extra: Record<string, any>, apiMode: string): Record<string, any> {
  const normalizedExtra = { ...extra };

  if (typeof normalizedExtra.backupBaseUrl === 'string') {
    normalizedExtra.backupBaseUrl = normalizeProviderBaseUrl(normalizedExtra.backupBaseUrl, apiMode);
  }

  if (typeof normalizedExtra.backupApiKey === 'string') {
    normalizedExtra.backupApiKey = normalizedExtra.backupApiKey.trim();
  }

  return normalizedExtra;
}

export function buildProviderCandidates(config: ProviderConfig): ProviderCandidate[] {
  const normalizedExtra = normalizeProviderExtra(config.extra || {}, config.apiMode);
  const primaryBaseUrl = resolveProviderRequestBaseUrl(config.baseUrl, config.apiMode);
  const primaryConfig: ProviderConfig = {
    ...config,
    baseUrl: primaryBaseUrl,
    extra: normalizedExtra,
  };

  const candidates: ProviderCandidate[] = [
    { config: primaryConfig, label: '主地址', isBackup: false },
  ];

  const backupBaseUrl = typeof normalizedExtra.backupBaseUrl === 'string'
    ? resolveProviderRequestBaseUrl(normalizedExtra.backupBaseUrl, config.apiMode)
    : '';
  if (!backupBaseUrl || backupBaseUrl === primaryBaseUrl) {
    return candidates;
  }

  const backupApiKey = typeof normalizedExtra.backupApiKey === 'string' && normalizedExtra.backupApiKey
    ? normalizedExtra.backupApiKey
    : config.apiKey;

  candidates.push({
    config: {
      ...config,
      baseUrl: backupBaseUrl,
      apiKey: backupApiKey,
      extra: normalizedExtra,
    },
    label: '备用地址',
    isBackup: true,
  });

  return candidates;
}

export function shouldFallbackToBackup(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error || '');
  const normalizedMessage = message.toLowerCase();

  if (!normalizedMessage) {
    return false;
  }

  if (/(^|[^0-9])(400|401|403|404|405|409|410|413|415|422)([^0-9]|$)/.test(message)) {
    return false;
  }

  if (/(^|[^0-9])5\d{2}([^0-9]|$)/.test(message)) {
    return true;
  }

  return normalizedMessage.includes('fetch failed')
    || normalizedMessage.includes('network')
    || normalizedMessage.includes('timed out')
    || normalizedMessage.includes('超时')
    || normalizedMessage.includes('网页页面');
}

import { NextResponse } from 'next/server';
import { normalizeProviderBaseUrl, resolveProviderRequestBaseUrl, resolveProviderRequestUrl } from '@/lib/ai/provider-base-url';
import { buildProviderCandidates, normalizeProviderExtra } from '@/lib/ai/provider-fallback';
import type { ProviderConfig } from '@/lib/ai';

interface TestRequestBody {
  baseUrl?: string;
  apiKey?: string;
  apiMode?: string;
  model?: string;
  extra?: Record<string, any>;
}

interface ProbePlan {
  endpoint: string;
  label: string;
  body: Record<string, any>;
}

interface ProbeOutcome {
  success: boolean;
  message: string;
  models?: string[];
  details?: string[];
}

interface ModelsOutcome {
  models: string[];
  detail?: string;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

function resolveCustomEndpoint(baseUrl: string, extra: Record<string, any>): string {
  const customEndpoint = typeof extra.customEndpoint === 'string' ? extra.customEndpoint.trim() : '';
  if (customEndpoint) {
    return resolveProviderRequestUrl(customEndpoint);
  }
  return `${resolveProviderRequestBaseUrl(normalizeBaseUrl(baseUrl), 'custom')}/generate`;
}

function buildProbePlan(body: TestRequestBody): ProbePlan {
  const apiMode = body.apiMode || 'chat';
  const model = body.model || 'probe-model';
  const extra = body.extra || {};
  const baseUrl = resolveProviderRequestBaseUrl(normalizeBaseUrl(body.baseUrl || ''), apiMode);

  if (apiMode === 'images') {
    return {
      endpoint: `${baseUrl}/images/generations`,
      label: 'Images API',
      body: { model },
    };
  }

  if (apiMode === 'custom') {
    return {
      endpoint: resolveCustomEndpoint(baseUrl, extra),
      label: '自定义端点',
      body: { model },
    };
  }

  return {
    endpoint: `${baseUrl}/chat/completions`,
    label: 'Chat Completions',
    body: { model, messages: [] },
  };
}

function buildProbeMessage(plan: ProbePlan, status: number, text: string): { success: boolean; message: string } {
  const detail = text ? `：${text.slice(0, 180)}` : '';

  if (status === 401 || status === 403) {
    return {
      success: false,
      message: `${plan.label} 已连通，但鉴权失败（${status}）${detail}`,
    };
  }

  if (status === 404) {
    return {
      success: false,
      message: `${plan.label} 已连通，但探测地址不存在（404）：${plan.endpoint}`,
    };
  }

  if (status === 405) {
    return {
      success: false,
      message: `${plan.label} 已连通，但当前端点不接受 POST（405）${detail}`,
    };
  }

  if (status === 429) {
    return {
      success: false,
      message: `${plan.label} 已连通，但当前被限流（429）${detail}`,
    };
  }

  if (status === 400 || status === 422) {
    return {
      success: true,
      message: `${plan.label} 已连通，探测返回 ${status}。这说明地址能通，但当前探测请求与真实请求格式不完全一致${detail}`,
    };
  }

  if (status >= 500) {
    return {
      success: false,
      message: `${plan.label} 已连通，但服务端异常（${status}）${detail}`,
    };
  }

  return {
    success: false,
    message: `${plan.label} 返回 ${status}${detail}`,
  };
}

function normalizeModelList(payload: any): string[] {
  const fromData = Array.isArray(payload?.data) ? payload.data : [];
  const fromModels = Array.isArray(payload?.models) ? payload.models : [];
  const rawList = fromData.length > 0 ? fromData : fromModels;

  const normalized = rawList
    .map((item: any) => {
      if (typeof item === 'string') {
        return item.trim();
      }
      if (typeof item?.id === 'string') {
        return item.id.trim();
      }
      if (typeof item?.name === 'string') {
        return item.name.trim();
      }
      return '';
    })
    .filter(Boolean);

  return Array.from(new Set(normalized));
}

function appendDetail(existing: string[] | undefined, detail?: string): string[] | undefined {
  if (!detail) {
    return existing;
  }

  return [...(existing || []), detail];
}

async function fetchSupportedModels(baseUrl: string, apiKey: string, timeoutMs: number): Promise<ModelsOutcome> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `${resolveProviderRequestBaseUrl(normalizeBaseUrl(baseUrl), 'chat')}/models`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey || ''}`,
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const text = await res.text().catch(() => '');
    if (!res.ok) {
      return {
        models: [],
        detail: `模型列表读取失败（${res.status}）：${endpoint}`,
      };
    }

    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    const models = normalizeModelList(data);
    if (models.length === 0) {
      return {
        models: [],
        detail: `模型列表接口已连通，但没有返回可识别的模型数据：${endpoint}`,
      };
    }

    return {
      models,
      detail: `已读取到 ${models.length} 个模型：${endpoint}`,
    };
  } catch (error: any) {
    clearTimeout(timeout);
    if (error?.name === 'AbortError') {
      return { models: [], detail: '模型列表读取超时（10秒）' };
    }
    return {
      models: [],
      detail: `模型列表读取失败：${error?.message || '未知错误'}`,
    };
  }
}

async function runProbe(plan: ProbePlan, apiKey: string, timeoutMs: number): Promise<ProbeOutcome> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(plan.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey || ''}`,
      },
      body: JSON.stringify(plan.body),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const text = await res.text().catch(() => '');
    if (!res.ok) {
      return buildProbeMessage(plan, res.status, text);
    }

    return {
      success: true,
      message: `${plan.label} 连接成功`,
    };
  } catch (fetchError: any) {
    clearTimeout(timeout);
    if (fetchError.name === 'AbortError') {
      return { success: false, message: '连接超时（10秒）' };
    }
    return { success: false, message: `连接失败: ${fetchError.message}` };
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json() as TestRequestBody;
    const { baseUrl, apiKey } = body;
    if (!baseUrl) {
      return NextResponse.json({ success: false, message: '缺少 API 地址' });
    }

    const config: ProviderConfig = {
      id: 'probe',
      enabled: true,
      baseUrl: normalizeProviderBaseUrl(baseUrl, body.apiMode || 'chat'),
      apiKey: apiKey || '',
      model: body.model || 'probe-model',
      apiMode: body.apiMode || 'chat',
      extra: normalizeProviderExtra(body.extra || {}, body.apiMode || 'chat'),
    };
    const candidates = buildProviderCandidates(config);

    const primaryCandidate = candidates[0];
    const primaryResult = await runProbe(buildProbePlan({
      ...body,
      baseUrl: primaryCandidate.config.baseUrl,
      apiKey: primaryCandidate.config.apiKey,
      apiMode: primaryCandidate.config.apiMode,
      extra: primaryCandidate.config.extra,
    }), primaryCandidate.config.apiKey, 10_000);
    const primaryModels = await fetchSupportedModels(
      primaryCandidate.config.baseUrl,
      primaryCandidate.config.apiKey,
      10_000,
    );
    primaryResult.models = primaryModels.models;
    primaryResult.details = appendDetail(primaryResult.details, primaryModels.detail);

    if (primaryResult.success || candidates.length === 1) {
      return NextResponse.json(primaryResult);
    }

    const backupCandidate = candidates[1];
    const backupResult = await runProbe(buildProbePlan({
      ...body,
      baseUrl: backupCandidate.config.baseUrl,
      apiKey: backupCandidate.config.apiKey,
      apiMode: backupCandidate.config.apiMode,
      extra: backupCandidate.config.extra,
    }), backupCandidate.config.apiKey, 10_000);
    const backupModels = await fetchSupportedModels(
      backupCandidate.config.baseUrl,
      backupCandidate.config.apiKey,
      10_000,
    );
    backupResult.models = backupModels.models;
    backupResult.details = appendDetail(backupResult.details, backupModels.detail);

    if (backupResult.success) {
      return NextResponse.json({
        success: true,
        message: `主地址失败，已自动切到备用地址并连接成功`,
        models: backupResult.models,
        details: [
          `主地址：${primaryCandidate.config.baseUrl} -> ${primaryResult.message}`,
          `备用地址：${backupCandidate.config.baseUrl} -> ${backupResult.message}`,
          ...(primaryResult.details || []),
          ...(backupResult.details || []),
        ],
      });
    }

    return NextResponse.json({
      success: false,
      message: '主地址和备用地址都连接失败',
      models: primaryResult.models?.length ? primaryResult.models : backupResult.models,
      details: [
        `主地址：${primaryCandidate.config.baseUrl} -> ${primaryResult.message}`,
        `备用地址：${backupCandidate.config.baseUrl} -> ${backupResult.message}`,
        ...(primaryResult.details || []),
        ...(backupResult.details || []),
      ],
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'Test failed' });
  }
}

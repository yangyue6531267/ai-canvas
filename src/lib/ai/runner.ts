import { prisma } from '@/lib/prisma';
import { getAdapter } from './registry';
import { buildProviderCandidates, shouldFallbackToBackup } from './provider-fallback';
import type {
  ProviderConfig,
  GenerateInput,
  GenerateOutput,
  RunnerOptions,
} from './types';
import { DEFAULT_TIMEOUT, DEFAULT_MAX_RETRIES, COST_ESTIMATE_CENTS } from './types';

export interface RunResult {
  success: boolean;
  output?: GenerateOutput;
  error?: string;
  taskId: string;
  durationMs: number;
  retryCount: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`超时（${Math.round(ms / 1000)}秒），请检查 API 服务状态`)), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

function estimateCost(providerType: string, apiMode: string): number {
  return COST_ESTIMATE_CENTS[`${providerType}:${apiMode}`] || 1;
}

async function checkQuota(): Promise<{ ok: boolean; reason?: string }> {
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  let quota = await prisma.usageQuota.findUnique({ where: { id: 'default' } });
  if (!quota) {
    quota = await prisma.usageQuota.create({
      data: { id: 'default', lastResetDay: today, lastResetMonth: month },
    });
  }

  if (quota.lastResetDay !== today) {
    await prisma.usageQuota.update({
      where: { id: 'default' },
      data: { dailyUsed: 0, lastResetDay: today },
    });
    quota.dailyUsed = 0;
  }
  if (quota.lastResetMonth !== month) {
    await prisma.usageQuota.update({
      where: { id: 'default' },
      data: { monthlyUsed: 0, lastResetMonth: month },
    });
    quota.monthlyUsed = 0;
  }

  if (quota.dailyLimit > 0 && quota.dailyUsed >= quota.dailyLimit) {
    return { ok: false, reason: `已达每日生成上限（${quota.dailyLimit}次）` };
  }
  if (quota.monthlyLimit > 0 && quota.monthlyUsed >= quota.monthlyLimit) {
    return { ok: false, reason: `已达每月生成上限（${quota.monthlyLimit}次）` };
  }
  return { ok: true };
}

async function incrementQuota(costCents: number) {
  await prisma.usageQuota.update({
    where: { id: 'default' },
    data: {
      dailyUsed: { increment: 1 },
      monthlyUsed: { increment: 1 },
      totalSpent: { increment: costCents },
    },
  }).catch(() => {});
}

export async function runGeneration(
  providerType: string,
  config: ProviderConfig,
  input: Omit<GenerateInput, 'provider'>,
  taskId: string,
  options?: Partial<RunnerOptions>,
): Promise<RunResult> {
  const timeoutMs = options?.timeoutMs || DEFAULT_TIMEOUT[providerType] || 60_000;
  const maxRetries = options?.maxRetries ?? DEFAULT_MAX_RETRIES[providerType] ?? 1;

  // Quota check
  const quotaCheck = await checkQuota();
  if (!quotaCheck.ok) {
    await prisma.generationTask.update({
      where: { id: taskId },
      data: { status: 'failed', error: quotaCheck.reason },
    });
    return { success: false, error: quotaCheck.reason, taskId, durationMs: 0, retryCount: 0 };
  }

  const providerCandidates = buildProviderCandidates(config);

  let lastError = '';
  let retryCount = 0;
  const startTime = Date.now();

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    retryCount = attempt;
    try {
      await prisma.generationTask.update({
        where: { id: taskId },
        data: {
          status: 'processing',
          retryCount: attempt,
          timeoutMs,
          maxRetries,
        },
      });

      let output: GenerateOutput | null = null;
      let usedBaseUrl = config.baseUrl;
      let usedBackup = false;

      for (let candidateIndex = 0; candidateIndex < providerCandidates.length; candidateIndex += 1) {
        const candidate = providerCandidates[candidateIndex];
        const adapter = getAdapter(candidate.config);
        const candidateInput: GenerateInput = { ...input, provider: candidate.config };

        try {
          output = await withTimeout(adapter.generate(candidateInput), timeoutMs);
          usedBaseUrl = candidate.config.baseUrl;
          usedBackup = candidate.isBackup;
          break;
        } catch (err: any) {
          const candidateError = err?.message || 'Unknown error';
          lastError = candidateError;

          const hasBackupCandidate = candidateIndex < providerCandidates.length - 1;
          if (!candidate.isBackup && hasBackupCandidate && shouldFallbackToBackup(err)) {
            console.warn(`[AI Runner] 主地址失败，自动切换备用地址: ${candidateError}`);
            continue;
          }

          throw err;
        }
      }

      if (!output) {
        throw new Error(lastError || '生成失败');
      }

      const durationMs = Date.now() - startTime;
      const costCents = output.costCents || estimateCost(providerType, config.apiMode);

      await prisma.generationTask.update({
        where: { id: taskId },
        data: {
          status: 'completed',
          resultUrl: output.mediaUrl || output.text?.slice(0, 500) || '',
          durationMs,
          costCents,
          retryCount: attempt,
          inputTokens: output.inputTokens || 0,
          outputTokens: output.outputTokens || 0,
          meta: JSON.stringify({
            ...safeJsonObject((await prisma.generationTask.findUnique({ where: { id: taskId }, select: { meta: true } }))?.meta),
            usedBaseUrl,
            usedBackup,
          }),
        },
      });

      await incrementQuota(costCents);

      return { success: true, output, taskId, durationMs, retryCount: attempt };
    } catch (err: any) {
      lastError = err.message || 'Unknown error';
      console.error(`[AI Runner] attempt ${attempt + 1}/${maxRetries + 1} failed:`, lastError);

      if (attempt < maxRetries) {
        const backoffMs = Math.min(1000 * Math.pow(2, attempt), 8000);
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }
  }

  const durationMs = Date.now() - startTime;
  await prisma.generationTask.update({
    where: { id: taskId },
    data: { status: 'failed', error: lastError, durationMs, retryCount },
  });

  return { success: false, error: lastError, taskId, durationMs, retryCount };
}

function safeJsonObject(str: string | null | undefined): Record<string, unknown> {
  if (!str) {
    return {};
  }

  try {
    return JSON.parse(str);
  } catch {
    return {};
  }
}

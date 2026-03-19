// ── 所有模型统一使用的输入输出结构 ──

export interface GenerateInput {
  prompt: string;
  negativePrompt?: string;
  referenceImageUrl?: string;
  referenceImageUrls?: string[];

  // 模型配置由运行器从数据库读取后注入
  provider: ProviderConfig;
}

export type MediaFetchMode = 'local' | 'proxy';

export interface GenerateOutput {
  mediaUrl?: string;
  originMediaUrl?: string;
  mediaFetchMode?: MediaFetchMode;
  text?: string;
  inputTokens?: number;
  outputTokens?: number;
  costCents?: number;
  rawResponse?: unknown;
}

export interface ProviderConfig {
  id: string;
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode: string;
  extra: Record<string, any>;
}

export interface ProviderAdapter {
  readonly name: string;
  generate(input: GenerateInput): Promise<GenerateOutput>;
}

export interface RunnerOptions {
  timeoutMs: number;
  maxRetries: number;
}

export const DEFAULT_TIMEOUT: Record<string, number> = {
  text: 30_000,
  image: 120_000,
  video: 300_000,
};

export const DEFAULT_MAX_RETRIES: Record<string, number> = {
  text: 2,
  image: 1,
  video: 0,
};

export const COST_ESTIMATE_CENTS: Record<string, number> = {
  'text:chat': 1,
  'image:chat': 5,
  'image:images': 4,
  'video:chat': 20,
  'video:custom': 30,
};

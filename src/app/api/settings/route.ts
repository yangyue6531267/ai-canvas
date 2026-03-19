import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { normalizeProviderBaseUrl } from '@/lib/ai/provider-base-url';
import { normalizeProviderExtra } from '@/lib/ai/provider-fallback';

const PROVIDER_IDS = ['text', 'image', 'video'] as const;
type ProviderId = (typeof PROVIDER_IDS)[number];

const DEFAULTS: Record<ProviderId, { baseUrl: string; apiKey: string; model: string; apiMode: string; extra: Record<string, unknown> }> = {
  text: {
    baseUrl: 'http://127.0.0.1:8317/v1',
    apiKey: process.env.AI_CANVAS_TEXT_API_KEY || '',
    model: 'gpt-5.4',
    apiMode: 'chat',
    extra: { maxTokens: 4096 },
  },
  image: {
    baseUrl: 'http://127.0.0.1:8317/v1',
    apiKey: process.env.AI_CANVAS_IMAGE_API_KEY || '',
    model: 'gpt-5.4',
    apiMode: 'chat',
    extra: { imageSize: '1024x1024', quality: 'standard' },
  },
  video: {
    baseUrl: 'http://127.0.0.1:8317/v1',
    apiKey: process.env.AI_CANVAS_VIDEO_API_KEY || '',
    model: 'gpt-5.4',
    apiMode: 'chat',
    extra: {},
  },
};

export async function GET() {
  try {
    const providers = await prisma.aiProvider.findMany({
      where: { id: { in: [...PROVIDER_IDS] } },
    });

    const map: Record<string, any> = {};
    for (const pid of PROVIDER_IDS) {
      const existing = providers.find((p) => p.id === pid);
      if (existing) {
        const normalizedBaseUrl = normalizeProviderBaseUrl(existing.baseUrl, existing.apiMode);
        const extra = normalizeProviderExtra(safeJson(existing.extraJson), existing.apiMode);
        map[pid] = {
          ...existing,
          baseUrl: normalizedBaseUrl,
          extra,
        };
      } else {
        const d = DEFAULTS[pid];
        const created = await prisma.aiProvider.create({
          data: {
            id: pid,
            enabled: true,
            baseUrl: d.baseUrl,
            apiKey: d.apiKey,
            model: d.model,
            apiMode: d.apiMode,
            extraJson: JSON.stringify(d.extra),
          },
        });
        map[pid] = { ...created, extra: d.extra };
      }
    }

    return NextResponse.json(map);
  } catch (error) {
    console.error('GET settings error:', error);
    return NextResponse.json({ error: 'Failed to fetch settings' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const results: Record<string, any> = {};

    for (const pid of PROVIDER_IDS) {
      const data = body[pid];
      if (!data) continue;

      const extra = data.extra || {};
      const apiMode = data.apiMode || DEFAULTS[pid].apiMode;
      const baseUrl = normalizeProviderBaseUrl(data.baseUrl || DEFAULTS[pid].baseUrl, apiMode);
      const normalizedExtra = normalizeProviderExtra(extra, apiMode);
      const updated = await prisma.aiProvider.upsert({
        where: { id: pid },
        update: {
          enabled: data.enabled ?? true,
          baseUrl,
          apiKey: data.apiKey ?? '',
          model: data.model || DEFAULTS[pid].model,
          apiMode,
          extraJson: JSON.stringify(normalizedExtra),
        },
        create: {
          id: pid,
          enabled: data.enabled ?? true,
          baseUrl,
          apiKey: data.apiKey || DEFAULTS[pid].apiKey,
          model: data.model || DEFAULTS[pid].model,
          apiMode,
          extraJson: JSON.stringify(normalizedExtra),
        },
      });
      results[pid] = { ...updated, extra: normalizedExtra };
    }

    return NextResponse.json(results);
  } catch (error) {
    console.error('PUT settings error:', error);
    return NextResponse.json({ error: 'Failed to save settings' }, { status: 500 });
  }
}

function safeJson(str: string): Record<string, unknown> {
  try { return JSON.parse(str); } catch { return {}; }
}

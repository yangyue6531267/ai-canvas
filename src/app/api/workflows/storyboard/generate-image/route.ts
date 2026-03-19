import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { runGeneration, type ProviderConfig } from '@/lib/ai';

async function getImageProviderConfig(): Promise<ProviderConfig> {
  const row = await prisma.aiProvider.findUnique({ where: { id: 'image' } });
  if (!row) {
    return { id: 'image', enabled: false, baseUrl: '', apiKey: '', model: '', apiMode: 'chat', extra: {} };
  }

  let extra: Record<string, any> = {};
  try {
    extra = JSON.parse(row.extraJson);
  } catch {
    extra = {};
  }

  return {
    id: row.id,
    enabled: row.enabled,
    baseUrl: row.baseUrl,
    apiKey: row.apiKey,
    model: row.model,
    apiMode: row.apiMode,
    extra,
  };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const negativePrompt = typeof body.negativePrompt === 'string' ? body.negativePrompt.trim() : '';
    const segmentIndex = typeof body.segmentIndex === 'number' ? body.segmentIndex : 0;
    const segmentTitle = typeof body.segmentTitle === 'string' ? body.segmentTitle.trim() : '';
    const imageUrls = Array.isArray(body.imageUrls)
      ? body.imageUrls
          .filter((item: unknown): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

    if (!prompt) {
      return NextResponse.json({ success: false, error: '图片提示词不能为空' }, { status: 400 });
    }

    const config = await getImageProviderConfig();
    if (!config.enabled) {
      return NextResponse.json({ success: false, error: '图片生成未启用，请先在设置中配置' }, { status: 400 });
    }
    if (!config.baseUrl || !config.model) {
      return NextResponse.json({ success: false, error: '图片模型的 API 地址或模型未配置' }, { status: 400 });
    }

    const task = await prisma.generationTask.create({
      data: {
        boardId: 'storyboard',
        nodeId: `storyboard_image_${segmentIndex || Date.now()}`,
        prompt,
        provider: `${config.apiMode}:${config.model}`,
        providerType: 'image',
        status: 'pending',
        meta: JSON.stringify({
          workflow: 'storyboard',
          segmentIndex,
          segmentTitle,
        }),
      },
    });

    const result = await runGeneration(
      'image',
      config,
      {
        prompt,
        negativePrompt: negativePrompt || undefined,
        referenceImageUrls: imageUrls,
      },
      task.id,
    );

    if (!result.success) {
      return NextResponse.json({
        success: false,
        error: result.error,
        taskId: task.id,
        durationMs: result.durationMs,
        retryCount: result.retryCount,
      }, { status: 500 });
    }

    const output = result.output;
    if (!output?.mediaUrl) {
      const error = '图片生成成功返回了文本，但没有返回图片地址';
      await prisma.generationTask.update({
        where: { id: task.id },
        data: {
          status: 'failed',
          error,
        },
      }).catch(() => {});

      return NextResponse.json({
        success: false,
        error,
        taskId: task.id,
        durationMs: result.durationMs,
        retryCount: result.retryCount,
      }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      taskId: task.id,
      durationMs: result.durationMs,
      retryCount: result.retryCount,
      result: {
        prompt,
        model: config.model,
        mediaUrl: output.mediaUrl,
        originMediaUrl: output.originMediaUrl || '',
        mediaFetchMode: output.mediaFetchMode || 'local',
      },
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: `分镜图片生成失败: ${error?.message || 'Unknown'}`,
    }, { status: 500 });
  }
}

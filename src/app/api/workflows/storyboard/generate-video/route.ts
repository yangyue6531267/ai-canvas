import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { runGeneration, type ProviderConfig } from '@/lib/ai';

async function getVideoProviderConfig(): Promise<ProviderConfig> {
  const row = await prisma.aiProvider.findUnique({ where: { id: 'video' } });
  if (!row) {
    return { id: 'video', enabled: false, baseUrl: '', apiKey: '', model: '', apiMode: 'chat', extra: {} };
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
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const segmentIndex = typeof body.segmentIndex === 'number' ? body.segmentIndex : 0;
    const segmentTitle = typeof body.segmentTitle === 'string' ? body.segmentTitle.trim() : '';

    if (!prompt) {
      return NextResponse.json({ success: false, error: '视频提示词不能为空' }, { status: 400 });
    }
    if (!imageUrl) {
      return NextResponse.json({ success: false, error: '请先生成图片，再生成视频' }, { status: 400 });
    }

    const config = await getVideoProviderConfig();
    if (!config.enabled) {
      return NextResponse.json({ success: false, error: '视频生成未启用，请先在设置中配置' }, { status: 400 });
    }
    if (!config.baseUrl || !config.model) {
      return NextResponse.json({ success: false, error: '视频模型的 API 地址或模型未配置' }, { status: 400 });
    }

    const task = await prisma.generationTask.create({
      data: {
        boardId: 'storyboard',
        nodeId: `storyboard_video_${segmentIndex || Date.now()}`,
        prompt,
        provider: `${config.apiMode}:${config.model}`,
        providerType: 'video',
        status: 'pending',
        meta: JSON.stringify({
          workflow: 'storyboard',
          segmentIndex,
          segmentTitle,
          imageUrl,
        }),
      },
    });

    const result = await runGeneration(
      'video',
      config,
      {
        prompt,
        referenceImageUrl: imageUrl,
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
      const progressText = typeof output?.text === 'string' ? output.text.replace(/\s+/g, ' ').trim() : '';
      const error = progressText
        ? `视频生成未返回最终视频地址，上游仅返回进度文本：${progressText.slice(0, 160)}`
        : '视频生成未返回最终视频地址';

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
      error: `分镜视频生成失败: ${error?.message || 'Unknown'}`,
    }, { status: 500 });
  }
}

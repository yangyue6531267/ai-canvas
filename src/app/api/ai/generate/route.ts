import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { nanoid } from 'nanoid';
import { runGeneration, type ProviderConfig } from '@/lib/ai';
import { buildPrompt } from '@/lib/prompt-templates';

// ── Read provider config from DB ──────────────────
async function getProviderConfig(type: string): Promise<ProviderConfig> {
  const row = await prisma.aiProvider.findUnique({ where: { id: type } });
  if (!row) {
    return { id: type, enabled: false, baseUrl: '', apiKey: '', model: '', apiMode: 'chat', extra: {} };
  }
  let extra: Record<string, any> = {};
  try { extra = JSON.parse(row.extraJson); } catch {}
  return { id: row.id, enabled: row.enabled, baseUrl: row.baseUrl, apiKey: row.apiKey, model: row.model, apiMode: row.apiMode, extra };
}

// ── Map request type → provider type ──────────────
function resolveProviderType(type: string): string {
  if (type === 'text_enhance' || type === 'text_generate') return 'text';
  if (type === 'video_generate' || type === 'image_to_video') return 'video';
  return 'image';
}

function normalizeImageUrls(input: unknown): string[] {
  if (!Array.isArray(input)) {
    return [];
  }

  return input
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}

function shouldUseImageEdits(type: string, config: ProviderConfig, hasReferenceImageInput: boolean): boolean {
  if (type !== 'image_variant' || !hasReferenceImageInput) {
    return false;
  }

  const normalizedModel = config.model.trim().toLowerCase();
  return normalizedModel.startsWith('grok-imagine-1.0');
}

function resolveRuntimeProviderConfig(type: string, config: ProviderConfig, hasReferenceImageInput: boolean): ProviderConfig {
  if (!shouldUseImageEdits(type, config, hasReferenceImageInput)) {
    return config;
  }

  const explicitEditModel = typeof config.extra.editModel === 'string'
    ? config.extra.editModel.trim()
    : '';

  return {
    ...config,
    apiMode: 'images',
    model: explicitEditModel || 'grok-imagine-1.0-edit',
    extra: {
      ...config.extra,
      useImageEdits: true,
    },
  };
}

// ── Main route ────────────────────────────────────
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { sourceNodeId, boardId, prompt, type, imageUrl, templateId } = body;
    const imageUrls = normalizeImageUrls(body.imageUrls);
    const singleReferenceImageUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
    const referenceImageUrls = imageUrls.length > 1 ? imageUrls : [];
    const primaryReferenceImageUrl = singleReferenceImageUrl || imageUrls[0] || '';
    const hasReferenceImageInput = Boolean(primaryReferenceImageUrl) || referenceImageUrls.length > 0;

    if (!boardId || !sourceNodeId) {
      return NextResponse.json({ error: '缺少 boardId 或 sourceNodeId' }, { status: 400 });
    }

    // 1. Resolve provider
    const providerType = resolveProviderType(type || 'text_to_image');
    const config = await getProviderConfig(providerType);
    const runtimeConfig = resolveRuntimeProviderConfig(type || 'text_to_image', config, hasReferenceImageInput);

    if (!runtimeConfig.enabled) {
      return NextResponse.json({
        success: false,
        error: `「${providerType === 'text' ? '文字' : providerType === 'image' ? '图片' : '视频'}」生成未启用，请先在设置中配置`,
      }, { status: 400 });
    }
    if (!runtimeConfig.baseUrl || !runtimeConfig.model) {
      return NextResponse.json({
        success: false,
        error: `「${providerType}」的 API 地址或模型未配置`,
      }, { status: 400 });
    }
    if (providerType === 'image' && runtimeConfig.apiMode === 'images' && hasReferenceImageInput && !runtimeConfig.extra.useImageEdits) {
      return NextResponse.json({
        success: false,
        error: '当前图片模型使用的是 Images API，不支持参考图生图。要使用人物定性、单图参考或多参考图，请把图片模型切到 Chat Completions 或支持图像输入的自定义端点。',
      }, { status: 400 });
    }

    // 2. Ensure source node exists
    const sourceNode = await prisma.node.findUnique({ where: { id: sourceNodeId } });
    if (!sourceNode) {
      await prisma.node.create({
        data: {
          id: sourceNodeId, boardId,
          type: body.sourceType || 'text',
          content: prompt || '',
          posX: body.posX || 100, posY: body.posY || 100,
          source: 'manual', status: 'generating',
        },
      });
    } else {
      await prisma.node.update({ where: { id: sourceNodeId }, data: { status: 'generating' } });
    }

    // 3. Create task record
    const task = await prisma.generationTask.create({
      data: {
        boardId,
        nodeId: sourceNodeId,
        prompt: prompt || '',
        provider: `${runtimeConfig.apiMode}:${runtimeConfig.model}`,
        providerType,
        status: 'pending',
        meta: JSON.stringify({ model: runtimeConfig.model, apiMode: runtimeConfig.apiMode }),
      },
    });

    // 4. Apply prompt template if selected
    let finalPrompt = prompt || 'Generate something creative';
    let negativePrompt: string | undefined;
    const configWithTemplate = { ...runtimeConfig, extra: { ...runtimeConfig.extra } };

    if (templateId) {
      const template = await prisma.promptTemplate.findUnique({ where: { id: templateId } });
      if (template && template.enabled) {
        const built = buildPrompt(
          { promptTemplate: template.promptTemplate, stylePrefix: template.stylePrefix, systemPrompt: template.systemPrompt },
          finalPrompt,
        );
        finalPrompt = built.enhancedPrompt;
        if (built.systemPrompt) {
          configWithTemplate.extra = { ...configWithTemplate.extra, systemPrompt: built.systemPrompt };
        }
        if (template.negativePrompt) {
          negativePrompt = template.negativePrompt;
        }
      }
    }

    // 5. Run generation through adapter + runner (timeout, retry, cost)
    const result = await runGeneration(
      providerType,
      configWithTemplate,
      {
        prompt: finalPrompt,
        negativePrompt,
        referenceImageUrl: primaryReferenceImageUrl || undefined,
        referenceImageUrls,
      },
      task.id,
    );

    if (!result.success) {
      await prisma.node.update({ where: { id: sourceNodeId }, data: { status: 'idle' } }).catch(() => {});
      return NextResponse.json({
        success: false,
        error: result.error,
        taskId: task.id,
        durationMs: result.durationMs,
        retryCount: result.retryCount,
      }, { status: 500 });
    }

    // 5. Create result node
    const srcNode = await prisma.node.findUnique({ where: { id: sourceNodeId } });
    const offsetX = srcNode ? srcNode.posX + 350 : 400;
    const offsetY = srcNode ? srcNode.posY + (Math.random() * 80 - 40) : 200;

    let newNodeType: string;
    const output = result.output!;
    if (providerType === 'text' || (!output.mediaUrl && output.text)) {
      newNodeType = 'text';
    } else if (providerType === 'video' && output.mediaUrl) {
      newNodeType = 'video';
    } else {
      newNodeType = 'image';
    }

    const newNodeId = `node_${nanoid(10)}`;
    await prisma.node.create({
      data: {
        id: newNodeId, boardId,
        type: newNodeType,
        label: `AI - ${(prompt || '生成').slice(0, 18)}`,
        content: output.text || prompt || '',
        mediaUrl: output.mediaUrl || null,
        posX: offsetX, posY: offsetY,
        source: 'ai_generated', status: 'completed',
        meta: JSON.stringify({
          taskId: task.id, prompt, sourceNodeId,
          model: runtimeConfig.model, provider: providerType,
          durationMs: result.durationMs,
          retryCount: result.retryCount,
          ...(output.originMediaUrl ? { originMediaUrl: output.originMediaUrl } : {}),
          ...(output.mediaFetchMode ? { mediaFetchMode: output.mediaFetchMode } : {}),
        }),
      },
    });

    // 6. Create edge
    const edgeType = type === 'image_variant' ? 'variation_of' : 'generate_from';
    await prisma.edge.create({
      data: {
        id: `edge_${nanoid(10)}`, boardId,
        sourceId: sourceNodeId, targetId: newNodeId,
        edgeType,
        label: edgeType === 'variation_of' ? '变体' : '生成自',
      },
    });

    await prisma.node.update({ where: { id: sourceNodeId }, data: { status: 'idle' } }).catch(() => {});

    // 7. Return board state
    const board = await prisma.board.findUnique({
      where: { id: boardId },
      include: { nodes: true, edges: true },
    });

    return NextResponse.json({
      success: true,
      taskId: task.id,
      newNodeId,
      resultUrl: output.mediaUrl || '',
      durationMs: result.durationMs,
      retryCount: result.retryCount,
      board,
    });
  } catch (err: any) {
    console.error('AI generate error:', err);
    return NextResponse.json({ error: `生成失败: ${err.message || 'Unknown'}` }, { status: 500 });
  }
}

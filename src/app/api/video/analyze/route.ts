import { NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { prisma } from '@/lib/prisma';
import { runGeneration, type ProviderConfig } from '@/lib/ai';
import { formatFrameSecondLabel, parseFrameTimesInput } from '@/lib/video/frame-times';

interface VideoFrameInput {
  url: string;
  seconds: number;
}

interface AnalysisTaskResult {
  key: 'video_text' | 'plot_analysis' | 'storyboard';
  label: string;
  taskId: string;
  content: string;
}

async function getTextProviderConfig(): Promise<ProviderConfig> {
  const row = await prisma.aiProvider.findUnique({ where: { id: 'text' } });
  if (!row) {
    return { id: 'text', enabled: false, baseUrl: '', apiKey: '', model: '', apiMode: 'chat', extra: {} };
  }

  let extra: Record<string, any> = {};
  try {
    extra = JSON.parse(row.extraJson);
  } catch {}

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

function normalizeFrames(input: unknown): VideoFrameInput[] {
  if (!Array.isArray(input)) {
    return [];
  }

  const normalized = input
    .map((item) => {
      const frame = item as { url?: unknown; seconds?: unknown };
      return {
        url: typeof frame.url === 'string' ? frame.url : '',
        seconds: Number(frame.seconds),
      };
    })
    .filter((item) => item.url && Number.isFinite(item.seconds) && item.seconds >= 0)
    .sort((a, b) => a.seconds - b.seconds)
    .slice(0, 8);

  const parsed = parseFrameTimesInput(normalized.map((item) => item.seconds).join(','));
  return normalized.map((item, index) => ({
    url: item.url,
    seconds: parsed.times[index] ?? item.seconds,
  }));
}

function buildFrameTimeline(frames: VideoFrameInput[]): string {
  return frames.map((frame, index) => `第${index + 1}帧 ${formatFrameSecondLabel(frame.seconds)}`).join('\n');
}

function buildVideoTextPrompt(frames: VideoFrameInput[], nodeLabel: string): string {
  return [
    '你是一名视频内容整理助手。',
    '我会给你同一个视频按时间顺序抽出的多张关键帧，请你只根据这些画面信息整理出一版易读的中文视频文字稿。',
    '不要假装自己听到了音频，不要编造对白原文。',
    '请按下面结构输出：',
    '1. 【视频概述】用 3-5 句话概括视频在讲什么',
    '2. 【时间线整理】按时间顺序描述每个阶段发生了什么',
    '3. 【人物与动作】提取主要人物、动作、关系和变化',
    '4. 【可见文字/关键信息】如果画面里有可读文字，请单独列出',
    '5. 【重要提醒】如果仅凭画面无法确认的内容，要明确写“无法从画面确认”',
    `视频标题：${nodeLabel || '未命名视频'}`,
    '抽帧时间线：',
    buildFrameTimeline(frames),
  ].join('\n\n');
}

function buildPlotPrompt(frames: VideoFrameInput[], nodeLabel: string): string {
  return [
    '你是一名短视频剧情分析师。',
    '我会给你一个视频按时间顺序抽出的关键帧，请只根据画面分析剧情推进。',
    '请严格使用中文输出，并按下面结构回答：',
    '1. 【剧情主线】一句话概括主线',
    '2. 【剧情阶段】开场 / 铺垫 / 冲突 / 转折 / 结尾',
    '3. 【人物动机】主要人物此时分别想做什么',
    '4. 【情绪曲线】情绪如何变化',
    '5. 【画面亮点】哪些镜头最适合单独拿出来做封面或重点',
    '6. 【不确定项】无法从画面确定的地方单列出来',
    `视频标题：${nodeLabel || '未命名视频'}`,
    '抽帧时间线：',
    buildFrameTimeline(frames),
  ].join('\n\n');
}

function buildStoryboardPrompt(frames: VideoFrameInput[], nodeLabel: string): string {
  return [
    '你是一名分镜脚本师。',
    '我会给你同一个视频按时间顺序抽出的关键帧，请基于这些画面输出一版可直接继续创作的中文分镜脚本。',
    '请输出 4-8 条分镜，并严格使用下面结构：',
    '【分镜编号】',
    '【对应时间】',
    '【画面描述】',
    '【镜头类型】特写/近景/中景/远景/全景/俯拍/仰拍',
    '【人物动作】',
    '【情绪氛围】',
    '【绘图提示】用中文写，方便继续生成图片',
    '如果某些镜头信息不够，就写“依据现有画面推测”。不要假装看到了没给出的画面。',
    `视频标题：${nodeLabel || '未命名视频'}`,
    '抽帧时间线：',
    buildFrameTimeline(frames),
  ].join('\n\n');
}

async function runAnalysisTask(params: {
  boardId: string;
  sourceNodeId: string;
  config: ProviderConfig;
  key: AnalysisTaskResult['key'];
  label: string;
  prompt: string;
  frameUrls: string[];
}): Promise<AnalysisTaskResult> {
  const { boardId, sourceNodeId, config, key, label, prompt, frameUrls } = params;

  const task = await prisma.generationTask.create({
    data: {
      boardId,
      nodeId: sourceNodeId,
      prompt,
      provider: `${config.apiMode}:${config.model}`,
      providerType: 'text',
      status: 'pending',
      meta: JSON.stringify({
        model: config.model,
        apiMode: config.apiMode,
        analysisType: key,
        frameCount: frameUrls.length,
      }),
    },
  });

  const result = await runGeneration(
    'text',
    config,
    {
      prompt,
      referenceImageUrls: frameUrls,
    },
    task.id,
  );

  if (!result.success || !result.output?.text) {
    throw new Error(`${label}生成失败${result.error ? `：${result.error}` : ''}`);
  }

  return {
    key,
    label,
    taskId: task.id,
    content: result.output.text,
  };
}

export async function POST(req: Request) {
  let sourceNodeId = '';

  try {
    const body = await req.json();
    const boardId = typeof body.boardId === 'string' ? body.boardId : '';
    sourceNodeId = typeof body.sourceNodeId === 'string' ? body.sourceNodeId : '';
    const frames = normalizeFrames(body.frames);

    if (!boardId || !sourceNodeId) {
      return NextResponse.json({ error: '缺少 boardId 或 sourceNodeId' }, { status: 400 });
    }

    if (frames.length === 0) {
      return NextResponse.json({ error: '请先提供至少一张抽帧图片' }, { status: 400 });
    }

    const config = await getTextProviderConfig();
    if (!config.enabled) {
      return NextResponse.json({ error: '文字分析未启用，请先在设置中配置文字模型' }, { status: 400 });
    }
    if (!config.baseUrl || !config.model) {
      return NextResponse.json({ error: '文字模型的 API 地址或模型未配置' }, { status: 400 });
    }

    const sourceNode = await prisma.node.findUnique({ where: { id: sourceNodeId } });
    if (!sourceNode) {
      return NextResponse.json({ error: '源视频节点不存在' }, { status: 404 });
    }
    if (!sourceNode.mediaUrl) {
      return NextResponse.json({ error: '当前视频节点还没有视频文件' }, { status: 400 });
    }

    await prisma.node.update({ where: { id: sourceNodeId }, data: { status: 'generating' } });

    const frameUrls = frames.map((frame) => frame.url);
    const analysisResults = await Promise.all([
      runAnalysisTask({
        boardId,
        sourceNodeId,
        config,
        key: 'video_text',
        label: '视频文字版',
        prompt: buildVideoTextPrompt(frames, sourceNode.label),
        frameUrls,
      }),
      runAnalysisTask({
        boardId,
        sourceNodeId,
        config,
        key: 'plot_analysis',
        label: '剧情分析',
        prompt: buildPlotPrompt(frames, sourceNode.label),
        frameUrls,
      }),
      runAnalysisTask({
        boardId,
        sourceNodeId,
        config,
        key: 'storyboard',
        label: '分镜脚本',
        prompt: buildStoryboardPrompt(frames, sourceNode.label),
        frameUrls,
      }),
    ]);

    const createdNodeIds: string[] = [];
    const createdEdgeIds: string[] = [];
    const sourceMeta = parseSourceMeta(sourceNode.meta);

    await prisma.$transaction(async (tx) => {
      const frameNodeBaseY = sourceNode.posY + 260;
      const frameNodeGapX = 220;
      const frameNodeGapY = 220;
      const frameColumns = 3;

      for (let index = 0; index < frames.length; index += 1) {
        const frame = frames[index];
        const nodeId = `node_${nanoid(10)}`;
        createdNodeIds.push(nodeId);

        await tx.node.create({
          data: {
            id: nodeId,
            boardId,
            type: 'image',
            label: `抽帧 ${formatFrameSecondLabel(frame.seconds)}`,
            content: `来自视频 ${sourceNode.label || sourceNode.id} 的抽帧图片`,
            mediaUrl: frame.url,
            posX: sourceNode.posX + (index % frameColumns) * frameNodeGapX,
            posY: frameNodeBaseY + Math.floor(index / frameColumns) * frameNodeGapY,
            source: 'ai_generated',
            status: 'completed',
            meta: JSON.stringify({
              sourceNodeId,
              analysisType: 'video_frame',
              frameSecond: frame.seconds,
            }),
          },
        });

        const edgeId = `edge_${nanoid(10)}`;
        createdEdgeIds.push(edgeId);
        await tx.edge.create({
          data: {
            id: edgeId,
            boardId,
            sourceId: sourceNodeId,
            targetId: nodeId,
            edgeType: 'generate_from',
            label: '抽帧',
          },
        });
      }

      const analysisBaseX = sourceNode.posX + 420;
      const analysisBaseY = sourceNode.posY - 40;

      for (let index = 0; index < analysisResults.length; index += 1) {
        const item = analysisResults[index];
        const nodeId = `node_${nanoid(10)}`;
        createdNodeIds.push(nodeId);

        await tx.node.create({
          data: {
            id: nodeId,
            boardId,
            type: 'text',
            label: item.label,
            content: item.content,
            posX: analysisBaseX,
            posY: analysisBaseY + index * 250,
            source: 'ai_generated',
            status: 'completed',
            meta: JSON.stringify({
              sourceNodeId,
              analysisType: item.key,
              taskId: item.taskId,
              frameCount: frames.length,
            }),
          },
        });

        const edgeId = `edge_${nanoid(10)}`;
        createdEdgeIds.push(edgeId);
        await tx.edge.create({
          data: {
            id: edgeId,
            boardId,
            sourceId: sourceNodeId,
            targetId: nodeId,
            edgeType: 'generate_from',
            label: item.label,
          },
        });
      }

      await tx.node.update({
        where: { id: sourceNodeId },
        data: {
          status: 'idle',
          meta: JSON.stringify({
            ...sourceMeta,
            videoAnalysis: {
              lastRunAt: new Date().toISOString(),
              frameTimes: frames.map((frame) => frame.seconds),
              resultNodeIds: createdNodeIds,
            },
          }),
        },
      });
    });

    const board = await prisma.board.findUnique({
      where: { id: boardId },
      include: { nodes: true, edges: true },
    });

    return NextResponse.json({
      success: true,
      board,
      createdNodeIds,
      createdEdgeIds,
    });
  } catch (error: any) {
    if (sourceNodeId) {
      await prisma.node.update({ where: { id: sourceNodeId }, data: { status: 'idle' } }).catch(() => {});
    }
    console.error('Video analyze error:', error);
    return NextResponse.json({ error: `视频解析失败: ${error.message || 'Unknown'}` }, { status: 500 });
  }
}

function parseSourceMeta(meta: string) {
  try {
    return JSON.parse(meta || '{}');
  } catch {
    return {};
  }
}

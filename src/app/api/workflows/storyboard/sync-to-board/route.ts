import { NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { prisma } from '@/lib/prisma';
import {
  buildStoryboardNegativePrompt,
  buildStoryboardStyleAnchor,
  normalizeStoryboardCharacterProfiles,
  normalizeStoryboardStyleSettings,
  type StoryboardCharacterProfile,
  type StoryboardStyleSettings,
} from '@/lib/storyboard-plan';

interface SyncMediaResult {
  prompt: string;
  model: string;
  mediaUrl: string;
  originMediaUrl: string;
  mediaFetchMode: string;
  taskId: string;
  durationMs: number;
  retryCount: number;
}

interface SyncSegmentPayload {
  index: number;
  title: string;
  sourceText: string;
  characters: string[];
  scene: string;
  imagePrompt: string;
  videoPrompt: string;
  resolvedVideoPrompt?: string;
  characterAnchorPrompt?: string;
  referenceImageUrls?: string[];
  imageResult?: SyncMediaResult;
  videoResult?: SyncMediaResult;
}

const EMPTY_STYLE_SETTINGS: StoryboardStyleSettings = {
  era: '',
  visualStyle: '',
  shotStyle: '',
  costumeStyle: '',
  negativePrompt: '',
};

function safeParseMeta(meta: string): Record<string, unknown> {
  try {
    return JSON.parse(meta);
  } catch {
    return {};
  }
}

function createBoardName(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hour = String(now.getHours()).padStart(2, '0');
  const minute = String(now.getMinutes()).padStart(2, '0');
  return `小说分镜工作台 ${month}-${day} ${hour}:${minute}`;
}

function buildTextNodeMeta(
  storyGroupId: string,
  segment: SyncSegmentPayload,
  styleSettings: StoryboardStyleSettings,
  characterProfiles: StoryboardCharacterProfile[],
): string {
  const styleAnchorPrompt = buildStoryboardStyleAnchor(styleSettings);
  const negativePrompt = buildStoryboardNegativePrompt(styleSettings, characterProfiles, segment.characters);
  return JSON.stringify({
    storyGroupId,
    segmentIndex: segment.index,
    storyboardRole: 'text',
    storyboardTitle: segment.title,
    storyboardSourceText: segment.sourceText,
    storyboardCharacters: segment.characters,
    storyboardScene: segment.scene,
    storyboardImagePrompt: segment.imagePrompt,
    storyboardVideoPrompt: segment.videoPrompt,
    storyboardResolvedVideoPrompt: segment.resolvedVideoPrompt || segment.videoPrompt,
    storyboardReferenceImageUrls: segment.referenceImageUrls || [],
    storyboardStyleSettings: styleSettings,
    storyboardCharacterProfiles: characterProfiles,
    storyboardStyleAnchorPrompt: styleAnchorPrompt,
    storyboardNegativePrompt: negativePrompt,
    characterAnchorPrompt: segment.characterAnchorPrompt || '',
  });
}

function buildImageNodeMeta(
  storyGroupId: string,
  segment: SyncSegmentPayload,
  styleSettings: StoryboardStyleSettings,
  characterProfiles: StoryboardCharacterProfile[],
): string {
  const imageResult = segment.imageResult!;
  return JSON.stringify({
    storyGroupId,
    segmentIndex: segment.index,
    storyboardRole: 'image',
    storyboardTitle: segment.title,
    storyboardSourceText: segment.sourceText,
    storyboardCharacters: segment.characters,
    storyboardScene: segment.scene,
    storyboardImagePrompt: segment.imagePrompt,
    storyboardVideoPrompt: segment.videoPrompt,
    storyboardResolvedVideoPrompt: segment.resolvedVideoPrompt || segment.videoPrompt,
    storyboardReferenceImageUrls: segment.referenceImageUrls || [],
    storyboardStyleSettings: styleSettings,
    storyboardCharacterProfiles: characterProfiles,
    storyboardCharacterAnchorPrompt: segment.characterAnchorPrompt || '',
    imageToVideoPrompt: segment.resolvedVideoPrompt || segment.videoPrompt,
    prompt: imageResult.prompt,
    model: imageResult.model,
    taskId: imageResult.taskId,
    durationMs: imageResult.durationMs,
    retryCount: imageResult.retryCount,
    originMediaUrl: imageResult.originMediaUrl,
    mediaFetchMode: imageResult.mediaFetchMode,
  });
}

function buildVideoNodeMeta(
  storyGroupId: string,
  segment: SyncSegmentPayload,
  styleSettings: StoryboardStyleSettings,
  characterProfiles: StoryboardCharacterProfile[],
): string {
  const videoResult = segment.videoResult!;
  return JSON.stringify({
    storyGroupId,
    segmentIndex: segment.index,
    storyboardRole: 'video',
    storyboardTitle: segment.title,
    storyboardSourceText: segment.sourceText,
    storyboardCharacters: segment.characters,
    storyboardScene: segment.scene,
    storyboardImagePrompt: segment.imagePrompt,
    storyboardVideoPrompt: segment.videoPrompt,
    storyboardResolvedVideoPrompt: segment.resolvedVideoPrompt || segment.videoPrompt,
    storyboardReferenceImageUrls: segment.referenceImageUrls || [],
    storyboardStyleSettings: styleSettings,
    storyboardCharacterProfiles: characterProfiles,
    storyboardCharacterAnchorPrompt: segment.characterAnchorPrompt || '',
    prompt: videoResult.prompt,
    model: videoResult.model,
    taskId: videoResult.taskId,
    durationMs: videoResult.durationMs,
    retryCount: videoResult.retryCount,
    originMediaUrl: videoResult.originMediaUrl,
    mediaFetchMode: videoResult.mediaFetchMode,
  });
}

function resolveGroupPosition(
  boardNodes: Array<{ id: string; type: string; posX: number; posY: number; meta: string }>,
  storyGroupId: string,
  segmentIndex: number,
) {
  const enrichedNodes = boardNodes.map((node) => ({
    ...node,
    metaObject: safeParseMeta(node.meta),
  }));

  const sameSegmentTextNode = enrichedNodes.find((node) =>
    node.type === 'text'
    && node.metaObject.storyGroupId === storyGroupId
    && node.metaObject.segmentIndex === segmentIndex
    && node.metaObject.storyboardRole === 'text'
  );

  if (sameSegmentTextNode) {
    return {
      x: sameSegmentTextNode.posX,
      y: sameSegmentTextNode.posY,
    };
  }

  const sameGroupTextNodes = enrichedNodes.filter((node) =>
    node.type === 'text'
    && node.metaObject.storyGroupId === storyGroupId
    && node.metaObject.storyboardRole === 'text'
  );

  if (sameGroupTextNodes.length > 0) {
    const baseX = Math.min(...sameGroupTextNodes.map((node) => node.posX));
    const maxY = Math.max(...sameGroupTextNodes.map((node) => node.posY));
    return {
      x: baseX,
      y: maxY + 320,
    };
  }

  const maxX = boardNodes.length > 0 ? Math.max(...boardNodes.map((node) => node.posX)) : 0;
  return {
    x: maxX > 0 ? maxX + 420 : 120,
    y: 120,
  };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const targetBoardId = typeof body.targetBoardId === 'string' ? body.targetBoardId.trim() : '';
    const boardName = typeof body.boardName === 'string' ? body.boardName.trim() : '';
    const storyGroupId = typeof body.storyGroupId === 'string' ? body.storyGroupId.trim() : '';
    const segment = body.segment as SyncSegmentPayload | undefined;
    const styleSettings = normalizeStoryboardStyleSettings(body.styleSettings);
    const characterProfiles = normalizeStoryboardCharacterProfiles(body.characterProfiles);

    if (!storyGroupId) {
      return NextResponse.json({ success: false, error: '缺少 storyGroupId' }, { status: 400 });
    }
    if (!segment || typeof segment !== 'object') {
      return NextResponse.json({ success: false, error: '缺少要同步的分镜数据' }, { status: 400 });
    }
    if (!segment.imagePrompt?.trim()) {
      return NextResponse.json({ success: false, error: '分镜图片提示词不能为空' }, { status: 400 });
    }

    const board = targetBoardId
      ? await prisma.board.findUnique({
          where: { id: targetBoardId },
          include: { nodes: true, edges: true },
        })
      : null;

    let workingBoard = board;
    let createdBoard = false;

    if (targetBoardId && !workingBoard) {
      return NextResponse.json({ success: false, error: '目标工作台不存在' }, { status: 404 });
    }

    if (!workingBoard) {
      workingBoard = await prisma.board.create({
        data: {
          name: boardName || createBoardName(),
        },
        include: { nodes: true, edges: true },
      });
      createdBoard = true;
    }

    const basePosition = resolveGroupPosition(workingBoard.nodes, storyGroupId, segment.index);
    const parsedNodes = workingBoard.nodes.map((node) => ({
      ...node,
      metaObject: safeParseMeta(node.meta),
    }));

    const textNode = parsedNodes.find((node) =>
      node.type === 'text'
      && node.metaObject.storyGroupId === storyGroupId
      && node.metaObject.segmentIndex === segment.index
      && node.metaObject.storyboardRole === 'text'
    );
    const imageNode = parsedNodes.find((node) =>
      node.type === 'image'
      && node.metaObject.storyGroupId === storyGroupId
      && node.metaObject.segmentIndex === segment.index
      && node.metaObject.storyboardRole === 'image'
    );
    const videoNode = parsedNodes.find((node) =>
      node.type === 'video'
      && node.metaObject.storyGroupId === storyGroupId
      && node.metaObject.segmentIndex === segment.index
      && node.metaObject.storyboardRole === 'video'
    );

    const textNodeId = textNode?.id || `node_${nanoid(10)}`;
    const imageNodeId = imageNode?.id || `node_${nanoid(10)}`;
    const videoNodeId = videoNode?.id || `node_${nanoid(10)}`;

    await prisma.$transaction(async (tx) => {
      await tx.board.update({
        where: { id: workingBoard!.id },
        data: { name: workingBoard!.name },
      });

      if (!segment.imageResult && videoNode) {
        await tx.node.delete({ where: { id: videoNode.id } }).catch(() => {});
      }
      if (!segment.imageResult && imageNode) {
        await tx.node.delete({ where: { id: imageNode.id } }).catch(() => {});
      } else if (!segment.videoResult && videoNode) {
        await tx.node.delete({ where: { id: videoNode.id } }).catch(() => {});
      }

      if (textNode) {
        await tx.node.update({
          where: { id: textNode.id },
          data: {
            label: segment.title,
            content: segment.imagePrompt,
            posX: basePosition.x,
            posY: basePosition.y,
            source: 'ai_generated',
            status: 'completed',
            meta: buildTextNodeMeta(storyGroupId, segment, styleSettings || EMPTY_STYLE_SETTINGS, characterProfiles),
          },
        });
      } else {
        await tx.node.create({
          data: {
            id: textNodeId,
            boardId: workingBoard!.id,
            type: 'text',
            label: segment.title,
            content: segment.imagePrompt,
            posX: basePosition.x,
            posY: basePosition.y,
            source: 'ai_generated',
            status: 'completed',
            meta: buildTextNodeMeta(storyGroupId, segment, styleSettings || EMPTY_STYLE_SETTINGS, characterProfiles),
          },
        });
      }

      if (segment.imageResult) {
        const imageData = {
          label: `${segment.title} · 图片`,
          content: segment.imagePrompt,
          mediaUrl: segment.imageResult.mediaUrl,
          posX: basePosition.x + 360,
          posY: basePosition.y,
          source: 'ai_generated',
          status: 'completed',
          meta: buildImageNodeMeta(storyGroupId, segment, styleSettings || EMPTY_STYLE_SETTINGS, characterProfiles),
        };

        if (imageNode) {
          await tx.node.update({
            where: { id: imageNode.id },
            data: imageData,
          });
        } else {
          await tx.node.create({
            data: {
              id: imageNodeId,
              boardId: workingBoard!.id,
              type: 'image',
              ...imageData,
            },
          });
        }
      }

      if (segment.imageResult && segment.videoResult) {
        const videoData = {
          label: `${segment.title} · 视频`,
          content: segment.videoPrompt,
          mediaUrl: segment.videoResult.mediaUrl,
          posX: basePosition.x + 720,
          posY: basePosition.y,
          source: 'ai_generated',
          status: 'completed',
          meta: buildVideoNodeMeta(storyGroupId, segment, styleSettings || EMPTY_STYLE_SETTINGS, characterProfiles),
        };

        if (videoNode) {
          await tx.node.update({
            where: { id: videoNode.id },
            data: videoData,
          });
        } else {
          await tx.node.create({
            data: {
              id: videoNodeId,
              boardId: workingBoard!.id,
              type: 'video',
              ...videoData,
            },
          });
        }
      }

      const existingTextToImageEdge = workingBoard!.edges.find((edge) =>
        edge.sourceId === textNodeId && edge.targetId === imageNodeId && edge.edgeType === 'generate_from'
      );
      const existingImageToVideoEdge = workingBoard!.edges.find((edge) =>
        edge.sourceId === imageNodeId && edge.targetId === videoNodeId && edge.edgeType === 'generate_from'
      );

      if (segment.imageResult && !existingTextToImageEdge) {
        await tx.edge.create({
          data: {
            id: `edge_${nanoid(10)}`,
            boardId: workingBoard!.id,
            sourceId: textNodeId,
            targetId: imageNodeId,
            edgeType: 'generate_from',
            label: '生成自',
          },
        });
      }

      if (segment.imageResult && segment.videoResult && !existingImageToVideoEdge) {
        await tx.edge.create({
          data: {
            id: `edge_${nanoid(10)}`,
            boardId: workingBoard!.id,
            sourceId: imageNodeId,
            targetId: videoNodeId,
            edgeType: 'generate_from',
            label: '生成自',
          },
        });
      }
    });

    return NextResponse.json({
      success: true,
      boardId: workingBoard.id,
      createdBoard,
      syncedNodeIds: {
        textNodeId,
        imageNodeId: segment.imageResult ? imageNodeId : '',
        videoNodeId: segment.imageResult && segment.videoResult ? videoNodeId : '',
      },
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: `同步到工作台失败: ${error?.message || 'Unknown'}`,
    }, { status: 500 });
  }
}

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  Type,
  Image as ImageIcon,
  Video,
  MessageSquare,
  Sparkles,
  Trash2,
  Link2,
  ArrowRight,
  Film,
  ScrollText,
} from 'lucide-react';
import { useCanvasStore } from '@/stores/canvas-store';
import { cn } from '@/lib/utils';
import { EDGE_TYPE_CONFIG, type EdgeType, type NodeType } from '@/types';
import { PROMPT_CATEGORIES, type PromptCategory } from '@/lib/prompt-templates';
import { extractVideoFrames } from '@/lib/video/frame-extractor';
import { parseFrameTimesInput } from '@/lib/video/frame-times';
import { readImageDerivativePrompt, resolveImageDerivativePrompt } from '@/lib/image-node-meta';
import {
  buildTextNodeGenerationPrompt,
  buildTextReferenceImageNodeIds,
  hasCharacterAnchorPrompt,
  readCharacterAnchorPrompt,
  readTextPrimaryImageNodeId,
  readTextReferenceImageNodeIds,
} from '@/lib/text-node-meta';

interface PromptTemplateOption {
  id: string;
  name: string;
  category: PromptCategory;
  enabled: boolean;
}

function readVideoFrameTimesInput(meta: Record<string, unknown>): string {
  return typeof meta.frameTimesInput === 'string' ? meta.frameTimesInput : '';
}

async function uploadFrameBlob(blob: Blob, filename: string): Promise<string> {
  const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch('/api/upload', { method: 'POST', body: formData });
  if (!res.ok) {
    throw new Error('抽帧图片上传失败');
  }

  const data = await res.json();
  if (!data?.url) {
    throw new Error('抽帧图片地址返回失败');
  }

  return data.url;
}

export function NodePanel() {
  const {
    nodes,
    edges,
    selectedNodeId,
    setSelectedNodeId,
    updateNodeData,
    removeNode,
    removeEdge,
    addEdge: addCanvasEdge,
  } = useCanvasStore();

  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [connectTarget, setConnectTarget] = useState('');
  const [connectType, setConnectType] = useState<EdgeType>('reference');
  const [textImageTargetId, setTextImageTargetId] = useState('');
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplateOption[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');

  useEffect(() => {
    fetch('/api/prompts')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          const enabled = data.filter((t: any) => t.enabled);
          setPromptTemplates(enabled.map((t: any) => ({
            id: t.id, name: t.name, category: t.category, enabled: t.enabled,
          })));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setTextImageTargetId('');
  }, [selectedNodeId]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId),
    [nodes, selectedNodeId]
  );

  const incomingEdges = useMemo(
    () => edges.filter((e) => e.target === selectedNodeId),
    [edges, selectedNodeId]
  );

  const outgoingEdges = useMemo(
    () => edges.filter((e) => e.source === selectedNodeId),
    [edges, selectedNodeId]
  );

  const otherNodes = useMemo(
    () => nodes.filter((n) => n.id !== selectedNodeId),
    [nodes, selectedNodeId]
  );

  const imageNodes = useMemo(
    () => nodes.filter((n) => n.data.type === 'image' && n.data.mediaUrl),
    [nodes]
  );

  const doGenerate = useCallback(async (
    genType: string,
    overrides?: { prompt?: string; imageUrl?: string; imageUrls?: string[] },
  ) => {
    if (!selectedNode) return;
    setGenerating(true);
    setGenError('');
    const { updateNodeStatus, loadBoard, boardId, saveBoard } = useCanvasStore.getState();
    updateNodeStatus(selectedNode.id, 'generating');
    await saveBoard();
    try {
      const res = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceNodeId: selectedNode.id,
          boardId: selectedNode.data.boardId,
          prompt: overrides?.prompt ?? (selectedNode.data.content || ''),
          imageUrl: overrides?.imageUrl ?? (selectedNode.data.mediaUrl || ''),
          imageUrls: overrides?.imageUrls ?? [],
          type: genType,
          sourceType: selectedNode.data.type,
          posX: selectedNode.position.x,
          posY: selectedNode.position.y,
          templateId: selectedTemplateId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setGenError(data.error || '生成失败');
        updateNodeStatus(selectedNode.id, 'failed');
      } else {
        await loadBoard(boardId);
      }
    } catch (err: any) {
      console.error('Generation error:', err);
      setGenError(err.message || '网络请求失败');
      updateNodeStatus(selectedNode.id, 'failed');
    } finally {
      setGenerating(false);
    }
  }, [selectedNode, selectedTemplateId]);

  const collectReferenceImageUrls = useCallback((meta: Record<string, unknown>) => {
    return buildTextReferenceImageNodeIds(meta)
      .map((nodeId) => imageNodes.find((node) => node.id === nodeId)?.data.mediaUrl || '')
      .filter((item): item is string => Boolean(item));
  }, [imageNodes]);

  const handleGenerate = useCallback(() => {
    if (!selectedNode) return;
    const t = selectedNode.data.type;
    if (t === 'text') {
      doGenerate('text_to_image', {
        prompt: buildTextNodeGenerationPrompt(selectedNode.data.content || '', selectedNode.data.meta),
        imageUrls: collectReferenceImageUrls(selectedNode.data.meta),
      });
      return;
    }

    doGenerate('image_variant', {
      prompt: resolveImageDerivativePrompt(selectedNode.data.content || '', selectedNode.data.meta),
    });
  }, [selectedNode, doGenerate, collectReferenceImageUrls]);

  const handleImageToVideo = useCallback(() => {
    if (!selectedNode) return;

    doGenerate('image_to_video', {
      prompt: resolveImageDerivativePrompt(selectedNode.data.content || '', selectedNode.data.meta),
      imageUrl: selectedNode.data.mediaUrl || '',
    });
  }, [selectedNode, doGenerate]);

  const handleAttachTextImage = useCallback((mode: 'reference' | 'primary') => {
    if (!selectedNode || selectedNode.data.type !== 'text' || !textImageTargetId) return;

    const currentReferenceIds = readTextReferenceImageNodeIds(selectedNode.data.meta);
    const currentPrimaryImageNodeId = readTextPrimaryImageNodeId(selectedNode.data.meta);
    const nextReferenceIds = currentReferenceIds.includes(textImageTargetId)
      ? currentReferenceIds
      : [...currentReferenceIds, textImageTargetId];

    updateNodeData(selectedNode.id, {
      meta: {
        ...selectedNode.data.meta,
        referenceImageNodeIds: nextReferenceIds,
        primaryImageNodeId: mode === 'primary' ? textImageTargetId : currentPrimaryImageNodeId,
      },
    });

    addCanvasEdge(selectedNode.id, textImageTargetId, 'reference');
    setTextImageTargetId('');
  }, [selectedNode, textImageTargetId, updateNodeData, addCanvasEdge]);

  const handleSetPrimaryTextImage = useCallback((imageNodeId: string) => {
    if (!selectedNode || selectedNode.data.type !== 'text') return;

    const currentReferenceIds = readTextReferenceImageNodeIds(selectedNode.data.meta);
    const nextReferenceIds = currentReferenceIds.includes(imageNodeId)
      ? currentReferenceIds
      : [...currentReferenceIds, imageNodeId];

    updateNodeData(selectedNode.id, {
      meta: {
        ...selectedNode.data.meta,
        referenceImageNodeIds: nextReferenceIds,
        primaryImageNodeId: imageNodeId,
      },
    });

    addCanvasEdge(selectedNode.id, imageNodeId, 'reference');
  }, [selectedNode, updateNodeData, addCanvasEdge]);

  const handleRemoveTextImageReference = useCallback((imageNodeId: string) => {
    if (!selectedNode || selectedNode.data.type !== 'text') return;

    const currentReferenceIds = readTextReferenceImageNodeIds(selectedNode.data.meta);
    const nextReferenceIds = currentReferenceIds.filter((item) => item !== imageNodeId);
    const currentPrimaryImageNodeId = readTextPrimaryImageNodeId(selectedNode.data.meta);
    const referenceEdge = edges.find((edge) =>
      edge.source === selectedNode.id
      && edge.target === imageNodeId
      && edge.data?.edgeType === 'reference'
    );

    updateNodeData(selectedNode.id, {
      meta: {
        ...selectedNode.data.meta,
        referenceImageNodeIds: nextReferenceIds,
        primaryImageNodeId: currentPrimaryImageNodeId === imageNodeId ? (nextReferenceIds[0] || '') : currentPrimaryImageNodeId,
      },
    });

    if (referenceEdge) {
      removeEdge(referenceEdge.id);
    }
  }, [selectedNode, edges, updateNodeData, removeEdge]);

  const handleAnalyzeVideo = useCallback(async () => {
    if (!selectedNode || selectedNode.data.type !== 'video' || !selectedNode.data.mediaUrl) return;

    setGenerating(true);
    setGenError('');

    const { updateNodeStatus, loadBoard, saveBoard } = useCanvasStore.getState();
    const parsed = parseFrameTimesInput(readVideoFrameTimesInput(selectedNode.data.meta));

    updateNodeData(selectedNode.id, {
      meta: {
        ...selectedNode.data.meta,
        frameTimesInput: parsed.normalizedInput,
      },
    });
    updateNodeStatus(selectedNode.id, 'generating');
    await saveBoard();

    try {
      const extracted = await extractVideoFrames(selectedNode.data.mediaUrl, parsed.times);
      const frames = await Promise.all(
        extracted.frames.map(async (frame) => ({
          url: await uploadFrameBlob(frame.blob, frame.filename),
          seconds: frame.seconds,
        }))
      );

      const res = await fetch('/api/video/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          boardId: selectedNode.data.boardId,
          sourceNodeId: selectedNode.id,
          frames,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setGenError(data.error || '视频解析失败');
        updateNodeStatus(selectedNode.id, 'failed');
        return;
      }

      await loadBoard(selectedNode.data.boardId);
    } catch (err: any) {
      console.error('Video analyze error:', err);
      setGenError(err.message || '视频解析失败');
      updateNodeStatus(selectedNode.id, 'failed');
    } finally {
      setGenerating(false);
    }
  }, [selectedNode, updateNodeData]);

  const handleConnect = useCallback(() => {
    if (!selectedNodeId || !connectTarget) return;
    addCanvasEdge(selectedNodeId, connectTarget, connectType);
    setConnectTarget('');
  }, [selectedNodeId, connectTarget, connectType, addCanvasEdge]);

  if (!selectedNode) return null;

  const nodeData = selectedNode.data;
  const isVideoNode = nodeData.type === 'video';
  const isTextNode = nodeData.type === 'text';
  const isImageNode = nodeData.type === 'image';
  const videoFrameTimesInput = readVideoFrameTimesInput(nodeData.meta);
  const imageDerivativePrompt = isImageNode ? readImageDerivativePrompt(nodeData.meta) : '';
  const characterAnchorPrompt = isTextNode ? readCharacterAnchorPrompt(nodeData.meta) : '';
  const textNodeGenerationPrompt = isTextNode ? buildTextNodeGenerationPrompt(nodeData.content || '', nodeData.meta) : '';
  const textNodeReferenceImageUrls = isTextNode ? collectReferenceImageUrls(nodeData.meta) : [];
  const textNodeHasCharacterAnchor = isTextNode ? hasCharacterAnchorPrompt(nodeData.meta) : false;
  const textReferenceImageNodeIds = isTextNode ? readTextReferenceImageNodeIds(nodeData.meta) : [];
  const textPrimaryImageNodeId = isTextNode ? readTextPrimaryImageNodeId(nodeData.meta) : '';
  const referencedImageNodes = imageNodes.filter((node) => textReferenceImageNodeIds.includes(node.id));
  const primaryImageNode = imageNodes.find((node) => node.id === textPrimaryImageNodeId) || null;
  const typeConfig: Record<NodeType, { icon: typeof Type; color: string }> = {
    text: { icon: Type, color: 'text-blue-400' },
    image: { icon: ImageIcon, color: 'text-purple-400' },
    video: { icon: Video, color: 'text-orange-400' },
    chat: { icon: MessageSquare, color: 'text-emerald-400' },
  };
  const { icon: NodeIcon, color } = typeConfig[nodeData.type as NodeType] || typeConfig.text;

  return (
    <div className="absolute top-4 right-4 bottom-4 w-[320px] z-50 bg-gray-900/95 backdrop-blur-md border border-gray-700 rounded-xl shadow-2xl overflow-hidden flex flex-col">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-700">
        <NodeIcon className={cn('w-4 h-4', color)} />
        <span className="text-sm font-semibold text-gray-200">节点属性</span>
        <div className="flex-1" />
        <button
          onClick={() => setSelectedNodeId(null)}
          className="p-1 rounded hover:bg-gray-700 text-gray-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div>
          <label className="text-xs font-medium text-gray-400 mb-1.5 block">标签</label>
          <input
            type="text"
            value={nodeData.label || ''}
            onChange={(e) => updateNodeData(selectedNode.id, { label: e.target.value })}
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 outline-none focus:border-gray-500"
            placeholder="节点标签"
          />
        </div>

        {nodeData.type === 'text' && (
          <>
            <div>
              <label className="text-xs font-medium text-gray-400 mb-1.5 block">内容 / Prompt</label>
              <textarea
                value={nodeData.content || ''}
                onChange={(e) => updateNodeData(selectedNode.id, { content: e.target.value })}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 outline-none focus:border-gray-500 resize-none"
                rows={4}
                placeholder="输入文本或 AI prompt..."
              />
            </div>

            <div className="rounded-lg border border-fuchsia-500/20 bg-fuchsia-500/5 p-3 space-y-2.5">
              <div>
                <label className="text-xs font-medium text-fuchsia-200 mb-1.5 block">人物定性配置</label>
                <textarea
                  value={characterAnchorPrompt}
                  onChange={(e) => updateNodeData(selectedNode.id, {
                    meta: {
                      ...nodeData.meta,
                      characterAnchorPrompt: e.target.value,
                    },
                  })}
                  className="min-h-[96px] w-full resize-y rounded-lg border border-fuchsia-500/20 bg-gray-800 px-3 py-2 text-sm text-gray-200 outline-none focus:border-fuchsia-500"
                  rows={4}
                  placeholder="固定人物的长相、发型、服装、年龄、气质、配饰。比如：年轻古风女子，鹅蛋脸，凤眼，黑长发盘起，红色嫁衣，金步摇，神情克制冷静。"
                />
              </div>
              <p className="text-[10px] leading-5 text-fuchsia-100/70">
                这里写稳定不变的人物信息。生成图片时会自动拼到剧情 prompt 前面，用来尽量维持人物一致性。
              </p>
            </div>

            <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 p-3 space-y-3">
              <div>
                <label className="text-xs font-medium text-blue-200 mb-1.5 block">关联图片素材</label>
                <select
                  value={textImageTargetId}
                  onChange={(e) => setTextImageTargetId(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-xs text-gray-300 outline-none focus:border-blue-500"
                >
                  <option value="">选择图片节点...</option>
                  {imageNodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.data.label || `图片 - ${node.id.slice(-6)}`}
                    </option>
                  ))}
                </select>
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={() => handleAttachTextImage('reference')}
                    disabled={!textImageTargetId}
                    className="flex-1 rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 py-2 text-xs font-medium text-blue-200 transition-colors hover:bg-blue-500/20 disabled:opacity-30"
                  >
                    设为参考图
                  </button>
                  <button
                    onClick={() => handleAttachTextImage('primary')}
                    disabled={!textImageTargetId}
                    className="flex-1 rounded-lg border border-cyan-500/20 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20 disabled:opacity-30"
                  >
                    设为主图
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-gray-700 bg-gray-900/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-gray-300">当前主图</span>
                  <span className={cn('text-[10px]', primaryImageNode ? 'text-cyan-300' : 'text-gray-500')}>
                    {primaryImageNode ? (primaryImageNode.data.label || primaryImageNode.id.slice(-6)) : '未设置'}
                  </span>
                </div>
                <p className="mt-2 text-[10px] leading-5 text-gray-500">
                  主图用于从文字节点直接生成视频，也可作为参考继续生成新图片。
                </p>
              </div>

              {(referencedImageNodes.length > 0 || textNodeHasCharacterAnchor) && (
                <div className="rounded-lg border border-blue-500/20 bg-gray-900/70 p-3">
                  <p className="text-xs leading-5 text-blue-100">
                    点击下面的主生图按钮时，会自动带上人物定性和当前已关联的参考图。
                  </p>
                  <p className="mt-1 text-[10px] leading-5 text-blue-200/70">
                    多参考图生图建议图片模型使用 Chat 模式，且模型本身支持多图输入。
                  </p>
                </div>
              )}

              <div>
                <label className="text-xs font-medium text-gray-400 mb-1.5 block">已关联图片</label>
                {referencedImageNodes.length > 0 ? (
                  <div className="space-y-2">
                    {referencedImageNodes.map((node) => {
                      const isPrimaryImage = node.id === textPrimaryImageNodeId;
                      return (
                        <div key={node.id} className="rounded-lg border border-gray-700 bg-gray-900/70 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs text-gray-300">
                              {node.data.label || `图片 - ${node.id.slice(-6)}`}
                            </span>
                            {isPrimaryImage && (
                              <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] text-cyan-300">主图</span>
                            )}
                          </div>
                          <div className="mt-2 flex gap-2">
                            {!isPrimaryImage && (
                              <button
                                onClick={() => handleSetPrimaryTextImage(node.id)}
                                className="flex-1 rounded-lg border border-cyan-500/20 bg-cyan-500/10 px-2 py-1.5 text-[11px] font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20"
                              >
                                设为主图
                              </button>
                            )}
                            <button
                              onClick={() => handleRemoveTextImageReference(node.id)}
                              className="flex-1 rounded-lg border border-red-500/20 bg-red-500/10 px-2 py-1.5 text-[11px] font-medium text-red-300 transition-colors hover:bg-red-500/20"
                            >
                              取消关联
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs leading-5 text-gray-500">
                    先从上面选一张图片设为参考图或主图，后面就能围绕文案继续生图和出视频。
                  </p>
                )}
              </div>
            </div>
          </>
        )}

        {(nodeData.type === 'image' || nodeData.type === 'video') && nodeData.mediaUrl && (
          <div>
            <label className="text-xs font-medium text-gray-400 mb-1.5 block">媒体预览</label>
            {nodeData.type === 'image' ? (
              <img
                src={nodeData.mediaUrl}
                alt=""
                className="w-full rounded-lg border border-gray-700"
              />
            ) : (
              <video
                src={nodeData.mediaUrl}
                controls
                className="w-full rounded-lg border border-gray-700"
              />
            )}
          </div>
        )}

        {isImageNode && (
          <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-3 space-y-2.5">
            <div>
              <label className="text-xs font-medium text-orange-200 mb-1.5 block">图片衍生提示词</label>
              <textarea
                value={imageDerivativePrompt}
                onChange={(e) => updateNodeData(selectedNode.id, {
                  meta: {
                    ...nodeData.meta,
                    imageToVideoPrompt: e.target.value,
                  },
                })}
                className="min-h-[96px] w-full resize-y rounded-lg border border-orange-500/20 bg-gray-800 px-3 py-2 text-sm text-gray-200 outline-none focus:border-orange-500"
                rows={4}
                placeholder="补充人物、构图、镜头、动作、风格、氛围等要求。比如：人物微微侧身，发丝被风吹起，浅景深，暖金色逆光，电影感。"
              />
            </div>
            <p className="text-[10px] leading-5 text-orange-100/70">
              这个提示词会同时用于图生图和图生视频，不影响图片节点正文。留空时会回退到图片节点正文。
            </p>
          </div>
        )}

        <div>
          <label className="text-xs font-medium text-gray-400 mb-1.5 block">元信息</label>
          <div className="space-y-1.5 text-xs text-gray-500">
            <div className="flex justify-between">
              <span>类型</span>
              <span className={color}>{nodeData.type === 'text' ? '文本' : nodeData.type === 'image' ? '图片' : '视频'}</span>
            </div>
            <div className="flex justify-between">
              <span>来源</span>
              <span>{nodeData.source === 'ai_generated' ? 'AI 生成' : nodeData.source === 'upload' ? '上传' : '手动'}</span>
            </div>
            <div className="flex justify-between">
              <span>状态</span>
              <span className={nodeData.status === 'generating' ? 'text-yellow-400' : nodeData.status === 'failed' ? 'text-red-400' : 'text-green-400'}>
                {nodeData.status === 'generating' ? '生成中' : nodeData.status === 'failed' ? '失败' : nodeData.status === 'completed' ? '完成' : '就绪'}
              </span>
            </div>
          </div>
        </div>

        <div className="border-t border-gray-700 pt-4">
          <label className="text-xs font-medium text-gray-400 mb-2 block flex items-center gap-1">
            <Link2 className="w-3 h-3" /> 连接关系
          </label>

          {incomingEdges.length > 0 && (
            <div className="mb-2">
              <span className="text-[10px] text-gray-500 uppercase tracking-wider">入边</span>
              {incomingEdges.map((e) => {
                const sourceNode = nodes.find((n) => n.id === e.source);
                return (
                  <div key={e.id} className="flex items-center gap-1.5 text-xs text-gray-400 mt-1">
                    <span className="truncate">{sourceNode?.data.label || sourceNode?.data.type || e.source}</span>
                    <ArrowRight className="w-3 h-3 flex-shrink-0" />
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px]"
                      style={{
                        backgroundColor: `${EDGE_TYPE_CONFIG[e.data?.edgeType as EdgeType]?.color}20`,
                        color: EDGE_TYPE_CONFIG[e.data?.edgeType as EdgeType]?.color,
                      }}
                    >
                      {e.data?.label || e.data?.edgeType}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {outgoingEdges.length > 0 && (
            <div className="mb-3">
              <span className="text-[10px] text-gray-500 uppercase tracking-wider">出边</span>
              {outgoingEdges.map((e) => {
                const targetNode = nodes.find((n) => n.id === e.target);
                return (
                  <div key={e.id} className="flex items-center gap-1.5 text-xs text-gray-400 mt-1">
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px]"
                      style={{
                        backgroundColor: `${EDGE_TYPE_CONFIG[e.data?.edgeType as EdgeType]?.color}20`,
                        color: EDGE_TYPE_CONFIG[e.data?.edgeType as EdgeType]?.color,
                      }}
                    >
                      {e.data?.label || e.data?.edgeType}
                    </span>
                    <ArrowRight className="w-3 h-3 flex-shrink-0" />
                    <span className="truncate">{targetNode?.data.label || targetNode?.data.type || e.target}</span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2">
            <select
              value={connectTarget}
              onChange={(e) => setConnectTarget(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-300 outline-none"
            >
              <option value="">选择目标节点...</option>
              {otherNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.data.label || `${n.data.type} - ${n.id.slice(-6)}`}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <select
                value={connectType}
                onChange={(e) => setConnectType(e.target.value as EdgeType)}
                className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-300 outline-none"
              >
                <option value="reference">引用</option>
                <option value="generate_from">生成自</option>
                <option value="variation_of">变体</option>
              </select>
              <button
                onClick={handleConnect}
                disabled={!connectTarget}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-xs text-white font-medium disabled:opacity-40 hover:bg-indigo-500 transition-colors"
              >
                连接
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-gray-700 pt-4 space-y-2">
          {!isVideoNode && promptTemplates.length > 0 && (
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-gray-400 mb-1.5">
                <ScrollText className="w-3 h-3" /> 漫剧提示词模板
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-xs text-gray-300 outline-none focus:border-indigo-500 transition-colors"
              >
                <option value="">不使用模板（直接生成）</option>
                {Object.entries(PROMPT_CATEGORIES).map(([catKey, catConfig]) => {
                  const catTemplates = promptTemplates.filter((t) => t.category === catKey);
                  if (catTemplates.length === 0) return null;
                  return (
                    <optgroup key={catKey} label={catConfig.label}>
                      {catTemplates.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              {selectedTemplateId && (
                <p className="text-[10px] text-indigo-400 mt-1">
                  已选择模板，生成时将自动应用提示词优化
                </p>
              )}
            </div>
          )}

          {!isVideoNode && (
            <button
              onClick={handleGenerate}
              disabled={generating || (nodeData.type === 'text' && !textNodeGenerationPrompt)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 text-sm text-white font-medium disabled:opacity-40 hover:from-indigo-500 hover:to-purple-500 transition-all"
            >
              {generating ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  生成中...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {nodeData.type === 'text'
                    ? (textNodeReferenceImageUrls.length > 1 ? '融合参考图生成图片' : 'AI 生成图片')
                    : '生成图片变体'}
                </>
              )}
            </button>
          )}

          {isTextNode && primaryImageNode?.data.mediaUrl && (
            <>
              <button
                onClick={() => doGenerate('text_to_image', {
                  prompt: textNodeGenerationPrompt,
                  imageUrl: primaryImageNode.data.mediaUrl || '',
                })}
                disabled={generating || !textNodeGenerationPrompt}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-sky-600 to-cyan-600 text-sm text-white font-medium disabled:opacity-40 hover:from-sky-500 hover:to-cyan-500 transition-all"
              >
                <ImageIcon className="w-4 h-4" />
                仅主图生成图片
              </button>

              <button
                onClick={() => doGenerate('image_to_video', {
                  prompt: textNodeGenerationPrompt,
                  imageUrl: primaryImageNode.data.mediaUrl || '',
                })}
                disabled={generating || !textNodeGenerationPrompt}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-orange-600 to-amber-600 text-sm text-white font-medium disabled:opacity-40 hover:from-orange-500 hover:to-amber-500 transition-all"
              >
                <Film className="w-4 h-4" />
                用主图生成视频
              </button>
            </>
          )}

          {nodeData.type === 'image' && nodeData.mediaUrl && (
            <button
              onClick={handleImageToVideo}
              disabled={generating}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-orange-600 to-amber-600 text-sm text-white font-medium disabled:opacity-40 hover:from-orange-500 hover:to-amber-500 transition-all"
            >
              <Film className="w-4 h-4" />
              图片生成视频
            </button>
          )}

          {isVideoNode && nodeData.mediaUrl && (
            <div className="space-y-2">
              <div>
                <label className="text-xs font-medium text-gray-400 mb-1.5 block">抽帧时间（秒）</label>
                <textarea
                  value={videoFrameTimesInput}
                  onChange={(e) => updateNodeData(selectedNode.id, {
                    meta: {
                      ...nodeData.meta,
                      frameTimesInput: e.target.value,
                    },
                  })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 outline-none focus:border-orange-500 resize-none"
                  rows={3}
                  placeholder="例如：0, 2, 4.5, 8"
                />
                <p className="text-[10px] text-gray-500 mt-1">
                  最多 8 个时间点。留空时默认按 0、2、4 秒抽帧。
                </p>
              </div>

              <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-3">
                <p className="text-xs text-orange-200 leading-5">
                  一次会自动产出：抽帧图片节点、视频文字版、剧情分析、分镜脚本。
                </p>
              </div>

              <button
                onClick={handleAnalyzeVideo}
                disabled={generating}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-orange-600 to-amber-600 text-sm text-white font-medium disabled:opacity-40 hover:from-orange-500 hover:to-amber-500 transition-all"
              >
                {generating ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    正在抽帧并分析...
                  </>
                ) : (
                  <>
                    <Film className="w-4 h-4" />
                    一键输出文字、剧情、分镜
                  </>
                )}
              </button>
            </div>
          )}

          {isVideoNode && !nodeData.mediaUrl && (
            <div className="rounded-lg border border-gray-700 bg-gray-800/60 p-3">
              <p className="text-xs text-gray-400">先上传视频，再设置抽帧时间并执行解析。</p>
            </div>
          )}

          {genError && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/20 p-3">
              <p className="text-xs text-red-400 break-words">{genError}</p>
            </div>
          )}

          <button
            onClick={() => removeNode(selectedNode.id)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm text-red-400 hover:bg-red-500/10 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            删除节点
          </button>
        </div>
      </div>
    </div>
  );
}

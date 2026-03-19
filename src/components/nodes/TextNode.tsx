'use client';

import { memo, useState, useCallback } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { NodeResizer } from '@reactflow/node-resizer';
import { Type, Sparkles, Trash2, GripVertical } from 'lucide-react';
import { useCanvasStore } from '@/stores/canvas-store';
import { cn } from '@/lib/utils';
import type { NodeData } from '@/types';
import {
  buildTextNodeGenerationPrompt,
  buildTextReferenceImageNodeIds,
  hasCharacterAnchorPrompt,
  readTextReferenceImageNodeIds,
  readTextPrimaryImageNodeId,
} from '@/lib/text-node-meta';

const MIN_TEXT_NODE_WIDTH = 180;
const MIN_TEXT_NODE_HEIGHT = 140;
const MAX_TEXT_NODE_WIDTH = 720;
const MAX_TEXT_NODE_HEIGHT = 960;

function TextNodeComponent({ id, data, selected }: NodeProps<NodeData>) {
  const { nodes, updateNodeData, removeNode, setSelectedNodeId } = useCanvasStore();
  const [isEditing, setIsEditing] = useState(false);
  const referenceImageCount = readTextReferenceImageNodeIds(data.meta).length;
  const primaryImageReady = readTextPrimaryImageNodeId(data.meta).length > 0;
  const characterAnchorReady = hasCharacterAnchorPrompt(data.meta);
  const finalPrompt = buildTextNodeGenerationPrompt(data.content || '', data.meta);
  const canGenerate = finalPrompt.trim().length > 0;

  const handleContentChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      updateNodeData(id, { content: e.target.value });
    },
    [id, updateNodeData]
  );

  const handleGenerate = useCallback(async () => {
    if (!finalPrompt) return;
    const { updateNodeStatus, loadBoard, boardId, saveBoard } = useCanvasStore.getState();
    const referenceImageUrls = buildTextReferenceImageNodeIds(data.meta)
      .map((nodeId) => nodes.find((node) => node.id === nodeId)?.data.mediaUrl || '')
      .filter((item): item is string => Boolean(item));

    updateNodeStatus(id, 'generating');
    await saveBoard();
    try {
      const res = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: finalPrompt,
          imageUrls: referenceImageUrls,
          sourceNodeId: id,
          boardId: data.boardId,
          type: 'text_to_image',
          sourceType: 'text',
          posX: data.posX,
          posY: data.posY,
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        console.error('Generate error:', result.error);
        updateNodeStatus(id, 'failed');
        return;
      }
      await loadBoard(boardId);
    } catch (err) {
      console.error('Generate error:', err);
      updateNodeStatus(id, 'failed');
    }
  }, [id, data.meta, data.boardId, data.posX, data.posY, finalPrompt, nodes]);

  const handleResizeEnd = useCallback(
    (_event: unknown, params: { width: number; height: number }) => {
      updateNodeData(id, {
        width: Math.round(params.width),
        height: Math.round(params.height),
      });
    },
    [id, updateNodeData]
  );

  return (
    <div
      className={cn(
        'group relative flex h-full w-full flex-col overflow-hidden rounded-xl border-2 bg-gray-900/95 backdrop-blur-sm shadow-lg transition-all duration-200',
        selected ? 'border-blue-500 shadow-blue-500/20 shadow-xl' : 'border-gray-700 hover:border-gray-500'
      )}
      onClick={() => setSelectedNodeId(id)}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={MIN_TEXT_NODE_WIDTH}
        minHeight={MIN_TEXT_NODE_HEIGHT}
        maxWidth={MAX_TEXT_NODE_WIDTH}
        maxHeight={MAX_TEXT_NODE_HEIGHT}
        lineClassName="!border-blue-400/60"
        handleClassName="!h-3 !w-3 !rounded-full !border-2 !border-gray-950 !bg-blue-400"
        onResizeEnd={handleResizeEnd}
      />

      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-blue-500 !border-2 !border-gray-900"
      />

      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700/50">
        <GripVertical className="w-3.5 h-3.5 text-gray-500 cursor-grab" />
        <Type className="w-3.5 h-3.5 text-blue-400" />
        <span className="text-xs font-medium text-blue-400">Prompt</span>
        <div className="flex-1" />
        <button
          onClick={(e) => { e.stopPropagation(); removeNode(id); }}
          className="p-1 rounded hover:bg-red-500/20 text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"
          title="删除"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 p-3">
        {isEditing ? (
          <textarea
            value={data.content || ''}
            onChange={handleContentChange}
            onBlur={() => setIsEditing(false)}
            autoFocus
            placeholder="输入 prompt 或文本内容..."
            className="h-full min-h-full w-full resize-none bg-transparent text-sm leading-6 text-gray-200 outline-none placeholder:text-gray-600"
          />
        ) : (
          <div
            onDoubleClick={() => setIsEditing(true)}
            className={cn(
              'h-full cursor-text overflow-y-auto whitespace-pre-wrap pr-1 text-sm leading-6',
              data.content ? 'text-gray-200' : 'text-gray-600 italic'
            )}
          >
            {data.content || '双击编辑文本...'}
          </div>
        )}
      </div>

      <div className="px-3 pb-2.5">
        {(referenceImageCount > 0 || primaryImageReady || characterAnchorReady) && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {referenceImageCount > 0 && (
              <span className="rounded-full bg-blue-500/10 px-2 py-1 text-[10px] text-blue-200">
                已关联 {referenceImageCount} 张图
              </span>
            )}
            {primaryImageReady && (
              <span className="rounded-full bg-cyan-500/10 px-2 py-1 text-[10px] text-cyan-200">
                已设主图
              </span>
            )}
            {characterAnchorReady && (
              <span className="rounded-full bg-fuchsia-500/10 px-2 py-1 text-[10px] text-fuchsia-200">
                已设人物定性
              </span>
            )}
          </div>
        )}

        {data.status === 'generating' ? (
          <div className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-500/10 text-xs text-blue-400">
            <div className="w-3 h-3 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
            AI 生成中...
          </div>
        ) : data.status === 'failed' ? (
          <button
            onClick={(e) => { e.stopPropagation(); handleGenerate(); }}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium hover:bg-red-500/20 transition-colors"
          >
            <Sparkles className="w-3 h-3" />
            生成失败，点击重试
          </button>
        ) : (
          <button
            onClick={(e) => { e.stopPropagation(); handleGenerate(); }}
            disabled={!canGenerate}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-300 text-xs font-medium hover:bg-blue-500/20 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Sparkles className="w-3 h-3" />
            生成图片
          </button>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-blue-500 !border-2 !border-gray-900"
      />
    </div>
  );
}

export const TextNode = memo(TextNodeComponent);

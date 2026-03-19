'use client';

import { memo, useCallback, useRef } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { Image as ImageIcon, Sparkles, Trash2, Upload, GripVertical, Film } from 'lucide-react';
import { useCanvasStore } from '@/stores/canvas-store';
import { cn } from '@/lib/utils';
import { resolveImageDerivativePrompt } from '@/lib/image-node-meta';
import type { NodeData } from '@/types';

function readGenerationError(meta: Record<string, unknown>): string {
  return typeof meta.generationError === 'string' ? meta.generationError : '';
}

function callGenerate(
  id: string,
  data: NodeData,
  type: string,
) {
  const prompt = resolveImageDerivativePrompt(data.content || '', data.meta);
  const { updateNodeData, updateNodeStatus, loadBoard, boardId, saveBoard } = useCanvasStore.getState();
  updateNodeData(id, {
    meta: {
      ...data.meta,
      generationError: '',
    },
  });
  updateNodeStatus(id, 'generating');
  saveBoard().then(() =>
    fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceNodeId: id,
        boardId: data.boardId,
        type,
        prompt,
        imageUrl: data.mediaUrl,
        sourceType: 'image',
        posX: data.posX,
        posY: data.posY,
      }),
    })
      .then(async (res) => {
        const r = await res.json();
        if (!res.ok || !r.success) {
          console.error('Generate error:', r.error);
          updateNodeData(id, {
            meta: {
              ...data.meta,
              generationError: r.error || '生成失败',
            },
          });
          updateNodeStatus(id, 'failed');
        } else {
          await loadBoard(boardId);
        }
      })
      .catch((err) => {
        updateNodeData(id, {
          meta: {
            ...data.meta,
            generationError: err instanceof Error ? err.message : '网络请求失败',
          },
        });
        updateNodeStatus(id, 'failed');
      })
  );
}

function ImageNodeComponent({ id, data, selected }: NodeProps<NodeData>) {
  const { updateNodeData, removeNode, setSelectedNodeId } = useCanvasStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      updateNodeData(id, { status: 'generating' as const });
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      if (!res.ok) throw new Error('Upload failed');
      const { url } = await res.json();
      updateNodeData(id, { mediaUrl: url, source: 'upload', status: 'completed' as const, label: file.name });
    } catch {
      updateNodeData(id, { status: 'failed' as const });
    }
  }, [id, updateNodeData]);

  const statusBadge = () => {
    if (data.status === 'generating') return (
      <div className="absolute inset-0 bg-black/60 rounded-lg flex items-center justify-center z-10">
        <div className="flex items-center gap-2 text-sm text-purple-300">
          <div className="w-4 h-4 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
          AI 处理中...
        </div>
      </div>
    );
    if (data.status === 'failed') return (
      <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 text-xs z-10">失败</div>
    );
    if (data.source === 'ai_generated') return (
      <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-xs flex items-center gap-1 z-10">
        <Sparkles className="w-3 h-3" /> AI
      </div>
    );
    return null;
  };

  const hasImage = !!data.mediaUrl;
  const generationError = readGenerationError(data.meta);

  return (
    <div
      className={cn(
        'group relative rounded-xl border-2 bg-gray-900/95 backdrop-blur-sm shadow-lg transition-all duration-200 min-w-[220px] max-w-[320px]',
        selected ? 'border-purple-500 shadow-purple-500/20 shadow-xl' : 'border-gray-700 hover:border-gray-500'
      )}
      onClick={() => setSelectedNodeId(id)}
    >
      <Handle type="target" position={Position.Left} className="!w-3 !h-3 !bg-purple-500 !border-2 !border-gray-900" />

      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700/50">
        <GripVertical className="w-3.5 h-3.5 text-gray-500 cursor-grab" />
        <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
        <span className="text-xs font-medium text-purple-400 truncate flex-1">
          {data.label || '图片'}
        </span>
        <div className="flex gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
            className="p-1 rounded hover:bg-purple-500/20 text-gray-500 hover:text-purple-400"
            title="上传/替换图片"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); removeNode(id); }}
            className="p-1 rounded hover:bg-red-500/20 text-gray-500 hover:text-red-400"
            title="删除"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Image area */}
      <div className="relative p-2">
        {statusBadge()}
        {hasImage ? (
          <img src={data.mediaUrl!} alt={data.label || 'image'} className="w-full rounded-lg object-cover max-h-[280px]" draggable={false} />
        ) : (
          <div
            onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
            className="flex flex-col items-center justify-center gap-2 py-8 px-4 border-2 border-dashed border-gray-700 rounded-lg cursor-pointer hover:border-purple-500/50 hover:bg-purple-500/5 transition-colors"
          >
            <Upload className="w-8 h-8 text-gray-600" />
            <span className="text-xs text-gray-500">点击上传图片</span>
          </div>
        )}
      </div>

      {/* Action buttons — always visible when image exists */}
      {hasImage && data.status !== 'generating' && (
        <div className="px-2 pb-2 space-y-2">
          <div className="flex gap-1.5">
            <button
              onClick={(e) => { e.stopPropagation(); callGenerate(id, data, 'image_variant'); }}
              className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-medium hover:bg-purple-500/20 transition-colors"
            >
              <Sparkles className="w-3 h-3" />
              生成变体
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); callGenerate(id, data, 'image_to_video'); }}
              className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-300 text-xs font-medium hover:bg-orange-500/20 transition-colors"
            >
              <Film className="w-3 h-3" />
              图生视频
            </button>
          </div>
          {generationError && data.status === 'failed' && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-2.5 py-2 text-[11px] leading-5 text-red-200">
              {generationError}
            </div>
          )}
        </div>
      )}

      <input ref={fileInputRef} type="file" accept="image/*" onChange={handleUpload} className="hidden" />
      <Handle type="source" position={Position.Right} className="!w-3 !h-3 !bg-purple-500 !border-2 !border-gray-900" />
    </div>
  );
}

export const ImageNode = memo(ImageNodeComponent);

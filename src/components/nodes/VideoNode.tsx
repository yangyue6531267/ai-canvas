'use client';

import { memo, useCallback, useRef } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { Video, Trash2, Upload, GripVertical, Sparkles } from 'lucide-react';
import { useCanvasStore } from '@/stores/canvas-store';
import { cn } from '@/lib/utils';
import { normalizePlayableMediaUrl } from '@/lib/media-proxy';
import type { NodeData } from '@/types';

function VideoNodeComponent({ id, data, selected }: NodeProps<NodeData>) {
  const { updateNodeData, removeNode, setSelectedNodeId } = useCanvasStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const playableMediaUrl = normalizePlayableMediaUrl(data.mediaUrl);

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
      updateNodeData(id, {
        mediaUrl: url,
        source: 'upload',
        status: 'completed' as const,
        label: file.name,
      });
    } catch {
      updateNodeData(id, { status: 'failed' as const });
    }
  }, [id, updateNodeData]);

  const statusBadge = () => {
    if (data.status === 'generating') return (
      <div className="absolute inset-0 bg-black/60 rounded-lg flex items-center justify-center z-10">
        <div className="flex items-center gap-2 text-sm text-orange-300">
          <div className="w-4 h-4 border-2 border-orange-400 border-t-transparent rounded-full animate-spin" />
          处理中...
        </div>
      </div>
    );
    if (data.status === 'failed') return (
      <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 text-xs z-10">
        失败
      </div>
    );
    if (data.source === 'ai_generated') return (
      <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 text-xs flex items-center gap-1 z-10">
        <Sparkles className="w-3 h-3" /> AI
      </div>
    );
    return null;
  };

  return (
    <div
      className={cn(
        'group relative rounded-xl border-2 bg-gray-900/95 backdrop-blur-sm shadow-lg transition-all duration-200 min-w-[240px]',
        selected ? 'border-orange-500 shadow-orange-500/20 shadow-xl' : 'border-gray-700 hover:border-gray-500'
      )}
      onClick={() => setSelectedNodeId(id)}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-orange-500 !border-2 !border-gray-900"
      />

      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700/50">
        <GripVertical className="w-3.5 h-3.5 text-gray-500 cursor-grab" />
        <Video className="w-3.5 h-3.5 text-orange-400" />
        <span className="text-xs font-medium text-orange-400 truncate max-w-[140px]">
          {data.label || '视频'}
        </span>
        <div className="flex-1" />
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
            className="p-1 rounded hover:bg-orange-500/20 text-orange-400"
            title="上传视频"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); removeNode(id); }}
            className="p-1 rounded hover:bg-red-500/20 text-red-400"
            title="删除"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative p-2">
        {statusBadge()}
        {playableMediaUrl ? (
          <video
            src={playableMediaUrl}
            controls
            className="w-full rounded-lg max-h-[240px]"
            preload="metadata"
          />
        ) : (
          <div
            onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
            className="flex flex-col items-center justify-center gap-2 py-8 px-4 border-2 border-dashed border-gray-700 rounded-lg cursor-pointer hover:border-orange-500/50 hover:bg-orange-500/5 transition-colors"
          >
            <Upload className="w-8 h-8 text-gray-600" />
            <span className="text-xs text-gray-500">点击上传视频</span>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        onChange={handleUpload}
        className="hidden"
      />

      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-orange-500 !border-2 !border-gray-900"
      />
    </div>
  );
}

export const VideoNode = memo(VideoNodeComponent);

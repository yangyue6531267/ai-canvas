'use client';

import { useCallback, useState, useEffect, useRef } from 'react';
import {
  Type, Image as ImageIcon, Video, Save, ArrowLeft,
  Loader2, Check, Settings, Cpu, Sparkles, Upload,
  PenLine, ImagePlus, Film, Plus, MessageSquare,
} from 'lucide-react';
import { useCanvasStore } from '@/stores/canvas-store';
import { cn } from '@/lib/utils';
import type { NodeType } from '@/types';
import Link from 'next/link';

export function Toolbar() {
  const { addNode, boardName, setBoardName, isDirty, saveBoard } = useCanvasStore();
  const [saving, setSaving] = useState(false);
  const [aiModel, setAiModel] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/settings')
      .then((r) => r.json())
      .then((data) => {
        if (data?.image?.model) setAiModel(data.image.model);
        else if (data?.text?.model) setAiModel(data.text.model);
      })
      .catch(() => {});
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    await saveBoard();
    setSaving(false);
  }, [saveBoard]);

  const handleAddTextForImage = useCallback(() => {
    const x = 150 + Math.random() * 300;
    const y = 150 + Math.random() * 200;
    addNode('text', { x, y }, { content: '', label: '输入描述' });
  }, [addNode]);

  const handleAddImageNode = useCallback(() => {
    const x = 150 + Math.random() * 300;
    const y = 150 + Math.random() * 200;
    addNode('image', { x, y });
  }, [addNode]);

  const handleAddVideoNode = useCallback(() => {
    const x = 150 + Math.random() * 300;
    const y = 150 + Math.random() * 200;
    addNode('video', { x, y });
  }, [addNode]);

  const handleAddChatNode = useCallback(() => {
    const x = 150 + Math.random() * 300;
    const y = 150 + Math.random() * 200;
    addNode('chat', { x, y }, { label: 'AI 对话', content: '' });
  }, [addNode]);

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const x = 150 + Math.random() * 300;
    const y = 150 + Math.random() * 200;
    const nodeType: NodeType = isVideo ? 'video' : 'image';
    const nodeId = addNode(nodeType, { x, y }, { label: file.name, status: 'generating' as any });

    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      if (!res.ok) throw new Error();
      const { url } = await res.json();
      useCanvasStore.getState().updateNodeData(nodeId, {
        mediaUrl: url, source: 'upload', status: 'completed', label: file.name,
      });
    } catch {
      useCanvasStore.getState().updateNodeData(nodeId, { status: 'failed' });
    }
    e.target.value = '';
  }, [addNode]);

  const actions = [
    {
      icon: Sparkles, label: '文生图', desc: '写描述 → 生成图片',
      color: 'from-blue-500 to-indigo-500', onClick: handleAddTextForImage,
    },
    {
      icon: ImagePlus, label: '上传图片', desc: '上传后可生成变体',
      color: 'from-purple-500 to-pink-500', onClick: handleAddImageNode,
    },
    {
      icon: MessageSquare, label: 'AI 对话', desc: '与 AI 实时对话',
      color: 'from-emerald-500 to-teal-500', onClick: handleAddChatNode,
    },
    {
      icon: Upload, label: '上传文件', desc: '图片或视频',
      color: 'from-gray-500 to-gray-600', onClick: () => fileRef.current?.click(),
    },
  ];

  return (
    <div className="absolute top-4 left-4 right-4 z-50 flex items-center gap-3 pointer-events-none">
      {/* Left: Back + Name */}
      <div className="flex items-center gap-2 bg-gray-900/90 backdrop-blur-md border border-gray-700 rounded-xl px-3 py-2 shadow-xl pointer-events-auto">
        <Link href="/" className="p-1.5 rounded-lg hover:bg-gray-700 text-gray-400 transition-colors" title="返回首页">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="w-px h-6 bg-gray-700" />
        <input
          type="text"
          value={boardName}
          onChange={(e) => setBoardName(e.target.value)}
          className="bg-transparent text-sm font-medium text-gray-200 outline-none w-[160px] px-2"
          placeholder="画布名称"
        />
      </div>

      {/* Center: Action buttons */}
      <div className="flex items-center gap-1.5 bg-gray-900/90 backdrop-blur-md border border-gray-700 rounded-xl px-2 py-1.5 shadow-xl pointer-events-auto">
        {actions.map(({ icon: Icon, label, desc, color, onClick }) => (
          <button
            key={label}
            onClick={onClick}
            className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-white/5 transition-all group"
            title={desc}
          >
            <div className={cn('w-6 h-6 rounded-md bg-gradient-to-br flex items-center justify-center', color)}>
              <Icon className="w-3.5 h-3.5 text-white" />
            </div>
            <div className="text-left">
              <div className="text-xs font-medium text-gray-200 leading-tight">{label}</div>
              <div className="text-[9px] text-gray-500 leading-tight hidden sm:block">{desc}</div>
            </div>
          </button>
        ))}
        <input ref={fileRef} type="file" accept="image/*,video/*" onChange={handleUpload} className="hidden" />
      </div>

      <div className="flex-1" />

      {/* Right: Status + Settings */}
      <div className="flex items-center gap-2 pointer-events-auto">
        {aiModel && (
          <div className="flex items-center gap-1.5 px-2.5 py-2 bg-gray-900/90 backdrop-blur-md border border-gray-700 rounded-xl shadow-xl">
            <Cpu className="w-3 h-3 text-green-400" />
            <span className="text-[10px] text-gray-400 font-mono">{aiModel}</span>
          </div>
        )}
        <Link
          href="/settings"
          className="p-2 bg-gray-900/90 backdrop-blur-md border border-gray-700 rounded-xl shadow-xl hover:bg-gray-800 text-gray-400 transition-colors"
          title="AI 配置"
        >
          <Settings className="w-4 h-4" />
        </Link>
        <div className="flex items-center gap-2 bg-gray-900/90 backdrop-blur-md border border-gray-700 rounded-xl px-3 py-2 shadow-xl">
          {isDirty ? (
            <span className="text-xs text-yellow-400/70">未保存</span>
          ) : (
            <span className="text-xs text-green-400/70 flex items-center gap-1">
              <Check className="w-3 h-3" /> 已保存
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-gray-300 hover:bg-gray-700 transition-colors disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            保存
          </button>
        </div>
      </div>
    </div>
  );
}

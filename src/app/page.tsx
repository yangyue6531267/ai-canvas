'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Trash2,
  LayoutDashboard,
  Clock,
  Layers,
  Sparkles,
  Settings,
  Cpu,
  ScrollText,
} from 'lucide-react';
import Link from 'next/link';

interface Board {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  _count: { nodes: number; edges: number };
}

export default function HomePage() {
  const router = useRouter();
  const [boards, setBoards] = useState<Board[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [aiModel, setAiModel] = useState('');

  const fetchBoards = useCallback(async () => {
    try {
      const res = await fetch('/api/boards');
      if (res.ok) {
        const data = await res.json();
        setBoards(data);
      }
    } catch (err) {
      console.error('Failed to fetch boards:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBoards();
    fetch('/api/settings')
      .then((r) => r.json())
      .then((data) => {
        if (data?.image?.model) setAiModel(data.image.model);
        else if (data?.text?.model) setAiModel(data.text.model);
      })
      .catch(() => {});
  }, [fetchBoards]);

  const createBoard = async () => {
    setCreating(true);
    try {
      const res = await fetch('/api/boards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '新画布' }),
      });
      if (res.ok) {
        const board = await res.json();
        router.push(`/board/${board.id}`);
      }
    } catch (err) {
      console.error('Failed to create board:', err);
    } finally {
      setCreating(false);
    }
  };

  const deleteBoard = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('确定删除此画布？')) return;
    try {
      await fetch(`/api/boards/${id}`, { method: 'DELETE' });
      setBoards((prev) => prev.filter((b) => b.id !== id));
    } catch (err) {
      console.error('Failed to delete board:', err);
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return '刚刚';
    if (mins < 60) return `${mins} 分钟前`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} 小时前`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} 天前`;
    return date.toLocaleDateString('zh-CN');
  };

  return (
    <div className="min-h-screen bg-gray-950">
      <div className="max-w-6xl mx-auto px-6 py-12">
        <div className="flex items-center justify-between mb-12">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">AI Canvas</h1>
              <p className="text-sm text-gray-500">创作工作流画布</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {aiModel && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-800/50 border border-gray-800">
                <Cpu className="w-3 h-3 text-green-400" />
                <span className="text-xs text-gray-400 font-mono">{aiModel}</span>
              </div>
            )}
            <Link
              href="/storyboard"
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-500/10 border border-teal-500/20 text-sm text-teal-200 hover:bg-teal-500/15 hover:border-teal-400/30 transition-all"
            >
              <ScrollText className="w-4 h-4" />
              小说转分镜
            </Link>
            <Link
              href="/settings"
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gray-800 border border-gray-700 text-sm text-gray-300 hover:bg-gray-750 hover:border-gray-600 transition-all"
            >
              <Settings className="w-4 h-4" />
              AI 配置
            </Link>
            <button
              onClick={createBoard}
              disabled={creating}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-sm font-medium text-white shadow-lg shadow-indigo-500/20 hover:from-indigo-500 hover:to-purple-500 transition-all disabled:opacity-50"
            >
              {creating ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              新建画布
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <div className="w-8 h-8 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
          </div>
        ) : boards.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-20 h-20 rounded-2xl bg-gray-800/50 flex items-center justify-center mb-6">
              <LayoutDashboard className="w-10 h-10 text-gray-600" />
            </div>
            <h2 className="text-xl font-semibold text-gray-400 mb-2">还没有画布</h2>
            <p className="text-sm text-gray-600 mb-6">
              创建你的第一个 AI 创作画布，开始可视化工作流
            </p>
            <button
              onClick={createBoard}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
            >
              <Plus className="w-4 h-4" />
              创建第一个画布
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {boards.map((board) => (
              <div
                key={board.id}
                onClick={() => router.push(`/board/${board.id}`)}
                className="group relative rounded-xl border border-gray-800 bg-gray-900/50 hover:bg-gray-900 hover:border-gray-700 transition-all cursor-pointer overflow-hidden"
              >
                <div className="h-32 bg-gradient-to-br from-gray-800/50 to-gray-900 flex items-center justify-center">
                  <LayoutDashboard className="w-8 h-8 text-gray-700" />
                </div>

                <div className="p-4">
                  <h3 className="font-semibold text-gray-200 mb-2 truncate">
                    {board.name}
                  </h3>
                  <div className="flex items-center gap-4 text-xs text-gray-500">
                    <span className="flex items-center gap-1">
                      <Layers className="w-3 h-3" />
                      {board._count.nodes} 节点
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDate(board.updatedAt)}
                    </span>
                  </div>
                </div>

                <button
                  onClick={(e) => deleteBoard(e, board.id)}
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-gray-900/80 text-gray-500 opacity-0 group-hover:opacity-100 hover:bg-red-500/20 hover:text-red-400 transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

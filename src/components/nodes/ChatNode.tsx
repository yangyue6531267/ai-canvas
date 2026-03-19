'use client';

import { memo, useState, useCallback, useRef, useEffect } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { NodeResizer } from '@reactflow/node-resizer';
import {
  MessageSquare,
  Trash2,
  GripVertical,
  Send,
  Loader2,
  RotateCcw,
  Link2,
  User,
  Bot,
} from 'lucide-react';
import { useCanvasStore } from '@/stores/canvas-store';
import { cn } from '@/lib/utils';
import type { NodeData, ChatMessage } from '@/types';
import { nanoid } from 'nanoid';

const MIN_CHAT_NODE_WIDTH = 320;
const MIN_CHAT_NODE_HEIGHT = 300;
const MAX_CHAT_NODE_WIDTH = 640;
const MAX_CHAT_NODE_HEIGHT = 800;

function ChatNodeComponent({ id, data, selected }: NodeProps<NodeData>) {
  const { updateNodeData, removeNode, setSelectedNodeId, nodes, edges } = useCanvasStore();
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const messages: ChatMessage[] = (data.meta?.messages as ChatMessage[]) || [];

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, scrollToBottom]);

  // Gather context from connected nodes (incoming edges)
  const getContextContents = useCallback(() => {
    const incomingEdges = edges.filter((e) => e.target === id);
    const contextContents: { label: string; content: string; type: string }[] = [];

    for (const edge of incomingEdges) {
      const sourceNode = nodes.find((n) => n.id === edge.source);
      if (sourceNode?.data) {
        contextContents.push({
          label: sourceNode.data.label || '',
          content: sourceNode.data.content || '',
          type: sourceNode.data.type || 'text',
        });
      }
    }

    return contextContents;
  }, [id, edges, nodes]);

  const connectedCount = edges.filter((e) => e.target === id).length;

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || isStreaming) return;

    const userMsg: ChatMessage = {
      id: nanoid(8),
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const newMessages = [...messages, userMsg];
    updateNodeData(id, { meta: { ...data.meta, messages: newMessages } });
    setInput('');

    const assistantMsg: ChatMessage = {
      id: nanoid(8),
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };

    const messagesWithAssistant = [...newMessages, assistantMsg];
    updateNodeData(id, { meta: { ...data.meta, messages: messagesWithAssistant } });

    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const contextContents = getContextContents();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map((m) => ({ role: m.role, content: m.content })),
          nodeId: id,
          boardId: data.boardId,
          contextContents: contextContents.length > 0 ? contextContents : undefined,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: '请求失败' }));
        assistantMsg.content = `❌ ${err.error || '请求失败'}`;
        updateNodeData(id, {
          meta: { ...data.meta, messages: [...newMessages, assistantMsg] },
        });
        setIsStreaming(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setIsStreaming(false);
        return;
      }

      const decoder = new TextDecoder();
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') continue;

          try {
            const parsed = JSON.parse(payload);
            if (parsed.content) {
              accumulated += parsed.content;
              assistantMsg.content = accumulated;
              updateNodeData(id, {
                meta: { ...data.meta, messages: [...newMessages, { ...assistantMsg }] },
              });
            }
          } catch {
            // skip
          }
        }
      }

      reader.releaseLock();
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        assistantMsg.content = `❌ ${err.message || '对话失败'}`;
        updateNodeData(id, {
          meta: { ...data.meta, messages: [...newMessages, assistantMsg] },
        });
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [input, isStreaming, messages, id, data, updateNodeData, getContextContents]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  const handleClearChat = useCallback(() => {
    updateNodeData(id, { meta: { ...data.meta, messages: [] } });
  }, [id, data.meta, updateNodeData]);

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
        selected
          ? 'border-emerald-500 shadow-emerald-500/20 shadow-xl'
          : 'border-gray-700 hover:border-gray-500'
      )}
      onClick={() => setSelectedNodeId(id)}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={MIN_CHAT_NODE_WIDTH}
        minHeight={MIN_CHAT_NODE_HEIGHT}
        maxWidth={MAX_CHAT_NODE_WIDTH}
        maxHeight={MAX_CHAT_NODE_HEIGHT}
        lineClassName="!border-emerald-400/60"
        handleClassName="!h-3 !w-3 !rounded-full !border-2 !border-gray-950 !bg-emerald-400"
        onResizeEnd={handleResizeEnd}
      />

      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-emerald-500 !border-2 !border-gray-900"
      />

      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700/50">
        <GripVertical className="w-3.5 h-3.5 text-gray-500 cursor-grab" />
        <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
        <span className="text-xs font-medium text-emerald-400">AI 对话</span>
        {connectedCount > 0 && (
          <span className="flex items-center gap-1 text-[10px] text-emerald-300/60 bg-emerald-500/10 px-1.5 py-0.5 rounded-full">
            <Link2 className="w-2.5 h-2.5" />
            {connectedCount} 个上下文
          </span>
        )}
        <div className="flex-1" />
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleClearChat();
          }}
          className="p-1 rounded hover:bg-gray-700/50 text-gray-500 hover:text-gray-300 opacity-0 group-hover:opacity-100 transition-all"
          title="清空对话"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            removeNode(id);
          }}
          className="p-1 rounded hover:bg-red-500/20 text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"
          title="删除"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Messages */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 space-y-3 nowheel">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center mb-3">
              <MessageSquare className="w-5 h-5 text-emerald-400/50" />
            </div>
            <p className="text-xs text-gray-500">
              开始与 AI 对话
            </p>
            <p className="text-[10px] text-gray-600 mt-1">
              连接其他节点可自动引入上下文
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                'flex gap-2',
                msg.role === 'user' ? 'justify-end' : 'justify-start'
              )}
            >
              {msg.role === 'assistant' && (
                <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-3 h-3 text-emerald-400" />
                </div>
              )}
              <div
                className={cn(
                  'max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed',
                  msg.role === 'user'
                    ? 'bg-blue-600/20 text-blue-100 border border-blue-500/20'
                    : 'bg-gray-800/80 text-gray-200 border border-gray-700/50'
                )}
              >
                <div className="whitespace-pre-wrap break-words">
                  {msg.content || (
                    <span className="inline-flex items-center gap-1 text-gray-500">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      思考中...
                    </span>
                  )}
                </div>
              </div>
              {msg.role === 'user' && (
                <div className="w-5 h-5 rounded-full bg-blue-500/20 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-3 h-3 text-blue-400" />
                </div>
              )}
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="px-3 pb-3 pt-1 border-t border-gray-700/50">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入消息... (Enter 发送)"
            rows={1}
            className="flex-1 resize-none bg-gray-800/60 border border-gray-700/50 rounded-lg px-3 py-2 text-xs text-gray-200 outline-none placeholder:text-gray-600 focus:border-emerald-500/50 transition-colors nowheel"
            style={{ maxHeight: 80 }}
          />
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleSend();
            }}
            disabled={!input.trim() || isStreaming}
            className={cn(
              'p-2 rounded-lg transition-all shrink-0',
              input.trim() && !isStreaming
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-gray-800 text-gray-600 cursor-not-allowed'
            )}
          >
            {isStreaming ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-emerald-500 !border-2 !border-gray-900"
      />
    </div>
  );
}

export const ChatNode = memo(ChatNodeComponent);

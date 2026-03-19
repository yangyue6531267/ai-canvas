export type NodeType = 'text' | 'image' | 'video' | 'chat';
export type NodeSource = 'manual' | 'upload' | 'ai_generated' | 'copy';
export type NodeStatus = 'idle' | 'generating' | 'completed' | 'failed';
export type EdgeType = 'reference' | 'generate_from' | 'variation_of';

export interface BoardData {
  id: string;
  name: string;
  thumbnail?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NodeData {
  id: string;
  boardId: string;
  type: NodeType;
  label: string;
  content: string;
  mediaUrl?: string | null;
  posX: number;
  posY: number;
  width?: number | null;
  height?: number | null;
  source: NodeSource;
  status: NodeStatus;
  meta: Record<string, unknown>;
}

export interface EdgeData {
  id: string;
  boardId: string;
  sourceId: string;
  targetId: string;
  edgeType: EdgeType;
  label?: string | null;
}

export const EDGE_TYPE_CONFIG: Record<EdgeType, { color: string; label: string }> = {
  reference: { color: '#6b7280', label: '引用' },
  generate_from: { color: '#22c55e', label: '生成自' },
  variation_of: { color: '#eab308', label: '变体' },
};

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
}

export const NODE_TYPE_CONFIG: Record<NodeType, { color: string; label: string; icon: string }> = {
  text: { color: '#3b82f6', label: '文本', icon: 'Type' },
  image: { color: '#a855f7', label: '图片', icon: 'Image' },
  video: { color: '#f97316', label: '视频', icon: 'Video' },
  chat: { color: '#10b981', label: '对话', icon: 'MessageSquare' },
};

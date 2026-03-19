import { create } from 'zustand';
import {
  Node,
  Edge,
  OnNodesChange,
  OnEdgesChange,
  OnConnect,
  applyNodeChanges,
  applyEdgeChanges,
  Connection,
  MarkerType,
} from 'reactflow';
import { nanoid } from 'nanoid';
import type { NodeData, NodeType, EdgeType, NodeStatus } from '@/types';

const DEFAULT_TEXT_NODE_WIDTH = 320;
const DEFAULT_TEXT_NODE_HEIGHT = 260;
const DEFAULT_CHAT_NODE_WIDTH = 380;
const DEFAULT_CHAT_NODE_HEIGHT = 420;

interface CanvasState {
  boardId: string;
  boardName: string;
  nodes: Node[];
  edges: Edge[];
  selectedNodeId: string | null;
  isDirty: boolean;

  setBoardId: (id: string) => void;
  setBoardName: (name: string) => void;
  setSelectedNodeId: (id: string | null) => void;

  onNodesChange: OnNodesChange;
  onEdgesChange: OnEdgesChange;
  onConnect: OnConnect;

  addNode: (type: NodeType, position: { x: number; y: number }, data?: Partial<NodeData>) => string;
  updateNodeData: (id: string, data: Partial<NodeData>) => void;
  updateNodeStatus: (id: string, status: NodeStatus) => void;
  removeNode: (id: string) => void;
  removeEdge: (id: string) => void;

  addEdge: (sourceId: string, targetId: string, edgeType: EdgeType) => string;

  loadBoard: (boardId: string) => Promise<void>;
  saveBoard: () => Promise<void>;
  clearCanvas: () => void;

  setNodes: (nodes: Node[]) => void;
  setEdges: (edges: Edge[]) => void;
}

const EDGE_COLORS: Record<EdgeType, string> = {
  reference: '#6b7280',
  generate_from: '#22c55e',
  variation_of: '#eab308',
};

const EDGE_LABELS: Record<EdgeType, string> = {
  reference: '引用',
  generate_from: '生成自',
  variation_of: '变体',
};

function resolveNodeSize(type: NodeType, width?: number | null, height?: number | null) {
  if (type === 'text') {
    return {
      width: width ?? DEFAULT_TEXT_NODE_WIDTH,
      height: height ?? DEFAULT_TEXT_NODE_HEIGHT,
    };
  }

  if (type === 'chat') {
    return {
      width: width ?? DEFAULT_CHAT_NODE_WIDTH,
      height: height ?? DEFAULT_CHAT_NODE_HEIGHT,
    };
  }

  return {
    width: width ?? null,
    height: height ?? null,
  };
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  boardId: '',
  boardName: 'Untitled Board',
  nodes: [],
  edges: [],
  selectedNodeId: null,
  isDirty: false,

  setBoardId: (id) => set({ boardId: id }),
  setBoardName: (name) => set({ boardName: name, isDirty: true }),
  setSelectedNodeId: (id) => set({ selectedNodeId: id }),

  onNodesChange: (changes) => {
    set({
      nodes: applyNodeChanges(changes, get().nodes),
      isDirty: true,
    });
  },

  onEdgesChange: (changes) => {
    set({
      edges: applyEdgeChanges(changes, get().edges),
      isDirty: true,
    });
  },

  onConnect: (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    const edgeType: EdgeType = 'reference';
    get().addEdge(connection.source, connection.target, edgeType);
  },

  addNode: (type, position, data) => {
    const id = `node_${nanoid(10)}`;
    const size = resolveNodeSize(type, data?.width, data?.height);
    const nodeData: NodeData = {
      id,
      boardId: get().boardId,
      type,
      label: data?.label || '',
      content: data?.content || '',
      mediaUrl: data?.mediaUrl || null,
      posX: position.x,
      posY: position.y,
      width: size.width,
      height: size.height,
      source: data?.source || 'manual',
      status: data?.status || 'idle',
      meta: data?.meta || {},
    };

    const newNode: Node = {
      id,
      type: `${type}Node`,
      position,
      data: nodeData,
      width: size.width || undefined,
      height: size.height || undefined,
      style: size.width || size.height ? {
        width: size.width || undefined,
        height: size.height || undefined,
      } : undefined,
    };

    set({
      nodes: [...get().nodes, newNode],
      isDirty: true,
    });

    return id;
  },

  updateNodeData: (id, data) => {
    const nodes: Node[] = get().nodes.map((node) => {
      if (node.id !== id) {
        return node;
      }

      const width = data.width ?? node.width ?? undefined;
      const height = data.height ?? node.height ?? undefined;
      const shouldSyncStyleSize = data.width !== undefined || data.height !== undefined;

      return {
        ...node,
        width,
        height,
        style: shouldSyncStyleSize
          ? {
              ...(node.style ?? {}),
              width,
              height,
            }
          : node.style,
        data: { ...node.data, ...data },
      };
    });

    set({
      nodes,
      isDirty: true,
    });
  },

  updateNodeStatus: (id, status) => {
    set({
      nodes: get().nodes.map((node) =>
        node.id === id
          ? { ...node, data: { ...node.data, status } }
          : node
      ),
      isDirty: true,
    });
  },

  removeNode: (id) => {
    set({
      nodes: get().nodes.filter((n) => n.id !== id),
      edges: get().edges.filter((e) => e.source !== id && e.target !== id),
      selectedNodeId: get().selectedNodeId === id ? null : get().selectedNodeId,
      isDirty: true,
    });
  },

  removeEdge: (id) => {
    set({
      edges: get().edges.filter((e) => e.id !== id),
      isDirty: true,
    });
  },

  addEdge: (sourceId, targetId, edgeType) => {
    const id = `edge_${nanoid(10)}`;
    const existing = get().edges.find(
      (e) => e.source === sourceId && e.target === targetId
    );
    if (existing) return existing.id;

    const newEdge: Edge = {
      id,
      source: sourceId,
      target: targetId,
      type: 'customEdge',
      data: { edgeType, label: EDGE_LABELS[edgeType] },
      style: { stroke: EDGE_COLORS[edgeType], strokeWidth: 2 },
      markerEnd: { type: MarkerType.ArrowClosed, color: EDGE_COLORS[edgeType] },
      animated: edgeType === 'generate_from',
    };

    set({
      edges: [...get().edges, newEdge],
      isDirty: true,
    });

    return id;
  },

  loadBoard: async (boardId) => {
    try {
      const res = await fetch(`/api/boards/${boardId}`);
      if (!res.ok) throw new Error('Failed to load board');
      const board = await res.json();

      const rfNodes: Node[] = board.nodes.map((n: NodeData & { meta: string }) => {
        const size = resolveNodeSize(n.type, n.width, n.height);
        return {
          id: n.id,
          type: `${n.type}Node`,
          position: { x: n.posX, y: n.posY },
          width: size.width || undefined,
          height: size.height || undefined,
          style: size.width || size.height ? {
            width: size.width || undefined,
            height: size.height || undefined,
          } : undefined,
          data: {
            ...n,
            width: size.width,
            height: size.height,
            meta: typeof n.meta === 'string' ? JSON.parse(n.meta) : n.meta,
          },
        };
      });

      const rfEdges: Edge[] = board.edges.map((e: { id: string; sourceId: string; targetId: string; edgeType: EdgeType; label?: string }) => ({
        id: e.id,
        source: e.sourceId,
        target: e.targetId,
        type: 'customEdge',
        data: { edgeType: e.edgeType, label: e.label || EDGE_LABELS[e.edgeType as EdgeType] },
        style: { stroke: EDGE_COLORS[e.edgeType as EdgeType], strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: EDGE_COLORS[e.edgeType as EdgeType] },
        animated: e.edgeType === 'generate_from',
      }));

      set({
        boardId,
        boardName: board.name,
        nodes: rfNodes,
        edges: rfEdges,
        isDirty: false,
        selectedNodeId: null,
      });
    } catch (err) {
      console.error('Load board error:', err);
    }
  },

  saveBoard: async () => {
    const { boardId, boardName, nodes, edges } = get();
    if (!boardId) return;

    try {
      await fetch(`/api/boards/${boardId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: boardName,
          nodes: nodes.map((n) => ({
            id: n.id,
            type: n.data.type,
            label: n.data.label || '',
            content: n.data.content || '',
            mediaUrl: n.data.mediaUrl || null,
            posX: n.position.x,
            posY: n.position.y,
            width: n.data.width || null,
            height: n.data.height || null,
            source: n.data.source || 'manual',
            status: n.data.status === 'generating' ? 'idle' : (n.data.status || 'idle'),
            meta: JSON.stringify(n.data.meta || {}),
          })),
          edges: edges.map((e) => ({
            id: e.id,
            sourceId: e.source,
            targetId: e.target,
            edgeType: e.data?.edgeType || 'reference',
            label: e.data?.label || null,
          })),
        }),
      });
      set({ isDirty: false });
    } catch (err) {
      console.error('Save board error:', err);
    }
  },

  clearCanvas: () => set({ nodes: [], edges: [], selectedNodeId: null, isDirty: true }),

  setNodes: (nodes) => set({ nodes }),
  setEdges: (edges) => set({ edges }),
}));

'use client';

import { useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { Canvas } from '@/components/canvas/Canvas';
import { Toolbar } from '@/components/panels/Toolbar';
import { NodePanel } from '@/components/panels/NodePanel';
import { useCanvasStore } from '@/stores/canvas-store';

export default function BoardPage() {
  const params = useParams();
  const boardId = params.id as string;
  const { loadBoard, boardName } = useCanvasStore();

  useEffect(() => {
    if (boardId) {
      loadBoard(boardId);
    }
  }, [boardId, loadBoard]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const { isDirty } = useCanvasStore.getState();
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        useCanvasStore.getState().saveBoard();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="w-screen h-screen bg-gray-950 overflow-hidden relative">
      <Toolbar />
      <Canvas />
      <NodePanel />
    </div>
  );
}

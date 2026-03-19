'use client';

import { memo } from 'react';
import {
  EdgeProps,
  getBezierPath,
  EdgeLabelRenderer,
} from 'reactflow';
import { X } from 'lucide-react';
import { useCanvasStore } from '@/stores/canvas-store';

function CustomEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  data,
}: EdgeProps) {
  const { removeEdge } = useCanvasStore();

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  return (
    <>
      <path
        id={id}
        style={style}
        className="react-flow__edge-path"
        d={edgePath}
        strokeLinecap="round"
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
          }}
          className="group flex items-center gap-1"
        >
          {data?.label && (
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-800 border border-gray-600 text-gray-300 whitespace-nowrap"
              style={{ borderColor: style?.stroke as string }}
            >
              {data.label}
            </span>
          )}
          <button
            onClick={() => removeEdge(id)}
            className="hidden group-hover:flex w-4 h-4 items-center justify-center rounded-full bg-red-500/80 text-white hover:bg-red-500"
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const CustomEdge = memo(CustomEdgeComponent);

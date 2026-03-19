import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const board = await prisma.board.findUnique({
      where: { id: params.id },
      include: {
        nodes: { orderBy: { createdAt: 'asc' } },
        edges: true,
      },
    });
    if (!board) {
      return NextResponse.json({ error: 'Board not found' }, { status: 404 });
    }
    return NextResponse.json(board);
  } catch (error) {
    console.error('GET board error:', error);
    return NextResponse.json({ error: 'Failed to fetch board' }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const body = await req.json();

    await prisma.$transaction(async (tx) => {
      await tx.board.update({
        where: { id: params.id },
        data: { name: body.name },
      });

      if (body.nodes) {
        await tx.node.deleteMany({ where: { boardId: params.id } });
        if (body.nodes.length > 0) {
          await tx.node.createMany({
            data: body.nodes.map((n: any) => ({
              id: n.id,
              boardId: params.id,
              type: n.type,
              label: n.label || '',
              content: n.content || '',
              mediaUrl: n.mediaUrl || null,
              posX: n.posX,
              posY: n.posY,
              width: n.width || null,
              height: n.height || null,
              source: n.source || 'manual',
              status: n.status || 'idle',
              meta: n.meta || '{}',
            })),
          });
        }
      }

      if (body.edges) {
        await tx.edge.deleteMany({ where: { boardId: params.id } });
        if (body.edges.length > 0) {
          await tx.edge.createMany({
            data: body.edges.map((e: any) => ({
              id: e.id,
              boardId: params.id,
              sourceId: e.sourceId,
              targetId: e.targetId,
              edgeType: e.edgeType || 'reference',
              label: e.label || null,
            })),
          });
        }
      }
    });

    const updated = await prisma.board.findUnique({
      where: { id: params.id },
      include: { nodes: true, edges: true },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('PUT board error:', error);
    return NextResponse.json({ error: 'Failed to update board' }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await prisma.board.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE board error:', error);
    return NextResponse.json({ error: 'Failed to delete board' }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const boards = await prisma.board.findMany({
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { nodes: true, edges: true } },
      },
    });
    return NextResponse.json(boards);
  } catch (error) {
    console.error('GET boards error:', error);
    return NextResponse.json({ error: 'Failed to fetch boards' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const board = await prisma.board.create({
      data: {
        name: body.name || 'Untitled Board',
      },
    });
    return NextResponse.json(board, { status: 201 });
  } catch (error) {
    console.error('POST board error:', error);
    return NextResponse.json({ error: 'Failed to create board' }, { status: 500 });
  }
}

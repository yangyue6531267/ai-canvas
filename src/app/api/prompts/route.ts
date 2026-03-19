import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { DEFAULT_TEMPLATES } from '@/lib/prompt-templates';

async function ensureDefaults() {
  const count = await prisma.promptTemplate.count({ where: { isBuiltIn: true } });
  if (count > 0) return;

  for (const t of DEFAULT_TEMPLATES) {
    await prisma.promptTemplate.create({ data: t });
  }
}

export async function GET() {
  try {
    await ensureDefaults();
    const templates = await prisma.promptTemplate.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return NextResponse.json(templates);
  } catch (error) {
    console.error('GET prompts error:', error);
    return NextResponse.json({ error: 'Failed to fetch prompts' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const template = await prisma.promptTemplate.create({
      data: {
        name: body.name || '新模板',
        category: body.category || 'general',
        description: body.description || '',
        systemPrompt: body.systemPrompt || '',
        promptTemplate: body.promptTemplate || '',
        negativePrompt: body.negativePrompt || '',
        stylePrefix: body.stylePrefix || '',
        enabled: body.enabled ?? true,
        isBuiltIn: false,
        sortOrder: body.sortOrder ?? 99,
      },
    });
    return NextResponse.json(template);
  } catch (error) {
    console.error('POST prompts error:', error);
    return NextResponse.json({ error: 'Failed to create prompt' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    }

    const updated = await prisma.promptTemplate.update({
      where: { id: body.id },
      data: {
        name: body.name,
        category: body.category,
        description: body.description,
        systemPrompt: body.systemPrompt,
        promptTemplate: body.promptTemplate,
        negativePrompt: body.negativePrompt,
        stylePrefix: body.stylePrefix,
        enabled: body.enabled,
        sortOrder: body.sortOrder,
      },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error('PUT prompts error:', error);
    return NextResponse.json({ error: 'Failed to update prompt' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    }

    const existing = await prisma.promptTemplate.findUnique({ where: { id } });
    if (existing?.isBuiltIn) {
      await prisma.promptTemplate.update({
        where: { id },
        data: { enabled: false },
      });
      return NextResponse.json({ message: '内置模板已禁用（不可删除）' });
    }

    await prisma.promptTemplate.delete({ where: { id } });
    return NextResponse.json({ message: '已删除' });
  } catch (error) {
    console.error('DELETE prompts error:', error);
    return NextResponse.json({ error: 'Failed to delete prompt' }, { status: 500 });
  }
}

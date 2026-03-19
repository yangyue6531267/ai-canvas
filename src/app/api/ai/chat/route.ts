import { prisma } from '@/lib/prisma';
import { normalizeProviderBaseUrl, resolveProviderRequestBaseUrl } from '@/lib/ai/provider-base-url';

async function getTextProviderConfig() {
  const row = await prisma.aiProvider.findUnique({ where: { id: 'text' } });
  if (!row || !row.enabled) return null;
  let extra: Record<string, any> = {};
  try { extra = JSON.parse(row.extraJson); } catch {}
  return {
    baseUrl: resolveProviderRequestBaseUrl(normalizeProviderBaseUrl(row.baseUrl, row.apiMode), row.apiMode),
    apiKey: row.apiKey,
    model: row.model,
    apiMode: row.apiMode,
    extra,
  };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { messages, nodeId, boardId, contextContents } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: '消息不能为空' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const config = await getTextProviderConfig();
    if (!config) {
      return new Response(JSON.stringify({ error: '文本 AI 未启用，请先在设置中配置' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (!config.baseUrl || !config.model) {
      return new Response(JSON.stringify({ error: '文本 AI 的 API 地址或模型未配置' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;

    // Build messages with context from connected nodes
    const apiMessages: any[] = [];

    // System prompt
    const systemPrompt = config.extra.systemPrompt || '你是一个有用的 AI 助手，在一个创作画布中与用户对话。请用中文回答。';
    apiMessages.push({ role: 'system', content: systemPrompt });

    // Inject context from connected nodes if available
    if (contextContents && Array.isArray(contextContents) && contextContents.length > 0) {
      const contextText = contextContents
        .map((c: { label: string; content: string; type: string }, i: number) =>
          `[${c.type === 'text' ? '文本' : c.type === 'image' ? '图片' : c.type === 'video' ? '视频' : ''}节点${i + 1}: ${c.label || '无标题'}]\n${c.content}`
        )
        .join('\n\n');
      apiMessages.push({
        role: 'system',
        content: `以下是画布中与当前对话节点相连的节点内容，供你参考：\n\n${contextText}`,
      });
    }

    // Chat history
    for (const msg of messages) {
      if (msg.role === 'user' || msg.role === 'assistant') {
        apiMessages.push({ role: msg.role, content: msg.content });
      }
    }

    const requestBody: Record<string, any> = {
      model: config.model,
      messages: apiMessages,
      stream: true,
    };

    if (config.extra.maxTokens) {
      requestBody.max_tokens = config.extra.maxTokens;
    } else {
      requestBody.max_tokens = 4096;
    }
    if (typeof config.extra.temperature === 'number') {
      requestBody.temperature = config.extra.temperature;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        'Authorization': `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (!res.ok) {
      const t = await res.text().catch(() => '');
      let msg: string;
      try {
        const j = JSON.parse(t);
        msg = j.error?.message || j.message || t;
      } catch { msg = t; }
      return new Response(JSON.stringify({ error: `API ${res.status}: ${msg.slice(0, 400)}` }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Stream the response back to the client
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const stream = new ReadableStream({
      async start(controller) {
        const reader = res.body?.getReader();
        if (!reader) {
          controller.close();
          return;
        }

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || !trimmed.startsWith('data:')) continue;
              const data = trimmed.slice(5).trim();
              if (data === '[DONE]') {
                controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                continue;
              }

              try {
                const parsed = JSON.parse(data);
                const delta = parsed.choices?.[0]?.delta?.content;
                if (typeof delta === 'string') {
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content: delta })}\n\n`));
                }
              } catch {
                // Non-JSON SSE line, skip
              }
            }
          }
        } catch (err) {
          console.error('[AI Chat] Stream error:', err);
        } finally {
          controller.close();
          reader.releaseLock();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  } catch (err: any) {
    console.error('AI chat error:', err);
    return new Response(JSON.stringify({ error: `对话失败: ${err.message || 'Unknown'}` }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

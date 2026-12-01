export interface StreamRequestOptions {
  url: string;
  body: Record<string, unknown>;
  signal?: AbortSignal;
  onChunk: (chunk: string, accumulated: string) => void;
}

export async function consumeSSEStream({
  url,
  body,
  signal,
  onChunk,
}: StreamRequestOptions): Promise<string> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('text/event-stream')) {
    const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || `请求失败（HTTP ${response.status}）`);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('浏览器不支持流式响应读取。');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;

      let parsed: { chunk?: string; done?: boolean; error?: string };
      try {
        parsed = JSON.parse(jsonStr);
      } catch {
        continue;
      }

      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.chunk) {
        accumulated += parsed.chunk;
        onChunk(parsed.chunk, accumulated);
      }
      if (parsed.done) {
        return accumulated;
      }
    }
  }

  return accumulated;
}

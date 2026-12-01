import dns from 'node:dns/promises';
import net from 'node:net';

export interface OpenAICompatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenAICompatStreamOptions {
  prompt?: string;
  systemPrompt?: string;
  messages?: OpenAICompatMessage[];
  baseUrl: string;
  apiKey: string;
  model: string;
  onChunk: (text: string) => void;
  signal?: AbortSignal;
}

export interface OpenAICompatTestOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  signal?: AbortSignal;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

function isBlockedIpv4(ip: string): boolean {
  const num = ipv4ToInt(ip);
  if (num === null) return true;

  const first = (num >>> 24) & 0xff;
  const second = (num >>> 16) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8 unspecified
  if (first === 10) return true; // 10.0.0.0/8 private
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
  if (first === 127) return true; // 127.0.0.0/8 loopback
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 private
  if (first === 192 && second === 0 && ((num >>> 8) & 0xff) === 0) return true; // 192.0.0.0/24 IETF
  if (first === 192 && second === 168) return true; // 192.168.0.0/16 private
  if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15 benchmark
  if (first >= 224) return true; // 224.0.0.0/4 multicast & reserved
  return false;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    return isBlockedIpv4(ip);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
    if (ip.startsWith('::ffff:')) {
      const suffix = ip.slice(7);
      if (net.isIP(suffix) === 4) {
        return isBlockedIpv4(suffix);
      }
      const hexParts = suffix.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const mappedIpv4 = `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
          return isBlockedIpv4(mappedIpv4);
        }
      }
      return true;
    }
    // Unique local fc00::/7 (fc.. or fd..), link-local fe80::/10 (fe8.. - feb..), multicast ff00::/8
    if (/^f[cd][0-9a-f]{2}:/.test(ip) || /^fe[89ab][0-9a-f]:/.test(ip) || /^ff[0-9a-f]{2}:/.test(ip)) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Validates and normalizes a user-supplied OpenAI-compatible Base URL into
 * a safe `/chat/completions` endpoint URL.
 */
export function normalizeOpenAIChatEndpoint(rawBaseUrl: string): string {
  const trimmed = rawBaseUrl.trim();
  if (!trimmed) {
    throw new Error('请配置第三方 OpenAI 兼容接口的 Base URL。');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Base URL 格式无效，请输入完整的 http:// 或 https:// 地址（例如 https://api.openai.com/v1）。');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Base URL 仅支持 https:// 或 http:// 协议。');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Base URL 不允许包含用户名或密码凭据。');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new Error('Base URL 缺少有效的主机名。');
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('不允许访问本机或内网保留地址，请填写公网可访问的 API Base URL。');
  }

  if (net.isIP(hostname) !== 0 && isBlockedIpAddress(hostname)) {
    throw new Error('不允许访问私有网段、回环地址或元数据服务地址。');
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (cleanPath.toLowerCase().endsWith('/chat/completions')) {
    parsed.pathname = cleanPath;
  } else {
    parsed.pathname = `${cleanPath}/chat/completions`;
  }
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

export async function assertSafeExternalEndpoint(rawBaseUrl: string): Promise<string> {
  const endpoint = normalizeOpenAIChatEndpoint(rawBaseUrl);
  const parsed = new URL(endpoint);
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (net.isIP(hostname) === 0) {
    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(hostname, { all: true });
    } catch {
      throw new Error(`无法解析接口域名（${hostname}），请检查 Base URL 是否拼写正确。`);
    }
    if (records.length === 0) {
      throw new Error(`域名（${hostname}）未返回有效的网络地址。`);
    }
    for (const rec of records) {
      if (isBlockedIpAddress(rec.address)) {
        throw new Error('目标域名解析到了私有或受限网络地址，已被安全策略拦截。');
      }
    }
  }

  return endpoint;
}

export function parseOpenAISSELine(rawLine: string): { content?: string; done?: boolean } {
  const line = rawLine.trim();
  if (!line || line.startsWith(':') || !line.startsWith('data:')) {
    return {};
  }

  const payloadStr = line.slice(5).trim();
  if (!payloadStr) return {};
  if (payloadStr === '[DONE]') {
    return { done: true };
  }

  try {
    const parsed = JSON.parse(payloadStr) as {
      choices?: Array<{
        delta?: { content?: string | null };
        message?: { content?: string | null };
        finish_reason?: string | null;
      }>;
      error?: { message?: string };
    };
    if (parsed.error?.message) {
      throw new Error(parsed.error.message);
    }
    const choice = parsed.choices?.[0];
    const delta = choice?.delta?.content ?? choice?.message?.content ?? '';
    if (typeof delta === 'string' && delta.length > 0) {
      return { content: delta };
    }
  } catch (err) {
    if (err instanceof Error && !(err instanceof SyntaxError)) {
      throw err;
    }
  }
  return {};
}

async function extractUpstreamError(response: Response): Promise<string> {
  const status = response.status;
  const rawText = await response.text().catch(() => '');
  let detail = '';
  try {
    const parsed = JSON.parse(rawText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string') {
      detail = parsed.error;
    } else if (parsed.error?.message) {
      detail = parsed.error.message;
    } else if (parsed.message) {
      detail = parsed.message;
    }
  } catch {
    detail = rawText.trim().slice(0, 240);
  }

  if (status === 401 || status === 403) {
    return `第三方接口鉴权失败（HTTP ${status}）：请检查 API Key 是否有效${detail ? `（${detail}）` : ''}。`;
  }
  if (status === 404) {
    return `第三方接口路径或模型不存在（HTTP 404）：请检查 Base URL（通常以 /v1 结尾）与模型名称${detail ? `（${detail}）` : ''}。`;
  }
  if (status === 429) {
    return `第三方接口触发限流或配额不足（HTTP 429）${detail ? `：${detail}` : '，请稍后重试。'}`;
  }
  return `第三方 OpenAI 兼容接口返回错误（HTTP ${status}）${detail ? `：${detail}` : ''}`;
}

export async function streamOpenAICompatibleContent(
  options: OpenAICompatStreamOptions
): Promise<string> {
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();

  if (!apiKey) {
    const err = new Error(
      '未提供第三方兼容接口的 API Key。请在模型设置面板中填写，或在服务端环境变量中配置 LLM_API_KEY。'
    ) as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  if (!model) {
    const err = new Error('请填写要调用的模型名称（例如 gpt-4o、deepseek-chat 等）。') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  const endpoint = await assertSafeExternalEndpoint(options.baseUrl);

  const chatMessages: OpenAICompatMessage[] = [];
  if (options.systemPrompt?.trim()) {
    chatMessages.push({ role: 'system', content: options.systemPrompt.trim() });
  }
  if (Array.isArray(options.messages) && options.messages.length > 0) {
    for (const msg of options.messages) {
      if (msg.content?.trim()) {
        chatMessages.push({ role: msg.role, content: msg.content });
      }
    }
  } else if (options.prompt?.trim()) {
    chatMessages.push({ role: 'user', content: options.prompt });
  }

  const requestBody: Record<string, unknown> = {
    model,
    messages: chatMessages,
    stream: true,
  };

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
      signal: options.signal,
      redirect: 'error',
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return '';
    }
    throw new Error(
      `无法连接到第三方接口（${new URL(endpoint).host}），请检查 Base URL 与网络连通性。`
    );
  }

  if (!response.ok) {
    throw new Error(await extractUpstreamError(response));
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  // Graceful fallback if an OpenAI-compatible gateway returns non-streaming JSON
  if (contentType.includes('application/json')) {
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string }; text?: string }>;
      error?: { message?: string };
    };
    if (payload.error?.message) {
      throw new Error(payload.error.message);
    }
    const text = payload.choices?.[0]?.message?.content ?? payload.choices?.[0]?.text ?? '';
    if (!text.trim()) {
      throw new Error('第三方接口未返回有效文本内容。');
    }
    options.onChunk(text);
    return text;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('第三方接口响应不支持流式读取。');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    if (options.signal?.aborted) {
      await reader.cancel().catch(() => {});
      break;
    }
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const parsed = parseOpenAISSELine(line);
      if (parsed.content) {
        fullText += parsed.content;
        options.onChunk(parsed.content);
      }
      if (parsed.done) {
        return fullText;
      }
    }
  }

  if (buffer.trim()) {
    const parsed = parseOpenAISSELine(buffer);
    if (parsed.content) {
      fullText += parsed.content;
      options.onChunk(parsed.content);
    }
  }

  if (!fullText.trim() && !options.signal?.aborted) {
    throw new Error('第三方模型未返回有效内容，请检查模型名称或稍后重试。');
  }

  return fullText;
}

export async function testOpenAICompatibleConnection(
  options: OpenAICompatTestOptions
): Promise<{ ok: true; endpointHost: string; model: string; latencyMs: number }> {
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();
  if (!apiKey) {
    throw new Error('请填写 API Key（或在服务端配置 LLM_API_KEY）后再测试连接。');
  }
  if (!model) {
    throw new Error('请填写模型名称后再测试连接。');
  }

  const endpoint = await assertSafeExternalEndpoint(options.baseUrl);
  const startedAt = Date.now();

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply OK' }],
        max_tokens: 8,
        stream: false,
      }),
      signal: options.signal,
      redirect: 'error',
    });
  } catch {
    throw new Error(
      `无法连接到第三方接口（${new URL(endpoint).host}），请检查 Base URL 与网络连通性。`
    );
  }

  if (!response.ok) {
    throw new Error(await extractUpstreamError(response));
  }

  return {
    ok: true,
    endpointHost: new URL(endpoint).host,
    model,
    latencyMs: Date.now() - startedAt,
  };
}

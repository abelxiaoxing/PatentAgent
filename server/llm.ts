import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  streamOpenAICompatibleContent,
  testOpenAICompatibleConnection,
  type OpenAICompatMessage,
} from './openaiCompat.ts';

export type ServerLlmProvider = 'openai_compatible' | 'gemini';
export type LlmChatMessage = OpenAICompatMessage;

export interface StreamGenerationOptions {
  prompt?: string;
  systemPrompt?: string;
  messages?: LlmChatMessage[];
  provider?: ServerLlmProvider;
  model?: string;
  thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  openaiBaseUrl?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  onChunk: (text: string) => void;
  signal?: AbortSignal;
}

const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

const GEMINI_4_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-4-carbon',
]);

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export function resolveModel(requested?: string): string {
  if (requested && ALLOWED_GEMINI_MODELS.has(requested)) {
    return requested;
  }
  const envModel = process.env.GEMINI_MODEL;
  if (envModel && ALLOWED_GEMINI_MODELS.has(envModel)) {
    return envModel;
  }
  return DEFAULT_GEMINI_MODEL;
}

function getSafeHost(rawUrl?: string): string | null {
  if (!rawUrl?.trim()) return null;
  try {
    return new URL(rawUrl.trim()).host;
  } catch {
    return null;
  }
}

function getSafeBaseUrlForDisplay(rawUrl?: string): string {
  if (!rawUrl?.trim()) return '';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getServerHealthStatus() {
  const hasGemini = Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()
  );
  const llmDefaultBaseUrl = getSafeBaseUrlForDisplay(process.env.LLM_BASE_URL);
  const llmApiKeyConfigured = Boolean(process.env.LLM_API_KEY?.trim());
  const llmDefaultModel = process.env.LLM_MODEL?.trim() || '';
  const hasAnyLlmEnv = Boolean(llmDefaultBaseUrl || llmApiKeyConfigured || llmDefaultModel);
  const hasLlmEnv = Boolean(llmDefaultBaseUrl && llmApiKeyConfigured);
  const geminiDefaultModel = resolveModel();

  const defaultProvider: ServerLlmProvider =
    hasAnyLlmEnv || !hasGemini ? 'openai_compatible' : 'gemini';

  return {
    status: 'ok',
    provider: defaultProvider,
    defaultProvider,
    defaultModel:
      defaultProvider === 'gemini' ? geminiDefaultModel : llmDefaultModel || geminiDefaultModel,
    configured: hasLlmEnv || hasGemini,
    llmConfigured: hasLlmEnv,
    llmBaseUrlConfigured: Boolean(llmDefaultBaseUrl),
    llmApiKeyConfigured,
    llmDefaultBaseUrl,
    llmDefaultHost: getSafeHost(llmDefaultBaseUrl),
    llmDefaultModel,
    geminiConfigured: hasGemini,
    geminiDefaultModel,
    models: Array.from(ALLOWED_GEMINI_MODELS),
  };
}

function mapThinkingLevel(level?: string): ThinkingLevel {
  if (level === 'LOW') return ThinkingLevel.LOW;
  if (level === 'HIGH') return ThinkingLevel.HIGH;
  return ThinkingLevel.MEDIUM;
}

export async function streamGeminiContent(options: StreamGenerationOptions): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    const err = new Error(
      '未检测到服务端 GEMINI_API_KEY。请在 Settings > Secrets 中配置您的 API Key，或使用默认的第三方 OpenAI 兼容接口。'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const model = resolveModel(options.model);
  const isGemini4 = GEMINI_4_MODELS.has(model);

  const config: Record<string, unknown> = {};
  if (isGemini4) {
    // Gemini 4 models use thinkingConfig and must NOT receive deprecated sampling params
    config.thinkingConfig = {
      thinkingLevel: mapThinkingLevel(options.thinkingLevel),
    };
  }
  if (options.systemPrompt?.trim()) {
    config.systemInstruction = options.systemPrompt.trim();
  }

  const geminiContents =
    Array.isArray(options.messages) && options.messages.length > 0
      ? options.messages
          .filter((m) => m.role !== 'system' && m.content.trim())
          .map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          }))
      : options.prompt ?? '';

  const stream = await ai.models.generateContentStream({
    model,
    contents: geminiContents,
    config,
  });

  let fullText = '';
  for await (const chunk of stream) {
    if (options.signal?.aborted) {
      break;
    }
    const piece = chunk.text ?? '';
    if (piece) {
      fullText += piece;
      options.onChunk(piece);
    }
  }

  if (!fullText.trim() && !options.signal?.aborted) {
    throw new Error('模型未返回有效内容，请检查输入或稍后重试。');
  }
  return fullText;
}

export async function streamLlmContent(options: StreamGenerationOptions): Promise<string> {
  if (options.provider === 'gemini') {
    return streamGeminiContent(options);
  }

  const baseUrl =
    options.openaiBaseUrl?.trim() || process.env.LLM_BASE_URL?.trim() || '';
  const apiKey =
    options.openaiApiKey?.trim() || process.env.LLM_API_KEY?.trim() || '';
  const model =
    options.openaiModel?.trim() || process.env.LLM_MODEL?.trim() || '';

  return streamOpenAICompatibleContent({
    prompt: options.prompt,
    systemPrompt: options.systemPrompt,
    messages: options.messages,
    baseUrl,
    apiKey,
    model,
    onChunk: options.onChunk,
    signal: options.signal,
  });
}

export async function testProviderConnection(params: {
  provider?: ServerLlmProvider;
  model?: string;
  openaiBaseUrl?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  signal?: AbortSignal;
}) {
  if (params.provider === 'gemini') {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      throw new Error('服务端尚未配置 GEMINI_API_KEY，请在 Settings > Secrets 中配置后再测试。');
    }

    const model = resolveModel(params.model);
    const startedAt = Date.now();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    await ai.models.generateContent({
      model,
      contents: 'Reply OK',
    });

    return {
      ok: true as const,
      endpointHost: 'generativelanguage.googleapis.com',
      model,
      latencyMs: Date.now() - startedAt,
    };
  }

  const baseUrl =
    params.openaiBaseUrl?.trim() || process.env.LLM_BASE_URL?.trim() || '';
  const apiKey =
    params.openaiApiKey?.trim() || process.env.LLM_API_KEY?.trim() || '';
  const model =
    params.openaiModel?.trim() || process.env.LLM_MODEL?.trim() || '';

  return testOpenAICompatibleConnection({
    baseUrl,
    apiKey,
    model,
    signal: params.signal,
  });
}

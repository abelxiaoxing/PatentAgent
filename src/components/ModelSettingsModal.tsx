import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  DEFAULT_MODEL_SETTINGS,
  MODEL_OPTIONS,
  resolveEffectiveModelSettings,
  type GeminiModelId,
  type LlmProvider,
  type ModelSettings,
  type ServerProviderStatus,
  type ThinkingDepth,
} from '../lib/patentStructure';

export type { ServerProviderStatus };

interface ModelSettingsModalProps {
  isOpen: boolean;
  settings: ModelSettings;
  serverStatus?: ServerProviderStatus | null;
  onChange: (next: ModelSettings) => void;
  onClose: () => void;
}

function previewChatEndpoint(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '自动拼接 /chat/completions';
  }
  if (trimmed.toLowerCase().endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

export function ModelSettingsModal({
  isOpen,
  settings,
  serverStatus,
  onChange,
  onClose,
}: ModelSettingsModalProps) {
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<
    | { ok: true; message: string }
    | { ok: false; message: string }
    | null
  >(null);

  if (!isOpen) return null;

  const effective = resolveEffectiveModelSettings(settings, serverStatus);
  const isOpenAICompat = effective.provider !== 'gemini';
  const activeModelMeta =
    MODEL_OPTIONS.find((m) => m.id === effective.geminiModel) ?? MODEL_OPTIONS[0];

  const hasAnyServerEnv = Boolean(
    serverStatus?.llmBaseUrlConfigured ||
      serverStatus?.llmApiKeyConfigured ||
      serverStatus?.llmDefaultModel ||
      serverStatus?.geminiConfigured
  );

  const thinkingOptions: Array<{ value: ThinkingDepth; label: string; desc: string }> = [
    { value: 'LOW', label: '低', desc: '快速响应' },
    { value: 'MEDIUM', label: '中（推荐）', desc: '速度与严谨均衡' },
    { value: 'HIGH', label: '高', desc: '深度逻辑推理' },
  ];

  const handleProviderSwitch = (provider: LlmProvider) => {
    setTestResult(null);
    onChange({
      ...settings,
      provider: serverStatus?.defaultProvider === provider ? null : provider,
    });
  };

  const handleResetToServerDefaults = () => {
    setTestResult(null);
    onChange({
      ...DEFAULT_MODEL_SETTINGS,
      thinkingLevel: settings.thinkingLevel,
    });
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const response = await fetch('/api/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: effective.provider,
          model: settings.model ?? undefined,
          openaiBaseUrl: settings.openaiBaseUrl !== null ? settings.openaiBaseUrl : undefined,
          openaiApiKey: settings.openaiApiKey.trim() || undefined,
          openaiModel: settings.openaiModel !== null ? settings.openaiModel : undefined,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        endpointHost?: string;
        model?: string;
        latencyMs?: number;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setTestResult({
          ok: false,
          message: data.error || `连接失败（HTTP ${response.status}）`,
        });
      } else {
        setTestResult({
          ok: true,
          message: `连接成功：${data.endpointHost} · ${data.model}（${data.latencyMs ?? 0}ms）`,
        });
      }
    } catch {
      setTestResult({
        ok: false,
        message: '网络请求异常，请确认服务端正常运行后重试。',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 dark:bg-black/65 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="model-settings-title"
    >
      <div className="glass-modal rounded-2xl w-full max-w-md overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/70 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <h2
              id="model-settings-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              模型接口设置
            </h2>
            {hasAnyServerEnv && !effective.hasManualOverrides && (
              <>
                <span className="text-xs text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  已同步环境变量
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置面板"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Provider Switcher */}
          <div
            role="tablist"
            aria-label="模型接口服务商"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl glass-track"
          >
            <button
              type="button"
              role="tab"
              aria-selected={isOpenAICompat}
              onClick={() => handleProviderSwitch('openai_compatible')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                isOpenAICompat
                  ? 'glass-track-active text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              OpenAI 兼容接口（默认）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isOpenAICompat}
              onClick={() => handleProviderSwitch('gemini')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                !isOpenAICompat
                  ? 'glass-track-active text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Google Gemini
            </button>
          </div>

          {isOpenAICompat ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="openai-base-url"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    API Base URL
                  </label>
                  {effective.isBaseUrlFromServer && (
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      来自 LLM_BASE_URL
                    </span>
                  )}
                </div>
                <input
                  id="openai-base-url"
                  type="url"
                  value={effective.openaiBaseUrl}
                  onChange={(e) => {
                    setTestResult(null);
                    const nextVal = e.target.value;
                    onChange({
                      ...settings,
                      openaiBaseUrl:
                        serverStatus?.llmDefaultBaseUrl &&
                        nextVal === serverStatus.llmDefaultBaseUrl
                          ? null
                          : nextVal,
                    });
                  }}
                  placeholder="https://api.example.com/v1"
                  className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20"
                />
                <p className="text-[11px] text-slate-500 dark:text-stone-400 font-mono truncate">
                  {previewChatEndpoint(effective.openaiBaseUrl)}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="openai-api-key"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    API Key
                  </label>
                  {effective.isApiKeyFromServer && (
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      来自 LLM_API_KEY
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="openai-api-key"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={settings.openaiApiKey}
                    onChange={(e) => {
                      setTestResult(null);
                      onChange({ ...settings, openaiApiKey: e.target.value });
                    }}
                    placeholder={
                      serverStatus?.llmApiKeyConfigured
                        ? '••••••••••••••••（已由服务端环境变量配置）'
                        : 'sk-...'
                    }
                    className="w-full rounded-xl glass-input pl-3.5 pr-10 py-2.5 text-sm font-mono text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 dark:text-stone-500 hover:text-slate-700 dark:hover:text-stone-200"
                  >
                    {showKey ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  手动输入仅暂存当前内存；配置服务端{' '}
                  <code className="font-mono text-slate-700 dark:text-slate-200">LLM_BASE_URL</code> /{' '}
                  <code className="font-mono text-slate-700 dark:text-slate-200">LLM_API_KEY</code> /{' '}
                  <code className="font-mono text-slate-700 dark:text-slate-200">LLM_MODEL</code> 后将自动同步。
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="openai-model"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    模型名称（Model ID）
                  </label>
                  {effective.isModelFromServer && (
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      来自 LLM_MODEL
                    </span>
                  )}
                </div>
                <input
                  id="openai-model"
                  type="text"
                  value={effective.openaiModel}
                  onChange={(e) => {
                    setTestResult(null);
                    const nextVal = e.target.value;
                    onChange({
                      ...settings,
                      openaiModel:
                        serverStatus?.llmDefaultModel &&
                        nextVal === serverStatus.llmDefaultModel
                          ? null
                          : nextVal,
                    });
                  }}
                  placeholder="例如：deepseek-chat、gpt-4o、qwen-max"
                  className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="model-select"
                    className="block text-sm font-medium text-slate-800 dark:text-stone-200"
                  >
                    推理模型
                  </label>
                  {effective.isGeminiModelFromServer && (
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      服务端已配置
                    </span>
                  )}
                </div>
                <select
                  id="model-select"
                  value={effective.geminiModel}
                  onChange={(e) => {
                    setTestResult(null);
                    const nextModel = e.target.value as GeminiModelId;
                    onChange({
                      ...settings,
                      model:
                        serverStatus?.geminiDefaultModel === nextModel ? null : nextModel,
                    });
                  }}
                  className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-stone-100 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20"
                >
                  {MODEL_OPTIONS.map((opt) => (
                    <option
                      key={opt.id}
                      value={opt.id}
                      className="bg-white dark:bg-stone-900 text-slate-900 dark:text-stone-100"
                    >
                      {opt.label} ({opt.id})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 dark:text-stone-400 leading-relaxed">
                  {activeModelMeta.description}
                </p>
              </div>

              {activeModelMeta.supportsThinkingLevel && (
                <div className="space-y-1.5">
                  <span className="block text-sm font-medium text-slate-800 dark:text-stone-200">
                    推理深度（Thinking Level）
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {thinkingOptions.map((opt) => {
                      const selected = settings.thinkingLevel === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onChange({ ...settings, thinkingLevel: opt.value })}
                          className={`px-3 py-2 rounded-xl border text-left transition-colors ${
                            selected
                              ? 'border-blue-500/60 dark:border-amber-400/60 bg-blue-500/12 dark:bg-amber-400/14 text-blue-800 dark:text-amber-200'
                              : 'border-slate-300/60 dark:border-amber-100/14 bg-white/50 dark:bg-amber-100/5 text-slate-700 dark:text-stone-300 hover:bg-white/80 dark:hover:bg-amber-100/10'
                          }`}
                        >
                          <div className="text-xs font-semibold">{opt.label}</div>
                          <div className="text-[11px] opacity-75 mt-0.5">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {testResult && (
            <div
              role="status"
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                testResult.ok
                  ? 'border-emerald-200/80 dark:border-emerald-400/30 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                  : 'border-red-200/80 dark:border-red-400/30 bg-red-50/80 dark:bg-red-950/50 text-red-800 dark:text-red-200'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="h-4 w-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400"
                  aria-hidden="true"
                />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t glass-subbar flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-btn text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <PlugZap className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              )}
              {testing ? '测试中...' : '测试连接'}
            </button>

            {hasAnyServerEnv && effective.hasManualOverrides && (
              <button
                type="button"
                onClick={handleResetToServerDefaults}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                恢复默认
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl glass-btn-ink text-sm font-medium text-white dark:text-stone-950 whitespace-nowrap"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}

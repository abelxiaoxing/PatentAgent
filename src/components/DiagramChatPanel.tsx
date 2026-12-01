import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageSquare,
  SendHorizontal,
  Square,
  Trash2,
} from 'lucide-react';
import type { DiagramChatMessage } from '../lib/patentStructure';
import { extractMermaidFigures } from '../lib/drawingsHelper';

interface DiagramChatPanelProps {
  drawingsContent: string;
  messages: DiagramChatMessage[];
  isStreaming: boolean;
  streamingReplyPreview: string;
  disabled: boolean;
  onSendMessage: (message: string, targetFigureIndex: number | null) => Promise<void>;
  onStopStreaming: () => void;
  onClearHistory: () => void;
}

export function DiagramChatPanel({
  drawingsContent,
  messages,
  isStreaming,
  streamingReplyPreview,
  disabled,
  onSendMessage,
  onStopStreaming,
  onClearHistory,
}: DiagramChatPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [targetFigureIndex, setTargetFigureIndex] = useState<number | null>(null);
  const [inputValue, setInputValue] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const figures = useMemo(
    () => extractMermaidFigures(drawingsContent),
    [drawingsContent]
  );

  useEffect(() => {
    if (targetFigureIndex !== null && targetFigureIndex >= figures.length) {
      setTargetFigureIndex(null);
    }
  }, [figures.length, targetFigureIndex]);

  useEffect(() => {
    if (expanded && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, streamingReplyPreview, expanded]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || isStreaming || disabled) return;
    setInputValue('');
    await onSendMessage(trimmed, targetFigureIndex);
  };

  return (
    <div
      aria-labelledby="diagram-chat-heading"
      className="glass-panel rounded-2xl overflow-hidden"
    >
      {/* Compact Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b glass-subbar">
        <div className="flex items-center gap-2.5 min-w-0">
          <MessageSquare
            className="h-4 w-4 text-blue-700 dark:text-amber-400 shrink-0"
            aria-hidden="true"
          />
          <h2
            id="diagram-chat-heading"
            className="text-sm font-semibold text-slate-900 dark:text-stone-100 whitespace-nowrap"
          >
            AI 对话调图
          </h2>
          <span className="text-xs text-slate-400 dark:text-stone-600" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-slate-500 dark:text-stone-400 whitespace-nowrap">
            共 {figures.length} 幅附图
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              disabled={isStreaming}
              onClick={onClearHistory}
              aria-label="清空附图对话记录"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 dark:text-stone-400 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              清空
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={expanded ? '收起 AI 调图对话面板' : '展开 AI 调图对话面板'}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-stone-100 transition-colors whitespace-nowrap"
          >
            {expanded ? (
              <>
                收起
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                展开
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 space-y-3">
          {/* Chat Transcript */}
          {(messages.length > 0 || isStreaming) && (
            <div
              ref={listRef}
              className="max-h-60 overflow-y-auto rounded-xl glass-input p-3.5 space-y-3"
              aria-live="polite"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-blue-600/90 dark:bg-amber-600/85 text-white'
                        : 'bg-white/85 dark:bg-stone-800/85 border border-slate-200/70 dark:border-amber-100/12 text-slate-800 dark:text-stone-100'
                    }`}
                  >
                    {msg.role === 'user' && (
                      <div className="text-[11px] opacity-80 mb-0.5">
                        {msg.targetFigureIndex !== null
                          ? `图 ${msg.targetFigureIndex + 1}`
                          : '全部附图'}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    {msg.appliedSummary && (
                      <div className="mt-1.5 pt-1.5 border-t border-slate-200/60 dark:border-amber-100/10 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{msg.appliedSummary}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {isStreaming && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[88%] rounded-xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed bg-white/85 dark:bg-stone-800/85 border border-slate-200/70 dark:border-amber-100/12 text-slate-700 dark:text-stone-200">
                    <div className="flex items-center gap-2 text-blue-700 dark:text-amber-400 font-medium mb-1">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>正在重绘附图...</span>
                    </div>
                    {streamingReplyPreview && (
                      <p className="text-xs font-mono text-slate-500 dark:text-stone-400 line-clamp-3 whitespace-pre-wrap">
                        {streamingReplyPreview}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Clean Single-Row Input Bar with Integrated Figure Scope Selector */}
          <form
            onSubmit={handleSubmit}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <label htmlFor="diagram-target-select" className="sr-only">
              选择要调整的附图对象
            </label>
            <select
              id="diagram-target-select"
              aria-label="选择要调整的附图对象"
              value={targetFigureIndex === null ? 'all' : String(targetFigureIndex)}
              disabled={isStreaming || disabled}
              onChange={(e) =>
                setTargetFigureIndex(e.target.value === 'all' ? null : Number(e.target.value))
              }
              className="sm:w-44 shrink-0 rounded-xl glass-input px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-stone-100 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20 truncate"
            >
              <option value="all" className="bg-white dark:bg-stone-900">
                全部附图与说明
              </option>
              {figures.map((fig) => (
                <option
                  key={fig.index}
                  value={String(fig.index)}
                  className="bg-white dark:bg-stone-900"
                >
                  {fig.label.length > 18 ? `${fig.label.slice(0, 18)}…` : fig.label}
                </option>
              ))}
            </select>

            <label htmlFor="diagram-chat-input" className="sr-only">
              输入给 AI 的附图调整对话内容
            </label>
            <input
              ref={inputRef}
              id="diagram-chat-input"
              type="text"
              value={inputValue}
              disabled={isStreaming || disabled}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={
                targetFigureIndex !== null
                  ? `告诉 AI 如何精修图 ${targetFigureIndex + 1}（如：把滤波模块加宽改为虚线框、补充波形/置信曲线、加大模块间距...）`
                  : '告诉 AI 如何调整附图（如：把图 1 改为三层横向架构、补充曲线/张量细节或新增一幅原理图...）'
              }
              className="flex-1 min-w-0 rounded-xl glass-input px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-xs sm:text-sm font-medium text-white whitespace-nowrap shrink-0"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                停止
              </button>
            ) : (
              <button
                type="submit"
                disabled={disabled || !inputValue.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl glass-btn-primary text-xs sm:text-sm font-medium text-white disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <SendHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                发送并重绘
              </button>
            )}
          </form>
        </div>
      )}
    </div>
  );
}

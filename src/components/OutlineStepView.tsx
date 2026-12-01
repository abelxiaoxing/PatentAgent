import { useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Columns2,
  Eye,
  FileCode,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  SendHorizontal,
  Sparkles,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import type { GlossaryTerm } from '../lib/patentStructure';
import { MarkdownRenderer } from './MarkdownRenderer';

interface OutlineStepViewProps {
  outline: string;
  outlineVersions: string[];
  activeOutlineVersionIndex: number;
  outlineConfirmed: boolean;
  glossary: GlossaryTerm[];
  isStreaming: boolean;
  onChangeOutline: (value: string) => void;
  onSelectOutlineVersion: (index: number) => void;
  onGenerateOutline: () => Promise<void>;
  onReviseOutline: (instruction: string) => Promise<void>;
  onStopStreaming: () => void;
  onChangeGlossary: (glossary: GlossaryTerm[]) => void;
  onExtractGlossary: () => void;
  onConfirmAndAutoDraft: () => void;
  onBackToIdea: () => void;
}

type ViewMode = 'edit' | 'preview' | 'split';

export function OutlineStepView({
  outline,
  outlineVersions,
  activeOutlineVersionIndex,
  outlineConfirmed,
  glossary,
  isStreaming,
  onChangeOutline,
  onSelectOutlineVersion,
  onGenerateOutline,
  onReviseOutline,
  onStopStreaming,
  onChangeGlossary,
  onExtractGlossary,
  onConfirmAndAutoDraft,
  onBackToIdea,
}: OutlineStepViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [revisionInstruction, setRevisionInstruction] = useState('');
  const revisionInputRef = useRef<HTMLInputElement | null>(null);

  const lockedCount = glossary.filter((g) => g.term.trim() || g.numeral.trim()).length;

  const handleSubmitRevision = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = revisionInstruction.trim();
    if (!trimmed || isStreaming || !outline.trim()) return;
    await onReviseOutline(trimmed);
    setRevisionInstruction('');
  };

  const handleUpdateGlossaryField = (
    id: string,
    field: 'numeral' | 'term' | 'role',
    value: string
  ) => {
    onChangeGlossary(
      glossary.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleAddGlossaryRow = () => {
    onChangeGlossary([
      ...glossary,
      {
        id: `term_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        numeral: '',
        term: '',
        role: '',
      },
    ]);
  };

  const handleRemoveGlossaryRow = (id: string) => {
    onChangeGlossary(glossary.filter((item) => item.id !== id));
  };

  return (
    <section aria-labelledby="outline-step-heading" className="max-w-6xl mx-auto space-y-5 pb-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-700 dark:text-amber-400 mb-1.5">
            步骤 2 / 3 · 内部撰写蓝本与术语标号锁（不会输出为多余章节）
          </p>
          <h1
            id="outline-step-heading"
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-stone-50"
          >
            内部撰写蓝本与术语锁
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-stone-300">
            此蓝本与术语标号锁仅作为 256k 内部一致性锚点，用于确保最终 5 章专利底稿前后术语与附图标记 100% 统一。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToIdea}
            disabled={isStreaming}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn text-sm font-medium text-slate-700 dark:text-stone-200 disabled:opacity-50 whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            返回研发文档
          </button>

          {isStreaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              停止生成
            </button>
          ) : (
            <button
              type="button"
              onClick={onGenerateOutline}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl glass-btn text-sm font-medium text-slate-800 dark:text-stone-100 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-blue-700 dark:text-amber-400" aria-hidden="true" />
              {outline.trim() ? '重新生成蓝本' : '生成内部蓝本'}
            </button>
          )}

          <button
            type="button"
            disabled={isStreaming}
            onClick={onConfirmAndAutoDraft}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl glass-btn-primary text-sm font-medium text-white disabled:opacity-50 whitespace-nowrap"
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            确认并一键生成底稿
          </button>
        </div>
      </div>

      {/* Main Outline Editor Surface */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b glass-subbar">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-stone-300">
            {isStreaming ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-amber-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                正在流式生成内部撰写蓝本...
              </span>
            ) : outlineConfirmed ? (
              <span className="font-medium text-emerald-700 dark:text-emerald-400">蓝本已锁定</span>
            ) : outline.trim() ? (
              <span className="font-medium text-amber-700 dark:text-amber-400">
                可在线编辑、按指令微调或直接一键出稿
              </span>
            ) : (
              <span className="text-slate-400 dark:text-stone-500">尚未生成蓝本（可直接跳过）</span>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-stone-400">
              {outline.length} 字
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {outlineVersions.length > 1 && (
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="outline-version-select"
                  className="text-xs text-slate-500 dark:text-stone-400"
                >
                  版本
                </label>
                <select
                  id="outline-version-select"
                  aria-label="选择撰写蓝本版本"
                  value={activeOutlineVersionIndex}
                  disabled={isStreaming}
                  onChange={(e) => onSelectOutlineVersion(Number(e.target.value))}
                  className="rounded-lg glass-input px-2 py-1 text-xs font-medium text-slate-700 dark:text-stone-200 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none"
                >
                  {outlineVersions.map((_, idx) => (
                    <option
                      key={idx}
                      value={idx}
                      className="bg-white dark:bg-stone-900 text-slate-900 dark:text-stone-100"
                    >
                      v{idx + 1}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div
              className="flex items-center gap-1 p-1 rounded-xl glass-track"
              role="tablist"
              aria-label="蓝本视图模式"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'edit'}
                onClick={() => setViewMode('edit')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                  viewMode === 'edit'
                    ? 'glass-track-active text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-100'
                }`}
              >
                <FileCode className="h-3.5 w-3.5" aria-hidden="true" />
                源码编辑
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'split'}
                onClick={() => setViewMode('split')}
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                  viewMode === 'split'
                    ? 'glass-track-active text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-100'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                分屏对照
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'preview'}
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                  viewMode === 'preview'
                    ? 'glass-track-active text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-100'
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                渲染预览
              </button>
            </div>
          </div>
        </div>

        {/* Clean Single-Line Revision Bar */}
        {outline.trim() && (
          <form
            onSubmit={handleSubmitRevision}
            className="px-4 py-3 border-b glass-subbar"
          >
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <label htmlFor="outline-revision-input" className="sr-only">
                输入撰写蓝本定向修改指令
              </label>
              <input
                ref={revisionInputRef}
                id="outline-revision-input"
                type="text"
                value={revisionInstruction}
                disabled={isStreaming}
                onChange={(e) => setRevisionInstruction(e.target.value)}
                placeholder="输入蓝本定向修改指令，例如：细化 3.2 技术方案核心要点与附图 3 的算法流程规划..."
                className="flex-1 min-w-0 rounded-xl glass-input px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20"
              />
              <button
                type="submit"
                disabled={isStreaming || !revisionInstruction.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl glass-btn-ink text-xs sm:text-sm font-medium text-white dark:text-stone-950 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isStreaming ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    修订中...
                  </>
                ) : (
                  <>
                    <SendHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    按指令修订
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {!outline.trim() && !isStreaming ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700 dark:text-stone-200">
              尚未生成内部撰写蓝本
            </p>
            <p className="text-xs text-slate-500 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
              点击下方按钮即可基于第 1 步的完整研发文档生成 5 章底稿蓝本并自动抽取术语与附图标记锁；您也可以直接点击右上角「确认并一键直出终稿」。
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onGenerateOutline}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-btn-primary text-sm font-medium text-white whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                立即生成内部蓝本
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeOutline(
                    '## 1. 发明名称构思\n\n## 2. 背景技术与痛点根因拆解\n\n## 3. 发明内容蓝图\n\n## 4. 统一术语表与附图规划\n\n## 5. 具体实施方式逐要点展开路线\n'
                  );
                  setViewMode('edit');
                }}
                className="px-4 py-2.5 rounded-xl glass-btn text-sm font-medium text-slate-700 dark:text-stone-200 whitespace-nowrap"
              >
                手动起草蓝本
              </button>
            </div>
          </div>
        ) : (
          <div
            className={
              viewMode === 'split'
                ? 'grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200/70 dark:divide-amber-100/10'
                : ''
            }
          >
            {(viewMode === 'edit' || viewMode === 'split') && (
              <div className="p-4">
                <label htmlFor="outline-markdown-editor" className="sr-only">
                  编辑内部撰写蓝本 Markdown
                </label>
                <textarea
                  id="outline-markdown-editor"
                  value={outline}
                  disabled={isStreaming}
                  onChange={(e) => onChangeOutline(e.target.value)}
                  rows={20}
                  className="w-full min-h-[440px] rounded-xl glass-input px-4 py-3 font-mono text-xs sm:text-sm text-slate-900 dark:text-stone-100 leading-relaxed focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20 resize-y"
                />
              </div>
            )}

            {(viewMode === 'preview' || viewMode === 'split') && (
              <div className="p-6 overflow-y-auto max-h-[580px]">
                <MarkdownRenderer content={outline} diagramTitlePrefix="蓝本示意图" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Structured Terminology & Reference Numeral Lock Panel */}
      <div
        aria-labelledby="glossary-lock-heading"
        className="glass-panel rounded-2xl overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b glass-subbar">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Lock className="h-4 w-4 text-blue-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <h2
                id="glossary-lock-heading"
                className="text-sm font-semibold text-slate-900 dark:text-stone-100"
              >
                核心术语与附图标记锁
              </h2>
              <span className="text-xs text-slate-400 dark:text-stone-600" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-600 dark:text-stone-300">
                已锁定{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-stone-50">
                  {lockedCount}
                </strong>{' '}
                项
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-stone-400">
              作为 256k 静态前缀硬约束注入全部 5 章、具体实施方式逐要点展开、AI 调图对话与全局润色。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!outline.trim() || isStreaming}
              onClick={onExtractGlossary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 disabled:opacity-40 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5 text-blue-700 dark:text-amber-400" aria-hidden="true" />
              从蓝本重新提取
            </button>
            <button
              type="button"
              onClick={handleAddGlossaryRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-btn text-xs font-medium text-slate-800 dark:text-stone-100 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              新增条目
            </button>
          </div>
        </div>

        {glossary.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-stone-400">
            暂未锁定术语或附图标记。生成蓝本或执行一键出稿时将自动提取，也可点击右上角「新增条目」手动维护。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-amber-100/10 glass-subbar text-xs font-medium text-slate-500 dark:text-stone-400">
                  <th className="py-2.5 pl-5 pr-3 w-28">标号</th>
                  <th className="py-2.5 px-3 w-64">规范术语（模块/步骤名）</th>
                  <th className="py-2.5 px-3">简要职责（可选）</th>
                  <th className="py-2.5 pl-3 pr-5 w-14 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-amber-100/8">
                {glossary.map((item, idx) => (
                  <tr
                    key={item.id}
                    className="hover:bg-white/40 dark:hover:bg-amber-100/5 transition-colors"
                  >
                    <td className="py-2 pl-5 pr-3 align-middle">
                      <input
                        type="text"
                        aria-label={`第 ${idx + 1} 项标号`}
                        value={item.numeral}
                        onChange={(e) =>
                          handleUpdateGlossaryField(item.id, 'numeral', e.target.value)
                        }
                        placeholder="如 10 / S101"
                        className="w-full rounded-lg glass-input px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none"
                      />
                    </td>
                    <td className="py-2 px-3 align-middle">
                      <input
                        type="text"
                        aria-label={`第 ${idx + 1} 项规范术语`}
                        value={item.term}
                        onChange={(e) =>
                          handleUpdateGlossaryField(item.id, 'term', e.target.value)
                        }
                        placeholder="例如：多模态同步采集模块"
                        className="w-full rounded-lg glass-input px-2.5 py-1.5 text-xs sm:text-sm font-medium text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none"
                      />
                    </td>
                    <td className="py-2 px-3 align-middle">
                      <input
                        type="text"
                        aria-label={`第 ${idx + 1} 项职责说明`}
                        value={item.role}
                        onChange={(e) =>
                          handleUpdateGlossaryField(item.id, 'role', e.target.value)
                        }
                        placeholder="简述该组件或步骤的核心职责"
                        className="w-full rounded-lg glass-input px-2.5 py-1.5 text-xs text-slate-700 dark:text-stone-200 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none"
                      />
                    </td>
                    <td className="py-2 pl-3 pr-5 text-right align-middle">
                      <button
                        type="button"
                        onClick={() => handleRemoveGlossaryRow(item.id)}
                        aria-label={`删除术语条目 ${idx + 1}`}
                        className="inline-flex p-1.5 text-slate-400 dark:text-stone-500 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

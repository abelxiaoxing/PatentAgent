import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode,
  FileDown,
  Layers,
  Loader2,
  RefreshCw,
  SendHorizontal,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  PATENT_CHAPTER_MAP,
  type ChapterId,
  type PatentProject,
} from '../lib/patentStructure';
import {
  buildConsistencyContext,
  getPendingChapterIdsInDependencyOrder,
} from '../lib/patentLogic';
import { MarkdownRenderer } from './MarkdownRenderer';
import { DiagramChatPanel } from './DiagramChatPanel';
import type { PatentDiagramKind } from '../lib/drawingsHelper';

interface ChapterWorkbenchViewProps {
  project: PatentProject;
  streamingChapterId: ChapterId | null;
  isBatchRunning: boolean;
  batchProgressLabel: string | null;
  isExportingDocx: boolean;
  isDiagramChatStreaming: boolean;
  diagramChatStreamPreview: string;
  onGenerateChapter: (chapterId: ChapterId) => Promise<void>;
  onReviseChapter: (chapterId: ChapterId, instruction: string) => Promise<void>;
  onGenerateAllPending: () => Promise<void>;
  onStopStreaming: () => void;
  onEditChapter: (chapterId: ChapterId, value: string) => void;
  onAutoFixMermaid: (
    chapterId: ChapterId,
    figureIndex: number,
    fixedCode: string,
    kind?: PatentDiagramKind
  ) => void;
  onRequestAiRepairMermaid: (
    brokenCode: string,
    errorMessage: string,
    figureTitle: string,
    diagramKind?: PatentDiagramKind
  ) => Promise<string | null>;
  onSelectVersion: (chapterId: ChapterId, index: number) => void;
  onSendDiagramChat: (message: string, targetFigureIndex: number | null) => Promise<void>;
  onClearDiagramChat: () => void;
  onCopyChapter: () => Promise<void>;
  onDownloadMarkdown: () => void;
  onDownloadDocx: () => Promise<void>;
}

type EditorMode = 'edit' | 'preview' | 'split';

export function ChapterWorkbenchView({
  project,
  streamingChapterId,
  isBatchRunning,
  batchProgressLabel,
  isExportingDocx,
  isDiagramChatStreaming,
  diagramChatStreamPreview,
  onGenerateChapter,
  onReviseChapter,
  onGenerateAllPending,
  onStopStreaming,
  onEditChapter,
  onAutoFixMermaid,
  onRequestAiRepairMermaid,
  onSelectVersion,
  onSendDiagramChat,
  onClearDiagramChat,
  onCopyChapter,
  onDownloadMarkdown,
  onDownloadDocx,
}: ChapterWorkbenchViewProps) {
  const [editorMode, setEditorMode] = useState<EditorMode>(() =>
    project.activeChapterId === 'drawings' ? 'preview' : 'split'
  );
  const [copiedChapter, setCopiedChapter] = useState(false);
  const [revisionInstruction, setRevisionInstruction] = useState('');
  const revisionInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRevisionInstruction('');
    setEditorMode(project.activeChapterId === 'drawings' ? 'preview' : 'split');
  }, [project.activeChapterId]);

  const chapterDef = PATENT_CHAPTER_MAP[project.activeChapterId];
  const chapterState = project.chapters[project.activeChapterId];
  const pendingIds = getPendingChapterIdsInDependencyOrder(project);
  const isAnyStreaming =
    streamingChapterId !== null || isBatchRunning || isDiagramChatStreaming;
  const isCurrentStreaming = streamingChapterId === project.activeChapterId;
  const contextSummary = buildConsistencyContext(project, project.activeChapterId);

  const statusText =
    chapterState.status === 'modified'
      ? '已修改'
      : chapterState.status === 'generated'
        ? '已生成'
        : '未生成';

  const handleCopyOne = async () => {
    await onCopyChapter();
    setCopiedChapter(true);
    setTimeout(() => setCopiedChapter(false), 1800);
  };

  const handleSubmitRevision = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = revisionInstruction.trim();
    if (!trimmed || isAnyStreaming || !chapterState.content.trim()) return;
    await onReviseChapter(project.activeChapterId, trimmed);
    setRevisionInstruction('');
  };

  return (
    <section aria-labelledby="chapter-heading" className="max-w-6xl mx-auto pb-12 space-y-5">
      {/* Streamlined Progress & Export Action Bar */}
      <div className="glass-panel rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-stone-300">
            <span className="font-medium text-blue-700 dark:text-amber-400">
              步骤 3 / 3 · 5 章专利底稿
            </span>
            {pendingIds.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  待生成：
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-stone-50">
                    {pendingIds.length}
                  </strong>{' '}
                  章
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="text-slate-500 dark:text-stone-400">
              内置全稿自动总编重构润色
            </span>
          </div>
          {(isBatchRunning || isCurrentStreaming) && batchProgressLabel && (
            <p
              role="status"
              className="flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-amber-400"
            >
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              <span>{batchProgressLabel}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {isAnyStreaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              停止生成
            </button>
          ) : pendingIds.length > 0 ? (
            <button
              type="button"
              onClick={onGenerateAllPending}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-primary text-xs font-medium text-white whitespace-nowrap"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              一键生成剩余章节（{pendingIds.length}）
            </button>
          ) : null}

          <button
            type="button"
            onClick={onDownloadMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-btn text-xs font-medium text-slate-800 dark:text-stone-100 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            导出 .md
          </button>

          <button
            type="button"
            disabled={isExportingDocx}
            onClick={onDownloadDocx}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-ink text-xs font-semibold text-white dark:text-stone-950 disabled:opacity-50 whitespace-nowrap"
          >
            {isExportingDocx ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                生成 Word...
              </>
            ) : (
              <>
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                导出 .docx
              </>
            )}
          </button>
        </div>
      </div>

      {/* Active Chapter Header & Controls */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-amber-100/10 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  id="chapter-heading"
                  className="text-xl font-bold tracking-tight text-slate-900 dark:text-stone-50"
                >
                  {chapterDef.cnIndex}、{chapterDef.title}
                </h1>
                {project.activeChapterId === 'implementation' && (
                  <span className="text-xs font-medium text-blue-700 dark:text-amber-400">
                    [模式 A · 逐要点深挖]
                  </span>
                )}
                <span className="text-xs text-slate-400 dark:text-stone-600" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`text-xs font-medium ${
                    chapterState.status === 'modified'
                      ? 'text-amber-700 dark:text-amber-400'
                      : chapterState.status === 'generated'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-stone-400'
                  }`}
                >
                  {isCurrentStreaming ? '流式生成中...' : statusText}
                </span>
                <span className="text-xs text-slate-400 dark:text-stone-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-stone-400">
                  {chapterState.content.length.toLocaleString()} 字
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-stone-300">
                {chapterDef.guidance}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <button
                type="button"
                disabled={isAnyStreaming}
                onClick={() => onGenerateChapter(project.activeChapterId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-ink text-xs font-medium text-white dark:text-stone-950 disabled:opacity-50 whitespace-nowrap"
              >
                {isCurrentStreaming ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    正在流式撰写...
                  </>
                ) : chapterState.content.trim() ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    重新生成本章
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    生成本章
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!chapterState.content.trim()}
                onClick={handleCopyOne}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 disabled:opacity-40 whitespace-nowrap"
              >
                {copiedChapter ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    复制本章
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 256k Context & View Mode Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-200/60 dark:border-amber-100/10">
            <div className="text-xs text-slate-500 dark:text-stone-400 min-w-0 max-w-full leading-relaxed break-words">
              256k 无损上下文：
              {contextSummary.hasRawDisclosure
                ? `原始研发文档（${contextSummary.rawDisclosureChars.toLocaleString()} 字）`
                : '原始研发文档'}
              {contextSummary.glossaryCount > 0
                ? ` · 术语标号锁（${contextSummary.glossaryCount} 项）`
                : ''}
              {project.outline.trim() ? ' · 内部蓝本' : ''}
              {contextSummary.includedLabels.length > 0
                ? ` · ${contextSummary.includedLabels.join(' · ')}`
                : ''}
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {chapterState.versions.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="chapter-version-select"
                    className="text-xs text-slate-500 dark:text-stone-400"
                  >
                    版本
                  </label>
                  <select
                    id="chapter-version-select"
                    aria-label={`选择 ${chapterDef.title} 版本`}
                    value={chapterState.activeVersionIndex}
                    disabled={isAnyStreaming}
                    onChange={(e) =>
                      onSelectVersion(project.activeChapterId, Number(e.target.value))
                    }
                    className="rounded-lg glass-input px-2 py-1 text-xs font-medium text-slate-700 dark:text-stone-200 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none"
                  >
                    {chapterState.versions.map((_, idx) => (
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
                aria-label="章节编辑预览模式"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'edit'}
                  onClick={() => setEditorMode('edit')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                    editorMode === 'edit'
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
                  aria-selected={editorMode === 'split'}
                  onClick={() => setEditorMode('split')}
                  className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                    editorMode === 'split'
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
                  aria-selected={editorMode === 'preview'}
                  onClick={() => setEditorMode('preview')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                    editorMode === 'preview'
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
        </div>

        {/* Clean Single-Line Targeted Revision Bar for Non-Drawings Chapters */}
        {chapterState.content.trim() && project.activeChapterId !== 'drawings' && (
          <form
            onSubmit={handleSubmitRevision}
            className="px-5 py-3 border-b glass-subbar"
          >
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <label htmlFor="chapter-revision-input" className="sr-only">
                输入“{chapterDef.title}”定向修改指令
              </label>
              <input
                ref={revisionInputRef}
                id="chapter-revision-input"
                type="text"
                value={revisionInstruction}
                disabled={isAnyStreaming}
                onChange={(e) => setRevisionInstruction(e.target.value)}
                placeholder={`输入针对「${chapterDef.title}」的修改指令（如：补充具体参数与替代实现、对齐附图标记...）`}
                className="flex-1 min-w-0 rounded-xl glass-input px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20"
              />
              <button
                type="submit"
                disabled={isAnyStreaming || !revisionInstruction.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl glass-btn-ink text-xs sm:text-sm font-medium text-white dark:text-stone-950 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isCurrentStreaming ? (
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

        {/* Editor / Preview Body */}
        {!chapterState.content.trim() && !isCurrentStreaming ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700 dark:text-stone-200">
              “{chapterDef.cnIndex}、{chapterDef.title}”尚未生成
            </p>
            <p className="text-xs text-slate-500 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
              {chapterDef.shortDesc}。生成时将自动注入完整原始研发文档与前序章节上下文。
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={isAnyStreaming}
                onClick={() => onGenerateChapter(project.activeChapterId)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-btn-primary text-sm font-medium text-white disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                生成“{chapterDef.title}”
              </button>
            </div>
          </div>
        ) : (
          <div
            className={
              editorMode === 'split'
                ? 'grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200/70 dark:divide-amber-100/10'
                : ''
            }
          >
            {(editorMode === 'edit' || editorMode === 'split') && (
              <div className="p-4">
                <label htmlFor="chapter-markdown-editor" className="sr-only">
                  编辑 {chapterDef.title} Markdown 源码
                </label>
                <textarea
                  id="chapter-markdown-editor"
                  value={chapterState.content}
                  disabled={isCurrentStreaming || isDiagramChatStreaming}
                  onChange={(e) => onEditChapter(project.activeChapterId, e.target.value)}
                  rows={22}
                  placeholder={`在此编辑 ${chapterDef.title} 的 Markdown 内容...`}
                  className="w-full min-h-[500px] rounded-xl glass-input px-4 py-3 font-mono text-xs sm:text-sm text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 leading-relaxed focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20 resize-y"
                />
              </div>
            )}

            {(editorMode === 'preview' || editorMode === 'split') && (
              <div
                className={
                  editorMode === 'split'
                    ? 'p-5 overflow-y-auto max-h-[680px]'
                    : 'p-5 sm:p-7'
                }
              >
                <MarkdownRenderer
                  content={chapterState.content}
                  diagramTitlePrefix={chapterDef.title}
                  compactDiagrams={editorMode === 'split'}
                  isStreaming={isCurrentStreaming || isDiagramChatStreaming}
                  onAutoFixMermaid={(figureIndex, fixedCode, kind) =>
                    onAutoFixMermaid(project.activeChapterId, figureIndex, fixedCode, kind)
                  }
                  onUpgradeMermaidToSvg={
                    project.activeChapterId === 'drawings'
                      ? (figureIndex, figureLabel) => {
                          void onSendDiagramChat(
                            `请将「${figureLabel}」彻底升级重绘为顶会科研级原生矢量 SVG（\`\`\`svg）附图，采用 Nature/IEEE 学术排版、低饱和三色规范、清晰微缩波形/特征图与正交走线，完整保留全部模块与专利附图标记。`,
                            figureIndex
                          );
                        }
                      : undefined
                  }
                  onRequestAiRepairMermaid={onRequestAiRepairMermaid}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dedicated Multi-turn AI Diagram Chat Panel inside "四、附图说明" */}
      {project.activeChapterId === 'drawings' && (
        <DiagramChatPanel
          drawingsContent={chapterState.content}
          messages={project.diagramChatHistory}
          isStreaming={isDiagramChatStreaming}
          streamingReplyPreview={diagramChatStreamPreview}
          disabled={isBatchRunning || isCurrentStreaming}
          onSendMessage={onSendDiagramChat}
          onStopStreaming={onStopStreaming}
          onClearHistory={onClearDiagramChat}
        />
      )}
    </section>
  );
}

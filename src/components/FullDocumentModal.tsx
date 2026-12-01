import { useState } from 'react';
import { Check, Copy, Download, FileDown, Loader2, X } from 'lucide-react';
import type { PatentProject } from '../lib/patentStructure';
import { assemblePatentMarkdown } from '../lib/patentLogic';
import { MarkdownRenderer } from './MarkdownRenderer';

interface FullDocumentModalProps {
  project: PatentProject;
  isOpen: boolean;
  isExportingDocx: boolean;
  onClose: () => void;
  onCopyAll: () => Promise<void>;
  onDownloadMarkdown: () => void;
  onDownloadDocx: () => Promise<void>;
}

export function FullDocumentModal({
  project,
  isOpen,
  isExportingDocx,
  onClose,
  onCopyAll,
  onDownloadMarkdown,
  onDownloadDocx,
}: FullDocumentModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const fullMarkdown = assemblePatentMarkdown(project);

  const handleCopy = async () => {
    await onCopyAll();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/45 dark:bg-black/65 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="full-preview-title"
    >
      <div className="glass-modal rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200/70 dark:border-amber-100/10 shrink-0">
          <div>
            <h2
              id="full-preview-title"
              className="text-base font-bold text-slate-900 dark:text-stone-100"
            >
              完整专利底稿预览与导出（5 章标准终稿）
            </h2>
            <p className="text-xs text-slate-500 dark:text-stone-400 mt-0.5 font-mono tabular-nums">
              {project.name} · 共 {fullMarkdown.length.toLocaleString()} 字符 · 含嵌入黑白专利附图
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  已复制全文
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  复制全文
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-btn text-xs font-medium text-slate-800 dark:text-stone-100 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              下载 .md
            </button>

            <button
              type="button"
              disabled={isExportingDocx}
              onClick={onDownloadDocx}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-primary text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
            >
              {isExportingDocx ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  正在生成 Word...
                </>
              ) : (
                <>
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                  下载 Word (.docx)
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭全文预览"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 dark:text-stone-400 hover:bg-slate-200/60 dark:hover:bg-amber-100/10 hover:text-slate-900 dark:hover:text-stone-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 sm:px-10 py-6">
          <MarkdownRenderer content={fullMarkdown} diagramTitlePrefix="专利附图" />
        </div>
      </div>
    </div>
  );
}

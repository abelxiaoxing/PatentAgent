import { useState } from 'react';
import { AlertCircle, FileInput, Zap } from 'lucide-react';
import type { TechnicalIdea } from '../lib/patentStructure';
import { canStartDraftPipeline } from '../lib/patentLogic';
import { SAMPLE_IDEA, SAMPLE_RAW_DISCLOSURE } from '../data/demoProjects';

interface IdeaStepViewProps {
  projectName: string;
  rawDisclosure: string;
  idea: TechnicalIdea;
  isPipelineRunning: boolean;
  onChangeProjectName: (name: string) => void;
  onChangeRawDisclosure: (value: string) => void;
  onChangeIdea: (idea: TechnicalIdea) => void;
  onOneClickFullDraft: () => void;
}

export function IdeaStepView({
  projectName,
  rawDisclosure,
  idea,
  isPipelineRunning,
  onChangeProjectName,
  onChangeRawDisclosure,
  onChangeIdea,
  onOneClickFullDraft,
}: IdeaStepViewProps) {
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleOneClickStart = () => {
    const check = canStartDraftPipeline(rawDisclosure, idea);
    if (!check.ok) {
      setValidationError(check.reason || '请先粘贴原始研发文档内容（至少 20 字）。');
      return;
    }
    setValidationError(null);
    onOneClickFullDraft();
  };

  const handleFillSample = () => {
    setValidationError(null);
    onChangeRawDisclosure(SAMPLE_RAW_DISCLOSURE);
    onChangeIdea({ ...SAMPLE_IDEA });
    if (
      !projectName.trim() ||
      projectName.startsWith('未命名') ||
      projectName.startsWith('专利底稿') ||
      projectName.startsWith('专利草稿')
    ) {
      onChangeProjectName('多模态工业旋转机械预测性维护底稿');
    }
  };

  const inputClass =
    'w-full rounded-xl glass-input px-3.5 py-2.5 text-sm text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-amber-400/20';

  return (
    <section aria-labelledby="idea-step-heading" className="max-w-4xl mx-auto space-y-5 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-700 dark:text-amber-400 mb-1.5">
            步骤 1 / 3 · 256k 全文无损研发文档交底
          </p>
          <h1
            id="idea-step-heading"
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-stone-50"
          >
            粘贴原始研发文档
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-stone-300 leading-relaxed">
            直接粘贴完整研发文档，系统将自动以 256k 无损上下文完成 5 章专利底稿、模式 A 具体实施方式深挖与总编全局重构润色。
          </p>
        </div>

        <button
          type="button"
          onClick={handleFillSample}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 whitespace-nowrap shrink-0"
        >
          <FileInput className="h-3.5 w-3.5 text-blue-700 dark:text-amber-400" aria-hidden="true" />
          填入示例文档
        </button>
      </div>

      {/* Single Clean Paste Surface */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-6 space-y-4">
          {validationError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200/80 dark:border-red-400/30 bg-red-50/85 dark:bg-red-950/55 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="paste-project-name-input"
              className="block text-sm font-semibold text-slate-900 dark:text-stone-100 mb-1.5"
            >
              底稿项目名称
            </label>
            <input
              id="paste-project-name-input"
              type="text"
              value={projectName}
              onChange={(e) => onChangeProjectName(e.target.value)}
              placeholder="例如：风电齿轮箱预测性维护专利底稿"
              className={inputClass}
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="raw-disclosure-input"
                className="block text-sm font-semibold text-slate-900 dark:text-stone-100"
              >
                原始研发文档 / 设计方案 / 算法笔记
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-stone-400">
                已输入 {rawDisclosure.length.toLocaleString()} 字（全程零截断注入）
              </span>
            </div>
            <textarea
              id="raw-disclosure-input"
              rows={12}
              value={rawDisclosure}
              onChange={(e) => {
                onChangeRawDisclosure(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="直接粘贴您的完整研发设计文档、架构说明、公式推导、硬件/软件选型与实测数据。完成后点击右下角「一键生成 5 章专利底稿」即可自动产出终稿..."
              className={`${inputClass} py-3 leading-relaxed resize-y`}
            />
          </div>

          <div className="pt-3 border-t border-slate-200/70 dark:border-amber-100/10 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-slate-500 dark:text-stone-400">
              自动流水线：锁定术语标号 → 5 章按依赖顺序撰写 → 内置总编全局重构润色 → 导出 Word (.docx)
            </p>

            <button
              type="button"
              disabled={isPipelineRunning}
              onClick={handleOneClickStart}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl glass-btn-primary text-sm font-semibold text-white disabled:opacity-50 whitespace-nowrap"
            >
              <Zap className="h-4 w-4" aria-hidden="true" />
              一键生成 5 章专利底稿
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

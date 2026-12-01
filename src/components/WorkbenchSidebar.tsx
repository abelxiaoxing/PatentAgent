import {
  Check,
  FilePenLine,
  FileText,
  FolderPlus,
  Loader2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  PATENT_CHAPTERS,
  type ChapterId,
  type ChapterStatus,
  type PatentProject,
  type WorkflowStep,
} from '../lib/patentStructure';

interface WorkbenchSidebarProps {
  projects: PatentProject[];
  activeProject: PatentProject;
  isOpen: boolean;
  streamingChapterId: ChapterId | null;
  isStreamingOutline: boolean;
  onClose: () => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: () => void;
  onDeleteProject: (projectId: string) => void;
  onSelectStep: (step: WorkflowStep) => void;
  onSelectChapter: (chapterId: ChapterId) => void;
  onOpenSettings: () => void;
}

function renderStatusLabel(status: ChapterStatus, isStreaming: boolean) {
  if (isStreaming) {
    return (
      <span className="inline-flex items-center gap-1 text-blue-700 dark:text-amber-400 font-medium">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        生成中
      </span>
    );
  }
  if (status === 'modified') {
    return (
      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
        <FilePenLine className="h-3 w-3" aria-hidden="true" />
        已修改
      </span>
    );
  }
  if (status === 'generated') {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
        <Check className="h-3 w-3" aria-hidden="true" />
        已生成
      </span>
    );
  }
  return <span className="text-slate-400 dark:text-stone-500">未生成</span>;
}

export function WorkbenchSidebar({
  projects,
  activeProject,
  isOpen,
  streamingChapterId,
  isStreamingOutline,
  onClose,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onSelectStep,
  onSelectChapter,
  onOpenSettings,
}: WorkbenchSidebarProps) {
  const completedChapters = PATENT_CHAPTERS.filter(
    (ch) => activeProject.chapters[ch.id]?.status !== 'empty'
  ).length;

  const hasIntakeSource = Boolean(
    activeProject.rawDisclosure.trim() || activeProject.idea.topic.trim()
  );

  const outlineStatusText = isStreamingOutline
    ? '生成中'
    : activeProject.outlineConfirmed
      ? '已锁定'
      : activeProject.outline.trim()
        ? '已生成'
        : '可选';

  const sidebarBody = (
    <div className="flex h-full flex-col glass-chrome border-r">
      {/* Brand Row */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200/70 dark:border-amber-100/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl glass-btn-ink text-white dark:text-stone-950 shrink-0">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-stone-100 whitespace-nowrap">
            PatentAgent
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭侧边栏"
          className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 dark:text-stone-400 hover:bg-slate-200/50 dark:hover:bg-amber-100/10 hover:text-slate-900 dark:hover:text-stone-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Project Switcher */}
      <div className="px-4 py-3.5 border-b glass-subbar space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="project-switcher"
            className="text-xs font-semibold text-slate-600 dark:text-stone-400"
          >
            专利底稿项目（{projects.length}）
          </label>
          <button
            type="button"
            onClick={() => {
              onCreateProject();
              onClose();
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-amber-400 hover:text-blue-800 dark:hover:text-amber-300 whitespace-nowrap"
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            新建项目
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            id="project-switcher"
            aria-label="切换专利底稿项目"
            value={activeProject.id}
            onChange={(e) => {
              onSelectProject(e.target.value);
              onClose();
            }}
            className="flex-1 min-w-0 rounded-xl glass-input px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-stone-100 focus:border-blue-500 dark:focus:border-amber-400 focus:outline-none truncate"
          >
            {projects.map((p) => (
              <option
                key={p.id}
                value={p.id}
                className="bg-white dark:bg-stone-900 text-slate-900 dark:text-stone-100"
              >
                {p.name}
              </option>
            ))}
          </select>

          {projects.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteProject(activeProject.id)}
              aria-label={`删除项目 ${activeProject.name}`}
              title="删除当前项目"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl glass-btn text-slate-500 dark:text-stone-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Workflow & Chapters Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <nav aria-label="专利底稿流程">
          <div className="px-2 mb-2 text-xs font-semibold text-slate-500 dark:text-stone-400">
            底稿流程
          </div>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onSelectStep('idea');
                onClose();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left border ${
                activeProject.currentStep === 'idea'
                  ? 'bg-blue-600/12 dark:bg-amber-400/14 border-blue-500/20 dark:border-amber-400/28 text-blue-700 dark:text-amber-300'
                  : 'border-transparent text-slate-700 dark:text-stone-300 hover:bg-white/55 dark:hover:bg-amber-100/8 hover:text-slate-900 dark:hover:text-stone-50'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <span className="font-mono text-xs tabular-nums opacity-75">01</span>
                <span className="truncate">研发文档交底</span>
              </span>
              {hasIntakeSource && (
                <span className="text-xs text-emerald-700 dark:text-emerald-400 shrink-0">
                  已就绪
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectStep('outline');
                onClose();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left border ${
                activeProject.currentStep === 'outline'
                  ? 'bg-blue-600/12 dark:bg-amber-400/14 border-blue-500/20 dark:border-amber-400/28 text-blue-700 dark:text-amber-300'
                  : 'border-transparent text-slate-700 dark:text-stone-300 hover:bg-white/55 dark:hover:bg-amber-100/8 hover:text-slate-900 dark:hover:text-stone-50'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <span className="font-mono text-xs tabular-nums opacity-75">02</span>
                <span className="truncate">内部蓝本与术语锁</span>
              </span>
              <span
                className={`text-xs shrink-0 ${
                  activeProject.outlineConfirmed
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : isStreamingOutline
                      ? 'text-blue-700 dark:text-amber-400'
                      : 'text-slate-400 dark:text-stone-500'
                }`}
              >
                {outlineStatusText}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectStep('drafting');
                onClose();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left border ${
                activeProject.currentStep === 'drafting'
                  ? 'bg-blue-600/12 dark:bg-amber-400/14 border-blue-500/20 dark:border-amber-400/28 text-blue-700 dark:text-amber-300'
                  : 'border-transparent text-slate-700 dark:text-stone-300 hover:bg-white/55 dark:hover:bg-amber-100/8 hover:text-slate-900 dark:hover:text-stone-50'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <span className="font-mono text-xs tabular-nums opacity-75">03</span>
                <span className="truncate">专利底稿正文</span>
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-stone-400 shrink-0">
                {completedChapters}/{PATENT_CHAPTERS.length}
              </span>
            </button>
          </div>
        </nav>

        {/* Strict 5-Chapter List */}
        <nav
          aria-label="专利底稿章节"
          className="border-t border-slate-200/70 dark:border-amber-100/10 pt-4"
        >
          <div className="flex items-center justify-between px-2 mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-stone-400">
              专利底稿终稿（5 章）
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-stone-500">
              {completedChapters}/{PATENT_CHAPTERS.length}
            </span>
          </div>
          <div className="space-y-0.5">
            {PATENT_CHAPTERS.map((chapter) => {
              const chState = activeProject.chapters[chapter.id];
              const isSelected =
                activeProject.currentStep === 'drafting' &&
                activeProject.activeChapterId === chapter.id;
              const isStreaming = streamingChapterId === chapter.id;

              return (
                <button
                  key={chapter.id}
                  type="button"
                  onClick={() => {
                    onSelectChapter(chapter.id);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition-colors text-left border ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-800 shadow-sm dark:bg-amber-100/12 dark:text-stone-50 dark:border-amber-200/24 dark:shadow-[inset_0_1px_0_rgba(255,241,224,0.26),0_6px_18px_rgba(12,8,4,0.36)] font-medium'
                      : 'border-transparent text-slate-700 dark:text-stone-300 hover:bg-white/55 dark:hover:bg-amber-100/8 hover:text-slate-900 dark:hover:text-stone-50'
                  }`}
                >
                  <span className="truncate">
                    {chapter.cnIndex}、{chapter.title}
                  </span>
                  <span
                    className={`text-xs shrink-0 ${
                      isSelected ? 'opacity-90 [&_*]:text-white/85 dark:[&_*]:text-emerald-300' : ''
                    }`}
                  >
                    {renderStatusLabel(chState?.status ?? 'empty', isStreaming)}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Bottom Settings Control */}
      <div className="p-3.5 border-t glass-subbar shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onClose();
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl glass-btn text-sm font-medium text-slate-700 dark:text-stone-200 hover:text-slate-900 dark:hover:text-stone-50 whitespace-nowrap"
        >
          <SlidersHorizontal
            className="h-4 w-4 text-slate-500 dark:text-stone-400 shrink-0"
            aria-hidden="true"
          />
          模型接口设置
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-72 shrink-0 h-screen sticky top-0">
        {sidebarBody}
      </aside>
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-76 max-w-[85vw] h-full shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}

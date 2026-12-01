import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Eye, Menu, Moon, SlidersHorizontal, Sun, X } from 'lucide-react';
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  loadBrowserTheme,
  toggleThemeMode,
  type ThemeMode,
} from './lib/theme';
import {
  DEFAULT_MODEL_SETTINGS,
  PATENT_CHAPTER_MAP,
  POLISH_EXECUTION_ORDER,
  createBlankProject,
  migrateProject,
  resolveEffectiveModelSettings,
  type ChapterId,
  type DiagramChatMessage,
  type GlossaryTerm,
  type ImplementationPointPlan,
  type ModelSettings,
  type PatentProject,
  type ServerProviderStatus,
  type WorkflowStep,
} from './lib/patentStructure';
import {
  applyEditedChapter,
  applyEditedOutline,
  applyGeneratedChapter,
  applyGeneratedOutline,
  assemblePatentMarkdown,
  buildConsistencyContext,
  extractGlossaryFromOutline,
  getPendingChapterIdsInDependencyOrder,
  sanitizeFilename,
  selectChapterVersion,
  selectOutlineVersion,
} from './lib/patentLogic';
import {
  extractMermaidFigures,
  parseDiagramChatResponse,
  replaceMermaidFigure,
  type PatentDiagramKind,
} from './lib/drawingsHelper';
import { consumeSSEStream } from './lib/streamClient';
import { exportPatentToDocx } from './utils/docxExport';
import { createDemoProject, upgradeStaleDemoProject } from './data/demoProjects';
import { WorkbenchSidebar } from './components/WorkbenchSidebar';
import { IdeaStepView } from './components/IdeaStepView';
import { OutlineStepView } from './components/OutlineStepView';
import { ChapterWorkbenchView } from './components/ChapterWorkbenchView';
import { FullDocumentModal } from './components/FullDocumentModal';
import { ModelSettingsModal } from './components/ModelSettingsModal';

const PROJECTS_STORAGE_KEY = 'patent_agent_v2_projects';
const ACTIVE_ID_STORAGE_KEY = 'patent_agent_v2_active_project_id';
const SETTINGS_STORAGE_KEY = 'patent_agent_v2_model_settings';

function loadInitialProjects(): PatentProject[] {
  if (typeof window === 'undefined') return [createDemoProject()];
  try {
    const raw = window.localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PatentProject>[];
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.chapters) {
        return parsed.map((item) => upgradeStaleDemoProject(migrateProject(item)));
      }
    }
  } catch {
    // Fallback to demo project
  }
  return [createDemoProject()];
}

function loadInitialActiveId(projects: PatentProject[]): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(ACTIVE_ID_STORAGE_KEY);
    if (saved && projects.some((p) => p.id === saved)) {
      return saved;
    }
  }
  return projects[0].id;
}

function loadInitialSettings(): ModelSettings {
  if (typeof window === 'undefined') return DEFAULT_MODEL_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ModelSettings>;
      return {
        provider:
          parsed.provider === 'gemini' || parsed.provider === 'openai_compatible'
            ? parsed.provider
            : null,
        model:
          parsed.model === 'gemini-3.1-flash-lite' || parsed.model === 'gemini-4-hydrogen'
            ? parsed.model
            : null,
        thinkingLevel:
          parsed.thinkingLevel === 'LOW' || parsed.thinkingLevel === 'HIGH'
            ? parsed.thinkingLevel
            : 'MEDIUM',
        openaiBaseUrl:
          typeof parsed.openaiBaseUrl === 'string' && parsed.openaiBaseUrl.trim()
            ? parsed.openaiBaseUrl
            : null,
        openaiApiKey: '',
        openaiModel:
          typeof parsed.openaiModel === 'string' && parsed.openaiModel.trim()
            ? parsed.openaiModel
            : null,
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_MODEL_SETTINGS;
}

async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

export default function App() {
  const [projects, setProjects] = useState<PatentProject[]>(loadInitialProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(() =>
    loadInitialActiveId(loadInitialProjects())
  );
  const [modelSettings, setModelSettings] = useState<ModelSettings>(loadInitialSettings);
  const [serverStatus, setServerStatus] = useState<ServerProviderStatus | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(loadBrowserTheme);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fullPreviewOpen, setFullPreviewOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [isStreamingOutline, setIsStreamingOutline] = useState(false);
  const [streamingChapterId, setStreamingChapterId] = useState<ChapterId | null>(null);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgressLabel, setBatchProgressLabel] = useState<string | null>(null);
  const [isExportingDocx, setIsExportingDocx] = useState(false);

  const [isDiagramChatStreaming, setIsDiagramChatStreaming] = useState(false);
  const [diagramChatStreamPreview, setDiagramChatStreamPreview] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const batchCancelledRef = useRef(false);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0];

  useEffect(() => {
    let active = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerProviderStatus | null) => {
        if (active && data) {
          setServerStatus(data);
        }
      })
      .catch(() => {
        // Non-blocking health check
      });
    return () => {
      active = false;
    };
  }, [settingsOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
      window.localStorage.setItem(ACTIVE_ID_STORAGE_KEY, activeProject.id);
    } catch {
      // Ignore quota errors
    }
  }, [projects, activeProject.id]);

  useEffect(() => {
    try {
      const { openaiApiKey: _omitSecret, ...persistable } = modelSettings;
      void _omitSecret;
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // ignore
    }
  }, [modelSettings]);

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const effectiveModel = resolveEffectiveModelSettings(modelSettings, serverStatus);

  const buildModelPayload = () => ({
    provider: effectiveModel.provider,
    model: modelSettings.model ?? undefined,
    thinkingLevel: effectiveModel.thinkingLevel,
    openaiBaseUrl:
      modelSettings.openaiBaseUrl !== null ? modelSettings.openaiBaseUrl : undefined,
    openaiApiKey: modelSettings.openaiApiKey.trim() || undefined,
    openaiModel:
      modelSettings.openaiModel !== null ? modelSettings.openaiModel : undefined,
  });

  /**
   * Builds the byte-identical 256k Prefix-Cache payload shared by every generation/polish/chat call.
   */
  const buildStaticContextPayload = (proj: PatentProject) => ({
    rawDisclosure: proj.rawDisclosure,
    idea: proj.idea,
    clarifyingQuestions: proj.clarifyingQuestions,
    glossary: proj.glossary,
    outline: proj.outline,
  });

  const updateActiveProject = (updater: (proj: PatentProject) => PatentProject) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? updater(p) : p))
    );
  };

  const stopActiveStream = () => {
    batchCancelledRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const handleCreateProject = () => {
    stopActiveStream();
    setErrorBanner(null);
    const nextIndex = projects.length + 1;
    const newProj = createBlankProject(`专利底稿 #${nextIndex}`);
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
  };

  const handleDeleteProject = (projectId: string) => {
    if (projects.length <= 1) return;
    stopActiveStream();
    setProjects((prev) => {
      const remaining = prev.filter((p) => p.id !== projectId);
      if (activeProjectId === projectId && remaining.length > 0) {
        setActiveProjectId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSelectStep = (step: WorkflowStep) => {
    setErrorBanner(null);
    updateActiveProject((p) => ({ ...p, currentStep: step }));
  };

  const handleSelectChapter = (chapterId: ChapterId) => {
    setErrorBanner(null);
    updateActiveProject((p) => ({
      ...p,
      currentStep: 'drafting',
      activeChapterId: chapterId,
    }));
  };

  const handleGenerateOutline = async (
    projectOverride?: PatentProject,
    stayOnCurrentStep = false
  ): Promise<PatentProject> => {
    const baseProj = projectOverride ?? activeProject;
    setErrorBanner(null);
    setIsStreamingOutline(true);
    const controller = new AbortController();
    abortRef.current = controller;

    if (!stayOnCurrentStep) {
      updateActiveProject((p) => ({
        ...p,
        currentStep: 'outline',
        outline: '',
        outlineConfirmed: false,
      }));
    }

    let latestText = '';
    try {
      const result = await consumeSSEStream({
        url: '/api/stream/outline',
        body: {
          ...buildStaticContextPayload(baseProj),
          ...buildModelPayload(),
        },
        signal: controller.signal,
        onChunk: (_chunk, accumulated) => {
          latestText = accumulated;
          updateActiveProject((p) => ({
            ...p,
            outline: accumulated,
            outlineUpdatedAt: Date.now(),
          }));
        },
      });

      const finalText = (result || latestText).trim();
      if (finalText) {
        const updated = applyGeneratedOutline(baseProj, finalText);
        updateActiveProject((p) => applyGeneratedOutline(p, finalText));
        return updated;
      }
      return baseProj;
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : '流式生成内部撰写蓝本失败。');
      }
      throw err;
    } finally {
      setIsStreamingOutline(false);
      abortRef.current = null;
    }
  };

  const handleReviseOutline = async (instruction: string) => {
    const currentOutline = activeProject.outline;
    if (!currentOutline.trim() || !instruction.trim()) return;

    setErrorBanner(null);
    setIsStreamingOutline(true);
    const controller = new AbortController();
    abortRef.current = controller;
    let latestText = '';

    try {
      const revised = await consumeSSEStream({
        url: '/api/stream/revise-outline',
        body: {
          currentOutline,
          instruction,
          ...buildStaticContextPayload(activeProject),
          ...buildModelPayload(),
        },
        signal: controller.signal,
        onChunk: (_chunk, accumulated) => {
          latestText = accumulated;
          updateActiveProject((p) => ({
            ...p,
            outline: accumulated,
            outlineConfirmed: false,
            outlineUpdatedAt: Date.now(),
          }));
        },
      });

      const finalText = (revised || latestText).trim();
      if (finalText) {
        updateActiveProject((p) => applyGeneratedOutline(p, finalText));
      }
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : '按指令修订内部撰写蓝本失败。');
      }
    } finally {
      setIsStreamingOutline(false);
      abortRef.current = null;
    }
  };

  const handleExtractGlossary = () => {
    const extracted = extractGlossaryFromOutline(activeProject.outline);
    if (extracted.length === 0) {
      setErrorBanner(
        '未能从当前蓝本中识别到标准「标号 + 术语」条目（如 | 10 | 模块名 | 或 10-模块名），您可以手动点击「新增条目」维护术语锁。'
      );
      return;
    }
    setErrorBanner(null);
    updateActiveProject((p) => ({
      ...p,
      glossary: extracted,
      updatedAt: Date.now(),
    }));
  };

  /**
   * Mode A Deep Implementation Engine for "五、具体实施方式":
   * 1. Extracts 3-5 core implementation points from rawDisclosure + 3.2 + drawings.
   * 2. Sequentially streams each point with full 256k Prefix-Cache + prior expanded points.
   * 3. Assembles a seamless, deeply detailed chapter with opening lead-in and standard closing disclaimer.
   */
  const streamImplementationChapterModeA = async (
    projectSnapshot: PatentProject,
    progressPrefix?: string
  ): Promise<PatentProject> => {
    setStreamingChapterId('implementation');
    const consistency = buildConsistencyContext(projectSnapshot, 'implementation');

    updateActiveProject((p) => ({
      ...p,
      activeChapterId: 'implementation',
      chapters: {
        ...p.chapters,
        implementation: {
          ...p.chapters.implementation,
          content: '',
        },
      },
    }));

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setBatchProgressLabel(
        `${progressPrefix ? `${progressPrefix} · ` : ''}模式 A：正在拆解《五、具体实施方式》核心实施要点...`
      );

      const planRes = await fetch('/api/implementation/plan-points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildStaticContextPayload(projectSnapshot),
          inventionContent: projectSnapshot.chapters.invention?.content ?? '',
          consistencyContext: consistency.contextText,
          ...buildModelPayload(),
        }),
        signal: controller.signal,
      });

      const planData = (await planRes.json().catch(() => ({}))) as {
        points?: ImplementationPointPlan[];
        error?: string;
      };
      if (!planRes.ok || !Array.isArray(planData.points) || planData.points.length === 0) {
        throw new Error(planData.error || '拆解具体实施方式要点失败。');
      }

      const points = planData.points;
      const introParagraph =
        '下面结合附图及具体优选实施例，对本发明的技术方案作进一步详细说明。';
      const closingParagraph =
        '需要说明的是，以上实施例仅用于说明本发明的技术方案而非对其保护范围的限制；本领域技术人员在本发明技术构思范围内所作的任何等效替换或改进，均应落入本发明的保护范围之内。';

      const expandedSections: string[] = [];

      for (let idx = 0; idx < points.length; idx++) {
        if (batchCancelledRef.current) break;

        const pt = points[idx];
        const pointHeading = `### 实施例要点 ${idx + 1}：${pt.title}`;
        const pointController = new AbortController();
        abortRef.current = pointController;

        setBatchProgressLabel(
          `${progressPrefix ? `${progressPrefix} · ` : ''}模式 A 逐要点深挖（${idx + 1}/${points.length}）：${pt.title}...`
        );

        const priorBody = expandedSections.join('\n\n');
        let pointAccumulated = '';

        const pointResult = await consumeSSEStream({
          url: '/api/stream/implementation-point',
          body: {
            ...buildStaticContextPayload(projectSnapshot),
            consistencyContext: consistency.contextText,
            allPoints: points,
            currentIndex: idx,
            previousExpandedText: priorBody,
            ...buildModelPayload(),
          },
          signal: pointController.signal,
          onChunk: (_chunk, accumulated) => {
            pointAccumulated = accumulated;
            const liveDraft = [
              introParagraph,
              ...expandedSections,
              `${pointHeading}\n\n${accumulated}`,
            ].join('\n\n');

            updateActiveProject((p) => ({
              ...p,
              chapters: {
                ...p.chapters,
                implementation: {
                  ...p.chapters.implementation,
                  content: liveDraft,
                },
              },
            }));
          },
        });

        const finalPointBody = (pointResult || pointAccumulated).trim();
        if (finalPointBody) {
          expandedSections.push(`${pointHeading}\n\n${finalPointBody}`);
        }
      }

      if (expandedSections.length === 0) {
        return projectSnapshot;
      }

      const fullContent = [introParagraph, ...expandedSections, closingParagraph].join('\n\n');
      const updatedProject = applyGeneratedChapter(
        projectSnapshot,
        'implementation',
        fullContent
      );
      updateActiveProject((p) => applyGeneratedChapter(p, 'implementation', fullContent));
      return updatedProject;
    } finally {
      setStreamingChapterId(null);
      abortRef.current = null;
      if (!isBatchRunning) {
        setBatchProgressLabel(null);
      }
    }
  };

  const streamSingleChapter = async (
    projectSnapshot: PatentProject,
    chapterId: ChapterId,
    progressPrefix?: string
  ): Promise<PatentProject> => {
    // Route "五、具体实施方式" directly through Mode A deep per-point expansion!
    if (chapterId === 'implementation') {
      return streamImplementationChapterModeA(projectSnapshot, progressPrefix);
    }

    setStreamingChapterId(chapterId);
    const controller = new AbortController();
    abortRef.current = controller;

    const consistency = buildConsistencyContext(projectSnapshot, chapterId);
    let latestText = '';

    updateActiveProject((p) => ({
      ...p,
      activeChapterId: chapterId,
      chapters: {
        ...p.chapters,
        [chapterId]: {
          ...p.chapters[chapterId],
          content: '',
        },
      },
    }));

    try {
      const fullText = await consumeSSEStream({
        url: '/api/stream/chapter',
        body: {
          chapterId,
          ...buildStaticContextPayload(projectSnapshot),
          consistencyContext: consistency.contextText,
          ...buildModelPayload(),
        },
        signal: controller.signal,
        onChunk: (_chunk, accumulated) => {
          latestText = accumulated;
          updateActiveProject((p) => ({
            ...p,
            chapters: {
              ...p.chapters,
              [chapterId]: {
                ...p.chapters[chapterId],
                content: accumulated,
              },
            },
          }));
        },
      });

      const finalText = (fullText || latestText).trim();
      const updatedProject = applyGeneratedChapter(projectSnapshot, chapterId, finalText);
      updateActiveProject((p) => applyGeneratedChapter(p, chapterId, finalText));
      return updatedProject;
    } finally {
      setStreamingChapterId(null);
      abortRef.current = null;
    }
  };

  const streamPolishSingleChapter = async (
    projectSnapshot: PatentProject,
    chapterId: ChapterId
  ): Promise<PatentProject> => {
    const currentContent = projectSnapshot.chapters[chapterId]?.content ?? '';
    if (!currentContent.trim()) return projectSnapshot;

    setStreamingChapterId(chapterId);
    const controller = new AbortController();
    abortRef.current = controller;

    const consistency = buildConsistencyContext(projectSnapshot, chapterId, {
      includeFullMermaid: chapterId === 'drawings',
    });
    let latestText = '';

    updateActiveProject((p) => ({
      ...p,
      activeChapterId: chapterId,
    }));

    try {
      const polished = await consumeSSEStream({
        url: '/api/stream/polish',
        body: {
          chapterId,
          targetContent: currentContent,
          globalContext: consistency.contextText,
          ...buildStaticContextPayload(projectSnapshot),
          ...buildModelPayload(),
        },
        signal: controller.signal,
        onChunk: (_chunk, accumulated) => {
          latestText = accumulated;
          updateActiveProject((p) => ({
            ...p,
            chapters: {
              ...p.chapters,
              [chapterId]: {
                ...p.chapters[chapterId],
                content: accumulated,
              },
            },
          }));
        },
      });

      const finalText = (polished || latestText).trim();
      if (!finalText) return projectSnapshot;
      const updatedProject = applyGeneratedChapter(projectSnapshot, chapterId, finalText);
      updateActiveProject((p) => applyGeneratedChapter(p, chapterId, finalText));
      return updatedProject;
    } finally {
      setStreamingChapterId(null);
      abortRef.current = null;
    }
  };

  const handleGenerateChapter = async (chapterId: ChapterId) => {
    setErrorBanner(null);
    batchCancelledRef.current = false;
    try {
      await streamSingleChapter(activeProject, chapterId);
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : `生成“${PATENT_CHAPTER_MAP[chapterId].title}”失败。`
        );
      }
    } finally {
      setBatchProgressLabel(null);
    }
  };

  const handleReviseChapter = async (chapterId: ChapterId, instruction: string) => {
    const currentContent = activeProject.chapters[chapterId]?.content ?? '';
    if (!currentContent.trim() || !instruction.trim()) return;

    setErrorBanner(null);
    setStreamingChapterId(chapterId);
    const controller = new AbortController();
    abortRef.current = controller;

    const consistency = buildConsistencyContext(activeProject, chapterId);
    let latestText = '';

    try {
      const revised = await consumeSSEStream({
        url: '/api/stream/revise-chapter',
        body: {
          chapterId,
          currentContent,
          instruction,
          ...buildStaticContextPayload(activeProject),
          consistencyContext: consistency.contextText,
          ...buildModelPayload(),
        },
        signal: controller.signal,
        onChunk: (_chunk, accumulated) => {
          latestText = accumulated;
          updateActiveProject((p) => ({
            ...p,
            chapters: {
              ...p.chapters,
              [chapterId]: {
                ...p.chapters[chapterId],
                content: accumulated,
              },
            },
          }));
        },
      });

      const finalText = (revised || latestText).trim();
      if (finalText) {
        updateActiveProject((p) => applyGeneratedChapter(p, chapterId, finalText));
      }
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : `按指令修订“${PATENT_CHAPTER_MAP[chapterId].title}”失败。`
        );
      }
    } finally {
      setStreamingChapterId(null);
      abortRef.current = null;
    }
  };

  const runPendingChaptersAndAutoPolish = async (initialSnapshot: PatentProject) => {
    let workingProject = initialSnapshot;
    const pending = getPendingChapterIdsInDependencyOrder(workingProject);

    for (let i = 0; i < pending.length; i++) {
      if (batchCancelledRef.current) break;
      const chapterId = pending[i];
      const def = PATENT_CHAPTER_MAP[chapterId];
      const prefix = `底稿撰写（${i + 1}/${pending.length}）`;
      setBatchProgressLabel(
        `${prefix}：正在撰写 ${def.cnIndex}、${def.title}...`
      );
      workingProject = await streamSingleChapter(workingProject, chapterId, prefix);
    }

    // Built-in automatic original Global Restructure & Polish pass across all 5 chapters
    if (!batchCancelledRef.current) {
      for (let i = 0; i < POLISH_EXECUTION_ORDER.length; i++) {
        if (batchCancelledRef.current) break;
        const chapterId = POLISH_EXECUTION_ORDER[i];
        if (!workingProject.chapters[chapterId]?.content.trim()) continue;
        const def = PATENT_CHAPTER_MAP[chapterId];
        setBatchProgressLabel(
          `内置总编全局重构与润色（${i + 1}/${POLISH_EXECUTION_ORDER.length}）：正在精修 ${def.cnIndex}、${def.title}...`
        );
        workingProject = await streamPolishSingleChapter(workingProject, chapterId);
      }
    }

    return workingProject;
  };

  const handleGenerateAllPending = async () => {
    const pending = getPendingChapterIdsInDependencyOrder(activeProject);
    if (pending.length === 0) return;

    setErrorBanner(null);
    setIsBatchRunning(true);
    batchCancelledRef.current = false;

    try {
      await runPendingChaptersAndAutoPolish(activeProject);
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : '批量生成专利底稿时出现错误。');
      }
    } finally {
      setIsBatchRunning(false);
      setBatchProgressLabel(null);
    }
  };

  /**
   * One-click end-to-end pipeline from pasted long R&D doc -> 5 chapters (Mode A implementation)
   * -> automatic original Global Restructure & Polish pass -> final deliverable!
   */
  const handleOneClickFullDraft = async () => {
    setErrorBanner(null);
    setIsBatchRunning(true);
    batchCancelledRef.current = false;

    let workingProject: PatentProject = {
      ...activeProject,
      currentStep: 'drafting',
      activeChapterId: 'background',
    };

    updateActiveProject((p) => ({
      ...p,
      currentStep: 'drafting',
      activeChapterId: 'background',
    }));

    try {
      // Silently build internal blueprint & glossary lock if neither exists yet
      if (!workingProject.outline.trim() && workingProject.glossary.length === 0) {
        setBatchProgressLabel(
          '内部准备阶段：正在解析完整研发文档并锁定统一术语与附图标记...'
        );
        workingProject = await handleGenerateOutline(workingProject, true);
        workingProject = {
          ...workingProject,
          outlineConfirmed: true,
          currentStep: 'drafting',
        };
        updateActiveProject((p) => ({
          ...p,
          outlineConfirmed: true,
          currentStep: 'drafting',
        }));
      }

      if (!batchCancelledRef.current) {
        await runPendingChaptersAndAutoPolish(workingProject);
      }
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : '一键生成完整专利底稿时出现错误。');
      }
    } finally {
      setIsBatchRunning(false);
      setBatchProgressLabel(null);
    }
  };

  /**
   * Interactive multi-turn AI Diagram Chat handler inside "四、附图说明".
   */
  const handleSendDiagramChat = async (
    userMessage: string,
    targetFigureIndex: number | null
  ) => {
    if (!userMessage.trim()) return;
    setErrorBanner(null);
    setIsDiagramChatStreaming(true);
    setDiagramChatStreamPreview('');

    const userMsg: DiagramChatMessage = {
      id: `dc_u_${Date.now()}`,
      role: 'user',
      content: userMessage.trim(),
      targetFigureIndex,
      timestamp: Date.now(),
    };

    const currentHistory = activeProject.diagramChatHistory ?? [];
    updateActiveProject((p) => ({
      ...p,
      diagramChatHistory: [...p.diagramChatHistory, userMsg],
      updatedAt: Date.now(),
    }));

    const controller = new AbortController();
    abortRef.current = controller;

    const currentDrawingsContent = activeProject.chapters.drawings?.content ?? '';
    const consistency = buildConsistencyContext(activeProject, 'drawings');

    let latestRaw = '';
    try {
      const fullRaw = await consumeSSEStream({
        url: '/api/stream/drawings-chat',
        body: {
          ...buildStaticContextPayload(activeProject),
          consistencyContext: consistency.contextText,
          currentDrawingsContent,
          targetFigureIndex,
          chatHistory: currentHistory,
          userMessage: userMessage.trim(),
          ...buildModelPayload(),
        },
        signal: controller.signal,
        onChunk: (_chunk, accumulated) => {
          latestRaw = accumulated;
          setDiagramChatStreamPreview(accumulated);
        },
      });

      const finalRaw = (fullRaw || latestRaw).trim();
      const existingFigures = extractMermaidFigures(currentDrawingsContent);
      const existingKind =
        targetFigureIndex !== null ? existingFigures[targetFigureIndex]?.kind : undefined;
      const targetKind: PatentDiagramKind =
        existingKind === 'patent-diagram' ? 'patent-diagram' : 'svg';
      const parsed = parseDiagramChatResponse(finalRaw, targetFigureIndex, targetKind);

      let appliedSummary: string | undefined;
      let nextDrawingsContent: string | null = null;

      if (parsed.updatedSingleMermaid && targetFigureIndex !== null) {
        nextDrawingsContent = replaceMermaidFigure(
          currentDrawingsContent,
          targetFigureIndex,
          parsed.updatedSingleMermaid,
          parsed.updatedSingleKind || targetKind
        );
        appliedSummary = `已自动更新「图 ${targetFigureIndex + 1}」并保存新版本（可随时切换版本回退）`;
      } else if (parsed.updatedContent) {
        nextDrawingsContent = parsed.updatedContent;
        appliedSummary = '已自动更新《四、附图说明》全文与附图并保存新版本';
      }

      const assistantMsg: DiagramChatMessage = {
        id: `dc_a_${Date.now()}`,
        role: 'assistant',
        content: parsed.explanation || '已完成附图调整。',
        targetFigureIndex,
        timestamp: Date.now(),
        appliedSummary,
      };

      updateActiveProject((p) => {
        const withDrawings = nextDrawingsContent
          ? applyGeneratedChapter(p, 'drawings', nextDrawingsContent)
          : p;
        return {
          ...withDrawings,
          diagramChatHistory: [...withDrawings.diagramChatHistory, assistantMsg],
          updatedAt: Date.now(),
        };
      });
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : '与 AI 对话调整附图失败。');
      }
    } finally {
      setIsDiagramChatStreaming(false);
      setDiagramChatStreamPreview('');
      abortRef.current = null;
    }
  };

  const handleAutoFixMermaid = (
    chapterId: ChapterId,
    figureIndex: number,
    fixedCode: string,
    kind?: PatentDiagramKind
  ) => {
    updateActiveProject((p) => {
      const currentContent = p.chapters[chapterId]?.content ?? '';
      const nextContent = replaceMermaidFigure(currentContent, figureIndex, fixedCode, kind);
      if (nextContent === currentContent) return p;
      return applyEditedChapter(p, chapterId, nextContent);
    });
  };

  const handleRequestAiRepairMermaid = async (
    brokenCode: string,
    errorMessage: string,
    figureTitle: string,
    diagramKind: PatentDiagramKind = 'mermaid'
  ): Promise<string | null> => {
    const response = await fetch('/api/mermaid/repair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brokenCode,
        errorMessage,
        figureTitle,
        diagramKind,
        ...buildModelPayload(),
      }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      repairedCode?: string;
      error?: string;
    };
    if (!response.ok || !data.repairedCode) {
      throw new Error(data.error || `自动修复失败（HTTP ${response.status}）`);
    }
    return data.repairedCode;
  };

  const handleCopyChapter = async () => {
    const ch = PATENT_CHAPTER_MAP[activeProject.activeChapterId];
    const text = activeProject.chapters[activeProject.activeChapterId]?.content ?? '';
    await copyTextToClipboard(`## ${ch.cnIndex}、${ch.title}\n\n${text}`);
  };

  const handleCopyAll = async () => {
    await copyTextToClipboard(assemblePatentMarkdown(activeProject));
  };

  const handleDownloadMarkdown = () => {
    const md = assemblePatentMarkdown(activeProject);
    const baseName = sanitizeFilename(
      activeProject.chapters.title?.content
        .trim()
        .split('\n')[0]
        ?.replace(/^#+\s*/, '')
        .replace(/\*\*/g, '') ||
        activeProject.idea.topic.trim() ||
        activeProject.name
    );
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}_专利底稿.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleDownloadDocx = async () => {
    setErrorBanner(null);
    setIsExportingDocx(true);
    try {
      await exportPatentToDocx(activeProject);
    } catch (err: unknown) {
      setErrorBanner(
        err instanceof Error ? err.message : '生成 Word (.docx) 文件失败，请稍后重试。'
      );
    } finally {
      setIsExportingDocx(false);
    }
  };

  const stepLabel =
    activeProject.currentStep === 'idea'
      ? '研发文档交底'
      : activeProject.currentStep === 'outline'
        ? '内部蓝本与术语锁'
        : `${PATENT_CHAPTER_MAP[activeProject.activeChapterId].cnIndex}、${PATENT_CHAPTER_MAP[activeProject.activeChapterId].title}`;

  return (
    <div className="min-h-screen flex text-slate-900 dark:text-stone-100">
      <WorkbenchSidebar
        projects={projects}
        activeProject={activeProject}
        isOpen={sidebarOpen}
        streamingChapterId={streamingChapterId}
        isStreamingOutline={isStreamingOutline}
        onClose={() => setSidebarOpen(false)}
        onSelectProject={(id) => {
          stopActiveStream();
          setErrorBanner(null);
          setActiveProjectId(id);
        }}
        onCreateProject={handleCreateProject}
        onDeleteProject={handleDeleteProject}
        onSelectStep={handleSelectStep}
        onSelectChapter={handleSelectChapter}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Liquid Glass Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 glass-chrome border-b px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="打开工作台导航"
              className="lg:hidden inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl glass-btn text-slate-700 dark:text-stone-200"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-900 dark:text-stone-100 truncate max-w-[140px] sm:max-w-[260px]">
                {activeProject.name}
              </span>
              <span className="text-slate-400 dark:text-stone-600" aria-hidden="true">
                /
              </span>
              <span className="text-slate-600 dark:text-stone-300 truncate">{stepLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((prev) => toggleThemeMode(prev))}
              aria-label={theme === 'dark' ? '切换为亮色模式' : '切换为暗色模式'}
              title={theme === 'dark' ? '切换为亮色模式' : '切换为暗色模式'}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span className="hidden sm:inline">亮色</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  <span className="hidden sm:inline">暗色</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="打开模型参数设置"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal
                className="h-3.5 w-3.5 text-slate-500 dark:text-stone-400"
                aria-hidden="true"
              />
              <span className="hidden sm:inline max-w-[150px] truncate">
                {effectiveModel.provider === 'gemini'
                  ? effectiveModel.geminiModel
                  : effectiveModel.openaiModel.trim() || '配置第三方模型'}
              </span>
              <span className="sm:hidden">模型</span>
            </button>

            <button
              type="button"
              onClick={() => setFullPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-ink text-xs font-medium text-white dark:text-stone-950 whitespace-nowrap shrink-0"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              预览与导出
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-7">
          {errorBanner && (
            <div
              role="alert"
              className="max-w-6xl mx-auto mb-5 flex items-start justify-between gap-3 rounded-2xl border border-red-200/80 dark:border-red-400/30 bg-red-50/85 dark:bg-red-950/60 backdrop-blur-xl px-4 py-3.5 text-sm text-red-800 dark:text-red-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="h-4 w-4 mt-0.5 shrink-0 text-red-600 dark:text-red-400"
                  aria-hidden="true"
                />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                aria-label="关闭错误提示"
                className="text-red-500 dark:text-red-300 hover:text-red-700 dark:hover:text-red-100 shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {activeProject.currentStep === 'idea' && (
            <IdeaStepView
              key={activeProject.id}
              projectName={activeProject.name}
              rawDisclosure={activeProject.rawDisclosure}
              idea={activeProject.idea}
              isPipelineRunning={isBatchRunning}
              onChangeProjectName={(name) =>
                updateActiveProject((p) => ({ ...p, name, updatedAt: Date.now() }))
              }
              onChangeRawDisclosure={(rawDisclosure) =>
                updateActiveProject((p) => ({ ...p, rawDisclosure, updatedAt: Date.now() }))
              }
              onChangeIdea={(idea) =>
                updateActiveProject((p) => ({ ...p, idea, updatedAt: Date.now() }))
              }
              onOneClickFullDraft={() => {
                void handleOneClickFullDraft();
              }}
            />
          )}

          {activeProject.currentStep === 'outline' && (
            <OutlineStepView
              outline={activeProject.outline}
              outlineVersions={activeProject.outlineVersions}
              activeOutlineVersionIndex={activeProject.activeOutlineVersionIndex}
              outlineConfirmed={activeProject.outlineConfirmed}
              glossary={activeProject.glossary}
              isStreaming={isStreamingOutline}
              onChangeOutline={(value) =>
                updateActiveProject((p) => applyEditedOutline(p, value))
              }
              onSelectOutlineVersion={(idx) =>
                updateActiveProject((p) => selectOutlineVersion(p, idx))
              }
              onGenerateOutline={async () => {
                await handleGenerateOutline().catch(() => {});
              }}
              onReviseOutline={handleReviseOutline}
              onStopStreaming={stopActiveStream}
              onChangeGlossary={(glossary: GlossaryTerm[]) =>
                updateActiveProject((p) => ({ ...p, glossary, updatedAt: Date.now() }))
              }
              onExtractGlossary={handleExtractGlossary}
              onConfirmAndAutoDraft={() => {
                updateActiveProject((p) => ({
                  ...p,
                  outlineConfirmed: true,
                  currentStep: 'drafting',
                  updatedAt: Date.now(),
                }));
                void handleOneClickFullDraft();
              }}
              onBackToIdea={() => handleSelectStep('idea')}
            />
          )}

          {activeProject.currentStep === 'drafting' && (
            <ChapterWorkbenchView
              project={activeProject}
              streamingChapterId={streamingChapterId}
              isBatchRunning={isBatchRunning}
              batchProgressLabel={batchProgressLabel}
              isExportingDocx={isExportingDocx}
              isDiagramChatStreaming={isDiagramChatStreaming}
              diagramChatStreamPreview={diagramChatStreamPreview}
              onGenerateChapter={handleGenerateChapter}
              onReviseChapter={handleReviseChapter}
              onGenerateAllPending={handleGenerateAllPending}
              onStopStreaming={stopActiveStream}
              onEditChapter={(chapterId, value) =>
                updateActiveProject((p) => applyEditedChapter(p, chapterId, value))
              }
              onAutoFixMermaid={handleAutoFixMermaid}
              onRequestAiRepairMermaid={handleRequestAiRepairMermaid}
              onSelectVersion={(chapterId, idx) =>
                updateActiveProject((p) => selectChapterVersion(p, chapterId, idx))
              }
              onSendDiagramChat={handleSendDiagramChat}
              onClearDiagramChat={() =>
                updateActiveProject((p) => ({
                  ...p,
                  diagramChatHistory: [],
                  updatedAt: Date.now(),
                }))
              }
              onCopyChapter={handleCopyChapter}
              onDownloadMarkdown={handleDownloadMarkdown}
              onDownloadDocx={handleDownloadDocx}
            />
          )}
        </main>
      </div>

      <ModelSettingsModal
        isOpen={settingsOpen}
        settings={modelSettings}
        serverStatus={serverStatus}
        onChange={setModelSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <FullDocumentModal
        project={activeProject}
        isOpen={fullPreviewOpen}
        isExportingDocx={isExportingDocx}
        onClose={() => setFullPreviewOpen(false)}
        onCopyAll={handleCopyAll}
        onDownloadMarkdown={handleDownloadMarkdown}
        onDownloadDocx={handleDownloadDocx}
      />
    </div>
  );
}

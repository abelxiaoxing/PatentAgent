export type WorkflowStep = 'idea' | 'outline' | 'drafting';

export type ChapterStatus = 'empty' | 'generated' | 'modified';

/**
 * Strictly matches the original PatentAgent patent disclosure draft ("专利底稿")
 * 5-chapter structure:
 * 一、发明名称 / 二、背景技术 / 三、发明内容 / 四、附图说明 / 五、具体实施方式
 */
export type ChapterId =
  | 'title'
  | 'background'
  | 'invention'
  | 'drawings'
  | 'implementation';

export interface PatentChapterDefinition {
  id: ChapterId;
  order: number;
  cnIndex: string;
  title: string;
  markdownHeading: string;
  shortDesc: string;
  guidance: string;
  /** Upstream chapters prioritized for terminology, logic & reference numeral consistency */
  priorityContextIds: ChapterId[];
  supportsMermaid?: boolean;
}

export const PATENT_CHAPTERS: PatentChapterDefinition[] = [
  {
    id: 'title',
    order: 1,
    cnIndex: '一',
    title: '发明名称',
    markdownHeading: '# 一、发明名称',
    shortDesc: '简洁、准确反映发明主题与核心创新点（不超过25字）',
    guidance: '符合中国专利命名规范，给出 1 个首选正式名称与 2 个备选名称，均不超过 25 字。',
    priorityContextIds: ['invention', 'background', 'implementation'],
  },
  {
    id: 'background',
    order: 2,
    cnIndex: '二',
    title: '背景技术',
    markdownHeading: '# 二、背景技术',
    shortDesc: '客观分析最接近现有技术并深入剖析技术缺陷与成因',
    guidance:
      '严格包含 2.1 对最接近发明的同类现有技术状况加以分析说明 与 2.2 实事求是地指出现有技术存在的问题，尽可能分析存在的原因。',
    priorityContextIds: [],
  },
  {
    id: 'invention',
    order: 3,
    cnIndex: '三',
    title: '发明内容',
    markdownHeading: '# 三、发明内容',
    shortDesc: '完整阐述发明目的、详细技术解决方案（含原理/参数）与因果论证有益效果',
    guidance: '严格包含 3.1 发明目的、3.2 技术解决方案（含物理原理/数学公式/量化参数）及 3.3 技术效果。',
    priorityContextIds: ['background'],
  },
  {
    id: 'drawings',
    order: 4,
    cnIndex: '四',
    title: '附图说明',
    markdownHeading: '# 四、附图说明',
    shortDesc: '列出 2~4 幅专利附图名称、统一附图标记说明与顶会科研级原生矢量 SVG 附图',
    guidance:
      '全稿附图默认采用科研级原生矢量 SVG 引擎绘制（支持信号波形、频谱、张量块、置信曲线与多层架构），内置自动排版防溢出优化、一键切换「学术风 / 专利黑白」与多轮 AI 逐元素对话精修。',
    priorityContextIds: ['invention', 'background'],
    supportsMermaid: true,
  },
  {
    id: 'implementation',
    order: 5,
    cnIndex: '五',
    title: '具体实施方式',
    markdownHeading: '# 五、具体实施方式',
    shortDesc: '按核心技术要点逐项深度展开可操作的优选实施例、器件选型与参数范围',
    guidance:
      '采用模式 A 逐要点深度展开：严格对齐完整原始研发文档、3.2 技术方案与第四章附图标记，确保本领域技术人员可照此实施。',
    priorityContextIds: ['invention', 'drawings', 'background'],
  },
];

export const PATENT_CHAPTER_MAP: Record<ChapterId, PatentChapterDefinition> =
  PATENT_CHAPTERS.reduce(
    (acc, chapter) => {
      acc[chapter.id] = chapter;
      return acc;
    },
    {} as Record<ChapterId, PatentChapterDefinition>
  );

/**
 * Optimal causal drafting order for the 5-chapter patent draft:
 * 1. 二、背景技术 (anchor defects & root causes)
 * 2. 三、发明内容 (3.1 mirrors 2.2 -> 3.2 detailed solution -> 3.3 causal effects)
 * 3. 四、附图说明 (2~5 figures + locked numerals + B&W Mermaid)
 * 4. 五、具体实施方式 (Mode A: per-point deep expansion with full R&D doc + numerals)
 * 5. 一、发明名称 (synthesizes final <=25-char title after reading full draft)
 */
export const DRAFTING_DEPENDENCY_ORDER: ChapterId[] = [
  'background',
  'invention',
  'drawings',
  'implementation',
  'title',
];

/**
 * Execution order for the automatic post-drafting global restructure & polish pass.
 */
export const POLISH_EXECUTION_ORDER: ChapterId[] = [
  'background',
  'invention',
  'drawings',
  'implementation',
  'title',
];

export const OUTLINE_REVISION_INTENTS: string[] = [
  '深化现有技术缺陷与根因分析',
  '拆细核心技术方案要点与量化参数',
  '优化附图构思与统一附图标记',
  '补充具体实施方式的关键实施例与选型',
];

export const CHAPTER_REVISION_INTENTS: Record<ChapterId, string[]> = {
  title: ['严格压缩至25字以内', '突出核心技术特征', '去商业化更符合专利规范'],
  background: [
    '深挖现有技术物理/结构根因',
    '弱化主观评价增强客观性',
    '强化 2.1 与 2.2 的逻辑铺垫衔接',
  ],
  invention: [
    '补充技术原理、LaTeX 公式与量化参数',
    '强化 3.3 有益效果的因果与量化对比',
    '确保 3.1 与背景技术缺陷一一对应',
  ],
  drawings: [
    '精简流程图节点防拥挤',
    '补充核心算法细节流程图',
    '严格核对全部附图标记与术语一致性',
  ],
  implementation: [
    '补充第二优选实施例与替代实现',
    '细化硬件器件选型与数值参数区间',
    '逐一补齐全部附图标记与步骤编号',
  ],
};

export const DIAGRAM_CHAT_QUICK_INTENTS: string[] = [
  '优化画布三栏栅格与留白，消除文字拥挤',
  '在传感器或算法模块内补充微缩波形/频谱/曲线图',
  '将反馈控制环改为虚线正交折线并补齐箭头标注',
  '把指定模块加宽并补充关键量化参数标注',
  '补全全部专利标号圆徽章并与正文标记对齐',
  '新增一幅核心算法/物理结构原理矢量图',
];

export interface ClarifyingQuestion {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface GlossaryTerm {
  id: string;
  numeral: string;
  term: string;
  role: string;
}

export interface ImplementationPointPlan {
  title: string;
  focus: string;
  targetNumerals?: string[];
}

export interface DiagramChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  targetFigureIndex: number | null;
  timestamp: number;
  appliedSummary?: string;
}

export interface TechnicalIdea {
  topic: string;
  technicalField: string;
  backgroundAndPainPoints: string;
  coreSolutionPoints: string;
  additionalNotes: string;
}

export interface ChapterState {
  content: string;
  status: ChapterStatus;
  versions: string[];
  activeVersionIndex: number;
  updatedAt: number | null;
}

export interface PatentProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  currentStep: WorkflowStep;
  activeChapterId: ChapterId;
  rawDisclosure: string;
  clarifyingQuestions: ClarifyingQuestion[];
  idea: TechnicalIdea;
  outline: string;
  outlineVersions: string[];
  activeOutlineVersionIndex: number;
  outlineConfirmed: boolean;
  outlineUpdatedAt: number | null;
  glossary: GlossaryTerm[];
  diagramChatHistory: DiagramChatMessage[];
  chapters: Record<ChapterId, ChapterState>;
}

export type LlmProvider = 'gemini' | 'openai_compatible';
export type GeminiModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
export type ThinkingDepth = 'LOW' | 'MEDIUM' | 'HIGH';

export interface ModelSettings {
  /** null means follow server environment default */
  provider: LlmProvider | null;
  /** null means follow server GEMINI_MODEL */
  model: GeminiModelId | null;
  thinkingLevel: ThinkingDepth;
  /** null means follow server LLM_BASE_URL */
  openaiBaseUrl: string | null;
  /** Held strictly in browser session memory; empty means follow server LLM_API_KEY */
  openaiApiKey: string;
  /** null means follow server LLM_MODEL */
  openaiModel: string | null;
}

export interface ServerProviderStatus {
  defaultProvider: LlmProvider;
  llmConfigured: boolean;
  llmBaseUrlConfigured: boolean;
  llmApiKeyConfigured: boolean;
  llmDefaultBaseUrl: string;
  llmDefaultHost: string | null;
  llmDefaultModel: string;
  geminiConfigured: boolean;
  geminiDefaultModel: GeminiModelId;
}

export interface EffectiveModelConfig {
  provider: LlmProvider;
  geminiModel: GeminiModelId;
  thinkingLevel: ThinkingDepth;
  openaiBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
  isBaseUrlFromServer: boolean;
  isModelFromServer: boolean;
  isApiKeyFromServer: boolean;
  isGeminiModelFromServer: boolean;
  hasManualOverrides: boolean;
}

export const MODEL_OPTIONS: Array<{
  id: GeminiModelId;
  label: string;
  description: string;
  supportsThinkingLevel: boolean;
}> = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Flash（推理默认）',
    description: '高逻辑严谨度与长上下文一致性，支持调节推理深度，适合撰写技术方案与具体实施方式。',
    supportsThinkingLevel: true,
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite（极速）',
    description: '超低延迟快速草拟，适合快速迭代技术蓝本与附图调优。',
    supportsThinkingLevel: false,
  },
];

export const DEFAULT_MODEL_SETTINGS: ModelSettings = {
  provider: null,
  model: null,
  thinkingLevel: 'MEDIUM',
  openaiBaseUrl: null,
  openaiApiKey: '',
  openaiModel: null,
};

export function resolveEffectiveModelSettings(
  settings: ModelSettings,
  serverStatus?: ServerProviderStatus | null
): EffectiveModelConfig {
  const provider: LlmProvider =
    settings.provider ?? serverStatus?.defaultProvider ?? 'openai_compatible';

  const serverGeminiModel: GeminiModelId =
    serverStatus?.geminiDefaultModel === 'gemini-3.1-flash-lite'
      ? 'gemini-3.1-flash-lite'
      : 'gemini-4-hydrogen';

  const isGeminiModelFromServer =
    settings.model === null && Boolean(serverStatus?.geminiConfigured);
  const geminiModel: GeminiModelId = settings.model ?? serverGeminiModel;

  const isBaseUrlFromServer =
    settings.openaiBaseUrl === null && Boolean(serverStatus?.llmDefaultBaseUrl);
  const openaiBaseUrl =
    settings.openaiBaseUrl !== null
      ? settings.openaiBaseUrl
      : serverStatus?.llmDefaultBaseUrl ?? '';

  const isModelFromServer =
    settings.openaiModel === null && Boolean(serverStatus?.llmDefaultModel);
  const openaiModel =
    settings.openaiModel !== null
      ? settings.openaiModel
      : serverStatus?.llmDefaultModel ?? '';

  const isApiKeyFromServer =
    !settings.openaiApiKey.trim() && Boolean(serverStatus?.llmApiKeyConfigured);

  const hasManualOverrides =
    settings.provider !== null ||
    settings.model !== null ||
    settings.openaiBaseUrl !== null ||
    settings.openaiModel !== null ||
    settings.openaiApiKey.trim().length > 0;

  return {
    provider,
    geminiModel,
    thinkingLevel: settings.thinkingLevel,
    openaiBaseUrl,
    openaiApiKey: settings.openaiApiKey,
    openaiModel,
    isBaseUrlFromServer,
    isModelFromServer,
    isApiKeyFromServer,
    isGeminiModelFromServer,
    hasManualOverrides,
  };
}

export function createEmptyIdea(): TechnicalIdea {
  return {
    topic: '',
    technicalField: '',
    backgroundAndPainPoints: '',
    coreSolutionPoints: '',
    additionalNotes: '',
  };
}

export function createEmptyChapters(): Record<ChapterId, ChapterState> {
  return PATENT_CHAPTERS.reduce(
    (acc, ch) => {
      acc[ch.id] = {
        content: '',
        status: 'empty',
        versions: [],
        activeVersionIndex: 0,
        updatedAt: null,
      };
      return acc;
    },
    {} as Record<ChapterId, ChapterState>
  );
}

export function createBlankProject(name = '未命名专利底稿'): PatentProject {
  const now = Date.now();
  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    createdAt: now,
    updatedAt: now,
    currentStep: 'idea',
    activeChapterId: 'background',
    rawDisclosure: '',
    clarifyingQuestions: [],
    idea: createEmptyIdea(),
    outline: '',
    outlineVersions: [],
    activeOutlineVersionIndex: 0,
    outlineConfirmed: false,
    outlineUpdatedAt: null,
    glossary: [],
    diagramChatHistory: [],
    chapters: createEmptyChapters(),
  };
}

function resolveValidChapterId(rawId: unknown): ChapterId {
  if (typeof rawId === 'string' && rawId in PATENT_CHAPTER_MAP) {
    return rawId as ChapterId;
  }
  return 'background';
}

/**
 * Seamlessly upgrades legacy localStorage PatentProject drafts (including older 8-chapter drafts)
 * to the strict 5-chapter patent draft structure without losing user data.
 */
export function migrateProject(raw: Partial<PatentProject>): PatentProject {
  const base = createBlankProject(raw.name || '未命名专利底稿');
  const outline = typeof raw.outline === 'string' ? raw.outline : '';
  const outlineVersions =
    Array.isArray(raw.outlineVersions) && raw.outlineVersions.length > 0
      ? raw.outlineVersions
      : outline.trim()
        ? [outline]
        : [];
  const activeOutlineVersionIndex =
    typeof raw.activeOutlineVersionIndex === 'number' &&
    raw.activeOutlineVersionIndex >= 0 &&
    raw.activeOutlineVersionIndex < outlineVersions.length
      ? raw.activeOutlineVersionIndex
      : Math.max(outlineVersions.length - 1, 0);

  const mergedChapters = createEmptyChapters();
  if (raw.chapters) {
    const rawMap = raw.chapters as Record<string, Partial<ChapterState> | undefined>;
    for (const ch of PATENT_CHAPTERS) {
      const existing = rawMap[ch.id];
      if (existing) {
        mergedChapters[ch.id] = {
          content: typeof existing.content === 'string' ? existing.content : '',
          status:
            existing.status === 'generated' || existing.status === 'modified'
              ? existing.status
              : 'empty',
          versions: Array.isArray(existing.versions) ? existing.versions : [],
          activeVersionIndex:
            typeof existing.activeVersionIndex === 'number' ? existing.activeVersionIndex : 0,
          updatedAt: typeof existing.updatedAt === 'number' ? existing.updatedAt : null,
        };
      }
    }
  }

  return {
    ...base,
    id: typeof raw.id === 'string' && raw.id ? raw.id : base.id,
    name: typeof raw.name === 'string' && raw.name ? raw.name : base.name,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : base.createdAt,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : base.updatedAt,
    currentStep:
      raw.currentStep === 'idea' ||
      raw.currentStep === 'outline' ||
      raw.currentStep === 'drafting'
        ? raw.currentStep
        : base.currentStep,
    activeChapterId: resolveValidChapterId(raw.activeChapterId),
    rawDisclosure: typeof raw.rawDisclosure === 'string' ? raw.rawDisclosure : '',
    clarifyingQuestions: Array.isArray(raw.clarifyingQuestions)
      ? raw.clarifyingQuestions.filter(
          (q): q is ClarifyingQuestion =>
            Boolean(q && typeof q.id === 'string' && typeof q.question === 'string')
        )
      : [],
    idea: {
      ...createEmptyIdea(),
      ...(raw.idea ?? {}),
    },
    outline,
    outlineVersions,
    activeOutlineVersionIndex,
    outlineConfirmed: Boolean(raw.outlineConfirmed),
    outlineUpdatedAt:
      typeof raw.outlineUpdatedAt === 'number' ? raw.outlineUpdatedAt : null,
    glossary: Array.isArray(raw.glossary)
      ? raw.glossary.filter(
          (g): g is GlossaryTerm =>
            Boolean(g && typeof g.id === 'string' && typeof g.term === 'string')
        )
      : [],
    diagramChatHistory: Array.isArray(raw.diagramChatHistory)
      ? raw.diagramChatHistory.filter(
          (m): m is DiagramChatMessage =>
            Boolean(
              m &&
                typeof m.id === 'string' &&
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.content === 'string'
            )
        )
      : [],
    chapters: mergedChapters,
  };
}

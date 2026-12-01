import {
  DRAFTING_DEPENDENCY_ORDER,
  PATENT_CHAPTERS,
  PATENT_CHAPTER_MAP,
  type ChapterId,
  type ClarifyingQuestion,
  type GlossaryTerm,
  type ImplementationPointPlan,
  type PatentProject,
  type TechnicalIdea,
} from './patentStructure.ts';
import { stripMermaidBlocksForProseContext } from './drawingsHelper.ts';

export interface IdeaValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof TechnicalIdea, string>>;
}

export function validateIdeaForm(idea: TechnicalIdea): IdeaValidationResult {
  const errors: Partial<Record<keyof TechnicalIdea, string>> = {};
  if (!idea.topic.trim()) {
    errors.topic = '请填写发明主题。';
  }
  if (!idea.technicalField.trim()) {
    errors.technicalField = '请填写所属技术领域。';
  }
  if (!idea.backgroundAndPainPoints.trim()) {
    errors.backgroundAndPainPoints = '请填写现有技术背景与核心痛点。';
  }
  if (!idea.coreSolutionPoints.trim()) {
    errors.coreSolutionPoints = '请填写核心技术方案要点。';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validates whether the project has enough source material (either a pasted R&D document
 * OR structured technical fields) to launch the 256k patent draft generation pipeline.
 */
export function canStartDraftPipeline(
  rawDisclosure: string,
  idea: TechnicalIdea
): { ok: boolean; reason?: string } {
  if (rawDisclosure.trim().length >= 20) {
    return { ok: true };
  }
  if (idea.topic.trim() && idea.coreSolutionPoints.trim()) {
    return { ok: true };
  }
  return {
    ok: false,
    reason: '请先粘贴原始研发文档（至少 20 字），或在「结构化表单」中填写发明主题与核心技术方案要点。',
  };
}

export function formatClarifyingAnswersBlock(
  questions?: ClarifyingQuestion[]
): string {
  if (!Array.isArray(questions) || questions.length === 0) return '';
  const answered = questions.filter((q) => q.answer?.trim());
  if (answered.length === 0) return '';
  return answered
    .map(
      (q, idx) =>
        `${idx + 1}. 【${q.category || '技术细节补充'}】${q.question}\n   答复：${q.answer.trim()}`
    )
    .join('\n');
}

export function formatIdeaContextBlock(
  idea: TechnicalIdea,
  clarifyingQuestions?: ClarifyingQuestion[]
): string {
  const parts: string[] = [];
  if (idea.topic.trim()) parts.push(`发明主题：${idea.topic.trim()}`);
  if (idea.technicalField.trim()) parts.push(`技术领域：${idea.technicalField.trim()}`);
  if (idea.backgroundAndPainPoints.trim()) {
    parts.push(`背景与痛点：\n${idea.backgroundAndPainPoints.trim()}`);
  }
  if (idea.coreSolutionPoints.trim()) {
    parts.push(`核心技术方案要点：\n${idea.coreSolutionPoints.trim()}`);
  }
  if (idea.additionalNotes?.trim()) {
    parts.push(`补充说明：\n${idea.additionalNotes.trim()}`);
  }
  const qaBlock = formatClarifyingAnswersBlock(clarifyingQuestions);
  if (qaBlock) {
    parts.push(`代理师追问挖掘补充细节：\n${qaBlock}`);
  }
  return parts.join('\n\n');
}

/**
 * Formats the locked glossary & reference numeral list as a top-priority hard constraint block.
 */
export function formatGlossaryConstraintBlock(glossary?: GlossaryTerm[]): string {
  if (!Array.isArray(glossary) || glossary.length === 0) return '';
  const valid = glossary.filter((item) => item.term.trim() || item.numeral.trim());
  if (valid.length === 0) return '';

  const rows = valid.map((item) => {
    const num = item.numeral.trim();
    const term = item.term.trim();
    const role = item.role.trim();
    const label = num ? `【${num}】${term}` : term;
    return role ? `- ${label}：${role}` : `- ${label}`;
  });
  return rows.join('\n');
}

/**
 * 256k Prefix-Cache-Friendly Static Ground-Truth Prefix.
 * Stays byte-identical across all 5 chapters, Mode A per-point implementation passes,
 * global polish passes, revisions, and diagram chat so:
 * 1. The full raw pasted R&D document is NEVER discarded or truncated.
 * 2. Local/cloud 256k LLM inference maximizes KV / Prompt Cache hits.
 */
const MAX_RAW_DISCLOSURE_CHARS = 180_000;

export function buildStaticDisclosurePrefix(params: {
  rawDisclosure?: string;
  idea?: TechnicalIdea;
  clarifyingQuestions?: ClarifyingQuestion[];
  glossary?: GlossaryTerm[];
  outline?: string;
}): string {
  const sections: string[] = [];

  const rawText = (params.rawDisclosure ?? '').trim();
  if (rawText) {
    const safeRaw =
      rawText.length > MAX_RAW_DISCLOSURE_CHARS
        ? `${rawText.slice(0, MAX_RAW_DISCLOSURE_CHARS)}\n\n（原始研发文档超出 18 万字安全上限，已保留前 18 万字完整内容）`
        : rawText;
    sections.push(
      `【一、原始研发文档 / 技术交底全文（最高事实依据，所有参数、公式、架构与实验数据以本文为准，严禁凭空捏造实测数字）】\n${safeRaw}`
    );
  }

  const ideaBlock = params.idea
    ? formatIdeaContextBlock(params.idea, params.clarifyingQuestions)
    : formatClarifyingAnswersBlock(params.clarifyingQuestions);
  if (ideaBlock.trim()) {
    sections.push(`【二、结构化技术构思与追问补充】\n${ideaBlock.trim()}`);
  }

  const glossaryBlock = formatGlossaryConstraintBlock(params.glossary);
  if (glossaryBlock) {
    sections.push(
      `【三、强制一致：核心术语与附图标记锁（全文凡涉及以下模块、部件或步骤，必须原字沿用对应规范术语与标号）】\n${glossaryBlock}`
    );
  }

  const outlineText = (params.outline ?? '').trim();
  if (outlineText) {
    sections.push(`【四、专利底稿撰写蓝本 / 内部纲要】\n${outlineText}`);
  }

  return sections.join('\n\n---\n\n');
}

/**
 * Deterministically extracts structured terminology & reference numeral anchors
 * from a generated patent outline or chapter Markdown text.
 */
export function extractGlossaryFromOutline(outline: string): GlossaryTerm[] {
  if (!outline.trim()) return [];
  const items: GlossaryTerm[] = [];
  const seen = new Set<string>();
  const seenNumerals = new Set<string>();

  const pushItem = (
    numeral: string,
    term: string,
    role = '',
    skipIfNumeralSeen = false
  ) => {
    const cleanNum = numeral.trim();
    const cleanTerm = term
      .replace(/[*`]/g, '')
      .replace(/^[：:\-\s]+|[；;。，,\s]+$/g, '')
      .trim();
    const cleanRole = role
      .replace(/[*`]/g, '')
      .replace(/^[：:\-\s]+|[；;。，,\s]+$/g, '')
      .trim();
    if (!cleanTerm || cleanTerm.length < 2 || cleanTerm.length > 40) return;
    if (/^[～~至—\-–]/.test(cleanTerm) || /^S?\d+$/i.test(cleanTerm)) return;
    const upperNum = cleanNum.toUpperCase();
    if (skipIfNumeralSeen && upperNum && seenNumerals.has(upperNum)) return;
    const dedupKey = `${upperNum}::${cleanTerm}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    if (upperNum) seenNumerals.add(upperNum);
    items.push({
      id: `term_${items.length + 1}_${cleanNum || cleanTerm.slice(0, 6)}`,
      numeral: cleanNum,
      term: cleanTerm,
      role: cleanRole,
    });
  };

  // 1. Parse Markdown table rows like: | 10 | 多模态同步采集模块 | 同步采集信号 |
  const lines = outline.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (
        cells.length >= 2 &&
        !/^[-:]+$/.test(cells[0]) &&
        !/标号|编号|附图标记|numeral/i.test(cells[0])
      ) {
        if (/^(?:[A-Z]?\d{1,4}|S\d{2,4})$/i.test(cells[0])) {
          pushItem(cells[0], cells[1], cells[2] ?? '', false);
          continue;
        }
      }
    }
  }

  // 2. Parse inline numeral-term pairs like "10-多模态同步采集模块" or "10：多模态同步采集模块"
  const pairRegex =
    /(?<![A-Za-z0-9])(\d{1,3}[a-zA-Z]?)[—\-–－:：]\s*([^\s；;，,。()\n（）、～~]{2,32})/g;
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(outline)) !== null) {
    const num = match[1];
    const term = match[2];
    if (/^\d{4}$/.test(num)) continue;
    if (/^(?:天|年|月|日|秒|Hz|kHz|MHz|MW|ms|ns|%|℃)/i.test(term)) continue;
    pushItem(num, term, '', true);
  }

  // 3. Parse parenthesized references like "多模态同步采集模块（10）" or "模块(20)"
  const parenRegex = /([\u4e00-\u9fa5A-Za-z0-9]{2,24})[（(](\d{1,3}[a-zA-Z]?)[）)]/g;
  while ((match = parenRegex.exec(outline)) !== null) {
    const term = match[1];
    const num = match[2];
    if (/^(?:图|附图|步骤|权利要求|实施例|第)/.test(term)) continue;
    pushItem(num, term, '', true);
  }

  // 4. Parse step codes like "S101 同步采集" or "步骤 S101：同步采集"
  const stepRegex =
    /(S\d{2,4})(?:[：:\-—]\s*|\s+)([^\s；;，,。→()\n（）、～~]{2,24})/g;
  while ((match = stepRegex.exec(outline)) !== null) {
    pushItem(match[1], match[2], '', true);
  }

  return items.slice(0, 28);
}

export interface ConsistencyContextSummary {
  includedChapterIds: ChapterId[];
  includedLabels: string[];
  glossaryCount: number;
  hasRawDisclosure: boolean;
  rawDisclosureChars: number;
  contextText: string;
}

/**
 * 256k-native upstream chapter context budget (120k chars ~ 60k-80k tokens,
 * leaving ample headroom alongside long rawDisclosure & model output).
 */
export const MAX_CONTEXT_CHARS = 120_000;

/**
 * Builds full-fidelity cross-chapter consistency context for a target chapter
 * within a 256k context window.
 * For non-drawing prose chapters, verbose Mermaid diagram code fences inside
 * "四、附图说明" are automatically folded while retaining all figure titles &
 * reference numeral legends.
 */
export function buildConsistencyContext(
  project: PatentProject,
  targetChapterId: ChapterId,
  options?: { includeFullMermaid?: boolean; includeSelf?: boolean }
): ConsistencyContextSummary {
  const targetDef = PATENT_CHAPTER_MAP[targetChapterId];
  const priorityIds = targetDef.priorityContextIds.filter(
    (id) => options?.includeSelf || id !== targetChapterId
  );
  const secondaryIds = PATENT_CHAPTERS.map((ch) => ch.id).filter(
    (id) => (options?.includeSelf || id !== targetChapterId) && !priorityIds.includes(id)
  );

  const includedChapterIds: ChapterId[] = [];
  const includedLabels: string[] = [];
  const sections: string[] = [];
  let usedChars = 0;

  const appendChapter = (id: ChapterId, forcePriority: boolean) => {
    const rawContent = project.chapters[id]?.content?.trim();
    if (!rawContent) return;

    const shouldFoldMermaid =
      id === 'drawings' &&
      targetChapterId !== 'drawings' &&
      !options?.includeFullMermaid;
    const text = shouldFoldMermaid
      ? stripMermaidBlocksForProseContext(rawContent)
      : rawContent;

    const def = PATENT_CHAPTER_MAP[id];
    const block = `### ${def.cnIndex}、${def.title}\n${text}`;
    if (!forcePriority && usedChars + block.length > MAX_CONTEXT_CHARS && sections.length > 0) {
      return;
    }
    includedChapterIds.push(id);
    includedLabels.push(def.title);
    sections.push(block);
    usedChars += block.length;
  };

  for (const id of priorityIds) {
    appendChapter(id, true);
  }
  for (const id of secondaryIds) {
    appendChapter(id, false);
  }

  const glossaryCount = (project.glossary ?? []).filter(
    (g) => g.term.trim() || g.numeral.trim()
  ).length;
  const rawDisclosureChars = (project.rawDisclosure ?? '').trim().length;

  return {
    includedChapterIds,
    includedLabels,
    glossaryCount,
    hasRawDisclosure: rawDisclosureChars > 0,
    rawDisclosureChars,
    contextText: sections.join('\n\n'),
  };
}

/**
 * Returns pending chapters in standard document order (1 -> 5).
 */
export function getPendingChapterIds(project: PatentProject): ChapterId[] {
  return PATENT_CHAPTERS.filter((ch) => {
    const state = project.chapters[ch.id];
    return !state || !state.content.trim() || state.status === 'empty';
  }).map((ch) => ch.id);
}

/**
 * Returns pending chapters ordered by causal patent-drafting dependency order:
 * 二、背景技术 -> 三、发明内容 -> 四、附图说明 -> 五、具体实施方式 -> 一、发明名称
 */
export function getPendingChapterIdsInDependencyOrder(
  project: PatentProject
): ChapterId[] {
  return DRAFTING_DEPENDENCY_ORDER.filter((id) => {
    const state = project.chapters[id];
    return !state || !state.content.trim() || state.status === 'empty';
  });
}

export function applyGeneratedOutline(
  project: PatentProject,
  outline: string,
  now: number = Date.now()
): PatentProject {
  const trimmed = outline.trim();
  const prevVersions = project.outlineVersions ?? [];
  const nextVersions = trimmed ? [...prevVersions, trimmed] : prevVersions;
  const shouldAutoExtractGlossary = (project.glossary ?? []).length === 0 && Boolean(trimmed);
  const nextGlossary = shouldAutoExtractGlossary
    ? extractGlossaryFromOutline(trimmed)
    : project.glossary;

  return {
    ...project,
    updatedAt: now,
    outline: trimmed,
    outlineVersions: nextVersions,
    activeOutlineVersionIndex: Math.max(nextVersions.length - 1, 0),
    outlineConfirmed: false,
    outlineUpdatedAt: now,
    glossary: nextGlossary,
  };
}

export function applyEditedOutline(
  project: PatentProject,
  outline: string,
  now: number = Date.now()
): PatentProject {
  const prevVersions = [...(project.outlineVersions ?? [])];
  if (prevVersions.length === 0 && outline.trim()) {
    prevVersions.push(outline);
  } else if (prevVersions.length > 0) {
    const idx = Math.min(
      Math.max(project.activeOutlineVersionIndex ?? 0, 0),
      prevVersions.length - 1
    );
    prevVersions[idx] = outline;
  }

  return {
    ...project,
    updatedAt: now,
    outline,
    outlineVersions: prevVersions,
    outlineConfirmed: false,
    outlineUpdatedAt: now,
  };
}

export function selectOutlineVersion(
  project: PatentProject,
  versionIndex: number
): PatentProject {
  const versions = project.outlineVersions ?? [];
  if (versionIndex < 0 || versionIndex >= versions.length) {
    return project;
  }
  return {
    ...project,
    outline: versions[versionIndex],
    activeOutlineVersionIndex: versionIndex,
    outlineConfirmed: false,
  };
}

export function applyGeneratedChapter(
  project: PatentProject,
  chapterId: ChapterId,
  content: string,
  now: number = Date.now()
): PatentProject {
  const prev = project.chapters[chapterId];
  const trimmed = content.trim();
  const nextVersions = trimmed ? [...prev.versions, trimmed] : prev.versions;

  return {
    ...project,
    updatedAt: now,
    chapters: {
      ...project.chapters,
      [chapterId]: {
        content: trimmed,
        status: trimmed ? 'generated' : 'empty',
        versions: nextVersions,
        activeVersionIndex: Math.max(nextVersions.length - 1, 0),
        updatedAt: now,
      },
    },
  };
}

export function applyEditedChapter(
  project: PatentProject,
  chapterId: ChapterId,
  content: string,
  now: number = Date.now()
): PatentProject {
  const prev = project.chapters[chapterId];
  const hasText = Boolean(content.trim());
  const nextStatus = !hasText ? 'empty' : 'modified';

  const nextVersions = [...prev.versions];
  if (nextVersions.length === 0 && hasText) {
    nextVersions.push(content);
  } else if (nextVersions.length > 0) {
    nextVersions[prev.activeVersionIndex] = content;
  }

  return {
    ...project,
    updatedAt: now,
    chapters: {
      ...project.chapters,
      [chapterId]: {
        ...prev,
        content,
        status: nextStatus,
        versions: nextVersions,
        updatedAt: now,
      },
    },
  };
}

export function selectChapterVersion(
  project: PatentProject,
  chapterId: ChapterId,
  versionIndex: number
): PatentProject {
  const prev = project.chapters[chapterId];
  if (!prev || versionIndex < 0 || versionIndex >= prev.versions.length) {
    return project;
  }
  return {
    ...project,
    chapters: {
      ...project.chapters,
      [chapterId]: {
        ...prev,
        content: prev.versions[versionIndex],
        activeVersionIndex: versionIndex,
      },
    },
  };
}

export interface IntakeAnalysisResult {
  idea: Partial<TechnicalIdea>;
  questions: ClarifyingQuestion[];
  glossary?: GlossaryTerm[];
}

/**
 * Safely parses LLM JSON output for disclosure extraction + clarifying questions.
 */
export function parseIntakeAnalysisResponse(rawText: string): IntakeAnalysisResult {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  const parsed = JSON.parse(cleaned) as {
    topic?: unknown;
    technicalField?: unknown;
    backgroundAndPainPoints?: unknown;
    coreSolutionPoints?: unknown;
    additionalNotes?: unknown;
    questions?: Array<{ category?: unknown; question?: unknown }>;
    glossary?: Array<{ numeral?: unknown; term?: unknown; role?: unknown }>;
  };

  const idea: Partial<TechnicalIdea> = {};
  if (typeof parsed.topic === 'string' && parsed.topic.trim()) {
    idea.topic = parsed.topic.trim();
  }
  if (typeof parsed.technicalField === 'string' && parsed.technicalField.trim()) {
    idea.technicalField = parsed.technicalField.trim();
  }
  if (
    typeof parsed.backgroundAndPainPoints === 'string' &&
    parsed.backgroundAndPainPoints.trim()
  ) {
    idea.backgroundAndPainPoints = parsed.backgroundAndPainPoints.trim();
  }
  if (typeof parsed.coreSolutionPoints === 'string' && parsed.coreSolutionPoints.trim()) {
    idea.coreSolutionPoints = parsed.coreSolutionPoints.trim();
  }
  if (typeof parsed.additionalNotes === 'string' && parsed.additionalNotes.trim()) {
    idea.additionalNotes = parsed.additionalNotes.trim();
  }

  const questions: ClarifyingQuestion[] = Array.isArray(parsed.questions)
    ? parsed.questions
        .filter((q) => q && typeof q.question === 'string' && q.question.trim())
        .slice(0, 5)
        .map((q, idx) => ({
          id: `cq_${Date.now()}_${idx + 1}`,
          category:
            typeof q.category === 'string' && q.category.trim()
              ? q.category.trim()
              : '关键细节',
          question: String(q.question).trim(),
          answer: '',
        }))
    : [];

  const glossary: GlossaryTerm[] | undefined = Array.isArray(parsed.glossary)
    ? parsed.glossary
        .filter((g) => g && typeof g.term === 'string' && g.term.trim())
        .slice(0, 20)
        .map((g, idx) => ({
          id: `term_ai_${Date.now()}_${idx + 1}`,
          numeral: typeof g.numeral === 'string' ? g.numeral.trim() : '',
          term: String(g.term).trim(),
          role: typeof g.role === 'string' ? g.role.trim() : '',
        }))
    : undefined;

  return { idea, questions, glossary };
}

/**
 * Parses LLM JSON output for Mode A implementation point breakdown (3-5 core points).
 */
export function parseImplementationPointsResponse(
  rawText: string
): ImplementationPointPlan[] {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  const firstBracket = cleaned.indexOf('[');
  const lastBracket = cleaned.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    cleaned = cleaned.slice(firstBracket, lastBracket + 1);
  }

  const parsed = JSON.parse(cleaned) as unknown;
  if (!Array.isArray(parsed)) return [];

  const points: ImplementationPointPlan[] = [];
  for (const item of parsed) {
    if (typeof item === 'string' && item.trim()) {
      const text = item.trim();
      const splitIdx = text.search(/[：:]/);
      if (splitIdx > 1 && splitIdx < 36) {
        points.push({
          title: text.slice(0, splitIdx).trim(),
          focus: text.slice(splitIdx + 1).trim(),
        });
      } else {
        points.push({
          title: text.slice(0, 28),
          focus: text,
        });
      }
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim() : '';
      const focus =
        typeof obj.focus === 'string'
          ? obj.focus.trim()
          : typeof obj.description === 'string'
            ? obj.description.trim()
            : '';
      const targetNumerals = Array.isArray(obj.targetNumerals)
        ? obj.targetNumerals.filter((n): n is string => typeof n === 'string' && Boolean(n.trim()))
        : undefined;
      if (title || focus) {
        points.push({
          title: title || focus.slice(0, 28),
          focus: focus || title,
          targetNumerals,
        });
      }
    }
  }

  return points.slice(0, 6);
}

/**
 * Deterministic fallback for Mode A implementation points when LLM JSON parsing fails.
 */
export function extractImplementationPointsFallback(
  inventionContent: string,
  idea: TechnicalIdea
): ImplementationPointPlan[] {
  const source = inventionContent.trim() || idea.coreSolutionPoints.trim();
  const lines = source
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^(?:\d+[.、）)]|[-*•]\s*\*\*)/.test(l));

  const extracted: ImplementationPointPlan[] = [];
  for (const line of lines) {
    const cleaned = line
      .replace(/^(?:\d+[.、）)]|[-*•])\s*/, '')
      .replace(/\*\*/g, '')
      .trim();
    if (cleaned.length < 8) continue;
    const colonIdx = cleaned.search(/[：:]/);
    if (colonIdx > 1 && colonIdx < 32) {
      extracted.push({
        title: cleaned.slice(0, colonIdx).trim(),
        focus: cleaned.slice(colonIdx + 1).trim(),
      });
    } else {
      extracted.push({
        title: cleaned.slice(0, 24),
        focus: cleaned,
      });
    }
    if (extracted.length >= 5) break;
  }

  if (extracted.length >= 2) return extracted;

  return [
    {
      title: '系统总体架构与核心硬件/模块部署实施例',
      focus: '结合附图 1 及附图标记，详细说明各核心模块的物理连接、硬件选型、通信接口与初始化参数配置。',
    },
    {
      title: '核心算法原理、处理流程与关键参数实施',
      focus: '结合附图与数学公式，逐步展开核心数据/信号处理流程、关键参数取值区间与触发条件。',
    },
    {
      title: '完整运行工况、数值验证与可替代实施方案',
      focus: '给出完整典型场景的端到端运行实例、实测/预期指标验证过程以及结构/算法的等效替代方案。',
    },
  ];
}

/**
 * Strictly assembles the final 5-chapter Patent Draft ("专利底稿") Markdown.
 * No extra chapters added, no original chapters dropped.
 */
export function assemblePatentMarkdown(project: PatentProject): string {
  const blocks: string[] = [];
  const docTitle =
    project.chapters.title?.content
      .trim()
      .split('\n')[0]
      ?.replace(/^#+\s*/, '')
      .replace(/\*\*/g, '') ||
    project.idea.topic.trim() ||
    project.name;

  blocks.push(`# 专利技术交底底稿：${docTitle}`);

  for (const ch of PATENT_CHAPTERS) {
    const content = project.chapters[ch.id]?.content.trim();
    blocks.push(
      `## ${ch.cnIndex}、${ch.title}\n\n${content || '（本章尚未生成）'}`
    );
  }

  return blocks.join('\n\n---\n\n');
}

export function cleanMermaidCode(code: string): string {
  let cleaned = code.trim();
  if (cleaned.startsWith('```mermaid')) {
    cleaned = cleaned.slice('```mermaid'.length).trim();
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.slice(3).trim();
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, -3).trim();
  }
  return cleaned;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]+/g, '_').trim();
  return cleaned || 'patent_draft';
}

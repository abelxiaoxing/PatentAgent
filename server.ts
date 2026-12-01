import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getServerHealthStatus,
  streamLlmContent,
  testProviderConnection,
  type ServerLlmProvider,
} from './server/llm.ts';
import {
  PATENT_CHAPTER_MAP,
  type ChapterId,
  type ClarifyingQuestion,
  type DiagramChatMessage,
  type GlossaryTerm,
  type ImplementationPointPlan,
  type TechnicalIdea,
} from './src/lib/patentStructure.ts';
import {
  buildChapterPromptParts,
  buildDrawingsChatMessages,
  buildImplementationPointPromptParts,
  buildImplementationPointsPlanPrompt,
  buildIntakeAnalyzePrompt,
  buildOutlinePrompt,
  buildPolishPromptParts,
  buildRepairMermaidPrompt,
  buildReviseChapterPromptParts,
  buildReviseOutlinePrompt,
} from './src/lib/prompts.ts';
import {
  buildStaticDisclosurePrefix,
  extractImplementationPointsFallback,
  formatIdeaContextBlock,
  parseImplementationPointsResponse,
  parseIntakeAnalysisResponse,
} from './src/lib/patentLogic.ts';
import {
  cleanSingleDiagramCode,
  extractMermaidFigures,
  type PatentDiagramKind,
} from './src/lib/drawingsHelper.ts';
import { sanitizeMermaidForRender } from './src/lib/mermaidSanitizer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// Generous 20MB JSON body limit for 256k long R&D disclosure documents
app.use(express.json({ limit: '20mb' }));

function initSSE(res: Response) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

function sendSSE(res: Response, payload: Record<string, unknown>) {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}

function parseProviderPayload(body: Record<string, unknown> | undefined) {
  const provider: ServerLlmProvider =
    body?.provider === 'gemini' ? 'gemini' : 'openai_compatible';
  const model = typeof body?.model === 'string' ? body.model : undefined;
  const thinkingLevel: 'LOW' | 'MEDIUM' | 'HIGH' | undefined =
    body?.thinkingLevel === 'LOW' ||
    body?.thinkingLevel === 'MEDIUM' ||
    body?.thinkingLevel === 'HIGH'
      ? body.thinkingLevel
      : undefined;
  const openaiBaseUrl =
    typeof body?.openaiBaseUrl === 'string' ? body.openaiBaseUrl : undefined;
  const openaiApiKey =
    typeof body?.openaiApiKey === 'string' ? body.openaiApiKey : undefined;
  const openaiModel =
    typeof body?.openaiModel === 'string' ? body.openaiModel : undefined;

  return {
    provider,
    model,
    thinkingLevel,
    openaiBaseUrl,
    openaiApiKey,
    openaiModel,
  };
}

function parseTechnicalIdea(raw: unknown): TechnicalIdea {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    topic: typeof obj.topic === 'string' ? obj.topic : '',
    technicalField: typeof obj.technicalField === 'string' ? obj.technicalField : '',
    backgroundAndPainPoints:
      typeof obj.backgroundAndPainPoints === 'string' ? obj.backgroundAndPainPoints : '',
    coreSolutionPoints:
      typeof obj.coreSolutionPoints === 'string' ? obj.coreSolutionPoints : '',
    additionalNotes: typeof obj.additionalNotes === 'string' ? obj.additionalNotes : '',
  };
}

function parseClarifyingQuestions(raw: unknown): ClarifyingQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 12)
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `cq_${idx + 1}`,
      category: typeof item.category === 'string' ? item.category.slice(0, 40) : '技术细节',
      question: typeof item.question === 'string' ? item.question.slice(0, 500) : '',
      answer: typeof item.answer === 'string' ? item.answer.slice(0, 4000) : '',
    }))
    .filter((q) => q.question.trim().length > 0);
}

function parseGlossaryTerms(raw: unknown): GlossaryTerm[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 50)
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `g_${idx + 1}`,
      numeral: typeof item.numeral === 'string' ? item.numeral.slice(0, 20) : '',
      term: typeof item.term === 'string' ? item.term.slice(0, 80) : '',
      role: typeof item.role === 'string' ? item.role.slice(0, 240) : '',
    }))
    .filter((g) => g.term.trim().length > 0 || g.numeral.trim().length > 0);
}

function parseDiagramChatHistory(raw: unknown): DiagramChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(-20)
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `dc_${idx + 1}`,
      role: item.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: typeof item.content === 'string' ? item.content.slice(0, 6000) : '',
      targetFigureIndex:
        typeof item.targetFigureIndex === 'number' ? item.targetFigureIndex : null,
      timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
    }))
    .filter((m) => m.content.trim().length > 0);
}

function parseImplementationPoints(raw: unknown): ImplementationPointPlan[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 8)
    .map((item) => ({
      title: typeof item.title === 'string' ? item.title.trim().slice(0, 120) : '',
      focus: typeof item.focus === 'string' ? item.focus.trim().slice(0, 600) : '',
      targetNumerals: Array.isArray(item.targetNumerals)
        ? item.targetNumerals.filter((n): n is string => typeof n === 'string' && Boolean(n.trim()))
        : undefined,
    }))
    .filter((p) => Boolean(p.title || p.focus));
}

function extractStaticPrefixFromBody(body: Record<string, unknown>): string {
  const rawDisclosure = typeof body.rawDisclosure === 'string' ? body.rawDisclosure : '';
  const idea = parseTechnicalIdea(body.idea);
  const clarifyingQuestions = parseClarifyingQuestions(body.clarifyingQuestions);
  const glossary = parseGlossaryTerms(body.glossary);
  const outline = typeof body.outline === 'string' ? body.outline : '';

  return buildStaticDisclosurePrefix({
    rawDisclosure,
    idea,
    clarifyingQuestions,
    glossary,
    outline,
  });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json(getServerHealthStatus());
});

// Verify active provider connectivity
app.post('/api/test-connection', async (req: Request, res: Response) => {
  const config = parseProviderPayload(req.body as Record<string, unknown> | undefined);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);
  req.on('close', () => controller.abort());

  try {
    const result = await testProviderConnection({
      provider: config.provider,
      model: config.model,
      openaiBaseUrl: config.openaiBaseUrl,
      openaiApiKey: config.openaiApiKey,
      openaiModel: config.openaiModel,
      signal: controller.signal,
    });
    res.json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '连接测试失败，请检查接口配置。';
    res.status(400).json({ ok: false, error: message });
  } finally {
    clearTimeout(timeoutId);
  }
});

// Step 1: Extract structured fields, locked glossary & attorney clarifying questions from R&D doc
app.post('/api/intake/analyze', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawDisclosure = typeof body.rawDisclosure === 'string' ? body.rawDisclosure.trim() : '';
  const idea = parseTechnicalIdea(body.idea);
  const config = parseProviderPayload(body);

  const hasIdeaContent = Boolean(
    idea.topic.trim() ||
      idea.technicalField.trim() ||
      idea.backgroundAndPainPoints.trim() ||
      idea.coreSolutionPoints.trim() ||
      idea.additionalNotes.trim()
  );

  if (!rawDisclosure && !hasIdeaContent) {
    res.status(400).json({
      error: '请先粘贴原始研发文档 / 技术交底资料，或填写结构化构思后再执行 AI 拆解与追问。',
    });
    return;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120000);
  req.on('close', () => controller.abort());

  try {
    const prompt = buildIntakeAnalyzePrompt({
      rawDisclosure,
      existingIdeaBlock: hasIdeaContent ? formatIdeaContextBlock(idea) : '',
    });

    const rawResponse = await streamLlmContent({
      prompt,
      ...config,
      signal: controller.signal,
      onChunk: () => {
        // Collect JSON server-side
      },
    });

    const parsed = parseIntakeAnalysisResponse(rawResponse);
    res.json(parsed);
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'AI 拆解交底资料与生成追问失败，请稍后重试。';
    const status = message.includes('JSON') ? 502 : 400;
    res.status(status).json({ error: message });
  } finally {
    clearTimeout(timeoutId);
  }
});

// Step 2: Stream 5-Chapter Patent Draft Blueprint / Outline (256k zero-loss prefix)
app.post('/api/stream/outline', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawDisclosure = typeof body.rawDisclosure === 'string' ? body.rawDisclosure.trim() : '';
  const idea = parseTechnicalIdea(body.idea);
  const config = parseProviderPayload(body);

  if (!rawDisclosure && (!idea.topic.trim() || !idea.coreSolutionPoints.trim())) {
    res.status(400).json({
      error: '请先粘贴原始研发文档，或填写发明主题与核心技术方案要点后再生成撰写蓝本。',
    });
    return;
  }

  initSSE(res);
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const staticPrefix = extractStaticPrefixFromBody({ ...body, outline: '' });
    const { systemPrompt, userPrompt } = buildOutlinePrompt({ staticPrefix });

    await streamLlmContent({
      systemPrompt,
      prompt: userPrompt,
      ...config,
      signal: controller.signal,
      onChunk: (chunk) => sendSSE(res, { chunk }),
    });
    sendSSE(res, { done: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '流式生成撰写蓝本时发生错误。';
    sendSSE(res, { error: message });
  } finally {
    res.end();
  }
});

// Step 2: Stream Targeted Revision of Blueprint / Outline (with full rawDisclosure)
app.post('/api/stream/revise-outline', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const currentOutline = typeof body.currentOutline === 'string' ? body.currentOutline : '';
  const instruction =
    typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 2000) : '';
  const config = parseProviderPayload(body);

  if (!currentOutline.trim()) {
    res.status(400).json({ error: '当前尚无撰写蓝本内容，请先生成或填写后再修订。' });
    return;
  }
  if (!instruction) {
    res.status(400).json({ error: '请输入明确的蓝本修改指令。' });
    return;
  }

  initSSE(res);
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const staticPrefix = extractStaticPrefixFromBody({ ...body, outline: '' });
    const { systemPrompt, userPrompt } = buildReviseOutlinePrompt({
      staticPrefix,
      currentOutline,
      instruction,
    });

    await streamLlmContent({
      systemPrompt,
      prompt: userPrompt,
      ...config,
      signal: controller.signal,
      onChunk: (chunk) => sendSSE(res, { chunk }),
    });
    sendSSE(res, { done: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '按指令修订撰写蓝本时发生错误。';
    sendSSE(res, { error: message });
  } finally {
    res.end();
  }
});

// Step 3: Stream a single patent draft chapter with 256k zero-loss Prefix-Cache layout
app.post('/api/stream/chapter', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const chapterId = String(body.chapterId ?? '') as ChapterId;
  const chapterDef = PATENT_CHAPTER_MAP[chapterId];
  if (!chapterDef) {
    res.status(400).json({ error: `无效的专利底稿章节标识: ${chapterId}` });
    return;
  }

  const consistencyContext =
    typeof body.consistencyContext === 'string' ? body.consistencyContext : '';
  const config = parseProviderPayload(body);

  initSSE(res);
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const staticPrefix = extractStaticPrefixFromBody(body);
    const { systemPrompt, userPrompt } = buildChapterPromptParts({
      chapterId,
      chapterTitle: `${chapterDef.cnIndex}、${chapterDef.title}`,
      staticPrefix,
      consistencyContext,
    });

    await streamLlmContent({
      systemPrompt,
      prompt: userPrompt,
      ...config,
      signal: controller.signal,
      onChunk: (chunk) => sendSSE(res, { chunk }),
    });
    sendSSE(res, { done: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : `流式生成“${chapterDef.title}”章节时发生错误。`;
    sendSSE(res, { error: message });
  } finally {
    res.end();
  }
});

// Mode A - Step 1: Plan 3-5 deep implementation points for "五、具体实施方式"
app.post('/api/implementation/plan-points', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const idea = parseTechnicalIdea(body.idea);
  const inventionContent =
    typeof body.inventionContent === 'string' ? body.inventionContent : '';
  const consistencyContext =
    typeof body.consistencyContext === 'string' ? body.consistencyContext : '';
  const config = parseProviderPayload(body);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 90000);
  req.on('close', () => controller.abort());

  try {
    const staticPrefix = extractStaticPrefixFromBody(body);
    const { systemPrompt, userPrompt } = buildImplementationPointsPlanPrompt({
      staticPrefix,
      consistencyContext,
    });

    const rawResponse = await streamLlmContent({
      systemPrompt,
      prompt: userPrompt,
      ...config,
      signal: controller.signal,
      onChunk: () => {
        // collect JSON
      },
    });

    let points: ImplementationPointPlan[] = [];
    try {
      points = parseImplementationPointsResponse(rawResponse);
    } catch {
      points = [];
    }

    if (points.length === 0) {
      points = extractImplementationPointsFallback(inventionContent, idea);
    }

    res.json({ points });
  } catch (error: unknown) {
    // If aborted by client, surface abort cleanly; otherwise fallback gracefully if network failed?
    if ((error as Error)?.name === 'AbortError') {
      res.status(499).json({ error: '请求已取消。' });
      return;
    }
    const message =
      error instanceof Error ? error.message : '规划具体实施方式核心要点失败。';
    res.status(400).json({ error: message });
  } finally {
    clearTimeout(timeoutId);
  }
});

// Mode A - Step 2: Stream one deep implementation point with full 256k cache prefix
app.post('/api/stream/implementation-point', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const allPoints = parseImplementationPoints(body.allPoints);
  const currentIndex =
    typeof body.currentIndex === 'number' ? Math.floor(body.currentIndex) : 0;
  const previousExpandedText =
    typeof body.previousExpandedText === 'string' ? body.previousExpandedText : '';
  const consistencyContext =
    typeof body.consistencyContext === 'string' ? body.consistencyContext : '';
  const config = parseProviderPayload(body);

  if (allPoints.length === 0 || currentIndex < 0 || currentIndex >= allPoints.length) {
    res.status(400).json({ error: '无效的具体实施方式要点参数。' });
    return;
  }

  initSSE(res);
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const staticPrefix = extractStaticPrefixFromBody(body);
    const { systemPrompt, userPrompt } = buildImplementationPointPromptParts({
      staticPrefix,
      consistencyContext,
      allPoints,
      currentIndex,
      previousExpandedText,
    });

    await streamLlmContent({
      systemPrompt,
      prompt: userPrompt,
      ...config,
      signal: controller.signal,
      onChunk: (chunk) => sendSSE(res, { chunk }),
    });
    sendSSE(res, { done: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : '流式展开具体实施方式要点时发生错误。';
    sendSSE(res, { error: message });
  } finally {
    res.end();
  }
});

// Step 3: Stream Targeted Revision of a single patent draft chapter (256k zero-loss)
app.post('/api/stream/revise-chapter', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const chapterId = String(body.chapterId ?? '') as ChapterId;
  const chapterDef = PATENT_CHAPTER_MAP[chapterId];
  if (!chapterDef) {
    res.status(400).json({ error: `无效的专利底稿章节标识: ${chapterId}` });
    return;
  }

  const currentContent = typeof body.currentContent === 'string' ? body.currentContent : '';
  const instruction =
    typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 2000) : '';
  const consistencyContext =
    typeof body.consistencyContext === 'string' ? body.consistencyContext : '';
  const config = parseProviderPayload(body);

  if (!currentContent.trim()) {
    res.status(400).json({ error: '当前章节尚无内容，请先生成初稿后再进行定向修订。' });
    return;
  }
  if (!instruction) {
    res.status(400).json({ error: '请输入明确的章节修改指令。' });
    return;
  }

  initSSE(res);
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const staticPrefix = extractStaticPrefixFromBody(body);
    const { systemPrompt, userPrompt } = buildReviseChapterPromptParts({
      chapterId,
      chapterTitle: `${chapterDef.cnIndex}、${chapterDef.title}`,
      currentContent,
      instruction,
      staticPrefix,
      consistencyContext,
    });

    await streamLlmContent({
      systemPrompt,
      prompt: userPrompt,
      ...config,
      signal: controller.signal,
      onChunk: (chunk) => sendSSE(res, { chunk }),
    });
    sendSSE(res, { done: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : `按指令修订“${chapterDef.title}”章节时发生错误。`;
    sendSSE(res, { error: message });
  } finally {
    res.end();
  }
});

// Step 3: Global Restructure & Polish using verbatim original prompt + 256k rawDisclosure guardrail
app.post('/api/stream/polish', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const chapterId = String(body.chapterId ?? '') as ChapterId;
  const chapterDef = PATENT_CHAPTER_MAP[chapterId];
  if (!chapterDef) {
    res.status(400).json({ error: `无效的专利底稿章节标识: ${chapterId}` });
    return;
  }

  const targetContent = typeof body.targetContent === 'string' ? body.targetContent : '';
  const globalContext = typeof body.globalContext === 'string' ? body.globalContext : '';
  const config = parseProviderPayload(body);

  if (!targetContent.trim()) {
    res.status(400).json({ error: '当前章节尚无内容，请先生成本章初稿。' });
    return;
  }

  initSSE(res);
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const staticPrefix = extractStaticPrefixFromBody(body);
    const { systemPrompt, userPrompt } = buildPolishPromptParts({
      chapterId,
      chapterTitle: `${chapterDef.cnIndex}、${chapterDef.title}`,
      targetContent,
      staticPrefix,
      globalContext,
    });

    await streamLlmContent({
      systemPrompt,
      prompt: userPrompt,
      ...config,
      signal: controller.signal,
      onChunk: (chunk) => sendSSE(res, { chunk }),
    });
    sendSSE(res, { done: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : `润色“${chapterDef.title}”章节时发生错误。`;
    sendSSE(res, { error: message });
  } finally {
    res.end();
  }
});

// Interactive AI Diagram Chat for "四、附图说明" (multi-turn per-figure or whole-chapter Mermaid adjustment)
app.post('/api/stream/drawings-chat', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const currentDrawingsContent =
    typeof body.currentDrawingsContent === 'string' ? body.currentDrawingsContent : '';
  const userMessage =
    typeof body.userMessage === 'string' ? body.userMessage.trim().slice(0, 3000) : '';
  const targetFigureIndex =
    typeof body.targetFigureIndex === 'number' && Number.isInteger(body.targetFigureIndex)
      ? body.targetFigureIndex
      : null;
  const consistencyContext =
    typeof body.consistencyContext === 'string' ? body.consistencyContext : '';
  const chatHistory = parseDiagramChatHistory(body.chatHistory);
  const config = parseProviderPayload(body);

  if (!userMessage) {
    res.status(400).json({ error: '请输入您希望 AI 如何调整附图的对话要求。' });
    return;
  }

  initSSE(res);
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const staticPrefix = extractStaticPrefixFromBody(body);
    const figures = extractMermaidFigures(currentDrawingsContent);
    const targetFig =
      targetFigureIndex !== null && targetFigureIndex >= 0 && targetFigureIndex < figures.length
        ? figures[targetFigureIndex]
        : null;

    const { systemPrompt, messages } = buildDrawingsChatMessages({
      staticPrefix,
      consistencyContext,
      currentDrawingsContent,
      targetFigureIndex: targetFig ? targetFig.index : null,
      targetFigureLabel: targetFig?.label,
      targetFigureCode: targetFig?.code,
      targetFigureKind: targetFig?.kind,
      chatHistory,
      userMessage,
    });

    await streamLlmContent({
      systemPrompt,
      messages,
      ...config,
      signal: controller.signal,
      onChunk: (chunk) => sendSSE(res, { chunk }),
    });
    sendSSE(res, { done: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '与 AI 对话调整附图时发生错误。';
    sendSSE(res, { error: message });
  } finally {
    res.end();
  }
});

// Automatic AI repair endpoint when a diagram (patent-diagram / svg / mermaid) fails to render
app.post('/api/mermaid/repair', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const brokenCode = typeof body.brokenCode === 'string' ? body.brokenCode.trim() : '';
  const errorMessage = typeof body.errorMessage === 'string' ? body.errorMessage.trim() : '';
  const figureTitle = typeof body.figureTitle === 'string' ? body.figureTitle.trim() : '';
  const rawKind = typeof body.diagramKind === 'string' ? body.diagramKind.trim() : 'mermaid';
  const diagramKind: PatentDiagramKind =
    rawKind === 'patent-diagram' || rawKind === 'svg' ? rawKind : 'mermaid';
  const config = parseProviderPayload(body);

  if (!brokenCode) {
    res.status(400).json({ error: '缺少待修复的附图代码。' });
    return;
  }

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const { systemPrompt, userPrompt } = buildRepairMermaidPrompt({
      brokenCode: brokenCode.slice(0, 18000),
      errorMessage: errorMessage.slice(0, 1000),
      figureTitle,
      diagramKind,
    });

    let rawOutput = '';
    await streamLlmContent({
      systemPrompt,
      prompt: userPrompt,
      ...config,
      signal: controller.signal,
      onChunk: (chunk) => {
        rawOutput += chunk;
      },
    });

    const cleaned = cleanSingleDiagramCode(rawOutput, diagramKind);
    const repairedCode =
      diagramKind === 'mermaid' ? sanitizeMermaidForRender(cleaned) : cleaned;

    if (!repairedCode) {
      res.status(502).json({ error: 'AI 未能返回有效的修复后附图代码。' });
      return;
    }

    res.json({ repairedCode });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : '自动修复附图时发生错误。';
    res.status(502).json({ error: message });
  }
});

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PatentAgent server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

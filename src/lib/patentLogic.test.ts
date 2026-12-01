import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAFTING_DEPENDENCY_ORDER,
  PATENT_CHAPTERS,
  POLISH_EXECUTION_ORDER,
  createBlankProject,
  createEmptyIdea,
  migrateProject,
} from './patentStructure.ts';
import {
  MAX_CONTEXT_CHARS,
  applyEditedChapter,
  applyEditedOutline,
  applyGeneratedChapter,
  applyGeneratedOutline,
  assemblePatentMarkdown,
  buildConsistencyContext,
  buildStaticDisclosurePrefix,
  canStartDraftPipeline,
  cleanMermaidCode,
  extractGlossaryFromOutline,
  extractImplementationPointsFallback,
  formatGlossaryConstraintBlock,
  formatIdeaContextBlock,
  getPendingChapterIds,
  getPendingChapterIdsInDependencyOrder,
  parseImplementationPointsResponse,
  parseIntakeAnalysisResponse,
  selectChapterVersion,
  selectOutlineVersion,
  validateIdeaForm,
} from './patentLogic.ts';
import {
  extractMermaidFigures,
  parseDiagramChatResponse,
  replaceMermaidFigure,
  stripMermaidBlocksForProseContext,
} from './drawingsHelper.ts';

test('PATENT_CHAPTERS strictly matches the original 5-chapter patent draft structure', () => {
  assert.equal(PATENT_CHAPTERS.length, 5);
  assert.deepEqual(
    PATENT_CHAPTERS.map((c) => `${c.cnIndex}、${c.title}`),
    ['一、发明名称', '二、背景技术', '三、发明内容', '四、附图说明', '五、具体实施方式']
  );
  assert.deepEqual(DRAFTING_DEPENDENCY_ORDER, [
    'background',
    'invention',
    'drawings',
    'implementation',
    'title',
  ]);
  assert.deepEqual(POLISH_EXECUTION_ORDER, [
    'background',
    'invention',
    'drawings',
    'implementation',
    'title',
  ]);
});

test('validateIdeaForm and canStartDraftPipeline accept long rawDisclosure directly without requiring manual 5 fields', () => {
  const empty = createEmptyIdea();
  const formRes = validateIdeaForm(empty);
  assert.equal(formRes.valid, false);
  assert.ok(formRes.errors.topic);

  // Empty both rawDisclosure and idea -> blocked
  assert.equal(canStartDraftPipeline('', empty).ok, false);

  // Long raw R&D doc pasted directly -> allowed!
  const rawDoc =
    '本文提出一种面向工业旋转机械的多模态同步监测方案，包含三轴MEMS振动、高频声发射与红外测温阵列。';
  assert.equal(canStartDraftPipeline(rawDoc, empty).ok, true);
});

test('buildStaticDisclosurePrefix preserves full rawDisclosure + glossary + outline for 256k Prefix Cache', () => {
  const rawDoc = '完整研发文档：采样率 25.6 kHz，频带 100kHz~450kHz，PTP 时钟同步 < 500ns。';
  const prefix = buildStaticDisclosurePrefix({
    rawDisclosure: rawDoc,
    idea: {
      topic: '多模态预测性维护系统',
      technicalField: '工业物联网',
      backgroundAndPainPoints: '单振动易误报',
      coreSolutionPoints: '多模态同步+注意力融合',
      additionalNotes: '',
    },
    glossary: [{ id: 'g1', numeral: '10', term: '多模态同步采集模块', role: '硬件同步' }],
    outline: '## 1. 发明名称构思',
  });

  assert.ok(prefix.includes(rawDoc));
  assert.ok(prefix.includes('【10】多模态同步采集模块：硬件同步'));
  assert.ok(prefix.includes('## 1. 发明名称构思'));
});

test('buildConsistencyContext uses 256k budget and folds Mermaid fences for prose chapters only', () => {
  assert.ok(MAX_CONTEXT_CHARS >= 100_000);
  let project = createBlankProject('测试底稿');
  project.rawDisclosure = '原始研发文档正文内容超过二十字用于测试全量保留。';
  project.glossary = [
    { id: 'g1', numeral: '10', term: '多模态同步采集模块', role: '硬件同步采集' },
  ];
  project = applyGeneratedChapter(project, 'background', '背景技术正文', 100);
  project = applyGeneratedChapter(project, 'invention', '发明内容正文', 200);
  project = applyGeneratedChapter(
    project,
    'drawings',
    '图 1 为系统总体架构图。\n\n```mermaid\nflowchart TD\nA["模块10"] --> B["模块20"]\n```',
    300
  );
  project = applyGeneratedChapter(project, 'implementation', '旧实施方式内容', 400);

  const implCtx = buildConsistencyContext(project, 'implementation');
  assert.deepEqual(implCtx.includedChapterIds, ['invention', 'drawings', 'background']);
  assert.equal(implCtx.glossaryCount, 1);
  assert.equal(implCtx.hasRawDisclosure, true);
  assert.ok(implCtx.contextText.includes('图 1 为系统总体架构图'));
  assert.ok(!implCtx.contextText.includes('flowchart TD'));
  assert.ok(implCtx.contextText.includes('Mermaid 流程图代码已折叠'));
  assert.ok(!implCtx.contextText.includes('旧实施方式内容'));

  // With includeFullMermaid=true, raw Mermaid is preserved
  const fullCtx = buildConsistencyContext(project, 'implementation', { includeFullMermaid: true });
  assert.ok(fullCtx.contextText.includes('flowchart TD'));
});

test('chapter status transitions, version switching, and pending detection work accurately for 5 chapters', () => {
  let project = createBlankProject('测试底稿');
  assert.equal(getPendingChapterIds(project).length, 5);

  project = applyGeneratedChapter(project, 'background', '背景版本一', 100);
  assert.equal(project.chapters.background.status, 'generated');
  assert.equal(getPendingChapterIds(project).length, 4);

  project = applyGeneratedChapter(project, 'background', '背景版本二', 200);
  assert.equal(project.chapters.background.versions.length, 2);
  assert.equal(project.chapters.background.activeVersionIndex, 1);

  project = selectChapterVersion(project, 'background', 0);
  assert.equal(project.chapters.background.content, '背景版本一');

  project = applyEditedChapter(project, 'background', '背景版本一（手工修订）', 300);
  assert.equal(project.chapters.background.status, 'modified');
  assert.equal(project.chapters.background.content, '背景版本一（手工修订）');
});

test('getPendingChapterIdsInDependencyOrder follows 5-chapter causal order and skips completed chapters', () => {
  let project = createBlankProject('因果顺序测试');
  assert.deepEqual(getPendingChapterIdsInDependencyOrder(project), DRAFTING_DEPENDENCY_ORDER);
  assert.equal(getPendingChapterIdsInDependencyOrder(project)[0], 'background');
  assert.equal(getPendingChapterIdsInDependencyOrder(project)[4], 'title');

  project = applyGeneratedChapter(project, 'background', '2.1 + 2.2 正文', 100);
  project = applyGeneratedChapter(project, 'drawings', '图1 架构图', 200);
  assert.deepEqual(getPendingChapterIdsInDependencyOrder(project), [
    'invention',
    'implementation',
    'title',
  ]);
});

test('Mode A implementation points parser and deterministic fallback work cleanly', () => {
  const jsonReply = `\`\`\`json
[
  { "title": "多模态采集硬件部署", "focus": "传感器安装与 PTP 同步", "targetNumerals": ["10", "S101"] },
  { "title": "角域重采样与滤波实施", "focus": "PLC 转速触发与小波降噪", "targetNumerals": ["20", "S102"] }
]
\`\`\``;
  const parsed = parseImplementationPointsResponse(jsonReply);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, '多模态采集硬件部署');
  assert.deepEqual(parsed[0].targetNumerals, ['10', 'S101']);

  const fallback = extractImplementationPointsFallback(
    '1. **采集模块（10）**：负责微秒级同步采集三类信号。\n2. **滤波单元（20）**：负责角域阶次重采样与小波降噪。',
    createEmptyIdea()
  );
  assert.equal(fallback.length, 2);
  assert.equal(fallback[0].title, '采集模块（10）');
});

test('drawingsHelper extracts figures, replaces single figure cleanly, and parses AI diagram chat replies', () => {
  const drawingsMd = `图 1 为系统总体架构示意图；

图 2 为跨模态权重分配流程图。

\`\`\`mermaid
flowchart TD
    A["采集模块 10"] --> B["滤波单元 20"]
\`\`\`

\`\`\`mermaid
flowchart LR
    C["特征输入"] --> D["权重归一化"]
\`\`\``;

  const figs = extractMermaidFigures(drawingsMd);
  assert.equal(figs.length, 2);
  assert.ok(figs[0].label.includes('图 1'));
  assert.ok(figs[1].label.includes('图 2'));

  const replaced = replaceMermaidFigure(
    drawingsMd,
    0,
    'flowchart LR\n    A["采集模块 10"] --> B["滤波单元 20"]'
  );
  assert.ok(replaced.includes('flowchart LR\n    A["采集模块 10"]'));
  assert.ok(replaced.includes('C["特征输入"] --> D["权重归一化"]'));

  const singleReply = parseDiagramChatResponse(
    `<<<EXPLANATION>>>
已将图 1 调整为左右横排布局。
<<<MERMAID>>>
flowchart LR
    A["节点A"] --> B["节点B"]
<<<END>>>`,
    0
  );
  assert.equal(singleReply.explanation, '已将图 1 调整为左右横排布局。');
  assert.equal(singleReply.updatedSingleMermaid, 'flowchart LR\n    A["节点A"] --> B["节点B"]');
  assert.equal(singleReply.updatedContent, null);

  const wholeReply = parseDiagramChatResponse(
    `<<<EXPLANATION>>>
已新增图 3。
<<<UPDATED_DRAWINGS>>>
图 1 为架构图。
\`\`\`mermaid
flowchart TD
A["A"] --> B["B"]
\`\`\`
<<<END>>>`,
    null
  );
  assert.equal(wholeReply.explanation, '已新增图 3。');
  assert.ok(wholeReply.updatedContent?.includes('图 1 为架构图'));

  const stripped = stripMermaidBlocksForProseContext(drawingsMd);
  assert.ok(stripped.includes('图 1 为系统总体架构示意图'));
  assert.ok(!stripped.includes('flowchart TD'));
});

test('extractGlossaryFromOutline parses Markdown tables, inline pairs, and step codes accurately', () => {
  const sampleOutline = `
## 4. 统一术语表与附图规划
| 标号 | 规范术语 | 简要职责 |
| --- | --- | --- |
| 10 | 多模态同步采集模块 | 采集三轴振动与声发射信号 |
| 20 | 工况感知自适应滤波单元 | 执行角域阶次重采样 |

补充说明：对应步骤 S101～S104；30-跨模态注意力特征融合引擎；退化趋势预测模块（40）；步骤 S101：同步采集数据。
`;

  const extracted = extractGlossaryFromOutline(sampleOutline);
  assert.ok(extracted.some((g) => g.numeral === '10' && g.term === '多模态同步采集模块'));
  assert.ok(extracted.some((g) => g.numeral === '20' && g.term === '工况感知自适应滤波单元'));
  assert.ok(extracted.some((g) => g.numeral === '30' && g.term === '跨模态注意力特征融合引擎'));
  assert.ok(extracted.some((g) => g.numeral === '40' && g.term === '退化趋势预测模块'));
  assert.ok(extracted.some((g) => g.numeral === 'S101' && g.term === '同步采集数据'));

  const constraintBlock = formatGlossaryConstraintBlock(extracted);
  assert.ok(constraintBlock.includes('【10】多模态同步采集模块：采集三轴振动与声发射信号'));
});

test('outline versioning and auto-glossary extraction preserve history and allow rollback', () => {
  let project = createBlankProject('蓝本版本测试');
  const v1 = '| 标号 | 规范术语 | 简要职责 |\n| --- | --- | --- |\n| 10 | 采集模块 | 数据采集 |';
  const v2 = '## 修订后蓝本 v2';

  project = applyGeneratedOutline(project, v1, 100);
  assert.equal(project.outlineVersions.length, 1);
  assert.equal(project.glossary.length, 1);

  project = applyGeneratedOutline(project, v2, 200);
  assert.equal(project.outlineVersions.length, 2);
  assert.equal(project.glossary.length, 1);

  project = selectOutlineVersion(project, 0);
  assert.equal(project.outline, v1);

  project = applyEditedOutline(project, `${v1}\n手工补充`, 300);
  assert.equal(project.outlineVersions[0], `${v1}\n手工补充`);
});

test('formatIdeaContextBlock includes answered clarifying questions and skips unanswered ones', () => {
  const idea = {
    topic: '一种智能散热控制系统',
    technicalField: '热管理控制领域',
    backgroundAndPainPoints: '传统风扇调速滞后。',
    coreSolutionPoints: '多点热敏阵列预测温升斜率。',
    additionalNotes: '',
  };
  const context = formatIdeaContextBlock(idea, [
    { id: 'q1', category: '触发阈值', question: '温升斜率达到多少触发满载？', answer: '超过 2.5℃/s 时触发。' },
    { id: 'q2', category: '替代方案', question: '是否支持液冷泵联动？', answer: '   ' },
  ]);

  assert.ok(context.includes('代理师追问挖掘补充细节'));
  assert.ok(context.includes('超过 2.5℃/s 时触发。'));
  assert.ok(!context.includes('是否支持液冷泵联动？'));
});

test('parseIntakeAnalysisResponse extracts structured idea, glossary, and questions', () => {
  const raw = `\`\`\`json
{
  "topic": "一种基于边缘计算的储能电池热失控预警方法",
  "technicalField": "电化学储能安全监测技术领域",
  "backgroundAndPainPoints": "传统温度传感器响应慢。",
  "coreSolutionPoints": "联合采集电芯内部阻抗与微气体压力实现早期预警。",
  "additionalNotes": "预警提前 15 分钟。",
  "glossary": [{ "numeral": "10", "term": "阻抗采样单元", "role": "高频阻抗检测" }],
  "questions": [
    { "category": "参数范围", "question": "阻抗采样频率与气体压力报警门限分别是多少？" }
  ]
}
\`\`\``;

  const parsed = parseIntakeAnalysisResponse(raw);
  assert.equal(parsed.idea.topic, '一种基于边缘计算的储能电池热失控预警方法');
  assert.equal(parsed.glossary?.length, 1);
  assert.equal(parsed.glossary?.[0].numeral, '10');
  assert.equal(parsed.questions.length, 1);
});

test('migrateProject upgrades legacy 8-chapter drafts safely into strict 5-chapter drafts', () => {
  const legacyDraft = {
    id: 'legacy_8ch',
    name: '旧版8章草稿',
    currentStep: 'drafting' as const,
    activeChapterId: 'claims' as unknown as 'background',
    outline: '## 旧版纲要正文',
    outlineConfirmed: true,
    chapters: {
      title: { content: '旧名称', status: 'generated' as const, versions: ['旧名称'], activeVersionIndex: 0, updatedAt: 1 },
      claims: { content: '旧权利要求', status: 'generated' as const, versions: ['旧权利要求'], activeVersionIndex: 0, updatedAt: 2 },
      implementation: { content: '旧实施方式', status: 'generated' as const, versions: ['旧实施方式'], activeVersionIndex: 0, updatedAt: 3 },
    } as unknown as PatentProject['chapters'],
  };

  const migrated = migrateProject(legacyDraft);
  assert.equal(migrated.activeChapterId, 'background');
  assert.equal(Object.keys(migrated.chapters).length, 5);
  assert.equal(migrated.chapters.title.content, '旧名称');
  assert.equal(migrated.chapters.implementation.content, '旧实施方式');
  assert.deepEqual(migrated.diagramChatHistory, []);
});

test('assemblePatentMarkdown outputs strictly the 5 original chapters without extra sections', () => {
  let project = createBlankProject('工业预测维护底稿');
  project = applyGeneratedChapter(project, 'title', '一种工业旋转机械预测性维护系统', 100);
  project = applyGeneratedChapter(project, 'implementation', '具体实施内容。', 200);

  const md = assemblePatentMarkdown(project);
  assert.ok(md.includes('# 专利技术交底底稿：一种工业旋转机械预测性维护系统'));
  assert.ok(md.includes('## 一、发明名称'));
  assert.ok(md.includes('## 二、背景技术'));
  assert.ok(md.includes('## 三、发明内容'));
  assert.ok(md.includes('## 四、附图说明'));
  assert.ok(md.includes('## 五、具体实施方式\n\n具体实施内容。'));
  assert.ok(!md.includes('权利要求书'));
  assert.ok(!md.includes('说明书摘要'));
  assert.ok(!md.includes('技术领域'));

  assert.equal(cleanMermaidCode('```mermaid\nflowchart TD\nA-->B\n```'), 'flowchart TD\nA-->B');
});

test('resolveEffectiveModelSettings syncs with server env vars and preserves explicit UI overrides', async () => {
  const { DEFAULT_MODEL_SETTINGS, resolveEffectiveModelSettings } = await import(
    './patentStructure.ts'
  );

  const serverStatus = {
    defaultProvider: 'openai_compatible' as const,
    llmConfigured: true,
    llmBaseUrlConfigured: true,
    llmApiKeyConfigured: true,
    llmDefaultBaseUrl: 'https://api.deepseek.com/v1',
    llmDefaultHost: 'api.deepseek.com',
    llmDefaultModel: 'deepseek-chat',
    geminiConfigured: false,
    geminiDefaultModel: 'gemini-4-hydrogen' as const,
  };

  const synced = resolveEffectiveModelSettings(DEFAULT_MODEL_SETTINGS, serverStatus);
  assert.equal(synced.provider, 'openai_compatible');
  assert.equal(synced.openaiBaseUrl, 'https://api.deepseek.com/v1');
  assert.equal(synced.openaiModel, 'deepseek-chat');
  assert.equal(synced.isBaseUrlFromServer, true);
  assert.equal(synced.hasManualOverrides, false);
});

test('theme helpers resolve stored preference, fallback to system preference, and toggle cleanly', async () => {
  const { resolveInitialTheme, toggleThemeMode } = await import('./theme.ts');
  assert.equal(resolveInitialTheme('dark', false), 'dark');
  assert.equal(resolveInitialTheme('light', true), 'light');
  assert.equal(toggleThemeMode('light'), 'dark');
  assert.equal(toggleThemeMode('dark'), 'light');
});

test('sanitizeMermaidForRender auto-heals common Chinese LLM Mermaid v11 syntax mistakes', async () => {
  const { sanitizeMermaidForRender } = await import('./mermaidSanitizer.ts');

  const broken = `\`\`\`mermaid
graph
  subgraph 边缘采集子系统(10)
    A[多模态采集模块(振动/红外)] ——>|同步信号(10kHz)| B["滤波"核心"单元 20\\n角域重采样"]
    B --> end[最终告警输出(40)]
  style A fill:#f00,stroke:#000
  // 注释行
  classDef red fill:#f9f
\`\`\``;

  const fixed = sanitizeMermaidForRender(broken);
  assert.ok(fixed.startsWith('flowchart TD'), 'Should upgrade bare graph to flowchart TD');
  assert.ok(fixed.includes('subgraph SG1["边缘采集子系统(10)"]') || fixed.includes('subgraph SG1["'), 'Should assign ASCII subgraph ID and quoted title');
  assert.ok(fixed.includes('A["多模态采集模块(振动/红外)"]'), 'Should quote unquoted label with parens');
  assert.ok(fixed.includes('-->|"同步信号(10kHz)"|'), 'Should normalize Chinese arrow and quote edge label');
  assert.ok(fixed.includes('END_NODE["最终告警输出(40)"]'), 'Should rename reserved end node ID');
  assert.ok(!fixed.includes('style A'), 'Should strip forbidden style lines');
  assert.ok(!fixed.includes('classDef'), 'Should strip forbidden classDef lines');
  assert.ok(!fixed.includes('// 注释行'), 'Should strip comments');
  assert.ok(fixed.endsWith('end'), 'Should auto-close unclosed subgraph block');
});

test('STRICT_SCIENTIFIC_DIAGRAM_RULES, STRICT_MERMAID_PATENT_RULES and buildRepairMermaidPrompt enforce Scheme 1 SVG guardrails', async () => {
  const {
    CHAPTER_SPECIFIC_RULES,
    STRICT_MERMAID_PATENT_RULES,
    STRICT_SCIENTIFIC_DIAGRAM_RULES,
    buildRepairMermaidPrompt,
  } = await import('./prompts.ts');

  assert.ok(STRICT_SCIENTIFIC_DIAGRAM_RULES.includes('```svg'));
  assert.ok(STRICT_SCIENTIFIC_DIAGRAM_RULES.includes('data-numeral-badge="true"'));
  assert.ok(STRICT_SCIENTIFIC_DIAGRAM_RULES.includes('sci-arrow-solid'));
  assert.ok(CHAPTER_SPECIFIC_RULES.drawings.includes('原生矢量 SVG'));
  assert.ok(STRICT_MERMAID_PATENT_RULES.includes('flowchart TD'));
  assert.ok(STRICT_MERMAID_PATENT_RULES.includes('classDef'));

  const repairSvg = buildRepairMermaidPrompt({
    brokenCode: '<svg><text>SNR < 0.1</text></svg>',
    errorMessage: '文本重叠: "模块A" 与 "模块B"',
    figureTitle: '图 1',
    diagramKind: 'svg',
  });
  assert.ok(repairSvg.systemPrompt.includes('几何排版去重叠'));
  assert.ok(repairSvg.userPrompt.includes('文本重叠'));

  const repairMermaid = buildRepairMermaidPrompt({
    brokenCode: 'flowchart TD\nA --> --> B',
    errorMessage: 'Parse error on line 2',
    figureTitle: '图 1',
    diagramKind: 'mermaid',
  });
  assert.ok(repairMermaid.systemPrompt.includes('Mermaid v11'));
  assert.ok(repairMermaid.userPrompt.includes('Parse error on line 2'));
});

test('ELK scientific diagram engine remains backward-compatible for legacy patent-diagram blocks', async () => {
  const {
    parseScientificArchSpec,
    computeElkScientificLayout,
    renderElkLayoutToSvg,
  } = await import('./diagrams/elkDiagram.ts');

  const rawJson = JSON.stringify({
    title: '图 1 · 多模态预测性维护系统架构图',
    direction: 'DOWN',
    groups: [
      { id: 'L1', layerBadge: 'Layer 1', label: '边缘采集层', tone: 'primary' },
      { id: 'L2', layerBadge: 'Layer 2', label: '特征融合层', tone: 'secondary' },
    ],
    nodes: [
      { id: 'n1', group: 'L1', numeral: '10', label: '多模态采集模块', sublabel: '25.6kHz / PTP', tone: 'primary' },
      { id: 'n2', group: 'L1', numeral: '20', label: '自适应滤波单元', sublabel: '角域重采样', tone: 'primary' },
      { id: 'n3', group: 'L2', numeral: '30', label: '注意力融合引擎', sublabel: 'SNR 动态加权', tone: 'secondary' },
    ],
    edges: [
      { from: 'n1', to: 'n2', label: '同步波形流', style: 'solid' },
      { from: 'n2', to: 'n3', label: '降噪特征', style: 'solid' },
      { from: 'n3', to: 'n1', label: '权重反馈', style: 'feedback' },
    ],
  });

  const { spec, error } = parseScientificArchSpec(rawJson);
  assert.equal(error, null);
  assert.ok(spec);
  const layout = await computeElkScientificLayout(spec);
  assert.ok(layout.width > 300 && Number.isFinite(layout.width));
  const bwSvg = renderElkLayoutToSvg(layout, 'patent-bw');
  assert.ok(bwSvg.includes('#111111'));
});

test('scientificSvg auto-heals unescaped XML math entities, sanitizes unsafe markup, and applies academic vs CNIPA patent-bw theming', async () => {
  const {
    healSvgTextEntities,
    sanitizeScientificSvg,
    prepareScientificSvgForDisplay,
    validateScientificSvgXml,
  } = await import('./diagrams/scientificSvg.ts');

  const brokenMathSvg = `<svg width="960" height="500" onclick="alert(1)">
    <script>window.pwned = true;</script>
    <foreignObject><div>bad</div></foreignObject>
    <rect x="20" y="20" width="200" height="80" fill="#EFF6FF" stroke="#1D4ED8" />
    <text x="120" y="60">当 RUL < 7 天 & 温升 > 2℃ 时告警<tspan x="120" dy="14">SNR < 0.1</tspan></text>
    <a href="javascript:alert(2)"><text x="120" y="90">模块 10</text></a>
  </svg>`;

  const healedText = healSvgTextEntities('<text>A < B & C > D</text>');
  assert.equal(healedText, '<text>A &lt; B &amp; C &gt; D</text>');

  const clean = sanitizeScientificSvg(brokenMathSvg);
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('foreignObject'));
  assert.ok(!clean.includes('onclick'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(clean.includes('viewBox="0 0 960 500"'), 'Should infer missing viewBox');
  assert.ok(clean.includes('xmlns="http://www.w3.org/2000/svg"'), 'Should inject missing xmlns');
  assert.ok(clean.includes('RUL &lt; 7 天 &amp; 温升 &gt; 2℃'), 'Should escape unescaped XML entities in text');
  assert.ok(clean.includes('<tspan x="120" dy="14">SNR &lt; 0.1</tspan>'), 'Should preserve nested tspan while escaping inner text');

  assert.equal(validateScientificSvgXml(clean).valid, true);
  assert.equal(validateScientificSvgXml('<div>not svg</div>').valid, false);

  const academic = prepareScientificSvgForDisplay(brokenMathSvg, 'academic');
  const bw = prepareScientificSvgForDisplay(brokenMathSvg, 'patent-bw');
  assert.ok(academic.includes('id="sci-arrow-navy"'));
  assert.ok(academic.includes('id="sci-hatch-bw"'));
  assert.ok(academic.includes('data-sci-theme="academic"'));
  assert.ok(bw.includes('data-sci-theme="patent-bw"'));
  assert.ok(bw.includes('svg[data-sci-theme="patent-bw"]'));
  assert.ok(bw.includes('data-patent-sci-theme="patent-bw"'));
  assert.ok(bw.includes('url(#sci-hatch-bw)'));
  assert.ok(bw.includes('fill: #111111 !important'));
});

test('drawingsHelper handles mixed patent-diagram, svg, and mermaid blocks seamlessly', () => {
  const mixedMd = `图 1 为系统总体架构图；

图 2 为跨模态注意力原理图。

\`\`\`patent-diagram
{"title":"图 1","nodes":[{"id":"a","title":"采集模块"}],"edges":[]}
\`\`\`

\`\`\`svg
<svg viewBox="0 0 960 540"><rect x="10" y="10" width="100" height="50"/></svg>
\`\`\``;

  const figs = extractMermaidFigures(mixedMd);
  assert.equal(figs.length, 2);
  assert.equal(figs[0].kind, 'patent-diagram');
  assert.equal(figs[1].kind, 'svg');

  const switched = replaceMermaidFigure(
    mixedMd,
    0,
    '<svg viewBox="0 0 960 540"><circle cx="100" cy="100" r="40"/></svg>',
    'svg'
  );
  assert.ok(switched.includes('```svg\n<svg viewBox="0 0 960 540"><circle'));
  assert.ok(!switched.includes('```patent-diagram'));

  const chatReply = parseDiagramChatResponse(
    `<<<EXPLANATION>>>
已改为横向正交架构图。
<<<DIAGRAM>>>
\`\`\`patent-diagram
{"title":"图 1","direction":"RIGHT","nodes":[{"id":"a","title":"A"}],"edges":[]}
\`\`\`
<<<END>>>`,
    0,
    'patent-diagram'
  );
  assert.equal(chatReply.updatedSingleKind, 'patent-diagram');
  assert.ok(chatReply.updatedSingleMermaid?.includes('"direction":"RIGHT"'));

  const folded = stripMermaidBlocksForProseContext(mixedMd);
  assert.ok(folded.includes('科研正交架构图数据已折叠'));
  assert.ok(folded.includes('科研矢量 SVG 源码已折叠'));
});

test('upgradeStaleDemoProject auto-upgrades legacy cached Mermaid demo projects while preserving user edits and custom projects', async () => {
  const {
    DEMO_DRAWINGS_REVISION,
    DEMO_PROJECT_ID,
    createDemoProject,
    upgradeStaleDemoProject,
  } = await import('../data/demoProjects.ts');

  const freshDemo = createDemoProject();
  assert.ok(freshDemo.chapters.drawings.content.includes(`data-demo-rev="${DEMO_DRAWINGS_REVISION}"`));
  assert.ok(freshDemo.chapters.drawings.content.includes('```svg'));

  // Simulate stale localStorage demo cached from an earlier Mermaid version
  const staleDemo = {
    ...freshDemo,
    id: DEMO_PROJECT_ID,
    name: '多模态工业旋转机械预测性维护专利',
    chapters: {
      ...freshDemo.chapters,
      drawings: {
        content: '图 1 为架构图。\n\n```mermaid\nflowchart TD\nA["采集10"] --> B["滤波20"]\n```',
        status: 'generated' as const,
        versions: ['图 1 为架构图。\n\n```mermaid\nflowchart TD\nA["采集10"] --> B["滤波20"]\n```'],
        activeVersionIndex: 0,
        updatedAt: 1000,
      },
    },
  };

  const upgraded = upgradeStaleDemoProject(staleDemo);
  assert.ok(upgraded.chapters.drawings.content.includes(`data-demo-rev="${DEMO_DRAWINGS_REVISION}"`));
  assert.ok(upgraded.chapters.drawings.content.includes('```svg'));
  assert.ok(!upgraded.chapters.drawings.content.includes('```mermaid'));

  // User-modified drawings on demo project must NOT be overwritten
  const modifiedDemo = {
    ...staleDemo,
    chapters: {
      ...staleDemo.chapters,
      drawings: {
        ...staleDemo.chapters.drawings,
        status: 'modified' as const,
      },
    },
  };
  const keptModified = upgradeStaleDemoProject(modifiedDemo);
  assert.equal(keptModified.chapters.drawings.content, modifiedDemo.chapters.drawings.content);

  // User-created custom project with Mermaid must NOT be touched
  const customProject = createBlankProject('我的自建专利');
  customProject.chapters.drawings.content = '```mermaid\nflowchart TD\nX-->Y\n```';
  customProject.chapters.drawings.status = 'generated';
  const keptCustom = upgradeStaleDemoProject(customProject);
  assert.equal(keptCustom.chapters.drawings.content, customProject.chapters.drawings.content);
});




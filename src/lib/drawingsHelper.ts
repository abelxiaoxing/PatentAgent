/**
 * Pure helper utilities for parsing, replacing, compacting, and AI-chat-editing
 * patent diagrams (Scheme 2 ELK `patent-diagram` JSON, Scheme 1 Native `svg`,
 * and legacy `mermaid`) inside "四、附图说明".
 */

export type PatentDiagramKind = 'patent-diagram' | 'svg' | 'mermaid';

export interface MermaidFigureBlock {
  index: number;
  kind: PatentDiagramKind;
  label: string;
  code: string;
  startOffset: number;
  endOffset: number;
}

const DIAGRAM_FENCE_REGEX = /```(patent-diagram|arch-json|svg|mermaid)[ \t]*\r?\n([\s\S]*?)```/gi;

function normalizeFenceKind(rawLang: string): PatentDiagramKind {
  const lower = rawLang.trim().toLowerCase();
  if (lower === 'patent-diagram' || lower === 'arch-json') return 'patent-diagram';
  if (lower === 'svg') return 'svg';
  return 'mermaid';
}

/**
 * Extracts all patent diagram fenced blocks (`patent-diagram`, `svg`, `mermaid`)
 * from a chapter's Markdown along with inferred figure labels.
 */
export function extractMermaidFigures(markdown: string): MermaidFigureBlock[] {
  if (!markdown) return [];
  const figures: MermaidFigureBlock[] = [];

  // Pre-scan figure descriptions like "图 1 为..." or "图1：..."
  const captionMap = new Map<number, string>();
  const captionRegex = /(?:^|\n)[#*\s-]*图\s*(\d+)\s*(?:为|是|：|:|——|-)?\s*([^\n；;。]{2,48})/g;
  let capMatch: RegExpExecArray | null;
  while ((capMatch = captionRegex.exec(markdown)) !== null) {
    const figNum = Number(capMatch[1]);
    if (Number.isFinite(figNum) && !captionMap.has(figNum)) {
      const desc = capMatch[2].replace(/[*`]/g, '').trim();
      captionMap.set(figNum, `图 ${figNum} · ${desc}`);
    }
  }

  let match: RegExpExecArray | null;
  DIAGRAM_FENCE_REGEX.lastIndex = 0;
  while ((match = DIAGRAM_FENCE_REGEX.exec(markdown)) !== null) {
    const index = figures.length;
    const figNum = index + 1;
    const kind = normalizeFenceKind(match[1] ?? 'mermaid');
    figures.push({
      index,
      kind,
      label: captionMap.get(figNum) || `图 ${figNum}`,
      code: (match[2] ?? '').trim(),
      startOffset: match.index,
      endOffset: match.index + match[0].length,
    });
  }

  return figures;
}

/**
 * Replaces the diagram code block at `figureIndex` (0-based) cleanly while preserving
 * all surrounding descriptions, captions, and other figures.
 */
export function replaceMermaidFigure(
  markdown: string,
  figureIndex: number,
  newCode: string,
  newKind?: PatentDiagramKind
): string {
  const figures = extractMermaidFigures(markdown);
  const target = figures[figureIndex];
  const targetKind = newKind || target?.kind || 'svg';
  const cleaned = cleanSingleDiagramCode(newCode, targetKind);
  if (!target || !cleaned) {
    return markdown;
  }

  const replacement = `\`\`\`${targetKind}\n${cleaned}\n\`\`\``;
  return (
    markdown.slice(0, target.startOffset) +
    replacement +
    markdown.slice(target.endOffset)
  );
}

export function cleanSingleDiagramCode(raw: string, kind: PatentDiagramKind = 'mermaid'): string {
  let cleaned = raw.trim();
  const fenceMatch = cleaned.match(
    /```(?:patent-diagram|arch-json|json|svg|xml|mermaid)?[ \t]*\r?\n?([\s\S]*?)```/i
  );
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  if (kind === 'svg') {
    const startIdx = cleaned.search(/<svg[\s>]/i);
    const endIdx = cleaned.toLowerCase().lastIndexOf('</svg>');
    if (startIdx !== -1 && endIdx > startIdx) {
      return cleaned.slice(startIdx, endIdx + 6);
    }
  }
  if (kind === 'patent-diagram') {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last > first) {
      return cleaned.slice(first, last + 1);
    }
  }
  return cleaned;
}

export function cleanSingleMermaidCode(raw: string): string {
  return cleanSingleDiagramCode(raw, 'mermaid');
}

/**
 * Compacts verbose diagram code blocks (`patent-diagram`, `svg`, `mermaid`) inside "四、附图说明"
 * when passing drawings as upstream context to prose chapters, preserving 100% of figure captions
 * & reference numeral tables without noisy diagram syntax.
 */
export function stripMermaidBlocksForProseContext(markdown: string): string {
  if (!markdown.trim()) return '';
  let figCounter = 0;
  DIAGRAM_FENCE_REGEX.lastIndex = 0;
  return markdown
    .replace(DIAGRAM_FENCE_REGEX, (_full, lang) => {
      figCounter += 1;
      const kind = normalizeFenceKind(String(lang || ''));
      const label =
        kind === 'patent-diagram'
          ? '科研正交架构图数据'
          : kind === 'svg'
            ? '科研矢量 SVG 源码'
            : 'Mermaid 流程图代码';
      return `> [图 ${figCounter} ${label}已折叠，图题与附图标记请以上方正文为准]`;
    })
    .trim();
}

export interface ParsedDiagramChatReply {
  explanation: string;
  updatedContent: string | null;
  updatedSingleMermaid: string | null;
  updatedSingleKind?: PatentDiagramKind;
}

function inferCodeKind(code: string, fallback: PatentDiagramKind = 'svg'): PatentDiagramKind {
  const trimmed = code.trim();
  if (/<svg[\s>]/i.test(trimmed)) return 'svg';
  if (/^\s*\{[\s\S]*"nodes"\s*:/.test(trimmed)) return 'patent-diagram';
  if (/^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram)/i.test(trimmed)) {
    return 'mermaid';
  }
  return fallback;
}

/**
 * Parses an AI diagram-chat reply supporting Scheme 1 `svg` (primary), `patent-diagram`, and legacy `mermaid`.
 */
export function parseDiagramChatResponse(
  rawResponse: string,
  targetFigureIndex: number | null,
  targetFigureKind: PatentDiagramKind = 'svg'
): ParsedDiagramChatReply {
  const text = rawResponse.trim();
  if (!text) {
    return { explanation: '', updatedContent: null, updatedSingleMermaid: null };
  }

  // Case 1: Explicit delimiter format for whole-chapter update
  const wholeMatch = text.match(
    /(?:<<<EXPLANATION>>>([\s\S]*?))?<<<UPDATED_DRAWINGS>>>([\s\S]*?)(?:<<<END>>>|$)/i
  );
  if (wholeMatch) {
    const explanation =
      (wholeMatch[1] ?? '').trim() || '已按您的要求更新《四、附图说明》全文与附图。';
    const updatedContent = (wholeMatch[2] ?? '').trim();
    return {
      explanation,
      updatedContent: updatedContent || null,
      updatedSingleMermaid: null,
    };
  }

  // Case 2: Explicit delimiter format for single-figure update (supports <<<DIAGRAM>>>, <<<SVG>>>, <<<MERMAID>>>)
  const singleMarkerMatch = text.match(
    /(?:<<<EXPLANATION>>>([\s\S]*?))?<<<(DIAGRAM|PATENT_DIAGRAM|SVG|MERMAID)>>>([\s\S]*?)(?:<<<END>>>|$)/i
  );
  if (singleMarkerMatch) {
    const markerType = (singleMarkerMatch[2] ?? '').toUpperCase();
    const rawBody = singleMarkerMatch[3] ?? '';
    const fenceLangMatch = rawBody.match(/```(patent-diagram|arch-json|svg|mermaid)/i);
    const detectedKind: PatentDiagramKind = fenceLangMatch
      ? normalizeFenceKind(fenceLangMatch[1])
      : markerType === 'SVG'
        ? 'svg'
        : markerType === 'MERMAID'
          ? inferCodeKind(rawBody, 'mermaid')
          : inferCodeKind(rawBody, targetFigureKind);
    const cleanedCode = cleanSingleDiagramCode(rawBody, detectedKind);
    const explanation =
      (singleMarkerMatch[1] ?? '').trim() ||
      `已按您的要求调整图 ${(targetFigureIndex ?? 0) + 1}。`;

    return {
      explanation,
      updatedContent: null,
      updatedSingleMermaid: cleanedCode || null,
      updatedSingleKind: detectedKind,
    };
  }

  // Case 3: Single figure mode fallback -> extract fenced diagram block + surrounding explanation
  if (targetFigureIndex !== null) {
    const fenced = text.match(/```(patent-diagram|arch-json|json|svg|mermaid)?[ \t]*\r?\n([\s\S]*?)```/i);
    if (fenced) {
      const langHint = (fenced[1] || '').toLowerCase();
      const rawBody = fenced[2].trim();
      const detectedKind: PatentDiagramKind =
        langHint === 'svg'
          ? 'svg'
          : langHint === 'patent-diagram' || langHint === 'arch-json' || langHint === 'json'
            ? 'patent-diagram'
            : langHint === 'mermaid'
              ? 'mermaid'
              : inferCodeKind(rawBody, targetFigureKind);
      const code = cleanSingleDiagramCode(rawBody, detectedKind);
      const explanation = text
        .replace(fenced[0], '')
        .replace(/^(?:修改说明|调整说明|说明)[：:]\s*/i, '')
        .trim();
      return {
        explanation: explanation || `已按您的要求更新图 ${targetFigureIndex + 1}。`,
        updatedContent: null,
        updatedSingleMermaid: code || null,
        updatedSingleKind: detectedKind,
      };
    }

    // Raw SVG / JSON / Mermaid without fences
    const inferred = inferCodeKind(text, targetFigureKind);
    if (
      (inferred === 'svg' && /<svg[\s>]/i.test(text)) ||
      (inferred === 'patent-diagram' && /^\s*\{[\s\S]*"nodes"\s*:/.test(text)) ||
      (inferred === 'mermaid' && /^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram)/i.test(text))
    ) {
      return {
        explanation: `已按您的要求更新图 ${targetFigureIndex + 1}。`,
        updatedContent: null,
        updatedSingleMermaid: cleanSingleDiagramCode(text, inferred),
        updatedSingleKind: inferred,
      };
    }

    return {
      explanation: text,
      updatedContent: null,
      updatedSingleMermaid: null,
    };
  }

  // Case 4: Whole chapter mode fallback
  if (/```(?:patent-diagram|arch-json|svg|mermaid)/i.test(text)) {
    return {
      explanation: '已按您的要求更新《四、附图说明》与配套科研附图。',
      updatedContent: text,
      updatedSingleMermaid: null,
    };
  }

  return {
    explanation: text,
    updatedContent: null,
    updatedSingleMermaid: null,
  };
}

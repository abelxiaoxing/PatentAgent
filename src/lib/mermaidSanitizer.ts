/**
 * Pure, deterministic Mermaid syntax sanitizer for Chinese patent diagrams.
 * Fixes the most common LLM-generated Mermaid v11 syntax errors locally in <1ms
 * before falling back to an AI repair request.
 */

const VALID_HEADER_REGEX =
  /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|pie|gitGraph)\b/i;

const RESERVED_NODE_IDS = new Set([
  'end',
  'subgraph',
  'graph',
  'flowchart',
  'style',
  'class',
  'classdef',
  'linkstyle',
  'click',
  'direction',
]);

/**
 * Cleans text that lives inside a quoted Mermaid node or edge label (`"..."`).
 */
export function sanitizeMermaidLabelText(raw: string): string {
  let text = raw
    // Convert literal escaped \n into <br>
    .replace(/\\n/g, '<br>')
    // Normalize <br/> or <br /> into <br>
    .replace(/<br\s*\/?>/gi, '<br>')
    // Remove markdown bold/code wrappers that confuse Mermaid
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    // Strip LaTeX dollar wrappers
    .replace(/\$([^$]+)\$/g, '$1')
    // Replace internal double quotes with single quotes or full-width quotes
    .replace(/"/g, "'")
    .replace(/[“”]/g, "'")
    // Replace brackets/braces/pipes that break Mermaid tokenizers
    .replace(/\[/g, '（')
    .replace(/\]/g, '）')
    .replace(/\{/g, '（')
    .replace(/\}/g, '）')
    .replace(/\|/g, ' / ')
    .replace(/;/g, '；')
    // Keep only <br> HTML tags; escape other stray angle brackets
    .replace(/<(?!br>)/gi, '＜')
    .replace(/(?<!<br)>/gi, '＞')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove trailing stray backslashes
  text = text.replace(/\\+$/g, '').trim();
  return text || '节点';
}

function escapeSafeNodeId(id: string): string {
  if (RESERVED_NODE_IDS.has(id.toLowerCase())) {
    return `${id.toUpperCase()}_NODE`;
  }
  return id;
}

/**
 * Fixes flowchart/graph lines: reserved IDs, unquoted labels with Chinese/punctuation,
 * subgraph declarations without ASCII IDs, Chinese arrows, and edge labels.
 */
function sanitizeFlowchartLine(line: string, subgraphCounter: { value: number }): string {
  let out = line;

  // 1. Subgraph header normalization: `subgraph 中文标题(10)` -> `subgraph SG1["中文标题 10"]`
  const subMatch = out.match(/^(\s*)subgraph\s+(.+)$/i);
  if (subMatch) {
    const indent = subMatch[1] ?? '';
    const rest = (subMatch[2] ?? '').trim();
    // Already valid: `subgraph ID ["Label"]` or `subgraph ID["Label"]`
    const validSub = rest.match(/^([A-Za-z_][A-Za-z0-9_-]*)\s*\[\s*"?([^"\]]+)"?\s*\]$/);
    if (validSub) {
      const sgId = escapeSafeNodeId(validSub[1]);
      const sgLabel = sanitizeMermaidLabelText(validSub[2]);
      return `${indent}subgraph ${sgId}["${sgLabel}"]`;
    }
    // Single clean ASCII ID only -> keep as-is
    if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(rest) && !RESERVED_NODE_IDS.has(rest.toLowerCase())) {
      return `${indent}subgraph ${rest}`;
    }
    subgraphCounter.value += 1;
    const rawTitle = rest.replace(/^["'“”]|["'“”]$/g, '');
    const sgLabel = sanitizeMermaidLabelText(rawTitle);
    return `${indent}subgraph SG${subgraphCounter.value}["${sgLabel}"]`;
  }

  // Keep standalone `end` or `direction ...` lines untouched
  if (/^\s*(?:end|direction\s+(?:TB|TD|BT|RL|LR))\s*$/i.test(out)) {
    return out.trim();
  }

  // 2. Normalize full-width/invalid arrows to valid Mermaid flowchart arrows
  out = out
    .replace(/[—–]{2,}>/g, '-->')
    .replace(/[—–]>/g, '-->')
    .replace(/→/g, '-->')
    .replace(/(\s)-(\s*)>/g, '$1-->')
    // Fix `-- text -->` where text may have punctuation -> `-->|"text"|`
    .replace(/--\s+([^->|]+?)\s+-->/g, (_m, label: string) => {
      return `-->|"${sanitizeMermaidLabelText(label)}"|`;
    })
    // Normalize edge labels `-->|...|` so they are safely double-quoted
    .replace(/(-->|-\.->|==>)\s*\|([^|]+)\|/g, (_m, arrow: string, label: string) => {
      const unwrapped = label.trim().replace(/^["'“”]|["'“”]$/g, '');
      return `${arrow}|"${sanitizeMermaidLabelText(unwrapped)}"|`;
    });

  // 3. Sanitize already double-quoted node labels: ID["..."], ID("..."), ID{"..."}
  out = out.replace(
    /\b([A-Za-z_][A-Za-z0-9_-]*)\s*(\[\s*"([^"]*)"\s*\]|\(\s*"([^"]*)"\s*\)|\{\s*"([^"]*)"\s*\})/g,
    (_m, rawId: string, fullShape: string, sq?: string, rd?: string, cu?: string) => {
      const id = escapeSafeNodeId(rawId);
      if (sq !== undefined) return `${id}["${sanitizeMermaidLabelText(sq)}"]`;
      if (rd !== undefined) return `${id}("${sanitizeMermaidLabelText(rd)}")`;
      if (cu !== undefined) return `${id}{"${sanitizeMermaidLabelText(cu)}"}`;
      return fullShape;
    }
  );

  // 4. Auto-quote unquoted rectangular node labels: ID[raw text (with parens)] -> ID["sanitized"]
  out = out.replace(
    /\b([A-Za-z_][A-Za-z0-9_-]*)\[([^\]"]+)\]/g,
    (_m, rawId: string, rawLabel: string) => {
      // Skip double-bracket subroutine [[...]] or cylinder [(...)] if already special
      if (/^\[.*\]$/.test(rawLabel) || /^\(.*\)$/.test(rawLabel)) {
        const inner = rawLabel.slice(1, -1).replace(/^"|"$/g, '');
        const id = escapeSafeNodeId(rawId);
        return `${id}["${sanitizeMermaidLabelText(inner)}"]`;
      }
      const id = escapeSafeNodeId(rawId);
      return `${id}["${sanitizeMermaidLabelText(rawLabel)}"]`;
    }
  );

  // 5. Auto-quote unquoted diamond labels: ID{raw text} -> ID{"sanitized"}
  out = out.replace(
    /\b([A-Za-z_][A-Za-z0-9_-]*)\{([^}"]+)\}/g,
    (_m, rawId: string, rawLabel: string) => {
      const id = escapeSafeNodeId(rawId);
      return `${id}{"${sanitizeMermaidLabelText(rawLabel)}"}`;
    }
  );

  // 6. Auto-quote unquoted round-node labels: ID(raw text) -> ID("sanitized")
  // Carefully skip edge arrow syntax and already quoted labels
  out = out.replace(
    /\b([A-Za-z_][A-Za-z0-9_-]*)\(([^)"]+)\)/g,
    (_m, rawId: string, rawLabel: string) => {
      const id = escapeSafeNodeId(rawId);
      return `${id}("${sanitizeMermaidLabelText(rawLabel)}")`;
    }
  );

  // 7. Replace bare reserved `end` node references on arrows (e.g. `A --> end` -> `A --> END_NODE`)
  out = out
    .replace(/(-->|-\.->|==>|\|)\s*end\b/g, '$1 END_NODE')
    .replace(/\bend\s*(-->|-\.->|==>)/g, 'END_NODE $1');

  // 8. Strip inline :::className suffixes
  out = out.replace(/:::[A-Za-z0-9_-]+/g, '');

  // 9. Remove trailing semicolons that sometimes break parser when mixed with Chinese
  out = out.replace(/;\s*$/, '');

  return out;
}

/**
 * Fixes common sequenceDiagram syntax mistakes (unquoted participant labels, colons in message text).
 */
function sanitizeSequenceLine(line: string): string {
  const trimmed = line.trim();
  // Clean participant/actor aliases containing parentheses or brackets
  const partMatch = trimmed.match(/^(participant|actor)\s+([A-Za-z_][A-Za-z0-9_-]*)\s+as\s+(.+)$/i);
  if (partMatch) {
    return `  ${partMatch[1]} ${partMatch[2]} as ${sanitizeMermaidLabelText(partMatch[3])}`;
  }
  // Clean message lines `A->>B: message`
  const msgMatch = trimmed.match(/^([^:\s]+)\s*(-->>|->>|-->|->|--x|-x)\s*([^:\s]+)\s*:\s*(.*)$/);
  if (msgMatch) {
    const cleanMsg = (msgMatch[4] ?? '')
      .replace(/:/g, '：')
      .replace(/;/g, '；')
      .replace(/<br\s*\/?>/gi, '<br>')
      .trim();
    return `  ${msgMatch[1]}${msgMatch[2]}${msgMatch[3]}: ${cleanMsg || '交互'}`;
  }
  return line;
}

/**
 * Deterministically sanitizes raw LLM-generated Mermaid code so common syntax flaws
 * render cleanly without failing.
 */
export function sanitizeMermaidForRender(rawCode: string): string {
  if (!rawCode) return '';

  // Remove BOM, markdown fences, and full-width spaces
  let code = rawCode
    .replace(/^\uFEFF/, '')
    .replace(/\u3000/g, ' ')
    .trim();

  const fenceMatch = code.match(/```(?:mermaid)?[ \t]*\r?\n([\s\S]*?)```/i);
  if (fenceMatch) {
    code = fenceMatch[1].trim();
  }

  // Strip stray leading/trailing backticks
  code = code.replace(/^```(?:mermaid)?\s*/i, '').replace(/\s*```$/i, '').trim();

  const rawLines = code.split(/\r?\n/);
  const filteredLines: string[] = [];

  for (const rawLine of rawLines) {
    let line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) continue;

    // Strip forbidden styling directives & standalone comments
    if (
      /^(?:style|classDef|linkStyle|click|%%|\/\/|#)\b/i.test(trimmed) ||
      trimmed.startsWith('%%') ||
      trimmed.startsWith('//')
    ) {
      continue;
    }

    // Strip trailing `// comment` or `%% comment` outside URLs
    line = line.replace(/\s+(?:%%|(?<!:)\/\/).*$/, '').trimEnd();
    if (!line.trim()) continue;

    filteredLines.push(line);
  }

  if (filteredLines.length === 0) return '';

  // Ensure a valid diagram header exists on line 0
  let header = filteredLines[0].trim();
  if (/^flowchart\s*$/i.test(header) || /^graph\s*$/i.test(header)) {
    header = 'flowchart TD';
    filteredLines[0] = header;
  } else if (/^graph\s+(TD|TB|LR|RL|BT)\b/i.test(header)) {
    // Upgrade legacy `graph` to `flowchart` for better v11 compatibility
    header = header.replace(/^graph\b/i, 'flowchart');
    filteredLines[0] = header;
  } else if (!VALID_HEADER_REGEX.test(header)) {
    filteredLines.unshift('flowchart TD');
    header = 'flowchart TD';
  }

  const isFlowchart = /^(?:flowchart|graph)\b/i.test(header);
  const isSequence = /^sequenceDiagram\b/i.test(header);
  const subgraphCounter = { value: 0 };

  const processedLines = filteredLines.map((line, idx) => {
    if (idx === 0) return line.trim();
    if (isFlowchart) return sanitizeFlowchartLine(line, subgraphCounter);
    if (isSequence) return sanitizeSequenceLine(line);
    return line;
  });

  // Balance unclosed subgraph blocks in flowcharts
  if (isFlowchart) {
    let openSubgraphs = 0;
    for (const l of processedLines) {
      if (/^\s*subgraph\b/i.test(l)) openSubgraphs += 1;
      else if (/^\s*end\s*$/i.test(l) && openSubgraphs > 0) openSubgraphs -= 1;
    }
    while (openSubgraphs > 0) {
      processedLines.push('end');
      openSubgraphs -= 1;
    }
  }

  return processedLines.join('\n').trim();
}

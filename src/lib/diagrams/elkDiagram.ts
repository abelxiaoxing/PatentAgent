/**
 * Scheme 2: Structured Architecture JSON -> Scientific Orthogonal SVG Renderer (ELK.js)
 *
 * Takes a compact, LLM-friendly JSON specification of layers/groups, numbered patent modules,
 * and typed signal/control edges, computes deterministic 90° orthogonal routing via Eclipse Layout Kernel (ELK),
 * and renders an IEEE / Nature / CNIPA publication-grade SVG with zero text clipping or box overlaps.
 */

import ELK, { type ElkExtendedEdge, type ElkNode } from 'elkjs/lib/elk.bundled.js';
import type { DiagramStyleTheme } from './scientificSvg';

export type ArchTone = 'primary' | 'secondary' | 'accent' | 'neutral';
export type ArchNodeKind =
  | 'module'
  | 'sensor'
  | 'engine'
  | 'decision'
  | 'database'
  | 'io'
  | 'terminal';
export type ArchEdgeStyle = 'solid' | 'dashed' | 'feedback' | 'bidirectional';

export interface ScientificArchGroup {
  id: string;
  label: string;
  layerBadge?: string;
  tone?: ArchTone;
  direction?: 'DOWN' | 'RIGHT';
}

export interface ScientificArchNode {
  id: string;
  label: string;
  sublabel?: string;
  metrics?: string;
  numeral?: string;
  group?: string;
  kind?: ArchNodeKind;
  tone?: ArchTone;
}

export interface ScientificArchEdge {
  from: string;
  to: string;
  label?: string;
  style?: ArchEdgeStyle;
}

export interface ScientificArchSpec {
  title?: string;
  subtitle?: string;
  direction?: 'DOWN' | 'RIGHT';
  groups?: ScientificArchGroup[];
  nodes: ScientificArchNode[];
  edges: ScientificArchEdge[];
}

export interface LaidOutElkResult {
  width: number;
  height: number;
  spec: ScientificArchSpec;
  groups: Array<
    ScientificArchGroup & {
      x: number;
      y: number;
      width: number;
      height: number;
    }
  >;
  nodes: Array<
    ScientificArchNode & {
      x: number;
      y: number;
      width: number;
      height: number;
      labelLines: string[];
      sublabelLines: string[];
    }
  >;
  edges: Array<
    ScientificArchEdge & {
      id: string;
      points: Array<{ x: number; y: number }>;
      labelPos?: { x: number; y: number; width: number; height: number };
    }
  >;
}

let elkInstance: InstanceType<typeof ELK> | null = null;
function getElk() {
  if (!elkInstance) {
    elkInstance = new ELK();
  }
  return elkInstance;
}

/**
 * Estimates display width of mixed CJK + ASCII text in pixels at a given font size.
 */
export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      width += fontSize * 1.02;
    } else if (/[A-ZMW@#%&]/.test(ch)) {
      width += fontSize * 0.68;
    } else if (/[il1.,:;|!()[\] ]/.test(ch)) {
      width += fontSize * 0.36;
    } else {
      width += fontSize * 0.58;
    }
  }
  return width;
}

/**
 * Wraps mixed CJK / Latin text cleanly to fit within maxWidthPx without mid-word ugliness.
 */
export function wrapDiagramText(text: string, fontSize: number, maxWidthPx: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (estimateTextWidth(clean, fontSize) <= maxWidthPx) return [clean];

  const lines: string[] = [];
  let current = '';

  // Tokenize into CJK chars, words, or punctuation
  const tokens = clean.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]|[A-Za-z0-9_.±°%/-]+|\s+|./g) || [
    clean,
  ];

  for (const token of tokens) {
    const candidate = current ? `${current}${token}` : token.trimStart();
    if (estimateTextWidth(candidate, fontSize) <= maxWidthPx) {
      current = candidate;
    } else {
      if (current.trim()) lines.push(current.trim());
      current = token.trimStart();
    }
  }
  if (current.trim()) lines.push(current.trim());

  // Balance 2-line wraps if the last line is a 1-2 char orphan
  if (lines.length === 2 && lines[1].length <= 2 && lines[0].length > 5) {
    const merged = lines.join('');
    const mid = Math.ceil(merged.length / 2);
    return [merged.slice(0, mid), merged.slice(mid)];
  }
  return lines.slice(0, 3);
}

/**
 * Parses and normalizes an AI-generated or user-edited ScientificArchSpec JSON string.
 */
export function parseScientificArchSpec(raw: string): {
  spec: ScientificArchSpec | null;
  error: string | null;
} {
  if (!raw || !raw.trim()) {
    return { spec: null, error: '架构 JSON 内容为空。' };
  }

  let cleaned = raw.trim();
  const fence = cleaned.match(/```(?:json|patent-diagram|arch-json)?[ \t]*\r?\n?([\s\S]*?)```/i);
  if (fence) {
    cleaned = fence[1].trim();
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  // Tolerate trailing commas before } or ]
  cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');

  try {
    const parsed = JSON.parse(cleaned) as Partial<ScientificArchSpec>;
    if (!parsed || typeof parsed !== 'object') {
      return { spec: null, error: 'JSON 根节点必须是对象。' };
    }
    if (!Array.isArray(parsed.nodes) || parsed.nodes.length === 0) {
      return { spec: null, error: '架构 JSON 缺少有效的 nodes 节点数组。' };
    }

    const validGroupIds = new Set<string>();
    const groups: ScientificArchGroup[] = Array.isArray(parsed.groups)
      ? parsed.groups
          .filter((g) => g && typeof g.id === 'string' && g.id.trim())
          .map((g) => {
            const id = g.id.trim();
            validGroupIds.add(id);
            return {
              id,
              label: String(g.label || id).trim(),
              layerBadge: g.layerBadge ? String(g.layerBadge).trim() : undefined,
              tone: normalizeTone(g.tone),
              direction: g.direction === 'DOWN' || g.direction === 'RIGHT' ? g.direction : undefined,
            };
          })
      : [];

    const validNodeIds = new Set<string>();
    const nodes: ScientificArchNode[] = parsed.nodes
      .filter((n) => n && typeof n.id === 'string' && n.id.trim())
      .map((n) => {
        const id = n.id.trim();
        validNodeIds.add(id);
        const groupId = n.group && validGroupIds.has(String(n.group).trim())
          ? String(n.group).trim()
          : undefined;
        return {
          id,
          label: String(n.label || id).trim(),
          sublabel: n.sublabel ? String(n.sublabel).trim() : undefined,
          metrics: n.metrics ? String(n.metrics).trim() : undefined,
          numeral: n.numeral ? String(n.numeral).trim() : undefined,
          group: groupId,
          kind: normalizeKind(n.kind),
          tone: normalizeTone(n.tone),
        };
      });

    if (nodes.length === 0) {
      return { spec: null, error: '未解析到任何有效节点。' };
    }

    const edges: ScientificArchEdge[] = Array.isArray(parsed.edges)
      ? parsed.edges
          .filter(
            (e) =>
              e &&
              typeof e.from === 'string' &&
              typeof e.to === 'string' &&
              validNodeIds.has(e.from.trim()) &&
              validNodeIds.has(e.to.trim()) &&
              e.from.trim() !== e.to.trim()
          )
          .map((e) => ({
            from: e.from.trim(),
            to: e.to.trim(),
            label: e.label ? String(e.label).trim() : undefined,
            style: normalizeEdgeStyle(e.style),
          }))
      : [];

    return {
      spec: {
        title: parsed.title ? String(parsed.title).trim() : undefined,
        subtitle: parsed.subtitle ? String(parsed.subtitle).trim() : undefined,
        direction: parsed.direction === 'RIGHT' ? 'RIGHT' : 'DOWN',
        groups,
        nodes,
        edges,
      },
      error: null,
    };
  } catch (err: unknown) {
    return {
      spec: null,
      error: `JSON 解析失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function normalizeTone(v: unknown): ArchTone {
  if (v === 'primary' || v === 'secondary' || v === 'accent' || v === 'neutral') return v;
  return 'primary';
}

function normalizeKind(v: unknown): ArchNodeKind {
  if (
    v === 'module' ||
    v === 'sensor' ||
    v === 'engine' ||
    v === 'decision' ||
    v === 'database' ||
    v === 'io' ||
    v === 'terminal'
  ) {
    return v;
  }
  return 'module';
}

function normalizeEdgeStyle(v: unknown): ArchEdgeStyle {
  if (v === 'solid' || v === 'dashed' || v === 'feedback' || v === 'bidirectional') return v;
  return 'solid';
}

function measureNodeBox(node: ScientificArchNode) {
  const isDecision = node.kind === 'decision';
  const maxTextW = isDecision ? 176 : 210;
  const titleSize = 13.5;
  const subSize = 11.2;
  const metricsSize = 10.2;

  const labelLines = wrapDiagramText(node.label, titleSize, maxTextW);
  const sublabelLines = node.sublabel ? wrapDiagramText(node.sublabel, subSize, maxTextW) : [];
  const hasMetrics = Boolean(node.metrics);

  const longestLineW = Math.max(
    ...labelLines.map((l) => estimateTextWidth(l, titleSize)),
    ...sublabelLines.map((l) => estimateTextWidth(l, subSize)),
    hasMetrics ? estimateTextWidth(node.metrics!, metricsSize) + 14 : 0,
    118
  );

  const badgeAllowance = node.numeral ? 22 : 0;
  const padX = isDecision ? 34 : 20;
  const width = Math.ceil(Math.max(166, Math.min(264, longestLineW + padX * 2 + badgeAllowance)));

  let height = 22; // top + bottom base padding
  height += labelLines.length * 19;
  if (sublabelLines.length > 0) {
    height += 6 + sublabelLines.length * 16;
  }
  if (hasMetrics) {
    height += 8 + 18;
  }
  if (node.kind === 'database') height += 12;
  if (isDecision) height = Math.max(height + 10, 62);

  return {
    width,
    height: Math.ceil(Math.max(height, 56)),
    labelLines,
    sublabelLines,
  };
}

/**
 * Runs Eclipse Layout Kernel (ELK) to compute deterministic 90° orthogonal coordinates.
 */
export async function computeElkScientificLayout(
  spec: ScientificArchSpec
): Promise<LaidOutElkResult> {
  const direction = spec.direction === 'RIGHT' ? 'RIGHT' : 'DOWN';
  const measuredMap = new Map<
    string,
    {
      node: ScientificArchNode;
      width: number;
      height: number;
      labelLines: string[];
      sublabelLines: string[];
    }
  >();

  for (const n of spec.nodes) {
    measuredMap.set(n.id, { node: n, ...measureNodeBox(n) });
  }

  // Group nodes into ELK compound children
  const groupChildrenMap = new Map<string, ElkNode[]>();
  for (const g of spec.groups || []) {
    groupChildrenMap.set(g.id, []);
  }
  const topLevelNodes: ElkNode[] = [];

  for (const n of spec.nodes) {
    const m = measuredMap.get(n.id)!;
    const elkNode: ElkNode = {
      id: n.id,
      width: m.width,
      height: m.height,
    };
    if (n.group && groupChildrenMap.has(n.group)) {
      groupChildrenMap.get(n.group)!.push(elkNode);
    } else {
      topLevelNodes.push(elkNode);
    }
  }

  const elkGroupNodes: ElkNode[] = [];
  for (const g of spec.groups || []) {
    const children = groupChildrenMap.get(g.id) || [];
    if (children.length === 0) continue;
    const headerMinWidth =
      estimateTextWidth(`${g.layerBadge ? `${g.layerBadge} · ` : ''}${g.label}`, 12) + 48;
    const groupDir = g.direction || direction;
    elkGroupNodes.push({
      id: `grp_${g.id}`,
      children,
      layoutOptions: {
        'elk.padding': '[top=40,left=20,bottom=18,right=20]',
        'elk.nodeSize.constraints': 'MINIMUM_SIZE',
        'elk.nodeSize.minimum': `(${Math.ceil(headerMinWidth)}, 80)`,
        'elk.spacing.nodeNode': groupDir === 'DOWN' ? '24' : '22',
        'elk.layered.spacing.nodeNodeBetweenLayers': groupDir === 'DOWN' ? '34' : '40',
        'elk.direction': groupDir,
      },
    });
  }

  const elkEdges: ElkExtendedEdge[] = spec.edges.map((e, idx) => ({
    id: `e_${idx}`,
    sources: [e.from],
    targets: [e.to],
  }));

  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.spacing.nodeNodeBetweenLayers': direction === 'DOWN' ? '44' : '54',
      'elk.spacing.nodeNode': direction === 'DOWN' ? '28' : '24',
      'elk.spacing.edgeNode': '18',
      'elk.spacing.edgeEdge': '14',
      'elk.layered.spacing.edgeNodeBetweenLayers': '18',
      'elk.padding': '[top=26,left=26,bottom=26,right=26]',
      'elk.layered.edgeLabels.sideSelection': 'ALWAYS_UP',
    },
    children: [...elkGroupNodes, ...topLevelNodes],
    edges: elkEdges,
  };

  const laidOut = await getElk().layout(graph);

  const headerOffset = spec.title ? (spec.subtitle ? 58 : 42) : 0;

  // Flatten absolute coordinates for groups and nodes
  const absGroups: LaidOutElkResult['groups'] = [];
  const absNodes: LaidOutElkResult['nodes'] = [];
  const groupSpecMap = new Map((spec.groups || []).map((g) => [`grp_${g.id}`, g]));
  const nodeParentOffset = new Map<string, { x: number; y: number }>();

  const walk = (container: ElkNode, ox: number, oy: number) => {
    for (const child of container.children || []) {
      const x = ox + (child.x || 0);
      const y = oy + (child.y || 0);
      const grpSpec = groupSpecMap.get(child.id);
      if (grpSpec) {
        absGroups.push({
          ...grpSpec,
          x,
          y: y + headerOffset,
          width: child.width || 200,
          height: child.height || 100,
        });
        nodeParentOffset.set(child.id, { x, y });
        walk(child, x, y);
      } else {
        const measured = measuredMap.get(child.id);
        if (measured) {
          absNodes.push({
            ...measured.node,
            x,
            y: y + headerOffset,
            width: child.width || measured.width,
            height: child.height || measured.height,
            labelLines: measured.labelLines,
            sublabelLines: measured.sublabelLines,
          });
        }
      }
    }
  };
  walk(laidOut, 0, 0);

  // Extract absolute edge polylines (ELK puts hierarchical edges on root or LCA, with coordinates relative to edge.container)
  const rawEdges: Array<{ edge: ElkExtendedEdge; ox: number; oy: number }> = [];
  const collectEdges = (container: ElkNode, ox: number, oy: number) => {
    for (const e of container.edges || []) {
      const containerId = (e as ElkExtendedEdge & { container?: string }).container;
      const containerOffset = containerId ? nodeParentOffset.get(containerId) : undefined;
      rawEdges.push({
        edge: e,
        ox: containerOffset ? containerOffset.x : ox,
        oy: containerOffset ? containerOffset.y : oy,
      });
    }
    for (const child of container.children || []) {
      collectEdges(child, ox + (child.x || 0), oy + (child.y || 0));
    }
  };
  collectEdges(laidOut, 0, 0);

  const edgeSpecById = new Map(spec.edges.map((e, idx) => [`e_${idx}`, e]));
  const absEdges: LaidOutElkResult['edges'] = [];
  const placedLabels: Array<{ x: number; y: number; width: number; height: number }> = [];

  // Precompute each group's header pill bounding box so edge labels never overlap Layer badges
  const groupHeaderRects = absGroups.map((g) => {
    const headerText = `${g.layerBadge ? `${g.layerBadge} · ` : ''}${g.label}`;
    const pillW = Math.min(g.width - 20, Math.ceil(estimateTextWidth(headerText, 11.2) + 24));
    return {
      cx: g.x + 12 + pillW / 2,
      cy: g.y + 19,
      width: pillW + 8,
      height: 26,
    };
  });

  // Tighten excess empty bottom padding inside compound groups when no intra-group edges extend below children
  const nodesByGroup = new Map<string, typeof absNodes>();
  for (const n of absNodes) {
    if (!n.group) continue;
    if (!nodesByGroup.has(n.group)) nodesByGroup.set(n.group, []);
    nodesByGroup.get(n.group)!.push(n);
  }
  for (const g of absGroups) {
    const children = nodesByGroup.get(g.id) || [];
    if (children.length === 0) continue;
    const maxChildBottom = Math.max(...children.map((c) => c.y + c.height));
    const tightHeight = Math.ceil(maxChildBottom - g.y + 20);
    if (tightHeight < g.height - 16) {
      g.height = tightHeight;
    }
  }

  const overlapsExisting = (cand: { x: number; y: number; width: number; height: number }) => {
    for (const other of placedLabels) {
      const dx = Math.abs(cand.x - other.x);
      const dy = Math.abs(cand.y - other.y);
      if (dx < (cand.width + other.width) / 2 + 4 && dy < (cand.height + other.height) / 2 + 4) {
        return true;
      }
    }
    for (const node of absNodes) {
      const ncx = node.x + node.width / 2;
      const ncy = node.y + node.height / 2;
      const dx = Math.abs(cand.x - ncx);
      const dy = Math.abs(cand.y - ncy);
      if (dx < (cand.width + node.width) / 2 + 2 && dy < (cand.height + node.height) / 2 + 2) {
        return true;
      }
    }
    for (const hdr of groupHeaderRects) {
      const dx = Math.abs(cand.x - hdr.cx);
      const dy = Math.abs(cand.y - hdr.cy);
      if (dx < (cand.width + hdr.width) / 2 + 4 && dy < (cand.height + hdr.height) / 2 + 4) {
        return true;
      }
    }
    return false;
  };

  for (const { edge, ox, oy } of rawEdges) {
    const edgeSpec = edgeSpecById.get(edge.id);
    if (!edgeSpec) continue;
    const section = edge.sections?.[0];
    if (!section) continue;

    const pts: Array<{ x: number; y: number }> = [
      { x: ox + section.startPoint.x, y: oy + section.startPoint.y + headerOffset },
      ...(section.bendPoints || []).map((bp) => ({
        x: ox + bp.x,
        y: oy + bp.y + headerOffset,
      })),
      { x: ox + section.endPoint.x, y: oy + section.endPoint.y + headerOffset },
    ];

    let labelPos: { x: number; y: number; width: number; height: number } | undefined;
    if (edgeSpec.label) {
      const lw = Math.ceil(estimateTextWidth(edgeSpec.label, 10.2) + 12);
      const lh = 17;

      // Sort segments by length descending and pick the best collision-free point
      const segments = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
        segments.push({ a: pts[i], b: pts[i + 1], len });
      }
      segments.sort((s1, s2) => s2.len - s1.len);

      let chosen: { x: number; y: number; width: number; height: number } | null = null;
      const ratios = [0.5, 0.35, 0.65, 0.25, 0.75];
      for (const seg of segments) {
        if (seg.len < 16) continue;
        for (const t of ratios) {
          const cand = {
            x: seg.a.x + (seg.b.x - seg.a.x) * t,
            y: seg.a.y + (seg.b.y - seg.a.y) * t,
            width: lw,
            height: lh,
          };
          if (!overlapsExisting(cand)) {
            chosen = cand;
            break;
          }
        }
        if (chosen) break;
      }

      if (!chosen && segments.length > 0) {
        const best = segments[0];
        chosen = {
          x: (best.a.x + best.b.x) / 2,
          y: (best.a.y + best.b.y) / 2,
          width: lw,
          height: lh,
        };
      }

      if (chosen) {
        placedLabels.push(chosen);
        labelPos = chosen;
      }
    }

    absEdges.push({
      ...edgeSpec,
      id: edge.id,
      points: pts,
      labelPos,
    });
  }

  let maxRight = Math.max(laidOut.width || 640, 480);
  let maxBottom = (laidOut.height || 360) + headerOffset + 8;
  for (const e of absEdges) {
    if (e.labelPos) {
      maxRight = Math.max(maxRight, e.labelPos.x + e.labelPos.width / 2 + 18);
      maxBottom = Math.max(maxBottom, e.labelPos.y + e.labelPos.height / 2 + 16);
    }
    for (const pt of e.points) {
      maxRight = Math.max(maxRight, pt.x + 18);
      maxBottom = Math.max(maxBottom, pt.y + 16);
    }
  }

  return {
    width: Math.ceil(maxRight),
    height: Math.ceil(maxBottom),
    spec,
    groups: absGroups,
    nodes: absNodes,
    edges: absEdges,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Converts orthogonal polyline points into a publication-grade SVG path with crisp 5px rounded bends.
 */
function buildRoundedOrthogonalPath(points: Array<{ x: number; y: number }>, radius = 5): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 1 || len2 < 1) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      continue;
    }

    const r = Math.min(radius, len1 / 2.2, len2 / 2.2);
    const p1x = curr.x - (v1x / len1) * r;
    const p1y = curr.y - (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;

    d += ` L ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }

  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

interface ThemePalette {
  canvasBg: string;
  titleColor: string;
  subtitleColor: string;
  divider: string;
  groupBg: Record<ArchTone, string>;
  groupBorder: Record<ArchTone, string>;
  groupHeaderBg: Record<ArchTone, string>;
  groupHeaderText: Record<ArchTone, string>;
  nodeBg: Record<ArchTone, string>;
  nodeBorder: Record<ArchTone, string>;
  nodeTopBar: Record<ArchTone, string>;
  nodeTitle: string;
  nodeSub: string;
  metricsBg: string;
  metricsText: string;
  badgeBg: Record<ArchTone, string>;
  badgeText: string;
  badgeBorder: string;
  edgeSolid: string;
  edgeDashed: string;
  edgeFeedback: string;
  edgeLabelBg: string;
  edgeLabelBorder: string;
  edgeLabelText: string;
  showDotGrid: boolean;
}

const ACADEMIC_PALETTE: ThemePalette = {
  canvasBg: '#FFFFFF',
  titleColor: '#0F172A',
  subtitleColor: '#475569',
  divider: '#E2E8F0',
  groupBg: {
    primary: '#F8FAFC',
    secondary: '#F0FDFA',
    accent: '#FFFBEB',
    neutral: '#F8FAFC',
  },
  groupBorder: {
    primary: '#94A3B8',
    secondary: '#5EEAD4',
    accent: '#F59E0B',
    neutral: '#CBD5E1',
  },
  groupHeaderBg: {
    primary: '#E2E8F0',
    secondary: '#CCFBF1',
    accent: '#FEF3C7',
    neutral: '#F1F5F9',
  },
  groupHeaderText: {
    primary: '#1E293B',
    secondary: '#115E59',
    accent: '#92400E',
    neutral: '#334155',
  },
  nodeBg: {
    primary: '#FFFFFF',
    secondary: '#FFFFFF',
    accent: '#FFFDF7',
    neutral: '#F8FAFC',
  },
  nodeBorder: {
    primary: '#334155',
    secondary: '#0E7490',
    accent: '#B45309',
    neutral: '#64748B',
  },
  nodeTopBar: {
    primary: '#1E3A5F',
    secondary: '#0E7490',
    accent: '#B45309',
    neutral: '#64748B',
  },
  nodeTitle: '#0F172A',
  nodeSub: '#475569',
  metricsBg: '#F1F5F9',
  metricsText: '#334155',
  badgeBg: {
    primary: '#1E3A5F',
    secondary: '#0E7490',
    accent: '#B45309',
    neutral: '#475569',
  },
  badgeText: '#FFFFFF',
  badgeBorder: '#FFFFFF',
  edgeSolid: '#334155',
  edgeDashed: '#64748B',
  edgeFeedback: '#B45309',
  edgeLabelBg: '#FFFFFF',
  edgeLabelBorder: '#CBD5E1',
  edgeLabelText: '#334155',
  showDotGrid: true,
};

const PATENT_BW_PALETTE: ThemePalette = {
  canvasBg: '#FFFFFF',
  titleColor: '#111111',
  subtitleColor: '#374151',
  divider: '#111111',
  groupBg: {
    primary: '#FFFFFF',
    secondary: '#FFFFFF',
    accent: '#FFFFFF',
    neutral: '#FFFFFF',
  },
  groupBorder: {
    primary: '#111111',
    secondary: '#111111',
    accent: '#111111',
    neutral: '#111111',
  },
  groupHeaderBg: {
    primary: '#FFFFFF',
    secondary: '#FFFFFF',
    accent: '#FFFFFF',
    neutral: '#FFFFFF',
  },
  groupHeaderText: {
    primary: '#111111',
    secondary: '#111111',
    accent: '#111111',
    neutral: '#111111',
  },
  nodeBg: {
    primary: '#FFFFFF',
    secondary: '#FFFFFF',
    accent: '#FFFFFF',
    neutral: '#FFFFFF',
  },
  nodeBorder: {
    primary: '#111111',
    secondary: '#111111',
    accent: '#111111',
    neutral: '#111111',
  },
  nodeTopBar: {
    primary: '#111111',
    secondary: '#111111',
    accent: '#111111',
    neutral: '#111111',
  },
  nodeTitle: '#111111',
  nodeSub: '#374151',
  metricsBg: '#F3F4F6',
  metricsText: '#111111',
  badgeBg: {
    primary: '#FFFFFF',
    secondary: '#FFFFFF',
    accent: '#FFFFFF',
    neutral: '#FFFFFF',
  },
  badgeText: '#111111',
  badgeBorder: '#111111',
  edgeSolid: '#111111',
  edgeDashed: '#111111',
  edgeFeedback: '#111111',
  edgeLabelBg: '#FFFFFF',
  edgeLabelBorder: '#111111',
  edgeLabelText: '#111111',
  showDotGrid: false,
};

/**
 * Renders a laid-out ELK architecture result into a standalone publication-grade SVG string.
 */
export function renderElkLayoutToSvg(
  layout: LaidOutElkResult,
  theme: DiagramStyleTheme = 'academic'
): string {
  const p = theme === 'patent-bw' ? PATENT_BW_PALETTE : ACADEMIC_PALETTE;
  const isBw = theme === 'patent-bw';
  const { width, height, spec } = layout;

  const fontSans =
    '"Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif';
  const fontMono = '"JetBrains Mono", "IBM Plex Mono", ui-monospace, monospace';

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" data-diagram-engine="elk-scientific" data-diagram-theme="${theme}">`
  );

  // Defs: crisp arrowheads + subtle academic dot grid + subtle card shadow
  parts.push(`<defs>
    <marker id="elk-arrow-solid" viewBox="0 0 10 10" refX="8.8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="${p.edgeSolid}" />
    </marker>
    <marker id="elk-arrow-dashed" viewBox="0 0 10 10" refX="8.8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="${p.edgeDashed}" />
    </marker>
    <marker id="elk-arrow-feedback" viewBox="0 0 10 10" refX="8.8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="${p.edgeFeedback}" />
    </marker>
    ${
      p.showDotGrid
        ? `<pattern id="elk-bg-dots" width="18" height="18" patternUnits="userSpaceOnUse">
             <circle cx="1.2" cy="1.2" r="0.65" fill="#CBD5E1" opacity="0.45" />
           </pattern>`
        : ''
    }
    <style>
      text { font-family: ${fontSans}; }
      .mono { font-family: ${fontMono}; font-variant-numeric: tabular-nums; }
    </style>
  </defs>`);

  // Canvas background
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${p.canvasBg}" />`);
  if (p.showDotGrid) {
    parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="url(#elk-bg-dots)" />`);
  }

  // Optional crisp publication title header
  if (spec.title) {
    parts.push(
      `<text x="26" y="28" font-size="14.5" font-weight="700" fill="${p.titleColor}">${escapeXml(spec.title)}</text>`
    );
    if (spec.subtitle) {
      parts.push(
        `<text x="26" y="45" font-size="11" fill="${p.subtitleColor}">${escapeXml(spec.subtitle)}</text>`
      );
    }
    const lineY = spec.subtitle ? 54 : 38;
    parts.push(
      `<line x1="26" y1="${lineY}" x2="${width - 26}" y2="${lineY}" stroke="${p.divider}" stroke-width="${isBw ? '1' : '1'}" opacity="${isBw ? '0.35' : '0.85'}" />`
    );
  }

  // Layer 1: Subsystem groups (compound containers)
  for (const g of layout.groups) {
    const tone = g.tone || 'primary';
    const bg = p.groupBg[tone];
    const border = p.groupBorder[tone];
    const headerBg = p.groupHeaderBg[tone];
    const headerText = p.groupHeaderText[tone];

    parts.push(
      `<g data-group-id="${escapeXml(g.id)}">`,
      `<rect x="${g.x.toFixed(1)}" y="${g.y.toFixed(1)}" width="${g.width.toFixed(1)}" height="${g.height.toFixed(1)}" rx="7" fill="${bg}" stroke="${border}" stroke-width="${isBw ? '1.15' : '1.2'}" stroke-dasharray="6 4" />`
    );

    const headerLabel = g.layerBadge ? `${g.layerBadge} · ${g.label}` : g.label;
    const tagW = Math.min(g.width - 20, Math.ceil(estimateTextWidth(headerLabel, 11) + 18));
    parts.push(
      `<rect x="${(g.x + 10).toFixed(1)}" y="${(g.y + 8).toFixed(1)}" width="${tagW}" height="21" rx="4" fill="${headerBg}" ${isBw ? 'stroke="#111111" stroke-width="0.9"' : ''} />`,
      `<text x="${(g.x + 19).toFixed(1)}" y="${(g.y + 22.5).toFixed(1)}" font-size="11" font-weight="600" fill="${headerText}">${escapeXml(headerLabel)}</text>`,
      `</g>`
    );
  }

  // Layer 2: Orthogonal edges (under nodes' numeral badges, over group fills)
  for (const e of layout.edges) {
    const pathD = buildRoundedOrthogonalPath(e.points, 5);
    const stroke =
      e.style === 'feedback'
        ? p.edgeFeedback
        : e.style === 'dashed'
          ? p.edgeDashed
          : p.edgeSolid;
    const dash =
      e.style === 'feedback'
        ? 'stroke-dasharray="5 3.5"'
        : e.style === 'dashed'
          ? 'stroke-dasharray="4 3"'
          : '';
    const markerEnd =
      e.style === 'feedback'
        ? 'url(#elk-arrow-feedback)'
        : e.style === 'dashed'
          ? 'url(#elk-arrow-dashed)'
          : 'url(#elk-arrow-solid)';
    const markerStart =
      e.style === 'bidirectional' ? `marker-start="${markerEnd}"` : '';

    parts.push(
      `<path d="${pathD}" fill="none" stroke="${stroke}" stroke-width="${isBw ? '1.25' : '1.45'}" stroke-linecap="round" stroke-linejoin="round" ${dash} marker-end="${markerEnd}" ${markerStart} />`
    );
  }

  // Layer 3: Nodes
  for (const n of layout.nodes) {
    const tone = n.tone || 'primary';
    const bg = p.nodeBg[tone];
    const border = p.nodeBorder[tone];
    const topBar = p.nodeTopBar[tone];
    const cx = n.x + n.width / 2;

    parts.push(`<g data-node-id="${escapeXml(n.id)}">`);

    if (n.kind === 'decision') {
      // Clean technical chamfered hexagon gate (fits Chinese text without bloated diamond height)
      const cut = 14;
      const x1 = n.x;
      const y1 = n.y;
      const x2 = n.x + n.width;
      const y2 = n.y + n.height;
      const my = (y1 + y2) / 2;
      const pts = `${(x1 + cut).toFixed(1)},${y1.toFixed(1)} ${(x2 - cut).toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${my.toFixed(1)} ${(x2 - cut).toFixed(1)},${y2.toFixed(1)} ${(x1 + cut).toFixed(1)},${y2.toFixed(1)} ${x1.toFixed(1)},${my.toFixed(1)}`;
      parts.push(
        `<polygon points="${pts}" fill="${bg}" stroke="${border}" stroke-width="${isBw ? '1.35' : '1.45'}" />`
      );
    } else if (n.kind === 'database') {
      const rx = n.width / 2;
      const ry = 7;
      parts.push(
        `<path d="M ${n.x} ${n.y + ry} L ${n.x} ${n.y + n.height - ry} A ${rx} ${ry} 0 0 0 ${n.x + n.width} ${n.y + n.height - ry} L ${n.x + n.width} ${n.y + ry} Z" fill="${bg}" stroke="${border}" stroke-width="1.35" />`,
        `<ellipse cx="${cx.toFixed(1)}" cy="${(n.y + ry).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry}" fill="${isBw ? '#FFFFFF' : '#F1F5F9'}" stroke="${border}" stroke-width="1.35" />`
      );
    } else if (n.kind === 'terminal' || n.kind === 'io') {
      parts.push(
        `<rect x="${n.x.toFixed(1)}" y="${n.y.toFixed(1)}" width="${n.width.toFixed(1)}" height="${n.height.toFixed(1)}" rx="${(n.height / 2).toFixed(1)}" fill="${bg}" stroke="${border}" stroke-width="${isBw ? '1.35' : '1.4'}" />`
      );
    } else {
      // module / engine / sensor crisp technical card
      const strokeW = n.kind === 'engine' ? '1.65' : '1.35';
      parts.push(
        `<rect x="${n.x.toFixed(1)}" y="${n.y.toFixed(1)}" width="${n.width.toFixed(1)}" height="${n.height.toFixed(1)}" rx="6" fill="${bg}" stroke="${border}" stroke-width="${strokeW}" />`
      );
      if (n.kind === 'engine') {
        // Double inner technical frame for core algorithmic engine
        parts.push(
          `<rect x="${(n.x + 3.5).toFixed(1)}" y="${(n.y + 3.5).toFixed(1)}" width="${(n.width - 7).toFixed(1)}" height="${(n.height - 7).toFixed(1)}" rx="3.5" fill="none" stroke="${border}" stroke-width="0.7" opacity="${isBw ? '0.8' : '0.45'}" />`
        );
      }
      if (!isBw && (n.kind === 'module' || n.kind === 'sensor' || n.kind === 'engine')) {
        // Subtle 3px top accent bar (inside clip radius, academic editorial polish)
        parts.push(
          `<path d="M ${(n.x + 6).toFixed(1)} ${n.y.toFixed(1)} H ${(n.x + n.width - 6).toFixed(1)} Q ${(n.x + n.width).toFixed(1)} ${n.y.toFixed(1)} ${(n.x + n.width).toFixed(1)} ${(n.y + 3.5).toFixed(1)} H ${n.x.toFixed(1)} Q ${n.x.toFixed(1)} ${n.y.toFixed(1)} ${(n.x + 6).toFixed(1)} ${n.y.toFixed(1)} Z" fill="${topBar}" />`
        );
      }
    }

    // Text layout vertically centered inside node
    const titleH = n.labelLines.length * 18;
    const subH = n.sublabelLines.length > 0 ? 5 + n.sublabelLines.length * 15 : 0;
    const metricsH = n.metrics ? 7 + 17 : 0;
    const contentTotalH = titleH + subH + metricsH;
    const topOffset = n.kind === 'database' ? 6 : 0;
    let cursorY = n.y + topOffset + (n.height - topOffset - contentTotalH) / 2 + 13;

    // Slight left bias if patent numeral badge occupies top-right
    const textCx = n.numeral ? cx - 6 : cx;

    for (const line of n.labelLines) {
      parts.push(
        `<text x="${textCx.toFixed(1)}" y="${cursorY.toFixed(1)}" text-anchor="middle" font-size="13" font-weight="600" fill="${p.nodeTitle}">${escapeXml(line)}</text>`
      );
      cursorY += 18;
    }

    if (n.sublabelLines.length > 0) {
      cursorY += 2;
      for (const line of n.sublabelLines) {
        parts.push(
          `<text x="${textCx.toFixed(1)}" y="${cursorY.toFixed(1)}" text-anchor="middle" font-size="10.8" fill="${p.nodeSub}">${escapeXml(line)}</text>`
        );
        cursorY += 15;
      }
    }

    if (n.metrics) {
      const mW = Math.min(n.width - 18, Math.ceil(estimateTextWidth(n.metrics, 9.8) + 14));
      const mY = cursorY - 9;
      parts.push(
        `<rect x="${(cx - mW / 2).toFixed(1)}" y="${mY.toFixed(1)}" width="${mW}" height="16" rx="3" fill="${p.metricsBg}" ${isBw ? 'stroke="#111111" stroke-width="0.6"' : ''} />`,
        `<text x="${cx.toFixed(1)}" y="${(mY + 11.5).toFixed(1)}" text-anchor="middle" class="mono" font-size="9.6" font-weight="500" fill="${p.metricsText}">${escapeXml(n.metrics)}</text>`
      );
    }

    // Patent reference numeral badge in top-right corner (e.g., 10, 20, 30, S101)
    if (n.numeral) {
      const badgeW = Math.max(22, Math.ceil(estimateTextWidth(n.numeral, 10) + 10));
      const badgeH = 18;
      const bx = n.x + n.width - badgeW - 6;
      const by = n.y - 9;
      parts.push(
        `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${badgeW}" height="${badgeH}" rx="9" fill="${p.badgeBg[tone]}" stroke="${p.badgeBorder}" stroke-width="${isBw ? '1.35' : '1.5'}" />`,
        `<text x="${(bx + badgeW / 2).toFixed(1)}" y="${(by + 12.6).toFixed(1)}" text-anchor="middle" class="mono" font-size="10" font-weight="700" fill="${p.badgeText}">${escapeXml(n.numeral)}</text>`
      );
    }

    parts.push(`</g>`);
  }

  // Layer 4: Edge labels rendered last with crisp white halo so lines never cross through text
  for (const e of layout.edges) {
    if (!e.label || !e.labelPos) continue;
    const { x, y, width: lw, height: lh } = e.labelPos;
    parts.push(
      `<g data-edge-label="${escapeXml(e.id)}">`,
      `<rect x="${(x - lw / 2).toFixed(1)}" y="${(y - lh / 2).toFixed(1)}" width="${lw.toFixed(1)}" height="${lh.toFixed(1)}" rx="3.5" fill="${p.edgeLabelBg}" stroke="${p.edgeLabelBorder}" stroke-width="0.85" />`,
      `<text x="${x.toFixed(1)}" y="${(y + 3.6).toFixed(1)}" text-anchor="middle" font-size="10.2" font-weight="500" fill="${p.edgeLabelText}">${escapeXml(e.label)}</text>`,
      `</g>`
    );
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}

/**
 * End-to-end helper: parses JSON spec, runs ELK orthogonal layout, and returns SVG string.
 */
export async function renderScientificArchJsonToSvg(
  rawJson: string,
  theme: DiagramStyleTheme = 'academic'
): Promise<{ svg: string; layout: LaidOutElkResult | null; error: string | null }> {
  const { spec, error } = parseScientificArchSpec(rawJson);
  if (!spec || error) {
    return { svg: '', layout: null, error: error || '无效的架构 JSON。' };
  }
  try {
    const layout = await computeElkScientificLayout(spec);
    const svg = renderElkLayoutToSvg(layout, theme);
    return { svg, layout, error: null };
  } catch (err: unknown) {
    return {
      svg: '',
      layout: null,
      error: `ELK 正交布局计算失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

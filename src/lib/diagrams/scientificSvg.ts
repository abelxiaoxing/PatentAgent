/**
 * Scheme 1: Scientific Native Vector SVG Engine (IEEE / Nature / CNIPA Publication Grade)
 *
 * Capabilities:
 * 1. Deterministic XML healing (auto-escapes unescaped `<`, `>`, `&` inside `<text>`/`<tspan>`,
 *    normalizes `xmlns` & `viewBox`, strips unsafe tags/handlers).
 * 2. Rich pre-injected academic `<defs>` (arrowheads, dot/fine grid, 45° patent hatching, subtle gradients/shadow).
 * 3. Instant, lossless 1-click theme switching between 「学术风」(IEEE/Nature) and 「专利黑白」(CNIPA B&W).
 * 4. Post-render DOM `getBBox()` auto-optimizer (`optimizeRenderedSvgGeometry`):
 *    - Auto-fits text labels that slightly overflow their enclosing boxes
 *    - Gently nudges colliding sibling text labels apart
 *    - Auto-expands `viewBox` & canvas backdrop if any vector element clips past the canvas edge
 * 5. Precision geometry audit (`auditSvgGeometry`) to feed exact collision diagnostics into AI self-repair.
 */

export type DiagramStyleTheme = 'academic' | 'patent-bw';

export interface SvgGeometryAudit {
  textCount: number;
  overflowCount: number;
  overlapCount: number;
  boxOverflowCount: number;
  issues: string[];
}

export interface SvgOptimizationReport {
  fittedTexts: number;
  nudgedLabels: number;
  expandedCanvas: boolean;
}

/**
 * Auto-heals unescaped `<`, `>`, and `&` inside `<text>` / `<tspan>` inner content,
 * which is the #1 cause of LLM-generated SVG XML parse errors (e.g. `SNR < 0.1`, `RUL > 30d`, `A & B`).
 */
export function healSvgTextEntities(svg: string): string {
  // 1. Escape bare `&` anywhere that isn't already a valid XML entity reference
  let healed = svg.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');

  // 2. Escape bare `<` and `>` inside text nodes between tags (e.g. `<text ...>SNR < 0.1</text>`)
  // Carefully preserve nested `<tspan ...>` / `</tspan>` tags while escaping math comparisons like `< 0.1` or `> 30`
  healed = healed.replace(
    /(<(?:text|tspan)\b[^>]*>)([\s\S]*?)(<\/(?:text|tspan)>)/gi,
    (_full, openTag: string, inner: string, closeTag: string) => {
      // Protect valid nested <tspan ...> and </tspan> tags temporarily
      const tokens: string[] = [];
      const protectedInner = inner.replace(/<\/?tspan\b[^>]*>/gi, (tag) => {
        const idx = tokens.push(tag) - 1;
        return `__TSPAN_TOKEN_${idx}__`;
      });

      const escapedInner = protectedInner
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/__TSPAN_TOKEN_(\d+)__/g, (_m, i) => tokens[Number(i)] || '');

      return `${openTag}${escapedInner}${closeTag}`;
    }
  );

  return healed;
}

/**
 * Strips dangerous tags/attributes from SVG markup, heals common LLM XML text mistakes,
 * and ensures valid `<svg ...>...</svg>` boundaries.
 */
export function sanitizeScientificSvg(rawSvg: string): string {
  if (!rawSvg || !rawSvg.trim()) return '';
  let svg = rawSvg.trim();

  // Unwrap markdown code fence if accidentally included
  const fenceMatch = svg.match(/```(?:svg|xml)?[ \t]*\r?\n?([\s\S]*?)```/i);
  if (fenceMatch) {
    svg = fenceMatch[1].trim();
  }

  // Extract the <svg ...>...</svg> fragment if surrounded by prose
  const startIdx = svg.search(/<svg[\s>]/i);
  const endIdx = svg.toLowerCase().lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return '';
  }
  svg = svg.slice(startIdx, endIdx + 6);

  // Strip dangerous elements & event handlers
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');

  // Auto-heal unescaped XML characters inside text nodes
  svg = healSvgTextEntities(svg);

  // Normalize missing viewBox on opening <svg> tag
  svg = svg.replace(/<svg([^>]*)>/i, (_match, attrs: string) => {
    let nextAttrs = attrs;
    if (!/\bxmlns\s*=/i.test(nextAttrs)) {
      nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (!/\bviewBox\s*=/i.test(nextAttrs)) {
      const wMatch = nextAttrs.match(/\bwidth\s*=\s*["'](\d+(?:\.\d+)?)/i);
      const hMatch = nextAttrs.match(/\bheight\s*=\s*["'](\d+(?:\.\d+)?)/i);
      const w = wMatch ? Math.round(Number(wMatch[1])) : 960;
      const h = hMatch ? Math.round(Number(hMatch[1])) : 520;
      nextAttrs += ` viewBox="0 0 ${w} ${h}"`;
    }
    return `<svg${nextAttrs}>`;
  });

  return svg;
}

/**
 * Validates that sanitized SVG parses cleanly as XML without `<parsererror>`.
 */
export function validateScientificSvgXml(svgMarkup: string): {
  valid: boolean;
  error: string | null;
} {
  if (!svgMarkup || !/^<svg[\s>]/i.test(svgMarkup) || !/<\/svg>\s*$/i.test(svgMarkup)) {
    return { valid: false, error: '缺少完整的 <svg>...</svg> 矢量根节点。' };
  }

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
      const parserError = doc.querySelector('parsererror');
      if (parserError) {
        const msg = (parserError.textContent || 'XML 解析失败').replace(/\s+/g, ' ').trim();
        return { valid: false, error: msg.slice(0, 220) };
      }
      const root = doc.documentElement;
      if (!root || root.tagName.toLowerCase() !== 'svg') {
        return { valid: false, error: 'SVG 根节点解析异常。' };
      }
      return { valid: true, error: null };
    } catch (err: unknown) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : 'SVG XML 解析异常',
      };
    }
  }

  return { valid: true, error: null };
}

const SHARED_SCIENTIFIC_DEFS = `
  <defs data-patent-sci-defs="true">
    <marker id="sci-arrow" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="context-stroke" />
    </marker>
    <marker id="sci-arrow-solid" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="#334155" />
    </marker>
    <marker id="sci-arrow-navy" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="#1B2A4A" />
    </marker>
    <marker id="sci-arrow-teal" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="#0F6274" />
    </marker>
    <marker id="sci-arrow-amber" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="#B84A27" />
    </marker>
    <marker id="sci-arrow-slate" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="#475569" />
    </marker>
    <marker id="sci-arrow-bw" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1.4 L 9 5 L 0 8.6 z" fill="#111111" />
    </marker>
    <marker id="sci-arrow-start-teal" viewBox="0 0 10 10" refX="1.4" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
      <path d="M 10 1.4 L 1 5 L 10 8.6 z" fill="#0F6274" />
    </marker>
    <marker id="sci-arrow-start-bw" viewBox="0 0 10 10" refX="1.4" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
      <path d="M 10 1.4 L 1 5 L 10 8.6 z" fill="#111111" />
    </marker>
    <pattern id="sci-dot-grid" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="1" cy="1" r="0.6" fill="#94A3B8" opacity="0.28" />
    </pattern>
    <pattern id="sci-fine-grid" width="16" height="16" patternUnits="userSpaceOnUse">
      <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#E2E8F0" stroke-width="0.5" opacity="0.55" />
    </pattern>
    <pattern id="sci-hatch-diag" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="7" stroke="#0F6274" stroke-width="1" opacity="0.24" />
    </pattern>
    <pattern id="sci-hatch-bw" width="5.5" height="5.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="5.5" stroke="#111111" stroke-width="0.85" opacity="0.34" />
    </pattern>
    <linearGradient id="sci-grad-navy" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="100%" stop-color="#F1F5F9" />
    </linearGradient>
    <linearGradient id="sci-grad-teal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#F7FBFC" />
      <stop offset="100%" stop-color="#E6F4F6" />
    </linearGradient>
    <linearGradient id="sci-grad-amber" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFDFB" />
      <stop offset="100%" stop-color="#FDF2EC" />
    </linearGradient>
    <linearGradient id="sci-grad-ci" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0F6274" stop-opacity="0.22" />
      <stop offset="100%" stop-color="#0F6274" stop-opacity="0.08" />
    </linearGradient>
    <linearGradient id="sci-grad-thermal" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#1B2A4A" />
      <stop offset="50%" stop-color="#0F6274" />
      <stop offset="100%" stop-color="#B84A27" />
    </linearGradient>
    <filter id="sci-shadow-soft" x="-6%" y="-6%" width="112%" height="118%">
      <feDropShadow dx="0" dy="1.2" stdDeviation="1.8" flood-color="#0F172A" flood-opacity="0.045" />
    </filter>
  </defs>
`;

/**
 * Injects standardized typography, marker/pattern defs, and strictly scoped Academic vs CNIPA Patent B&W theme styles.
 */
export function prepareScientificSvgForDisplay(
  rawSvg: string,
  theme: DiagramStyleTheme = 'academic'
): string {
  const clean = sanitizeScientificSvg(rawSvg);
  if (!clean) return '';

  const themeCss =
    theme === 'patent-bw'
      ? `
    <style data-patent-sci-theme="patent-bw">
      svg[data-sci-theme="patent-bw"] {
        background: #FFFFFF !important;
        font-family: "Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif !important;
      }
      svg[data-sci-theme="patent-bw"] * {
        filter: none !important;
      }
      svg[data-sci-theme="patent-bw"] text,
      svg[data-sci-theme="patent-bw"] tspan {
        font-family: "Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif !important;
        fill: #111111 !important;
      }
      svg[data-sci-theme="patent-bw"] rect:not([data-keep-fill="true"]):not([data-bg-canvas="true"]):not([data-subtle-band="true"]):not([data-callout="true"]):not([data-numeral-badge="true"]),
      svg[data-sci-theme="patent-bw"] polygon:not([data-keep-fill="true"]),
      svg[data-sci-theme="patent-bw"] ellipse:not([data-keep-fill="true"]) {
        fill: #FFFFFF !important;
        stroke: #111111 !important;
      }
      svg[data-sci-theme="patent-bw"] rect[data-keep-fill="true"],
      svg[data-sci-theme="patent-bw"] polygon[data-keep-fill="true"] {
        fill: #334155 !important;
        stroke: #111111 !important;
        stroke-width: 0.65 !important;
      }
      svg[data-sci-theme="patent-bw"] rect[data-subtle-band="true"] {
        fill: #F8FAFC !important;
        stroke: #111111 !important;
      }
      svg[data-sci-theme="patent-bw"] rect[data-callout="true"] {
        fill: #FFFFFF !important;
        stroke: #111111 !important;
        stroke-width: 0.9 !important;
      }
      svg[data-sci-theme="patent-bw"] rect[data-bg-canvas="true"] {
        fill: #FFFFFF !important;
        stroke: none !important;
      }
      svg[data-sci-theme="patent-bw"] circle[data-numeral-badge="true"],
      svg[data-sci-theme="patent-bw"] rect[data-numeral-badge="true"] {
        fill: #FFFFFF !important;
        stroke: #111111 !important;
        stroke-width: 1.35 !important;
      }
      svg[data-sci-theme="patent-bw"] circle:not([data-numeral-badge="true"]) {
        fill: #111111 !important;
        stroke: #111111 !important;
      }
      svg[data-sci-theme="patent-bw"] path:not([data-curve-fill="true"]),
      svg[data-sci-theme="patent-bw"] line,
      svg[data-sci-theme="patent-bw"] polyline {
        stroke: #111111 !important;
      }
      svg[data-sci-theme="patent-bw"] path[data-curve-fill="true"] {
        fill: url(#sci-hatch-bw) !important;
        fill-opacity: 1 !important;
        stroke: #111111 !important;
        stroke-width: 0.6 !important;
        stroke-dasharray: 2 2 !important;
      }
      svg[data-sci-theme="patent-bw"] [marker-end] {
        marker-end: url(#sci-arrow-bw) !important;
      }
      svg[data-sci-theme="patent-bw"] [marker-start] {
        marker-start: url(#sci-arrow-start-bw) !important;
      }
    </style>`
      : `
    <style data-patent-sci-theme="academic">
      svg[data-sci-theme="academic"] {
        background: #FFFFFF;
        font-family: "Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      svg[data-sci-theme="academic"] text,
      svg[data-sci-theme="academic"] tspan {
        font-family: "Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
    </style>`;

  return clean.replace(/<svg([^>]*)>/i, (_match, attrs: string) => {
    let normalizedAttrs = attrs.replace(/\sdata-sci-theme\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    if (!/\bxmlns\s*=/i.test(normalizedAttrs)) {
      normalizedAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    normalizedAttrs += ` data-sci-theme="${theme}"`;
    return `<svg${normalizedAttrs}>${SHARED_SCIENTIFIC_DEFS}${themeCss}`;
  });
}

function parseViewBox(svgEl: SVGSVGElement): { x: number; y: number; w: number; h: number } {
  const raw = svgEl.getAttribute('viewBox');
  if (raw) {
    const parts = raw
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2] > 0 && parts[3] > 0) {
      return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
    }
  }
  const w = Number(svgEl.getAttribute('width')) || 960;
  const h = Number(svgEl.getAttribute('height')) || 520;
  return { x: 0, y: 0, w, h };
}

function safeGetBBox(el: SVGGraphicsElement): DOMRect | null {
  try {
    const box = el.getBBox();
    if (!Number.isFinite(box.x) || !Number.isFinite(box.y)) return null;
    if (box.width === 0 && box.height === 0) return null;
    return box;
  } catch {
    return null;
  }
}

/**
 * Deterministic post-render DOM geometry optimizer for Scheme 1 Native Scientific SVGs.
 * Uses real browser `getBBox()` measurements to:
 * 1. Auto-fit any `<text>` that overflows its enclosing `<rect>` container horizontally.
 * 2. Gently separate minor overlapping sibling `<text>` labels.
 * 3. Auto-expand `viewBox` and canvas background rects if any drawn element extends past edges.
 */
export function optimizeRenderedSvgGeometry(svgEl: SVGSVGElement): SvgOptimizationReport {
  let fittedTexts = 0;
  let nudgedLabels = 0;
  let expandedCanvas = false;

  const vb = parseViewBox(svgEl);

  // Collect candidate enclosing box rects (excluding full-canvas backgrounds & tiny bar-chart rectangles)
  const containerRects: Array<{ x: number; y: number; w: number; h: number; area: number }> = [];
  const allRects = Array.from(svgEl.querySelectorAll('rect'));
  for (const r of allRects) {
    if (r.getAttribute('data-bg-canvas') === 'true') continue;
    if (r.getAttribute('data-keep-fill') === 'true') continue;
    if (r.closest('defs')) continue;
    const box = safeGetBBox(r);
    if (!box) continue;
    // Exclude full-canvas background rects and tiny decorative bars
    if (box.width >= vb.w * 0.94 && box.height >= vb.h * 0.9) continue;
    if (box.width < 46 || box.height < 18) continue;
    containerRects.push({
      x: box.x,
      y: box.y,
      w: box.width,
      h: box.height,
      area: box.width * box.height,
    });
  }
  // Sort smallest area first so we match the tightest enclosing box for each text label
  containerRects.sort((a, b) => a.area - b.area);

  // Pass 1: Auto-fit any <text> that overflows its tightest enclosing <rect>
  const textEls = Array.from(svgEl.querySelectorAll('text')).filter((el) => !el.closest('defs'));
  for (const t of textEls) {
    const content = (t.textContent || '').trim();
    if (!content || content.length <= 2) continue; // skip short numeral badges like "10", "30"
    const tb = safeGetBBox(t);
    if (!tb || tb.width <= 0) continue;

    const tcx = tb.x + tb.width / 2;
    const tcy = tb.y + tb.height / 2;

    const host = containerRects.find(
      (r) =>
        tcx >= r.x - 4 &&
        tcx <= r.x + r.w + 4 &&
        tcy >= r.y + 1 &&
        tcy <= r.y + r.h - 1
    );
    if (!host) continue;

    const pad = host.w >= 140 ? 8 : 5;
    const maxAvailWidth = host.w - pad * 2;
    if (maxAvailWidth <= 20) continue;

    const overflowsLeft = tb.x < host.x + pad - 1.5;
    const overflowsRight = tb.x + tb.width > host.x + host.w - pad + 1.5;

    if (overflowsLeft || overflowsRight) {
      if (tb.width > maxAvailWidth) {
        const currentFs =
          Number.parseFloat(t.getAttribute('font-size') || '') ||
          Number.parseFloat(window.getComputedStyle(t).fontSize) ||
          11;
        const scale = Math.max(0.76, (maxAvailWidth / tb.width) * 0.97);
        const nextFs = Math.max(8.2, Number((currentFs * scale).toFixed(2)));
        t.setAttribute('font-size', String(nextFs));

        // Re-measure after font-size shrink; if still slightly wide, gently compress tracking
        const tbAfter = safeGetBBox(t);
        if (tbAfter && tbAfter.width > maxAvailWidth) {
          t.setAttribute('textLength', String(Math.floor(maxAvailWidth)));
          t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
        fittedTexts += 1;
      }

      // Re-measure and clamp x inside host padding if anchor pushed it across one edge
      const tbFinal = safeGetBBox(t);
      if (tbFinal) {
        const rawX = Number.parseFloat(t.getAttribute('x') || '');
        if (Number.isFinite(rawX)) {
          if (tbFinal.x + tbFinal.width > host.x + host.w - pad) {
            const shift = tbFinal.x + tbFinal.width - (host.x + host.w - pad);
            t.setAttribute('x', (rawX - shift).toFixed(1));
            fittedTexts += 1;
          } else if (tbFinal.x < host.x + pad) {
            const shift = host.x + pad - tbFinal.x;
            t.setAttribute('x', (rawX + shift).toFixed(1));
            fittedTexts += 1;
          }
        }
      }
    }
  }

  // Pass 2: Gently separate minor overlapping sibling <text> labels
  const measuredTexts: Array<{ el: SVGTextElement; box: DOMRect }> = [];
  for (const t of textEls) {
    const content = (t.textContent || '').trim();
    if (!content) continue;
    const box = safeGetBBox(t);
    if (!box) continue;
    measuredTexts.push({ el: t, box });
  }

  for (let i = 0; i < measuredTexts.length; i++) {
    for (let j = i + 1; j < measuredTexts.length; j++) {
      const a = measuredTexts[i];
      const b = measuredTexts[j];
      const ox = Math.min(a.box.x + a.box.width, b.box.x + b.box.width) - Math.max(a.box.x, b.box.x);
      const oy = Math.min(a.box.y + a.box.height, b.box.y + b.box.height) - Math.max(a.box.y, b.box.y);
      if (ox > 2.5 && oy > 2.5 && oy < 14) {
        const rawY = Number.parseFloat(b.el.getAttribute('y') || '');
        if (Number.isFinite(rawY)) {
          const delta = b.box.y >= a.box.y ? oy + 2 : -(oy + 2);
          if (Math.abs(delta) <= 13) {
            b.el.setAttribute('y', (rawY + delta).toFixed(1));
            const updated = safeGetBBox(b.el);
            if (updated) {
              b.box = updated;
              nudgedLabels += 1;
            }
          }
        }
      }
    }
  }

  // Pass 3: Auto-expand viewBox if any visible element clips past canvas boundaries
  let minX = vb.x;
  let minY = vb.y;
  let maxX = vb.x + vb.w;
  let maxY = vb.y + vb.h;
  const graphics = Array.from(
    svgEl.querySelectorAll('rect, path, circle, ellipse, polygon, polyline, line, text')
  ).filter((el) => !el.closest('defs') && el.getAttribute('data-bg-canvas') !== 'true');

  for (const el of graphics) {
    const box = safeGetBBox(el as SVGGraphicsElement);
    if (!box) continue;
    minX = Math.min(minX, box.x - 10);
    minY = Math.min(minY, box.y - 10);
    maxX = Math.max(maxX, box.x + box.width + 12);
    maxY = Math.max(maxY, box.y + box.height + 12);
  }

  if (
    minX < vb.x - 2 ||
    minY < vb.y - 2 ||
    maxX > vb.x + vb.w + 2 ||
    maxY > vb.y + vb.h + 2
  ) {
    const nextX = Math.floor(Math.min(vb.x, minX));
    const nextY = Math.floor(Math.min(vb.y, minY));
    const nextW = Math.ceil(Math.max(vb.x + vb.w, maxX) - nextX);
    const nextH = Math.ceil(Math.max(vb.y + vb.h, maxY) - nextY);
    svgEl.setAttribute('viewBox', `${nextX} ${nextY} ${nextW} ${nextH}`);
    svgEl.setAttribute('width', String(nextW));
    svgEl.setAttribute('height', String(nextH));

    // Stretch canvas background rects to match expanded viewBox seamlessly
    const bgRects = Array.from(svgEl.querySelectorAll('rect[data-bg-canvas="true"]'));
    for (const bg of bgRects) {
      bg.setAttribute('x', String(nextX));
      bg.setAttribute('y', String(nextY));
      bg.setAttribute('width', String(nextW));
      bg.setAttribute('height', String(nextH));
    }
    expandedCanvas = true;
  }

  return { fittedTexts, nudgedLabels, expandedCanvas };
}

/**
 * Inspects rendered DOM geometry of an SVG element to detect text-to-text collisions,
 * box overflows, or canvas viewport overflows.
 */
export function auditSvgGeometry(svgEl: SVGSVGElement): SvgGeometryAudit {
  const issues: string[] = [];
  const textEls = Array.from(svgEl.querySelectorAll('text')).filter((el) => !el.closest('defs'));
  const boxes: Array<{ text: string; rect: DOMRect; bbox: DOMRect | null }> = [];

  for (const el of textEls) {
    const content = (el.textContent || '').trim();
    if (!content) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    boxes.push({ text: content, rect, bbox: safeGetBBox(el) });
  }

  let overlapCount = 0;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].rect;
      const b = boxes[j].rect;
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (overlapX > 3 && overlapY > 3) {
        overlapCount += 1;
        if (issues.length < 6) {
          issues.push(`文本重叠: "${boxes[i].text.slice(0, 12)}" 与 "${boxes[j].text.slice(0, 12)}"`);
        }
      }
    }
  }

  // Check canvas viewport overflow
  const svgRect = svgEl.getBoundingClientRect();
  let overflowCount = 0;
  for (const item of boxes) {
    if (
      item.rect.left < svgRect.left - 2 ||
      item.rect.right > svgRect.right + 2 ||
      item.rect.top < svgRect.top - 2 ||
      item.rect.bottom > svgRect.bottom + 2
    ) {
      overflowCount += 1;
      if (issues.length < 6) {
        issues.push(`画布越界: "${item.text.slice(0, 14)}"`);
      }
    }
  }

  // Check severe box overflow against enclosing rects
  const vb = parseViewBox(svgEl);
  const hostRects = Array.from(svgEl.querySelectorAll('rect'))
    .filter(
      (r) =>
        !r.closest('defs') &&
        r.getAttribute('data-bg-canvas') !== 'true' &&
        r.getAttribute('data-keep-fill') !== 'true'
    )
    .map((r) => safeGetBBox(r))
    .filter(
      (b): b is DOMRect =>
        Boolean(b && b.width >= 46 && b.height >= 18 && !(b.width >= vb.w * 0.94 && b.height >= vb.h * 0.9))
    )
    .sort((a, b) => a.width * a.height - b.width * b.height);

  let boxOverflowCount = 0;
  for (const item of boxes) {
    if (!item.bbox || item.text.length <= 2) continue;
    const cx = item.bbox.x + item.bbox.width / 2;
    const cy = item.bbox.y + item.bbox.height / 2;
    const host = hostRects.find(
      (r) => cx >= r.x && cx <= r.x + r.width && cy >= r.y && cy <= r.y + r.height
    );
    if (!host) continue;
    if (
      item.bbox.x < host.x - 2 ||
      item.bbox.x + item.bbox.width > host.x + host.width + 2
    ) {
      boxOverflowCount += 1;
      if (issues.length < 6) {
        issues.push(`文字超出模块框: "${item.text.slice(0, 14)}"`);
      }
    }
  }

  return {
    textCount: boxes.length,
    overflowCount,
    overlapCount,
    boxOverflowCount,
    issues,
  };
}

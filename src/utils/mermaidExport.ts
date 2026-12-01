// Ported from mermaid_script.js: resolves SVG size, injects white background & CJK-safe font styles,
// exports high-DPI PNG/SVG, and supports offscreen PNG rasterization for Word (.docx) embedding.

import mermaid from 'mermaid';
import { sanitizeMermaidForRender } from '../lib/mermaidSanitizer';

interface SvgSize {
  width: number;
  height: number;
  viewBox: string;
}

let offscreenMermaidReady = false;

function ensureOffscreenMermaidInit() {
  if (offscreenMermaidReady) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: 'neutral',
    securityLevel: 'loose',
    fontFamily: '"Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif',
    themeVariables: {
      primaryColor: '#ffffff',
      primaryTextColor: '#0f172a',
      primaryBorderColor: '#334155',
      lineColor: '#334155',
      secondaryColor: '#f8fafc',
      tertiaryColor: '#ffffff',
      textColor: '#0f172a',
      edgeLabelBackground: '#ffffff',
    },
    flowchart: {
      useMaxWidth: true,
      htmlLabels: true,
      padding: 16,
      nodeSpacing: 40,
      rankSpacing: 48,
    },
  });
  offscreenMermaidReady = true;
}

export function resolveSvgSize(svgEl: SVGSVGElement): SvgSize {
  const getNumber = (value: string | null): number | undefined => {
    if (!value || value.includes('%')) return undefined;
    const num = parseFloat(value);
    return Number.isFinite(num) ? num : undefined;
  };

  const rect = svgEl.getBoundingClientRect ? svgEl.getBoundingClientRect() : { width: 0, height: 0 };
  let width = getNumber(svgEl.getAttribute('width'));
  let height = getNumber(svgEl.getAttribute('height'));

  let viewBox = svgEl.getAttribute('viewBox') || '';
  const vbParts = viewBox
    .trim()
    .split(/\s+/)
    .map((p) => getNumber(p));

  if (vbParts.length === 4 && vbParts.every((v): v is number => typeof v === 'number')) {
    width = width || vbParts[2];
    height = height || vbParts[3];
  } else {
    viewBox = '';
  }

  if (!width && rect.width) width = rect.width;
  if (!height && rect.height) height = rect.height;

  if ((!width || !height || !viewBox) && typeof svgEl.getBBox === 'function') {
    try {
      const box = svgEl.getBBox();
      width = width || Math.ceil(box.width);
      height = height || Math.ceil(box.height);
      if (!viewBox) {
        viewBox = `${box.x} ${box.y} ${box.width} ${box.height}`;
      }
    } catch {
      // Fallback below
    }
  }

  width = width || svgEl.clientWidth || 1024;
  height = height || svgEl.clientHeight || 768;
  if (!viewBox) {
    viewBox = `0 0 ${width} ${height}`;
  }

  return { width, height, viewBox };
}

export function cloneSvgForExport(svgEl: SVGSVGElement, size: SvgSize): SVGSVGElement {
  const { width, height, viewBox } = size;
  const cloned = svgEl.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  cloned.setAttribute('width', String(width));
  cloned.setAttribute('height', String(height));
  cloned.setAttribute('viewBox', viewBox || `0 0 ${width} ${height}`);

  if (!cloned.querySelector('rect[data-export-bg]')) {
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('data-export-bg', 'true');
    bg.setAttribute('x', '0');
    bg.setAttribute('y', '0');
    bg.setAttribute('width', String(width));
    bg.setAttribute('height', String(height));
    bg.setAttribute('fill', 'white');
    cloned.insertBefore(bg, cloned.firstChild);
  }

  const isScientificSvg =
    cloned.hasAttribute('data-diagram-engine') ||
    Boolean(cloned.querySelector('style[data-patent-sci-theme]'));

  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = isScientificSvg
    ? `
    text, tspan {
      font-family: "Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif;
    }
  `
    : `
    * {
      font-family: "Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif !important;
    }
    .nodeLabel, .edgeLabel, text, tspan, foreignObject, foreignObject div, foreignObject span, foreignObject p {
      color: #0f172a !important;
      fill: #0f172a !important;
    }
  `;
  cloned.insertBefore(style, cloned.firstChild);
  return cloned;
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function exportSvgFile(svgEl: SVGSVGElement, baseFilename: string): void {
  const size = resolveSvgSize(svgEl);
  const cloned = cloneSvgForExport(svgEl, size);
  const svgString = new XMLSerializer().serializeToString(cloned);
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svgString}`], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, `${baseFilename || 'patent_drawing'}.svg`);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export function svgElementToPngBlob(
  svgEl: SVGSVGElement,
  scaleOverride?: number
): Promise<{ blob: Blob; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    try {
      const size = resolveSvgSize(svgEl);
      const { width, height } = size;
      const margin = 16;
      const scale =
        scaleOverride ?? Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
      const logicalWidth = width + margin * 2;
      const logicalHeight = height + margin * 2;

      const cloned = cloneSvgForExport(svgEl, size);
      const svgString = new XMLSerializer().serializeToString(cloned);
      const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        `<?xml version="1.0" encoding="UTF-8"?>\n${svgString}`
      )}`;

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Canvas 2D 上下文不可用。');
          }
          canvas.width = Math.ceil(logicalWidth * scale);
          canvas.height = Math.ceil(logicalHeight * scale);
          ctx.scale(scale, scale);
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, logicalWidth, logicalHeight);
          ctx.drawImage(img, margin, margin, width, height);

          canvas.toBlob(
            (pngBlob) => {
              if (!pngBlob) {
                reject(new Error('无法生成 PNG 文件。'));
                return;
              }
              resolve({ blob: pngBlob, width: logicalWidth, height: logicalHeight });
            },
            'image/png',
            1.0
          );
        } catch (err) {
          reject(err);
        }
      };

      img.onerror = () => {
        reject(new Error('SVG 图像渲染失败，可改用“下载 SVG”。'));
      };
      img.src = svgDataUrl;
    } catch (err) {
      reject(err);
    }
  });
}

export async function exportSvgAsPng(svgEl: SVGSVGElement, baseFilename: string): Promise<void> {
  const { blob } = await svgElementToPngBlob(svgEl);
  const pngUrl = URL.createObjectURL(blob);
  triggerDownload(pngUrl, `${baseFilename || 'patent_drawing'}.png`);
  setTimeout(() => URL.revokeObjectURL(pngUrl), 3000);
}

/**
 * Renders raw SVG markup offscreen into high-DPI PNG bytes for Word (.docx) embedding.
 */
export async function renderSvgMarkupToPngBytes(
  svgMarkup: string,
  scale = 2.5
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (typeof document === 'undefined' || !svgMarkup.trim()) return null;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = '1200px';
  host.style.visibility = 'hidden';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  try {
    host.innerHTML = svgMarkup;
    const svgEl = host.querySelector('svg');
    if (!svgEl) return null;

    const { blob, width, height } = await svgElementToPngBlob(svgEl, scale);
    const buffer = await blob.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      width,
      height,
    };
  } catch {
    return null;
  } finally {
    document.body.removeChild(host);
  }
}

/**
 * Renders Mermaid code offscreen into high-DPI PNG bytes for embedding into Word (.docx).
 */
export async function renderMermaidCodeToPngBytes(
  mermaidCode: string
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (typeof document === 'undefined' || !mermaidCode.trim()) return null;
  ensureOffscreenMermaidInit();

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = '1000px';
  host.style.visibility = 'hidden';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  try {
    const rawTrimmed = mermaidCode.trim();
    const renderId = `docx_mermaid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let svg = '';
    try {
      const result = await mermaid.render(renderId, rawTrimmed);
      svg = result.svg;
    } catch {
      const sanitized = sanitizeMermaidForRender(rawTrimmed);
      if (!sanitized) return null;
      const retryId = `docx_mermaid_fix_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const retryResult = await mermaid.render(retryId, sanitized);
      svg = retryResult.svg;
    }
    host.innerHTML = svg;
    const svgEl = host.querySelector('svg');
    if (!svgEl) return null;

    const { blob, width, height } = await svgElementToPngBlob(svgEl, 2);
    const buffer = await blob.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      width,
      height,
    };
  } catch {
    return null;
  } finally {
    document.body.removeChild(host);
  }
}

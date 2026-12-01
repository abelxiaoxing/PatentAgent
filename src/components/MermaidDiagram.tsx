import { useCallback, useEffect, useId, useRef, useState } from 'react';
import mermaid from 'mermaid';
import { Download, FileCode2, AlertCircle, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { cleanMermaidCode, sanitizeFilename } from '../lib/patentLogic';
import { sanitizeMermaidForRender } from '../lib/mermaidSanitizer';
import { exportSvgAsPng, exportSvgFile } from '../utils/mermaidExport';

let mermaidInitialized = false;

function ensureMermaidInit() {
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      securityLevel: 'loose',
      suppressErrorRendering: true,
      fontFamily: '"Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif',
      themeVariables: {
        fontSize: '13px',
        primaryColor: '#ffffff',
        primaryTextColor: '#0f172a',
        primaryBorderColor: '#1b2a4a',
        lineColor: '#334155',
        secondaryColor: '#f8f9fb',
        tertiaryColor: '#ffffff',
        textColor: '#0f172a',
        edgeLabelBackground: '#ffffff',
      },
      flowchart: {
        useMaxWidth: true,
        htmlLabels: false,
        curve: 'stepAfter',
        padding: 20,
        nodeSpacing: 46,
        rankSpacing: 52,
      },
    });
    mermaidInitialized = true;
  }
}

/**
 * Cleans up any orphaned error elements Mermaid v11 may leave on document.body after a failed render.
 */
function cleanupMermaidTempNode(renderId: string) {
  if (typeof document === 'undefined') return;
  document.getElementById(`d${renderId}`)?.remove();
  document.getElementById(renderId)?.remove();
}

async function tryRenderMermaid(renderId: string, source: string): Promise<string> {
  try {
    const { svg } = await mermaid.render(renderId, source);
    return svg;
  } catch (err) {
    cleanupMermaidTempNode(renderId);
    throw err;
  }
}

const MAX_AUTO_AI_REPAIRS = 2;

interface MermaidDiagramProps {
  code: string;
  title: string;
  compact?: boolean;
  isStreaming?: boolean;
  onAutoFixCode?: (fixedCode: string) => void;
  onUpgradeToScientificSvg?: () => void;
  onRequestAiRepair?: (
    brokenCode: string,
    errorMessage: string,
    title: string
  ) => Promise<string | null>;
}

export function MermaidDiagram({
  code,
  title,
  compact = false,
  isStreaming = false,
  onAutoFixCode,
  onUpgradeToScientificSvg,
  onRequestAiRepair,
}: MermaidDiagramProps) {
  const uniqueId = useId().replace(/:/g, '_');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const autoRepairAttemptedRef = useRef<Set<string>>(new Set());

  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [repairStatus, setRepairStatus] = useState<string | null>(null);
  const [autoFixedNote, setAutoFixedNote] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const onAutoFixRef = useRef(onAutoFixCode);
  const onAiRepairRef = useRef(onRequestAiRepair);
  onAutoFixRef.current = onAutoFixCode;
  onAiRepairRef.current = onRequestAiRepair;

  const runRenderWithAutoHeal = useCallback(
    async (rawInput: string, allowAutoAi: boolean, isCancelled: () => boolean) => {
      const cleaned = cleanMermaidCode(rawInput || '');
      if (!cleaned) {
        if (!isCancelled()) {
          setSvgMarkup('');
          setRepairStatus(null);
          setRenderError('暂无 Mermaid 图表代码。');
        }
        return;
      }

      ensureMermaidInit();
      const baseId = `mermaid_${uniqueId}_${Date.now()}`;

      // Stage 1: Try rendering raw code directly
      try {
        const svg = await tryRenderMermaid(`${baseId}_raw`, cleaned);
        if (!isCancelled()) {
          setSvgMarkup(svg);
          setRenderError(null);
          setRepairStatus(null);
        }
        return;
      } catch (rawErr: unknown) {
        if (isCancelled()) return;
        const firstErrMsg = rawErr instanceof Error ? rawErr.message : String(rawErr);

        // Stage 2: Instant deterministic local sanitizer auto-heal
        const locallyFixed = sanitizeMermaidForRender(cleaned);
        if (locallyFixed && locallyFixed !== cleaned) {
          try {
            const fixedSvg = await tryRenderMermaid(`${baseId}_local`, locallyFixed);
            if (!isCancelled()) {
              setSvgMarkup(fixedSvg);
              setRenderError(null);
              setRepairStatus(null);
              setAutoFixedNote('已自动校正语法并重绘');
              setTimeout(() => setAutoFixedNote(null), 3000);
              if (!isStreaming) {
                onAutoFixRef.current?.(locallyFixed);
              }
            }
            return;
          } catch {
            if (isCancelled()) return;
            // Proceed to Stage 3 AI repair below
          }
        }

        if (isCancelled()) return;

        // While actively streaming tokens, avoid triggering AI repair on partial code
        if (isStreaming) {
          setRenderError(null);
          setRepairStatus('正在生成 Mermaid 附图代码...');
          return;
        }

        // Stage 3: Automatic AI syntax repair + re-render (up to MAX_AUTO_AI_REPAIRS rounds)
        const aiRepairFn = onAiRepairRef.current;
        if (allowAutoAi && aiRepairFn && !autoRepairAttemptedRef.current.has(cleaned)) {
          autoRepairAttemptedRef.current.add(cleaned);

          let candidateCode = locallyFixed || cleaned;
          let lastError = firstErrMsg;

          for (let attempt = 1; attempt <= MAX_AUTO_AI_REPAIRS; attempt++) {
            if (isCancelled()) return;
            setRenderError(null);
            setRepairStatus(
              `检测到 Mermaid 语法异常，正在自动修复并重新渲染（第 ${attempt}/${MAX_AUTO_AI_REPAIRS} 次）...`
            );

            try {
              const aiFixed = await aiRepairFn(candidateCode, lastError, title);
              if (isCancelled()) return;
              if (!aiFixed || !aiFixed.trim()) {
                lastError = 'AI 未返回有效的修复代码。';
                continue;
              }

              const sanitizedAi = sanitizeMermaidForRender(aiFixed) || aiFixed.trim();
              try {
                const svg = await tryRenderMermaid(`${baseId}_ai_${attempt}`, sanitizedAi);
                if (!isCancelled()) {
                  setSvgMarkup(svg);
                  setRenderError(null);
                  setRepairStatus(null);
                  setAutoFixedNote('已由 AI 自动修复并重绘');
                  setTimeout(() => setAutoFixedNote(null), 3500);
                  onAutoFixRef.current?.(sanitizedAi);
                }
                return;
              } catch (reRenderErr: unknown) {
                candidateCode = sanitizedAi;
                lastError =
                  reRenderErr instanceof Error ? reRenderErr.message : String(reRenderErr);
              }
            } catch (apiErr: unknown) {
              lastError = apiErr instanceof Error ? apiErr.message : String(apiErr);
              break;
            }
          }

          if (!isCancelled()) {
            setSvgMarkup('');
            setRepairStatus(null);
            setRenderError(`Mermaid 自动修复后仍无法渲染：${lastError}`);
          }
          return;
        }

        if (!isCancelled()) {
          setSvgMarkup('');
          setRepairStatus(null);
          setRenderError(`Mermaid 渲染失败：${firstErrMsg}`);
        }
      }
    },
    [isStreaming, title, uniqueId]
  );

  useEffect(() => {
    let cancelled = false;
    void runRenderWithAutoHeal(code, true, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [code, runRenderWithAutoHeal]);

  const handleManualRetryRepair = () => {
    const cleaned = cleanMermaidCode(code || '');
    autoRepairAttemptedRef.current.delete(cleaned);
    void runRenderWithAutoHeal(code, true, () => false);
  };

  const handleDownloadPng = async () => {
    const svgEl = containerRef.current?.querySelector('svg');
    if (!svgEl) return;
    setExportError(null);
    setExportMessage('正在导出 PNG...');
    try {
      await exportSvgAsPng(svgEl, sanitizeFilename(title));
      setExportMessage('PNG 已导出');
      setTimeout(() => setExportMessage(null), 2500);
    } catch (err: unknown) {
      setExportMessage(null);
      setExportError(err instanceof Error ? err.message : 'PNG 导出失败，请使用 SVG 导出。');
    }
  };

  const handleDownloadSvg = () => {
    const svgEl = containerRef.current?.querySelector('svg');
    if (!svgEl) return;
    setExportError(null);
    exportSvgFile(svgEl, sanitizeFilename(title));
    setExportMessage('SVG 已导出');
    setTimeout(() => setExportMessage(null), 2500);
  };

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-amber-100/14 bg-white/75 dark:bg-stone-900/55 backdrop-blur-md overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b glass-subbar">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-slate-600 dark:text-stone-300 truncate">
            图表预览 · {title || '未命名附图'}
          </span>
          {autoFixedNote && (
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
              · {autoFixedNote}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {exportMessage && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400">{exportMessage}</span>
          )}
          {onUpgradeToScientificSvg && !isStreaming && (
            <button
              type="button"
              onClick={onUpgradeToScientificSvg}
              aria-label={`将 ${title} 升级为科研矢量图`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-btn-primary text-xs font-medium text-white whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              升级科研矢量图
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!svgMarkup}
            aria-label={`下载 ${title} PNG`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            PNG
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            disabled={!svgMarkup}
            aria-label={`下载 ${title} SVG`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 disabled:opacity-40 whitespace-nowrap"
          >
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            SVG
          </button>
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          className="px-3.5 py-2 bg-red-50/85 dark:bg-red-950/55 border-b border-red-200/70 dark:border-red-400/30 text-xs text-red-700 dark:text-red-200 flex items-center gap-2"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{exportError}</span>
        </div>
      )}

      {/* Patent drawings stay on a crisp high-contrast drafting plate so black linework remains legible in dark mode */}
      <div
        ref={containerRef}
        data-testid="mermaid-diagram-container"
        className={`mermaid-drafting-plate text-slate-900 overflow-auto bg-white/95 dark:bg-stone-100/95 p-4 flex justify-center ${
          compact ? 'max-h-96' : 'min-h-[220px] max-h-[480px]'
        }`}
      >
        {repairStatus ? (
          <div className="py-10 flex items-center gap-2 text-xs font-medium text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-amber-600 shrink-0" aria-hidden="true" />
            <span>{repairStatus}</span>
          </div>
        ) : renderError ? (
          <div className="w-full space-y-2.5">
            <pre className="w-full text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-3 whitespace-pre-wrap">
              {renderError}
            </pre>
            {onRequestAiRepair && !isStreaming && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleManualRetryRepair}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  重新修复并渲染
                </button>
              </div>
            )}
          </div>
        ) : svgMarkup ? (
          <div
            className="w-full flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        ) : (
          <div className="py-10 text-xs text-slate-500">正在渲染 Mermaid 图表...</div>
        )}
      </div>
    </div>
  );
}

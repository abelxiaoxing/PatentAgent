import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Download,
  FileCode2,
  Loader2,
  Maximize2,
  RefreshCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { sanitizeFilename } from '../lib/patentLogic';
import {
  auditSvgGeometry,
  optimizeRenderedSvgGeometry,
  prepareScientificSvgForDisplay,
  sanitizeScientificSvg,
  validateScientificSvgXml,
  type DiagramStyleTheme,
} from '../lib/diagrams/scientificSvg';
import {
  computeElkScientificLayout,
  parseScientificArchSpec,
  renderElkLayoutToSvg,
  type LaidOutElkResult,
} from '../lib/diagrams/elkDiagram';
import { exportSvgAsPng, exportSvgFile } from '../utils/mermaidExport';

export type ScientificDiagramKind = 'patent-diagram' | 'svg';

interface ScientificDiagramProps {
  kind: ScientificDiagramKind;
  code: string;
  title: string;
  compact?: boolean;
  isStreaming?: boolean;
  defaultTheme?: DiagramStyleTheme;
  onAutoFixCode?: (fixedCode: string) => void;
  onRequestAiRepair?: (
    brokenCode: string,
    errorMessage: string,
    title: string,
    kind: ScientificDiagramKind
  ) => Promise<string | null>;
}

export function ScientificDiagram({
  kind,
  code,
  title,
  compact = false,
  isStreaming = false,
  defaultTheme = 'academic',
  onAutoFixCode,
  onRequestAiRepair,
}: ScientificDiagramProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const autoRepairAttemptedRef = useRef<Set<string>>(new Set());
  const geomRepairAttemptedRef = useRef<Set<string>>(new Set());

  const [styleTheme, setStyleTheme] = useState<DiagramStyleTheme>(defaultTheme);
  const [elkLayout, setElkLayout] = useState<LaidOutElkResult | null>(null);
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [repairStatus, setRepairStatus] = useState<string | null>(null);
  const [autoFixedNote, setAutoFixedNote] = useState<string | null>(null);
  const [geometryWarning, setGeometryWarning] = useState<string | null>(null);
  const [geometryIssues, setGeometryIssues] = useState<string[]>([]);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen]);

  const onAutoFixRef = useRef(onAutoFixCode);
  const onAiRepairRef = useRef(onRequestAiRepair);
  onAutoFixRef.current = onAutoFixCode;
  onAiRepairRef.current = onRequestAiRepair;

  // Compute layout / sanitized SVG when source code changes
  const runRender = useCallback(
    async (rawCode: string, allowAiRepair: boolean, isCancelled: () => boolean) => {
      const trimmed = (rawCode || '').trim();
      if (!trimmed) {
        if (!isCancelled()) {
          setElkLayout(null);
          setSvgMarkup('');
          setRepairStatus(null);
          setRenderError('暂无附图代码。');
        }
        return;
      }

      if (kind === 'patent-diagram') {
        const { spec, error } = parseScientificArchSpec(trimmed);
        if (spec && !error) {
          try {
            const layout = await computeElkScientificLayout(spec);
            if (!isCancelled()) {
              setElkLayout(layout);
              setRenderError(null);
              setRepairStatus(null);
              setGeometryWarning(null);
            }
            return;
          } catch (layoutErr: unknown) {
            if (isCancelled()) return;
            const msg = layoutErr instanceof Error ? layoutErr.message : String(layoutErr);
            setElkLayout(null);
            setSvgMarkup('');
            setRenderError(`ELK 正交布局失败：${msg}`);
            return;
          }
        }

        // Streaming partial JSON: wait patiently
        if (isStreaming) {
          if (!isCancelled()) {
            setRenderError(null);
            setRepairStatus('正在生成科研架构图数据...');
          }
          return;
        }

        // Auto-repair malformed JSON via AI once
        const aiRepairFn = onAiRepairRef.current;
        if (allowAiRepair && aiRepairFn && !autoRepairAttemptedRef.current.has(trimmed)) {
          autoRepairAttemptedRef.current.add(trimmed);
          if (!isCancelled()) {
            setRenderError(null);
            setRepairStatus('检测到架构图 JSON 格式异常，正在自动修复并重绘...');
          }
          try {
            const fixed = await aiRepairFn(trimmed, error || 'JSON 解析失败', title, 'patent-diagram');
            if (isCancelled()) return;
            if (fixed) {
              const retry = parseScientificArchSpec(fixed);
              if (retry.spec && !retry.error) {
                const layout = await computeElkScientificLayout(retry.spec);
                if (!isCancelled()) {
                  setElkLayout(layout);
                  setRenderError(null);
                  setRepairStatus(null);
                  setAutoFixedNote('已自动修复并重绘');
                  setTimeout(() => setAutoFixedNote(null), 3000);
                  onAutoFixRef.current?.(JSON.stringify(retry.spec, null, 2));
                }
                return;
              }
            }
          } catch {
            if (isCancelled()) return;
          }
        }

        if (!isCancelled()) {
          setElkLayout(null);
          setSvgMarkup('');
          setRepairStatus(null);
          setRenderError(error || '架构图 JSON 解析失败。');
        }
        return;
      }

      // kind === 'svg' (Scheme 1: Scientific Native Vector SVG)
      const cleaned = sanitizeScientificSvg(trimmed);
      const xmlCheck = cleaned
        ? validateScientificSvgXml(cleaned)
        : { valid: false, error: '缺少合法的 <svg>...</svg> 矢量标签' };

      if (cleaned && xmlCheck.valid) {
        if (!isCancelled()) {
          setElkLayout(null);
          setRenderError(null);
          setRepairStatus(null);
        }
        return;
      }

      if (isStreaming) {
        if (!isCancelled()) {
          setRenderError(null);
          setRepairStatus('正在绘制科研矢量 SVG 附图...');
        }
        return;
      }

      const aiRepairFn = onAiRepairRef.current;
      if (allowAiRepair && aiRepairFn && !autoRepairAttemptedRef.current.has(trimmed)) {
        autoRepairAttemptedRef.current.add(trimmed);
        if (!isCancelled()) {
          setRenderError(null);
          setRepairStatus('检测到 SVG 语法异常，正在自动修复并重绘...');
        }
        try {
          const fixed = await aiRepairFn(
            trimmed,
            xmlCheck.error || 'SVG XML 语法不完整或标签未闭合',
            title,
            'svg'
          );
          if (isCancelled()) return;
          const fixedClean = fixed ? sanitizeScientificSvg(fixed) : '';
          const fixedCheck = fixedClean
            ? validateScientificSvgXml(fixedClean)
            : { valid: false, error: '修复结果仍无效' };
          if (fixedClean && fixedCheck.valid) {
            if (!isCancelled()) {
              setRenderError(null);
              setRepairStatus(null);
              setAutoFixedNote('已自动修复并重绘');
              setTimeout(() => setAutoFixedNote(null), 3000);
              onAutoFixRef.current?.(fixedClean);
            }
            return;
          }
        } catch {
          if (isCancelled()) return;
        }
      }

      if (!isCancelled()) {
        setSvgMarkup('');
        setRepairStatus(null);
        setRenderError(xmlCheck.error || '矢量 SVG 代码不完整或无法解析。');
      }
    },
    [isStreaming, kind, title]
  );

  useEffect(() => {
    let cancelled = false;
    void runRender(code, true, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [code, runRender]);

  // Re-render SVG markup instantaneously on theme toggle without re-running ELK layout
  useEffect(() => {
    if (kind === 'patent-diagram') {
      if (elkLayout) {
        setSvgMarkup(renderElkLayoutToSvg(elkLayout, styleTheme));
      } else {
        setSvgMarkup('');
      }
    } else {
      const prepared = prepareScientificSvgForDisplay(code, styleTheme);
      setSvgMarkup(prepared);
    }
  }, [code, elkLayout, kind, styleTheme]);

  // Deterministic DOM getBBox() geometry auto-optimizer + geometry audit + auto-repair for severe collisions
  useEffect(() => {
    if (kind !== 'svg' || !svgMarkup || isStreaming) {
      setGeometryWarning(null);
      setGeometryIssues([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      const svgEl = containerRef.current?.querySelector('svg');
      if (!svgEl) return;

      // Step 1: Deterministic DOM auto-fit (shrinks overflowing text, nudges minor collisions, expands clipped viewBox)
      optimizeRenderedSvgGeometry(svgEl);

      // Step 2: Audit remaining geometry after deterministic optimization
      const audit = auditSvgGeometry(svgEl);
      const totalIssues = audit.overlapCount + audit.overflowCount + audit.boxOverflowCount;
      setGeometryIssues(audit.issues);

      if (totalIssues === 0) {
        setGeometryWarning(null);
        return;
      }

      // Step 3: If severe unresolvable collisions still remain (>=2 overlaps or canvas overflow), auto-trigger AI geometry repair once
      const trimmed = (code || '').trim();
      const aiRepairFn = onAiRepairRef.current;
      const isSevere = audit.overlapCount >= 2 || audit.overflowCount >= 1 || audit.boxOverflowCount >= 2;
      if (isSevere && aiRepairFn && trimmed && !geomRepairAttemptedRef.current.has(trimmed)) {
        geomRepairAttemptedRef.current.add(trimmed);
        setRepairStatus('检测到局部排版重叠，正在自动精修 SVG 坐标...');
        void (async () => {
          try {
            const fixed = await aiRepairFn(
              trimmed,
              `几何排版审计发现以下重叠/越界问题，请仅调整对应元素坐标、框宽或字号消除冲突：\n${audit.issues.join('\n')}`,
              title,
              'svg'
            );
            if (cancelled) return;
            const fixedClean = fixed ? sanitizeScientificSvg(fixed) : '';
            const fixedCheck = fixedClean
              ? validateScientificSvgXml(fixedClean)
              : { valid: false, error: null };
            if (fixedClean && fixedCheck.valid) {
              setRepairStatus(null);
              setGeometryWarning(null);
              setAutoFixedNote('已自动优化排版');
              setTimeout(() => setAutoFixedNote(null), 3000);
              onAutoFixRef.current?.(fixedClean);
              return;
            }
          } catch {
            // Fall back cleanly to subtle warning
          }
          if (!cancelled) {
            setRepairStatus(null);
            setGeometryWarning(`仍有 ${totalIssues} 处排版偏挤`);
          }
        })();
        return;
      }

      setGeometryWarning(`检测到 ${totalIssues} 处排版略挤`);
    }, 90);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, isStreaming, kind, svgMarkup, title]);

  const handleManualGeometryFix = async () => {
    const trimmed = (code || '').trim();
    const aiRepairFn = onAiRepairRef.current;
    if (!trimmed || !aiRepairFn || isStreaming) return;
    setRepairStatus('正在按几何检测结果精修 SVG 排版...');
    try {
      const diag =
        geometryIssues.length > 0
          ? `请消除以下几何重叠或越界问题：\n${geometryIssues.join('\n')}`
          : '请优化 SVG 中模块间距、折线避让与中文留白，消除任何文字重叠或出框。';
      const fixed = await aiRepairFn(trimmed, diag, title, 'svg');
      const fixedClean = fixed ? sanitizeScientificSvg(fixed) : '';
      const fixedCheck = fixedClean
        ? validateScientificSvgXml(fixedClean)
        : { valid: false, error: null };
      if (fixedClean && fixedCheck.valid) {
        setRepairStatus(null);
        setGeometryWarning(null);
        setAutoFixedNote('排版已精修');
        setTimeout(() => setAutoFixedNote(null), 3000);
        onAutoFixRef.current?.(fixedClean);
        return;
      }
    } catch {
      // Ignore and clear spinner
    }
    setRepairStatus(null);
  };

  const handleManualRetry = () => {
    autoRepairAttemptedRef.current.delete((code || '').trim());
    void runRender(code, true, () => false);
  };

  const handleDownloadPng = async () => {
    const svgEl = containerRef.current?.querySelector('svg');
    if (!svgEl) return;
    setExportError(null);
    setExportMessage('正在导出 300DPI PNG...');
    try {
      await exportSvgAsPng(svgEl, sanitizeFilename(`${title}_${styleTheme}`));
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
    exportSvgFile(svgEl, sanitizeFilename(`${title}_${styleTheme}`));
    setExportMessage('SVG 已导出');
    setTimeout(() => setExportMessage(null), 2500);
  };

  const engineLabel = kind === 'patent-diagram' ? '正交架构图' : '科研矢量图';

  return (
    <div
      data-scientific-diagram="true"
      className="rounded-xl border border-slate-200/80 dark:border-amber-100/14 bg-white/75 dark:bg-stone-900/55 backdrop-blur-md overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b glass-subbar">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-slate-600 dark:text-stone-300 truncate">
            {title || '专利附图'} · {engineLabel}
          </span>
          {autoFixedNote && (
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
              · {autoFixedNote}
            </span>
          )}
          {geometryWarning && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
              · {geometryWarning}
              {onRequestAiRepair && !isStreaming && (
                <button
                  type="button"
                  onClick={handleManualGeometryFix}
                  className="underline decoration-amber-500/60 hover:text-amber-900 dark:hover:text-amber-200 transition-colors"
                >
                  一键精修
                </button>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {exportMessage && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
              {exportMessage}
            </span>
          )}

          {/* Clean 2-way visual style switch: Academic Paper vs CNIPA Patent B&W */}
          <div
            role="group"
            aria-label={`切换 ${title} 视觉风格`}
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-stone-950/65 border border-slate-200/80 dark:border-amber-100/12"
          >
            <button
              type="button"
              onClick={() => setStyleTheme('academic')}
              aria-pressed={styleTheme === 'academic'}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                styleTheme === 'academic'
                  ? 'bg-white dark:bg-stone-800 text-slate-900 dark:text-stone-100 shadow-xs'
                  : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-200'
              }`}
            >
              学术风
            </button>
            <button
              type="button"
              onClick={() => setStyleTheme('patent-bw')}
              aria-pressed={styleTheme === 'patent-bw'}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                styleTheme === 'patent-bw'
                  ? 'bg-white dark:bg-stone-800 text-slate-900 dark:text-stone-100 shadow-xs'
                  : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-200'
              }`}
            >
              专利黑白
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setZoomScale(1);
              setLightboxOpen(true);
            }}
            disabled={!svgMarkup}
            aria-label={`全屏放大查看 ${title}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-btn text-xs font-medium text-slate-700 dark:text-stone-200 disabled:opacity-40 whitespace-nowrap"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            放大
          </button>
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

      {/* High-contrast white publication drafting plate */}
      <div
        ref={containerRef}
        data-testid={`scientific-diagram-${kind}`}
        className={`text-slate-900 overflow-x-auto bg-white p-4 sm:p-6 flex items-start justify-center ${
          compact ? 'max-h-[580px] overflow-y-auto' : 'min-h-[240px]'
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
                  onClick={handleManualRetry}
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
            className="w-full flex justify-center [&_svg]:max-w-full [&_svg]:h-auto [&_svg]:shrink-0"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        ) : (
          <div className="py-10 text-xs text-slate-500">正在渲染科研附图...</div>
        )}
      </div>

      {/* Fullscreen Publication Lightbox Viewer (portaled to document.body to escape backdrop-filter containing blocks) */}
      {lightboxOpen &&
        svgMarkup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`全屏查看 ${title || '专利附图'}`}
            className="fixed inset-0 z-50 flex flex-col bg-stone-950/88 backdrop-blur-md p-4 sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLightboxOpen(false);
            }}
          >
            <div className="mx-auto w-full max-w-6xl flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border border-amber-100/15 bg-stone-900/95 px-4 py-3 text-stone-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-sm font-semibold truncate">{title || '专利附图'}</span>
                <span className="text-xs text-stone-400 whitespace-nowrap">· {engineLabel}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  role="group"
                  aria-label="全屏视图风格切换"
                  className="inline-flex items-center p-0.5 rounded-lg bg-stone-950/80 border border-amber-100/15"
                >
                  <button
                    type="button"
                    onClick={() => setStyleTheme('academic')}
                    aria-pressed={styleTheme === 'academic'}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      styleTheme === 'academic'
                        ? 'bg-stone-800 text-stone-50'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    学术风
                  </button>
                  <button
                    type="button"
                    onClick={() => setStyleTheme('patent-bw')}
                    aria-pressed={styleTheme === 'patent-bw'}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      styleTheme === 'patent-bw'
                        ? 'bg-stone-800 text-stone-50'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    专利黑白
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 rounded-lg bg-stone-950/80 border border-amber-100/15 px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => setZoomScale((s) => Math.max(0.75, Number((s - 0.25).toFixed(2))))}
                    aria-label="缩小"
                    title="缩小"
                    className="p-1 text-stone-300 hover:text-white transition-colors"
                  >
                    <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="text-xs font-mono tabular-nums text-stone-200 w-10 text-center">
                    {Math.round(zoomScale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomScale((s) => Math.min(2, Number((s + 0.25).toFixed(2))))}
                    aria-label="放大"
                    title="放大"
                    className="p-1 text-stone-300 hover:text-white transition-colors"
                  >
                    <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-100/15 bg-stone-800/90 hover:bg-stone-700 text-xs font-medium text-stone-100 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  PNG
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-100/15 bg-stone-800/90 hover:bg-stone-700 text-xs font-medium text-stone-100 whitespace-nowrap"
                >
                  <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                  SVG
                </button>

                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label="关闭全屏附图查看器"
                  title="关闭 (Esc)"
                  className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-amber-100/15 bg-stone-800/90 hover:bg-stone-700 text-stone-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mx-auto w-full max-w-6xl flex-1 overflow-auto rounded-b-2xl border-x border-b border-amber-100/15 bg-white p-6 flex items-start justify-center">
              <div
                style={{
                  width: `${Math.round(zoomScale * 100)}%`,
                  maxWidth: zoomScale <= 1 ? '100%' : 'none',
                }}
                className="flex justify-center transition-[width] duration-150 [&_svg]:w-full [&_svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

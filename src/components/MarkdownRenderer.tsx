import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { extractMermaidFigures, type PatentDiagramKind } from '../lib/drawingsHelper';
import { MermaidDiagram } from './MermaidDiagram';
import { ScientificDiagram } from './ScientificDiagram';

interface MarkdownRendererProps {
  content: string;
  diagramTitlePrefix?: string;
  compactDiagrams?: boolean;
  isStreaming?: boolean;
  onAutoFixMermaid?: (
    figureIndex: number,
    fixedCode: string,
    kind?: PatentDiagramKind
  ) => void;
  onUpgradeMermaidToSvg?: (figureIndex: number, figureLabel: string) => void;
  onRequestAiRepairMermaid?: (
    brokenCode: string,
    errorMessage: string,
    title: string,
    diagramKind?: PatentDiagramKind
  ) => Promise<string | null>;
}

export function MarkdownRenderer({
  content,
  diagramTitlePrefix = '专利附图',
  compactDiagrams = false,
  isStreaming = false,
  onAutoFixMermaid,
  onUpgradeMermaidToSvg,
  onRequestAiRepairMermaid,
}: MarkdownRendererProps) {
  // Pure pre-extraction ensures 0-based figure indexes stay 100% deterministic under React StrictMode
  const preExtractedFigures = extractMermaidFigures(content);

  const resolveFigureIndex = (codeStr: string, nodeOffset?: number): number => {
    if (typeof nodeOffset === 'number' && preExtractedFigures.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (const fig of preExtractedFigures) {
        const dist = Math.abs(fig.startOffset - nodeOffset);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = fig.index;
        }
      }
      if (bestDist < 120) return bestIdx;
    }
    const trimmed = codeStr.trim();
    const byCode = preExtractedFigures.find((f) => f.code.trim() === trimmed);
    return byCode ? byCode.index : 0;
  };

  return (
    <div className="patent-markdown max-w-none">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ node, className, children, ...props }) {
            const match = /language-([\w-]+)/.exec(className || '');
            const lang = match?.[1]?.toLowerCase();
            const codeStr = String(children).replace(/\n$/, '');

            if (lang === 'patent-diagram' || lang === 'arch-json' || lang === 'svg') {
              const nodeOffset = node?.position?.start?.offset;
              const figureIndex = resolveFigureIndex(codeStr, nodeOffset);
              const kind = lang === 'svg' ? 'svg' : 'patent-diagram';
              const figLabel =
                preExtractedFigures[figureIndex]?.label ||
                `${diagramTitlePrefix}_${figureIndex + 1}`;
              return (
                <div className="my-5 not-prose">
                  <ScientificDiagram
                    kind={kind}
                    code={codeStr}
                    title={figLabel}
                    compact={compactDiagrams}
                    isStreaming={isStreaming}
                    onAutoFixCode={
                      onAutoFixMermaid
                        ? (fixedCode) => onAutoFixMermaid(figureIndex, fixedCode, kind)
                        : undefined
                    }
                    onRequestAiRepair={
                      onRequestAiRepairMermaid
                        ? (brokenCode, errMsg, title, repairKind) =>
                            onRequestAiRepairMermaid(brokenCode, errMsg, title, repairKind)
                        : undefined
                    }
                  />
                </div>
              );
            }

            if (lang === 'mermaid') {
              const nodeOffset = node?.position?.start?.offset;
              const figureIndex = resolveFigureIndex(codeStr, nodeOffset);
              const figLabel =
                preExtractedFigures[figureIndex]?.label ||
                `${diagramTitlePrefix}_${figureIndex + 1}`;
              return (
                <div className="my-5 not-prose">
                  <MermaidDiagram
                    code={codeStr}
                    title={figLabel}
                    compact={compactDiagrams}
                    isStreaming={isStreaming}
                    onAutoFixCode={
                      onAutoFixMermaid
                        ? (fixedCode) => onAutoFixMermaid(figureIndex, fixedCode, 'mermaid')
                        : undefined
                    }
                    onUpgradeToScientificSvg={
                      onUpgradeMermaidToSvg
                        ? () => onUpgradeMermaidToSvg(figureIndex, figLabel)
                        : undefined
                    }
                    onRequestAiRepair={
                      onRequestAiRepairMermaid
                        ? (brokenCode, errMsg, title) =>
                            onRequestAiRepairMermaid(brokenCode, errMsg, title, 'mermaid')
                        : undefined
                    }
                  />
                </div>
              );
            }

            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

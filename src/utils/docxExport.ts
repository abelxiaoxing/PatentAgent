import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  PATENT_CHAPTERS,
  type PatentProject,
} from '../lib/patentStructure';
import { cleanMermaidCode, sanitizeFilename } from '../lib/patentLogic';
import { prepareScientificSvgForDisplay } from '../lib/diagrams/scientificSvg';
import { renderScientificArchJsonToSvg } from '../lib/diagrams/elkDiagram';
import { renderMermaidCodeToPngBytes, renderSvgMarkupToPngBytes } from './mermaidExport';

const CN_BODY_FONT = 'SimSun';
const CN_HEADING_FONT = 'SimHei';
const CODE_FONT = 'Consolas';

/**
 * Parses inline bold (**...**), italic (*...*), and inline code (`...`) into docx TextRuns.
 */
function parseInlineRuns(text: string, fontSizeHalfPt = 22): TextRun[] {
  const runs: TextRun[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push(
        new TextRun({
          text: text.slice(lastIndex, match.index),
          font: CN_BODY_FONT,
          size: fontSizeHalfPt,
        })
      );
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          bold: true,
          font: CN_BODY_FONT,
          size: fontSizeHalfPt,
        })
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: CODE_FONT,
          size: Math.max(fontSizeHalfPt - 2, 18),
        })
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          italics: true,
          font: CN_BODY_FONT,
          size: fontSizeHalfPt,
        })
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    runs.push(
      new TextRun({
        text: text.slice(lastIndex),
        font: CN_BODY_FONT,
        size: fontSizeHalfPt,
      })
    );
  }

  return runs.length > 0
    ? runs
    : [new TextRun({ text, font: CN_BODY_FONT, size: fontSizeHalfPt })];
}

function buildDocxTable(tableLines: string[]): Table | null {
  const parsedRows = tableLines
    .map((line) =>
      line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim())
    )
    .filter((cells) => cells.length > 0 && !cells.every((c) => /^[-:]+$/.test(c)));

  if (parsedRows.length === 0) return null;

  const colCount = Math.max(...parsedRows.map((r) => r.length));

  const rows = parsedRows.map((cells, rowIdx) => {
    const isHeader = rowIdx === 0;
    const padded = Array.from({ length: colCount }, (_, idx) => cells[idx] ?? '');

    return new TableRow({
      tableHeader: isHeader,
      children: padded.map(
        (cellText) =>
          new TableCell({
            shading: isHeader
              ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' }
              : undefined,
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: [
              new Paragraph({
                spacing: { before: 40, after: 40, line: 280 },
                children: parseInlineRuns(cellText, 20).map((run) =>
                  isHeader
                    ? new TextRun({
                        text: cellText.replace(/\*\*/g, ''),
                        bold: true,
                        font: CN_HEADING_FONT,
                        size: 20,
                      })
                    : run
                ),
              }),
            ],
          })
      ),
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
    },
    rows,
  });
}

async function markdownSectionToDocxNodes(
  markdown: string,
  chapterTitle: string
): Promise<Array<Paragraph | Table>> {
  const nodes: Array<Paragraph | Table> = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  let figureCounter = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // 1. Fenced code block (including Mermaid diagrams)
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim().toLowerCase();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence

      const codeBody = codeLines.join('\n').trim();
      const isDiagramLang =
        lang === 'mermaid' || lang === 'patent-diagram' || lang === 'arch-json' || lang === 'svg';
      if (isDiagramLang && codeBody) {
        figureCounter += 1;
        let rendered: { bytes: Uint8Array; width: number; height: number } | null = null;
        if (lang === 'patent-diagram' || lang === 'arch-json') {
          const { svg } = await renderScientificArchJsonToSvg(codeBody, 'patent-bw');
          if (svg) rendered = await renderSvgMarkupToPngBytes(svg, 2.5);
        } else if (lang === 'svg') {
          const prepared = prepareScientificSvgForDisplay(codeBody, 'patent-bw');
          if (prepared) rendered = await renderSvgMarkupToPngBytes(prepared, 2.5);
        } else {
          rendered = await renderMermaidCodeToPngBytes(cleanMermaidCode(codeBody));
        }

        if (rendered) {
          const maxDocWidthPx = 560;
          const scale =
            rendered.width > maxDocWidthPx ? maxDocWidthPx / rendered.width : 1;
          const targetWidth = Math.max(Math.round(rendered.width * scale), 180);
          const targetHeight = Math.max(Math.round(rendered.height * scale), 100);

          nodes.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 160, after: 80 },
              children: [
                new ImageRun({
                  type: 'png',
                  data: rendered.bytes,
                  transformation: {
                    width: targetWidth,
                    height: targetHeight,
                  },
                }),
              ],
            })
          );
          nodes.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 180 },
              children: [
                new TextRun({
                  text: `图 ${figureCounter}（${chapterTitle}）`,
                  font: CN_HEADING_FONT,
                  size: 19,
                  color: '475569',
                }),
              ],
            })
          );
        } else {
          // Fallback to code text if diagram fails to rasterize
          nodes.push(
            new Paragraph({
              spacing: { before: 100, after: 100 },
              children: [
                new TextRun({
                  text: `[附图 ${figureCounter} 源码]\n${codeBody}`,
                  font: CODE_FONT,
                  size: 18,
                  color: '334155',
                }),
              ],
            })
          );
        }
      } else if (codeBody) {
        nodes.push(
          new Paragraph({
            spacing: { before: 100, after: 120, line: 260 },
            children: [
              new TextRun({
                text: codeBody,
                font: CODE_FONT,
                size: 18,
              }),
            ],
          })
        );
      }
      continue;
    }

    // 2. Markdown Table
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i]);
        i += 1;
      }
      const table = buildDocxTable(tableLines);
      if (table) {
        nodes.push(table);
        nodes.push(new Paragraph({ spacing: { before: 0, after: 100 }, children: [] }));
      }
      continue;
    }

    // 3. Headings (##, ###, ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].replace(/\*\*/g, '').trim();
      nodes.push(
        new Paragraph({
          heading:
            level <= 2
              ? HeadingLevel.HEADING_2
              : level === 3
                ? HeadingLevel.HEADING_3
                : HeadingLevel.HEADING_4,
          spacing: { before: 200, after: 100, line: 300 },
          children: [
            new TextRun({
              text: headingText,
              bold: true,
              font: CN_HEADING_FONT,
              size: level <= 2 ? 26 : 23,
              color: '0F172A',
            }),
          ],
        })
      );
      i += 1;
      continue;
    }

    // 4. Horizontal rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      i += 1;
      continue;
    }

    // 5. Blockquote
    if (trimmed.startsWith('>')) {
      const quoteText = trimmed.replace(/^>\s*/, '');
      nodes.push(
        new Paragraph({
          indent: { left: 360 },
          spacing: { before: 60, after: 80, line: 320 },
          children: parseInlineRuns(quoteText, 21),
        })
      );
      i += 1;
      continue;
    }

    // 6. Unordered / Ordered list items
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      nodes.push(
        new Paragraph({
          indent: { left: 360, hanging: 180 },
          spacing: { before: 40, after: 80, line: 340 },
          children: [
            new TextRun({ text: '• ', font: CN_BODY_FONT, size: 22 }),
            ...parseInlineRuns(bulletMatch[1], 22),
          ],
        })
      );
      i += 1;
      continue;
    }

    const orderedMatch = trimmed.match(/^(\d+[.、）)])\s+(.+)$/);
    if (orderedMatch) {
      nodes.push(
        new Paragraph({
          indent: { left: 360, hanging: 240 },
          spacing: { before: 60, after: 80, line: 340 },
          children: [
            new TextRun({
              text: `${orderedMatch[1]} `,
              bold: true,
              font: CN_BODY_FONT,
              size: 22,
            }),
            ...parseInlineRuns(orderedMatch[2], 22),
          ],
        })
      );
      i += 1;
      continue;
    }

    // 7. Standard body paragraph (first-line indent 2 Chinese chars = 440 twips)
    nodes.push(
      new Paragraph({
        indent: { firstLine: 440 },
        spacing: { before: 60, after: 120, line: 360 },
        children: parseInlineRuns(trimmed, 22),
      })
    );
    i += 1;
  }

  return nodes;
}

/**
 * Generates and downloads a publication-grade Microsoft Word (.docx) Patent Disclosure Draft
 * containing strictly the 5 original chapters with embedded high-resolution patent diagrams.
 */
export async function exportPatentToDocx(project: PatentProject): Promise<void> {
  const docTitle =
    project.chapters.title?.content
      .trim()
      .split('\n')[0]
      ?.replace(/^#+\s*/, '')
      .replace(/\*\*/g, '') ||
    project.idea.topic.trim() ||
    project.name ||
    '专利技术交底底稿';

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 120 },
      children: [
        new TextRun({
          text: '专利技术交底底稿',
          bold: true,
          font: CN_HEADING_FONT,
          size: 36,
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 280 },
      children: [
        new TextRun({
          text: docTitle,
          bold: true,
          font: CN_HEADING_FONT,
          size: 28,
          color: '1E293B',
        }),
      ],
    }),
  ];

  for (const ch of PATENT_CHAPTERS) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 280, after: 140, line: 320 },
        children: [
          new TextRun({
            text: `${ch.cnIndex}、${ch.title}`,
            bold: true,
            font: CN_HEADING_FONT,
            size: 30,
            color: '0F172A',
          }),
        ],
      })
    );

    const content = project.chapters[ch.id]?.content.trim();
    if (!content) {
      children.push(
        new Paragraph({
          indent: { firstLine: 440 },
          spacing: { before: 60, after: 120, line: 340 },
          children: [
            new TextRun({
              text: '（本章尚未生成）',
              font: CN_BODY_FONT,
              size: 22,
              color: '64748B',
            }),
          ],
        })
      );
      continue;
    }

    const sectionNodes = await markdownSectionToDocxNodes(content, ch.title);
    children.push(...sectionNodes);
  }

  const doc = new Document({
    title: docTitle,
    description: 'PatentAgent 专利技术交底底稿（5 章标准结构）',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440,
              right: 1440,
              bottom: 1440,
              left: 1440,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(docTitle)}_专利底稿.docx`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

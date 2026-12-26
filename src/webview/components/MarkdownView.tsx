import React, { useState } from 'react';
import { CheckIcon, CopyIcon } from './Icons';

interface MarkdownViewProps {
  text: string;
  onCopy: (text: string) => void;
}

const CodeBlock: React.FC<{ language: string; code: string; onCopy: (text: string) => void }> = ({
  language,
  code,
  onCopy,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    onCopy(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="fw-code-block">
      <div className="fw-code-header">
        <span>{language || 'text'}</span>
        <button type="button" className="fw-btn fw-btn-ghost fw-btn-sm" onClick={handleCopy}>
          {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
};

const INLINE_TOKEN = new RegExp(
  [
    '`[^`]+`',
    String.raw`\[[^\]]+\]\(\s*https?:\/\/(?:[^\s()]|\([^\s()]*\))+\s*\)`,
    String.raw`(?<![\p{L}\p{N}_@])https?:\/\/[^\s<>"'\x60]+`,
    String.raw`\*\*[^*]+\*\*`,
    String.raw`\*[^*\n]+\*`,
  ].join('|'),
  'giu',
);

/** Drops the sentence punctuation and closing brackets that follow a URL in running text. */
function trimBareUrl(url: string): string {
  let end = url.length;
  while (end > 0) {
    const last = url[end - 1];
    const open = last === ')' ? '(' : last === ']' ? '[' : '';
    const body = url.slice(0, end);
    if (open ? body.split(last).length > body.split(open).length : '.,;:!?*'.includes(last)) end--;
    else break;
  }
  return url.slice(0, end);
}

/** JMeter variables such as https://${host} are not addresses a browser can open. */
function isOpenableUrl(url: string): boolean {
  return !url.includes('${') && URL.canParse(url);
}

function renderInline(input: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let idx = 0;

  for (const match of input.matchAll(INLINE_TOKEN)) {
    let token = match[0];
    const key = `${keyPrefix}-${idx++}`;
    let node: React.ReactNode;
    if (token.startsWith('`')) {
      node = (
        <code key={key} className="fw-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**')) {
      node = <strong key={key}>{renderInline(token.slice(2, -2), key)}</strong>;
    } else if (token.startsWith('*')) {
      node = <em key={key}>{renderInline(token.slice(1, -1), key)}</em>;
    } else {
      const labelEnd = token.startsWith('[') ? token.indexOf('](') : -1;
      if (labelEnd < 0) token = trimBareUrl(token);
      const url = labelEnd < 0 ? token : token.slice(labelEnd + 2, -1).trim();
      if (!isOpenableUrl(url)) continue;
      node = (
        <a key={key} href={url} title={url}>
          {labelEnd < 0 ? url : token.slice(1, labelEnd).replace(/[`*]/g, '')}
        </a>
      );
    }
    if (match.index > lastIndex) nodes.push(input.slice(lastIndex, match.index));
    nodes.push(node);
    lastIndex = match.index + token.length;
  }

  if (lastIndex < input.length) nodes.push(input.slice(lastIndex));
  return nodes;
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());
}

export type MarkdownBlock =
  | { type: 'code'; language: string; code: string }
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'blockquote'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; lines: string[] };

function matchFenceOpen(line: string): { tickCount: number; language: string } | null {
  const match = line.match(/^(`{3,})([^\n]*)$/);
  if (!match) {
    return null;
  }
  const info = match[2].trim();
  const language = info ? info.split(/\s+/)[0] : '';
  return { tickCount: match[1].length, language };
}

function isFenceClose(line: string, minTicks: number): boolean {
  const match = line.match(/^(`{3,})\s*$/);
  return Boolean(match && match[1].length >= minTicks);
}

function matchHeading(line: string): { level: 1 | 2 | 3 | 4; text: string } | null {
  const match = line.match(/^(#{1,4})\s+(.+)$/);
  if (!match) {
    return null;
  }
  return { level: match[1].length as 1 | 2 | 3 | 4, text: match[2] };
}

function isTableStart(lines: string[], idx: number): boolean {
  return lines[idx].includes('|') && idx + 1 < lines.length && isTableSeparator(lines[idx + 1]);
}

function isBlockquote(line: string): boolean {
  return line.startsWith('>');
}

function isUnorderedList(line: string): boolean {
  return /^\s*[-*]\s+/.test(line);
}

function isOrderedList(line: string): boolean {
  return /^\s*\d+\.\s+/.test(line);
}

function isBlockBoundary(lines: string[], idx: number): boolean {
  const line = lines[idx];
  return (
    line.trim() === '' ||
    matchFenceOpen(line) !== null ||
    matchHeading(line) !== null ||
    isTableStart(lines, idx) ||
    isBlockquote(line) ||
    isUnorderedList(line) ||
    isOrderedList(line)
  );
}

export function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block (supports arbitrary info strings such as c#, c++, or multiword metadata)
    const fence = matchFenceOpen(line);
    if (fence) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !isFenceClose(lines[i], fence.tickCount)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        i++;
      }
      blocks.push({ type: 'code', language: fence.language, code: codeLines.join('\n') });
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Heading
    const heading = matchHeading(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading.level, text: heading.text });
      i++;
      continue;
    }

    // Table
    if (isTableStart(lines, i)) {
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (isBlockquote(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && isBlockquote(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    // Unordered list
    if (isUnorderedList(line)) {
      const items: string[] = [];
      while (i < lines.length && isUnorderedList(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (isOrderedList(line)) {
      const items: string[] = [];
      while (i < lines.length && isOrderedList(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (guaranteed forward progress)
    const paraLines: string[] = [];
    while (i < lines.length && !isBlockBoundary(lines, i)) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length === 0) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'paragraph', lines: paraLines });
  }

  return blocks;
}

/**
 * Lightweight, CSP-safe React Markdown renderer (no dangerouslySetInnerHTML).
 * Supports fenced code blocks, inline code, links, bold/italic, headings, lists,
 * blockquotes, and GFM tables.
 */
export const MarkdownView: React.FC<MarkdownViewProps> = ({ text, onCopy }) => {
  const parsed = parseMarkdownBlocks(text);

  return (
    <div className="fw-md">
      {parsed.map((block, idx) => {
        switch (block.type) {
          case 'code':
            return <CodeBlock key={`code-${idx}`} language={block.language} code={block.code} onCopy={onCopy} />;
          case 'heading': {
            const content = renderInline(block.text, `h-${idx}`);
            if (block.level === 1) return <h1 key={`h-${idx}`}>{content}</h1>;
            if (block.level === 2) return <h2 key={`h-${idx}`}>{content}</h2>;
            if (block.level === 3) return <h3 key={`h-${idx}`}>{content}</h3>;
            return <h4 key={`h-${idx}`}>{content}</h4>;
          }
          case 'table':
            return (
              <table key={`tbl-${idx}`}>
                <thead>
                  <tr>
                    {block.headers.map((h, ci) => (
                      <th key={`th-${ci}`}>{renderInline(h, `th-${idx}-${ci}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, ri) => (
                    <tr key={`tr-${ri}`}>
                      {row.map((cell, ci) => (
                        <td key={`td-${ci}`}>{renderInline(cell, `td-${idx}-${ri}-${ci}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          case 'blockquote':
            return <blockquote key={`bq-${idx}`}>{renderInline(block.text, `bq-${idx}`)}</blockquote>;
          case 'ul':
            return (
              <ul key={`ul-${idx}`}>
                {block.items.map((item, li) => (
                  <li key={`li-${li}`}>{renderInline(item, `ul-${idx}-${li}`)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={`ol-${idx}`}>
                {block.items.map((item, li) => (
                  <li key={`oli-${li}`}>{renderInline(item, `ol-${idx}-${li}`)}</li>
                ))}
              </ol>
            );
          case 'paragraph':
            return (
              <p key={`p-${idx}`}>
                {block.lines.map((pl, pi) => (
                  <React.Fragment key={`pl-${pi}`}>
                    {pi > 0 && <br />}
                    {renderInline(pl, `p-${idx}-${pi}`)}
                  </React.Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
};

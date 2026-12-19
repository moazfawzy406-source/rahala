import React from 'react';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${i}`} className="font-extrabold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`${keyPrefix}-i-${i}`} className="italic opacity-90">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${i}`}
          dir="auto"
          className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--divider)] text-[var(--accent)] text-[0.86em] font-mono align-baseline"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      if (m) {
        const [, label, href] = m;
        if (/^https?:\/\//i.test(href)) {
          nodes.push(
            <a
              key={`${keyPrefix}-a-${i}`}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--accent)] underline underline-offset-4 hover:opacity-80"
            >
              {label}
            </a>
          );
        } else {
          // Local/relative markdown link from desktop archive: show cleanly without broken URL syntax
          nodes.push(
            <span
              key={`${keyPrefix}-ref-${i}`}
              className="inline-block px-2 py-0.5 mx-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[0.88em] font-semibold"
            >
              {label}
            </span>
          );
        }
      } else {
        nodes.push(token);
      }
    }
    lastIndex = match.index + token.length;
    i += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function MarkdownRenderer({
  content,
  fontSize = 'md',
}: {
  content: string;
  fontSize?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const sizeClass =
    fontSize === 'sm'
      ? 'text-[15px] leading-8'
      : fontSize === 'lg'
      ? 'text-[19px] leading-10'
      : fontSize === 'xl'
      ? 'text-[22px] leading-[2.3]'
      : 'text-[17px] leading-9';

  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`code-${i}`}
          dir="auto"
          className="my-4 p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--divider)] overflow-x-auto text-sm leading-7 font-mono text-[var(--text-primary)]"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-6 border-[var(--divider)]" />);
      i += 1;
      continue;
    }

    // Heading
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2];
      const cls =
        level === 1
          ? 'text-2xl sm:text-[26px] font-extrabold text-[var(--accent)] mt-7 mb-4 leading-snug'
          : level === 2
          ? 'text-xl font-extrabold text-[var(--text-primary)] mt-7 mb-3 pb-2 border-b border-[var(--divider)] leading-snug'
          : level === 3
          ? 'text-lg font-bold text-[var(--accent)] mt-5 mb-2.5 leading-snug'
          : 'text-base font-bold text-[var(--text-primary)] mt-4 mb-2 leading-snug';
      blocks.push(
        <h3 key={`h-${i}`} className={cls}>
          {renderInline(text, `h-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-4 pr-5 pl-4 py-3.5 border-r-4 border-[var(--accent)] bg-[var(--accent-soft)] rounded-l-2xl text-[var(--text-primary)] space-y-1.5"
        >
          {qLines.map((ql, idx) => (
            <p key={idx}>{renderInline(ql, `bq-${i}-${idx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Table
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:|-]+\|?$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-5 overflow-x-auto rounded-2xl border border-[var(--divider)] bg-[var(--bg-card)]"
        >
          <table className="w-full text-right text-[0.95em] border-collapse">
            <thead className="bg-[var(--bg-surface)]">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="px-4 py-3 font-extrabold text-[var(--accent)] border-b border-[var(--divider)] whitespace-nowrap"
                  >
                    {renderInline(h, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className="border-b border-[var(--divider)] last:border-b-0">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-4 py-3 text-[var(--text-primary)] align-top">
                      {renderInline(cell, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-3 pr-6 list-disc space-y-2 text-[var(--text-primary)]">
          {items.map((it, idx) => (
            <li key={idx} className="pl-1">
              {renderInline(it, `ul-${i}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-3 pr-6 list-decimal space-y-2 text-[var(--text-primary)]">
          {items.map((it, idx) => (
            <li key={idx} className="pl-1">
              {renderInline(it, `ol-${i}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|```|>|[-*•]\s+|\d+[.)]\s+|\|)/.test(lines[i].trim())
    ) {
      pLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="my-3 text-[var(--text-primary)]">
        {renderInline(pLines.join(' '), `p-${i}`)}
      </p>
    );
  }

  return <div className={`space-y-1.5 break-words ${sizeClass}`}>{blocks}</div>;
}

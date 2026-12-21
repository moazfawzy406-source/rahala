import React from 'react';

export type ReaderFontSize = 'sm' | 'md' | 'lg' | 'xl';
export type ReaderFontFamily = 'plex' | 'naskh' | 'amiri' | 'cairo';
export type ReaderLineSpacing = 'compact' | 'comfort' | 'airy';

export interface TocHeading {
  id: string;
  level: number;
  text: string;
}

const DIACRITIC_OR_TATWEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u0640]/;
const EXAM_CALLOUT_PATTERN = /(تنبيه|تنويه|ملحوظة|ملاحظة\s*(?:هامة|مهمة)|انتبه|تحذير|خطأ شائع|سؤال امتحان|مهم جد)/;

function normalizeArabicChar(ch: string): string {
  if (ch === 'أ' || ch === 'إ' || ch === 'آ' || ch === 'ٱ') return 'ا';
  if (ch === 'ى') return 'ي';
  if (ch === 'ة') return 'ه';
  return ch.toLowerCase();
}

function normalizeForSearch(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (DIACRITIC_OR_TATWEEL.test(ch)) continue;
    out += normalizeArabicChar(ch);
  }
  return out;
}

function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find non-overlapping matches of rawQuery inside text, ignoring Arabic
 * tashkeel/tatweel, hamza variants, ta-marbuta/ha, and alif-maqsura/ya.
 * Returned ranges point to indices in the ORIGINAL unnormalized string so
 * original diacritics remain untouched when wrapped in <mark>.
 */
function findNormalizedRanges(text: string, rawQuery: string): Array<[number, number]> {
  const qNorm = normalizeForSearch(rawQuery.trim());
  if (!qNorm) return [];

  let norm = '';
  const origIndices: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (DIACRITIC_OR_TATWEEL.test(ch)) continue;
    norm += normalizeArabicChar(ch);
    origIndices.push(i);
  }

  const ranges: Array<[number, number]> = [];
  let from = 0;
  while (from <= norm.length - qNorm.length) {
    const idx = norm.indexOf(qNorm, from);
    if (idx === -1) break;
    const startOrig = origIndices[idx];
    let endOrig = origIndices[idx + qNorm.length - 1] + 1;
    // Include trailing combining diacritics attached to the final matched letter
    while (endOrig < text.length && DIACRITIC_OR_TATWEEL.test(text[endOrig])) {
      endOrig += 1;
    }
    ranges.push([startOrig, endOrig]);
    from = idx + qNorm.length;
  }
  return ranges;
}

const INLINE_PATTERN = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|﴿[^﴾]+﴾|\[[^\]]+\]\([^)\s]+\))/g;

function extractInlineCount(text: string, rawQuery: string): number {
  let total = 0;
  let lastIndex = 0;
  const re = new RegExp(INLINE_PATTERN.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      total += findNormalizedRanges(text.slice(lastIndex, match.index), rawQuery).length;
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      total += extractInlineCount(token.slice(2, -2), rawQuery);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      total += extractInlineCount(token.slice(1, -1), rawQuery);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      total += findNormalizedRanges(token.slice(1, -1), rawQuery).length;
    } else if (token.startsWith('﴿') && token.endsWith('﴾')) {
      total += findNormalizedRanges(token, rawQuery).length;
    } else if (token.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      total += findNormalizedRanges(m ? m[1] : token, rawQuery).length;
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    total += findNormalizedRanges(text.slice(lastIndex), rawQuery).length;
  }
  return total;
}

/**
 * Deterministic TOC extraction aligned 1:1 with heading IDs rendered by MarkdownRenderer.
 */
export function extractTocHeadings(content: string): TocHeading[] {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const headings: TocHeading[] = [];
  let i = 0;
  let idx = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('```')) {
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) i += 1;
      i += 1;
      continue;
    }
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      headings.push({
        id: `sec-${idx}`,
        level: hMatch[1].length,
        text: stripInlineMarkdown(hMatch[2]),
      });
      idx += 1;
    }
    i += 1;
  }
  return headings;
}

/**
 * Count matches across readable markdown text (excluding fenced code blocks & URLs),
 * strictly matching the <mark> indices assigned during render.
 */
export function countReaderMatches(content: string, rawQuery: string): number {
  const q = rawQuery.trim();
  if (!q || normalizeForSearch(q).length === 0) return 0;
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  let total = 0;
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (trimmed.startsWith('```')) {
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) i += 1;
      i += 1;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      i += 1;
      continue;
    }
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      total += extractInlineCount(hMatch[2], q);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('>')) {
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        total += extractInlineCount(lines[i].trim().replace(/^>\s?/, ''), q);
        i += 1;
      }
      continue;
    }
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:|-]+\|?$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (r: string) =>
        r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      for (const h of parseRow(trimmed)) total += extractInlineCount(h, q);
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        for (const c of parseRow(lines[i])) total += extractInlineCount(c, q);
        i += 1;
      }
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        total += extractInlineCount(lines[i].trim().replace(/^[-*•]\s+/, ''), q);
        i += 1;
      }
      continue;
    }
    if (/^\d+[.)]\s+/.test(trimmed)) {
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        total += extractInlineCount(lines[i].trim().replace(/^\d+[.)]\s+/, ''), q);
        i += 1;
      }
      continue;
    }
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|```|>|[-*•]\s+|\d+[.)]\s+|\|)/.test(lines[i].trim())
    ) {
      pLines.push(lines[i].trim());
      i += 1;
    }
    total += extractInlineCount(pLines.join(' '), q);
  }
  return total;
}

interface SearchCtx {
  query: string;
  activeMatchIdx: number;
  counter: { count: number };
}

function renderTextWithSearch(text: string, keyPrefix: string, ctx: SearchCtx): React.ReactNode {
  if (!ctx.query) return text;
  const ranges = findNormalizedRanges(text, ctx.query);
  if (ranges.length === 0) return text;

  const out: React.ReactNode[] = [];
  let cursor = 0;
  for (let r = 0; r < ranges.length; r += 1) {
    const [start, end] = ranges[r];
    if (start > cursor) out.push(text.slice(cursor, start));
    const idx = ctx.counter.count;
    ctx.counter.count += 1;
    const isActive = idx === ctx.activeMatchIdx;
    out.push(
      <mark
        key={`${keyPrefix}-m-${r}`}
        data-reader-match-idx={idx}
        className={`reader-search-hit${isActive ? ' reader-search-hit-active' : ''}`}
      >
        {text.slice(start, end)}
      </mark>
    );
    cursor = end;
  }
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

function renderInline(text: string, keyPrefix: string, ctx: SearchCtx): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = new RegExp(INLINE_PATTERN.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${i}`}>
          {renderTextWithSearch(text.slice(lastIndex, match.index), `${keyPrefix}-t-${i}`, ctx)}
        </React.Fragment>
      );
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${i}`} className="font-bold text-[var(--text-primary)]">
          {renderInline(token.slice(2, -2), `${keyPrefix}-b-${i}`, ctx)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`${keyPrefix}-i-${i}`} className="italic opacity-90">
          {renderInline(token.slice(1, -1), `${keyPrefix}-i-${i}`, ctx)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${i}`}
          dir="auto"
          className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--divider)] text-[var(--accent)] text-[0.86em] font-mono align-baseline"
        >
          {renderTextWithSearch(token.slice(1, -1), `${keyPrefix}-c-${i}`, ctx)}
        </code>
      );
    } else if (token.startsWith('﴿') && token.endsWith('﴾')) {
      nodes.push(
        <span key={`${keyPrefix}-q-${i}`} className="reader-quran">
          {renderTextWithSearch(token, `${keyPrefix}-q-${i}`, ctx)}
        </span>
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
              {renderTextWithSearch(label, `${keyPrefix}-a-${i}`, ctx)}
            </a>
          );
        } else {
          nodes.push(
            <span
              key={`${keyPrefix}-ref-${i}`}
              className="inline-block px-2 py-0.5 mx-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[0.88em] font-semibold"
            >
              {renderTextWithSearch(label, `${keyPrefix}-ref-${i}`, ctx)}
            </span>
          );
        }
      } else {
        nodes.push(renderTextWithSearch(token, `${keyPrefix}-u-${i}`, ctx));
      }
    }
    lastIndex = match.index + token.length;
    i += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-end`}>
        {renderTextWithSearch(text.slice(lastIndex), `${keyPrefix}-end`, ctx)}
      </React.Fragment>
    );
  }
  return nodes;
}

const PROSE_TYPOGRAPHY: Record<
  ReaderFontSize,
  Record<ReaderLineSpacing, string>
> = {
  sm: {
    compact: 'text-[15px] leading-[1.7]',
    comfort: 'text-[15.5px] leading-[1.88]',
    airy: 'text-[15.5px] leading-[2.1]',
  },
  md: {
    compact: 'text-[17px] leading-[1.72]',
    comfort: 'text-[17.5px] leading-[1.92]',
    airy: 'text-[17.5px] leading-[2.16]',
  },
  lg: {
    compact: 'text-[19px] leading-[1.74]',
    comfort: 'text-[19.5px] leading-[1.95]',
    airy: 'text-[19.5px] leading-[2.2]',
  },
  xl: {
    compact: 'text-[21.5px] leading-[1.78]',
    comfort: 'text-[22px] leading-[2]',
    airy: 'text-[22.5px] leading-[2.25]',
  },
};

const AMIRI_PROSE_TYPOGRAPHY: Record<
  ReaderFontSize,
  Record<ReaderLineSpacing, string>
> = {
  sm: {
    compact: 'text-[18px] leading-[1.95]',
    comfort: 'text-[18.5px] leading-[2.15]',
    airy: 'text-[18.5px] leading-[2.38]',
  },
  md: {
    compact: 'text-[20px] leading-[2]',
    comfort: 'text-[20.5px] leading-[2.2]',
    airy: 'text-[20.5px] leading-[2.45]',
  },
  lg: {
    compact: 'text-[22px] leading-[2.05]',
    comfort: 'text-[23px] leading-[2.25]',
    airy: 'text-[23px] leading-[2.5]',
  },
  xl: {
    compact: 'text-[25px] leading-[2.1]',
    comfort: 'text-[26px] leading-[2.3]',
    airy: 'text-[26px] leading-[2.55]',
  },
};

export function MarkdownRenderer({
  content,
  fontSize = 'md',
  fontFamily = 'plex',
  lineSpacing = 'comfort',
  searchQuery = '',
  activeMatchIdx = 0,
}: {
  content: string;
  fontSize?: ReaderFontSize;
  fontFamily?: ReaderFontFamily;
  lineSpacing?: ReaderLineSpacing;
  searchQuery?: string;
  activeMatchIdx?: number;
}) {
  const sizeClass =
    fontFamily === 'amiri'
      ? AMIRI_PROSE_TYPOGRAPHY[fontSize][lineSpacing]
      : PROSE_TYPOGRAPHY[fontSize][lineSpacing];

  const cleanQuery = searchQuery.trim();
  const ctx: SearchCtx = {
    query: normalizeForSearch(cleanQuery).length > 0 ? cleanQuery : '',
    activeMatchIdx,
    counter: { count: 0 },
  };

  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let headingIdx = 0;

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
          className="my-5 p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--divider)] overflow-x-auto text-sm leading-7 font-mono text-[var(--text-primary)]"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${i}`}
          className="my-8 border-0 h-px bg-gradient-to-l from-transparent via-[var(--divider)] to-transparent"
        />
      );
      i += 1;
      continue;
    }

    // Heading (deterministic IDs matching extractTocHeadings)
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2];
      const headingId = `sec-${headingIdx}`;
      headingIdx += 1;

      if (level === 1) {
        blocks.push(
          <h1
            key={`h-${i}`}
            id={headingId}
            className="scroll-mt-8 text-[1.52em] font-bold text-[var(--accent)] mt-8 mb-4 leading-[1.45]"
          >
            {renderInline(text, `h-${i}`, ctx)}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={`h-${i}`}
            id={headingId}
            className="scroll-mt-8 text-[1.28em] font-bold text-[var(--text-primary)] mt-10 mb-4 pb-2.5 border-b border-[var(--divider)] leading-[1.45] flex items-center gap-2.5"
          >
            <span className="w-1.5 h-5 rounded-full bg-[var(--accent)] shrink-0" aria-hidden="true" />
            <span>{renderInline(text, `h-${i}`, ctx)}</span>
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3
            key={`h-${i}`}
            id={headingId}
            className="scroll-mt-8 text-[1.12em] font-bold text-[var(--accent)] mt-7 mb-2.5 leading-[1.5]"
          >
            {renderInline(text, `h-${i}`, ctx)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={`h-${i}`}
            id={headingId}
            className="scroll-mt-8 text-[1.03em] font-bold text-[var(--text-primary)] mt-5 mb-2 leading-[1.5]"
          >
            {renderInline(text, `h-${i}`, ctx)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Blockquote (auto-highlights exam callouts / warnings)
    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const isExamCallout = EXAM_CALLOUT_PATTERN.test(qLines[0] || '');
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className={`my-5 pr-5 pl-4 py-4 border-r-4 border-[var(--accent)] bg-[var(--accent-soft)] rounded-l-2xl rounded-r-md text-[var(--text-primary)] space-y-2 ${
            isExamCallout ? 'reader-callout-exam' : ''
          }`}
        >
          {qLines.map((ql, idx) => (
            <p key={idx} className="m-0">
              {renderInline(ql, `bq-${i}-${idx}`, ctx)}
            </p>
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
          className="my-6 overflow-x-auto rounded-2xl border border-[var(--divider)] bg-[var(--bg-card)] shadow-sm"
        >
          <table className="w-full text-right text-[0.94em] border-collapse">
            <thead className="bg-[var(--bg-surface)]">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="px-4 py-3 font-bold text-[var(--accent)] border-b border-[var(--divider)] whitespace-nowrap"
                  >
                    {renderInline(h, `th-${i}-${hi}`, ctx)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr
                  key={ri}
                  className="border-b border-[var(--divider)] last:border-b-0 even:bg-[var(--bg-surface)]/45 hover:bg-[var(--accent-soft)]/50 transition-colors"
                >
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-4 py-3 text-[var(--text-primary)] align-top">
                      {renderInline(cell, `td-${i}-${ri}-${ci}`, ctx)}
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
        <ul
          key={`ul-${i}`}
          className="my-4 pr-6 list-disc marker:text-[var(--accent)] space-y-2.5 text-[var(--text-primary)]"
        >
          {items.map((it, idx) => (
            <li key={idx} className="pl-1">
              {renderInline(it, `ul-${i}-${idx}`, ctx)}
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
        <ol
          key={`ol-${i}`}
          className="my-4 pr-6 list-decimal marker:text-[var(--accent)] marker:font-bold space-y-2.5 text-[var(--text-primary)]"
        >
          {items.map((it, idx) => (
            <li key={idx} className="pl-1">
              {renderInline(it, `ol-${i}-${idx}`, ctx)}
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
      <p key={`p-${i}`} className="my-3.5 text-[var(--text-primary)]">
        {renderInline(pLines.join(' '), `p-${i}`, ctx)}
      </p>
    );
  }

  return <div className={`space-y-1 break-words ${sizeClass}`}>{blocks}</div>;
}

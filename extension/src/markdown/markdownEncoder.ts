// Adapted from the user-provided Project-Flow Markdown converter.
import { Marked, Renderer } from 'marked';
import {
  FENCE_PATTERN,
  segmentByProtectedRegions,
  maskInlineVerbatim,
  MATH_CLOSE,
  MATH_OPEN,
  joinBrokenLinkTarget,
  joinBrokenLinkText,
} from './markdownRegions';

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const isRelativeUrl = (url: string) => /^(\/(?!\/)|\.{1,2}\/)/.test(url);

const fencePattern = FENCE_PATTERN;
const headingPattern = /^\s{0,3}#{1,6}\s+\S/;
const listPattern = /^\s{0,3}(?:[-+*]|\d+[.)])\s+/;
const blockquotePattern = /^\s{0,3}>\s?/;
const hrPattern = /^\s{0,3}(?:[-*_])(?:\s*[-*_]){2,}\s*$/;
const tableRowPattern = /^\s*\|(?:[^|\n]*\|)+\s*$/;
const inlineHeadingPattern = /([.!?。！？…])\s+(#{1,6}\s+\S)/g;
// A prose line glued to a table header ("benchmarks. | Charge group |").
// Anchored to line start with no pipe before the period, so mid-row
// ". |" sequences inside real table rows never match.
const inlineTablePattern = /^([^|\n]*[.!?。！？…])\s+(\|(?:[^|\n]*\|)+.*)$/;
const htmlBlockPattern = /^\s*<\/?[a-z][^>]*>\s*$/i;
const boldFieldPattern = /^\s*\*\*[^*\n]{1,80}:\*\*\s*\S.*$/;

const isFieldLikeLine = (line: string) => {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (
    fencePattern.test(trimmed) ||
    headingPattern.test(trimmed) ||
    listPattern.test(trimmed) ||
    blockquotePattern.test(trimmed) ||
    hrPattern.test(trimmed) ||
    tableRowPattern.test(trimmed) ||
    htmlBlockPattern.test(trimmed)
  ) {
    return false;
  }

  return boldFieldPattern.test(trimmed);
};

const pushBlankLine = (lines: string[]) => {
  if (!lines.length || lines[lines.length - 1] === '') return;
  lines.push('');
};

// A lone pipe line (e.g. "|" left after link cleanup) is junk, not a table.
// Table delimiters always contain dashes/colons, so keep those.
const isLonePipeJunk = (trimmed: string) => {
  if (!trimmed.includes('|')) return false;
  if (/[-:]/.test(trimmed)) return false;
  return /^[\s|\\]+$/.test(trimmed);
};

// A "[text]" line split from its "(url)" target across a line break —
// AI wraps long links this way. Join only when the paren opens a URL.
// --- Math protection ---
// Display math (\(\[ … \]\) / $$ … $$) is emitted as raw LaTeX. When its
// inner lines hit marked as Markdown, a lone "=" or "-" line becomes a
// setext heading underline and swallows the whole equation into <h1>/<h2>;
// "#"/">"/list markers corrupt it too. Shield the region so math always
// renders as literal text.
const escapeMathLine = (line: string): string => {
  const trimmed = line.trim();
  if (!trimmed) return line;
  // Setext underline / horizontal rule: only "=", "-", "_", "*".
  if (/^[=\-_*]+$/.test(trimmed)) {
    return line.replace(/^(\s*)([=\-_*]+)(\s*)$/, '$1\\$2$3');
  }
  // ATX heading.
  if (/^#{1,6}(?:\s|$)/.test(trimmed)) {
    return line.replace(/^(\s*)(#+)/, '$1\\$2');
  }
  // Blockquote.
  if (/^>/.test(trimmed)) {
    return line.replace(/^(\s*)(>)/, '$1\\$2');
  }
  return line;
};

const protectMathBlocks = (input: string): string => {
  const lines = input.split('\n');
  let inMath = false;
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!inMath && MATH_OPEN.test(trimmed)) {
        inMath = true;
        return line;
      }
      if (inMath && MATH_CLOSE.test(trimmed)) {
        inMath = false;
        return line;
      }
      return inMath ? escapeMathLine(line) : line;
    })
    .join('\n');
};

const needsBlankBefore = (trimmed: string) =>
  headingPattern.test(trimmed) ||
  listPattern.test(trimmed) ||
  blockquotePattern.test(trimmed) ||
  hrPattern.test(trimmed) ||
  tableRowPattern.test(trimmed);

// A line that already opens a block element. Blank lines are only needed
// when a block follows a *paragraph* — never between consecutive block
// lines (list↔list, quote↔quote, table↔table), otherwise tight lists turn
// into loose lists and marked wraps item text in <p>, splitting task
// checkboxes onto their own line.
const isBlockStart = (trimmed: string) =>
  !trimmed ||
  fencePattern.test(trimmed) ||
  headingPattern.test(trimmed) ||
  listPattern.test(trimmed) ||
  blockquotePattern.test(trimmed) ||
  hrPattern.test(trimmed) ||
  tableRowPattern.test(trimmed) ||
  htmlBlockPattern.test(trimmed);

// --- Table repair (root cause of broken AI-generated tables) ---
// marked's GFM table parser silently rejects a table when the delimiter
// row is missing or its column count mismatches the header. AI output
// frequently has exactly that (|---|---| with wrong column count), so the
// whole block degrades into pipe-filled paragraphs. Repair the block
// structurally instead of hoping the input is well-formed.
const splitTableCells = (trimmed: string): string[] => {
  let s = trimmed.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|');
};

const isDelimiterCell = (cell: string) => /^\s*:?-{1,}:?\s*$/.test(cell);

const isDelimiterLine = (trimmed: string) => {
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitTableCells(trimmed);
  return cells.length > 0 && cells.every(isDelimiterCell);
};

const buildDelimiterLine = (colCount: number) => `| ${Array(colCount).fill('---').join(' | ')} |`;

const repairTableRegion = (region: string[]): string[] => {
  // AI output often hard-wraps long table rows across physical lines.
  // A line that does not start a new row is a continuation of the
  // previous unbalanced row — join it back before cell parsing,
  // otherwise one logical row shatters into several broken rows.
  const rows: string[] = [];
  for (const line of region) {
    const t = line.trim();
    if (isDelimiterLine(t) || t.startsWith('|') || rows.length === 0) {
      rows.push(t);
      continue;
    }
    const prev = rows[rows.length - 1];
    // Merge a following line into an unfinished leading-pipe row.
    // prevWrap (missing closing pipe) always merges, whatever comes next.
    // A balanced row only absorbs an unbalanced bare continuation.
    // Balanced + balanced stays separate rows (a complete bare line is
    // a row, not a fragment — widening the whole table for it would be
    // worse than an extra row), delimiters never merge, and bare-form
    // tables ("A | B") never merge.
    const prevIsRow = !isDelimiterLine(prev) && prev.trimStart().startsWith('|');
    const prevWrap = prevIsRow && !prev.trimEnd().endsWith('|');
    const curBalanced = t.trimEnd().endsWith('|');
    if (!isDelimiterLine(t) && prevIsRow && (prevWrap || !curBalanced)) {
      rows[rows.length - 1] = `${prev} ${t}`;
    } else {
      rows.push(t);
    }
  };

  // Skip a leading delimiter line if the region starts with one
  // (e.g. a table whose header was swallowed elsewhere): treat the
  // first non-delimiter line as the header.
  let head = 0;
  while (head < rows.length && isDelimiterLine(rows[head].trim())) head++;
  const headerCells = head < rows.length ? splitTableCells(rows[head]).map((c) => c.trim()) : [];

  let rowStart = head + 1;
  let delimiterAlignment: string[] | null = null;
  if (rows.length > rowStart && isDelimiterLine(rows[rowStart].trim())) {
    const delimiterCells = splitTableCells(rows[rowStart]);
    if (delimiterCells.length === headerCells.length) {
      delimiterAlignment = delimiterCells.map((c) => {
        const t = c.trim();
        const left = t.startsWith(':');
        const right = t.endsWith(':');
        if (left && right) return 'center';
        if (right) return 'right';
        return 'left';
      });
    }
    rowStart++;
  }

  const bodyRows: string[][] = [];
  for (let k = rowStart; k < rows.length; k++) {
    const t = rows[k].trim();
    if (isDelimiterLine(t)) continue;
    if (isLonePipeJunk(t)) continue;
    bodyRows.push(splitTableCells(t).map((c) => c.trim()));
  }

  if (headerCells.length === 0) return region;

  let colCount = headerCells.length;
  const hasNonEmptyExtra = bodyRows.some(
    (row) => row.length > colCount && row.slice(colCount).some((c) => c)
  );
  if (hasNonEmptyExtra) {
    colCount = Math.max(colCount, ...bodyRows.map((row) => row.length));
  }

  const pad = (cells: string[]) => {
    const next = [...cells];
    while (next.length < colCount) next.push('');
    return next.slice(0, colCount);
  };

  const header = pad(headerCells);
  let delimiter: string;
  if (delimiterAlignment && delimiterAlignment.length === colCount) {
    // Keep the author's alignment intent (:---, ---:, :-:).
    const cells = delimiterAlignment.map((align) =>
      align === 'center' ? ':---:' : align === 'right' ? '---:' : '---'
    );
    delimiter = `| ${cells.join(' | ')} |`;
  } else {
    delimiter = buildDelimiterLine(colCount);
  }

  const result: string[] = [`| ${header.join(' | ')} |`, delimiter];
  for (const row of bodyRows) result.push(`| ${pad(row).join(' | ')} |`);
  return result;
};

// A table row-ish line: contains at least one pipe separator.
// Leading-pipe form ("| a | b |") always qualifies; bare form
// ("a | b") requires 2+ cells with a non-empty first cell so that
// single-pipe prose ("a |") is never treated as a table.
const isTableRowLike = (trimmed: string) => {
  if (!trimmed.includes('|')) return false;
  if (isDelimiterLine(trimmed)) return true;
  if (trimmed.startsWith('|')) {
    const cells = splitTableCells(trimmed);
    return cells.length >= 1;
  }
  const cells = splitTableCells(trimmed);
  return cells.length >= 2 && cells[0].trim() !== '';
};

const repairTableBlocks = (lines: string[]): string[] => {
  const output: string[] = [];
  let inFence = false;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (fencePattern.test(trimmed)) {
      inFence = !inFence;
      output.push(line);
      i++;
      continue;
    }
    if (!inFence && isTableRowLike(trimmed)) {
      const region: string[] = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        if (fencePattern.test(t) || !t) break;
        if (isTableRowLike(t)) {
          region.push(lines[i]);
          i++;
          continue;
        }
        // A wrapped tail fragment may carry only its closing pipe
        // ("…conditions. |") — single cell, not row-like on its own.
        // Join it when already inside a region; it can never START one,
        // so stray prose ending with "|" stays untouched.
        if (t.endsWith('|') && region.length > 0 && !isBlockStart(t)) {
          region.push(lines[i]);
          i++;
          continue;
        }
        // A hard-wrapped continuation line may contain no pipe at all.
        // Absorb it only as the tail of an unfinished leading-pipe row
        // (missing closing pipe) when the next line continues the table
        // and it is not itself a block start — otherwise following prose
        // would be swallowed into the table. Blank lines end the region.
        const last = region.length ? region[region.length - 1].trim() : '';
        const nxt = i + 1 < lines.length ? lines[i + 1].trim() : '';
        if (
          region.length > 0 &&
          last.startsWith('|') &&
          !last.endsWith('|') &&
          !isBlockStart(t) &&
          isTableRowLike(nxt)
        ) {
          region.push(lines[i]);
          i++;
          continue;
        }
        break;
      }
      // A single pipe line without a delimiter is prose, not a table
      // (e.g. "Eat 5 | a day keeps healthy."). Only repair blocks that
      // have a delimiter line or at least a header + one row.
      if (region.length >= 2 || region.some((line) => isDelimiterLine(line.trim()))) {
        output.push(...repairTableRegion(region));
      } else {
        output.push(...region);
      }
      continue;
    }
    output.push(line);
    i++;
  }
  return output;
};

const splitInlineBlocks = (input: string) => {
  // Fence-aware: "# comments" inside code blocks stay untouched.
  const lines = input.split('\n');
  // Pre-scan table regions: mid-region lines (wrapped row fragments)
  // must not be re-split — only a region's first line may separate
  // glued prose ("benchmarks. | header | ...").
  const regionInner = new Set<number>();
  {
    let scanFence = false;
    let i = 0;
    while (i < lines.length) {
      const t = lines[i].trim();
      if (fencePattern.test(t)) {
        scanFence = !scanFence;
        i++;
        continue;
      }
      if (!scanFence && isTableRowLike(t)) {
        i++; // first line of the region stays splittable
        while (i < lines.length) {
          const u = lines[i].trim();
          if (fencePattern.test(u) || !u) break;
          if (!isTableRowLike(u)) break;
          regionInner.add(i);
          i++;
        }
        continue;
      }
      i++;
    }
  }
  let inFence = false;
  return lines
    .map((line, index) => {
      if (fencePattern.test(line.trim())) {
        inFence = !inFence;
        return line;
      }
      if (inFence || regionInner.has(index)) return line;
      // "...rate plans. ## 3. Article Body" → heading on its own line.
      let next = line.replace(inlineHeadingPattern, '$1\n\n$2');
      // "...benchmarks. | Charge group | ..." → table header on its own line.
      next = next.replace(inlineTablePattern, '$1\n\n$2');
      return next;
    })
    .join('\n');
};

const normalizeMarkdownStructure = (input: string) => {
  const joined = splitInlineBlocks(
    joinBrokenLinkTarget(joinBrokenLinkText(protectMathBlocks(input.replace(/\r\n?/g, '\n'))))
  );
  const repaired = repairTableBlocks(joined.split('\n'));
  const lines = repaired;
  const output: string[] = [];
  let inFence = false;

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (fencePattern.test(trimmed)) {
      inFence = !inFence;
      output.push(line);
      return;
    }

    if (!inFence && isLonePipeJunk(trimmed)) return;

    // Setext underlines: a line of only "=" (any count) or "-" (1-2, since
    // 3+ is an HR or stripped by the separator rule) turns the preceding
    // paragraph into <h1>/<h2>. Such lines in AI output are math operators
    // or stray dashes, never intentional headings — escape them so the
    // content stays literal text.
    if (!inFence && /^\s*(=+|-{1,2})\s*$/.test(trimmed)) {
      output.push(line.replace(/=/g, '\\=').replace(/-/g, '\\-'));
      return;
    }

    // Headings / tables / lists stuck right after a paragraph
    // (e.g. "...rate plans. ## 3. Article Body") are not parsed by
    // marked without a separating blank line — insert one, but only
    // after paragraph text so tight lists stay tight.
    // Table blocks (header + delimiter + rows) get blank lines around them.
    if (!inFence && trimmed && needsBlankBefore(trimmed)) {
      const prev = output.length ? output[output.length - 1].trim() : '';
      if (prev && !isBlockStart(prev)) pushBlankLine(output);
    }

    if (!inFence && isFieldLikeLine(line)) {
      pushBlankLine(output);
      output.push(line);

      const nextLine = lines[index + 1];
      if (nextLine && nextLine.trim()) {
        pushBlankLine(output);
      }
      return;
    }

    output.push(line);

    // Blank line after a table block ends so the next paragraph
    // doesn't merge into the table.
    if (!inFence && tableRowPattern.test(trimmed)) {
      const nextLine = lines[index + 1];
      if (nextLine && nextLine.trim() && !tableRowPattern.test(nextLine.trim())) {
        pushBlankLine(output);
      }
      return;
    }

    // Blank line after a list ends so a following paragraph doesn't get
    // absorbed into the last item. Indented lines are continuations and
    // block-start lines already terminate the list, so leave those alone.
    if (!inFence && listPattern.test(trimmed)) {
      const nextLine = lines[index + 1];
      if (
        nextLine &&
        nextLine.trim() &&
        !/^\s/.test(nextLine) &&
        !isBlockStart(nextLine.trim())
      ) {
        pushBlankLine(output);
      }
    }
  });

  return output.join('\n');
};

const safeUrl = (raw: string | null | undefined, kind: 'link' | 'image' = 'link'): string | null => {
  const url = (raw || '').trim();
  if (!url) return null;
  if (url.startsWith('#')) return url;
  if (/^(https?:|mailto:|tel:)/i.test(url)) return url;
  if (kind === 'image' && /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+$/i.test(url)) return url;
  if (isRelativeUrl(url)) return url;
  return null;
};

const renderer = new Renderer();
renderer.link = function ({href, title, tokens}) {
  const text = this.parser.parseInline(tokens);
  const url = safeUrl(href, 'link');
  if (!url) return text;
  return `<a href="${escapeHtml(url)}"${title ? ` title="${escapeHtml(title)}"` : ''}${/^https?:/i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
};
renderer.image = ({href, title, text}) => {
  const url = safeUrl(href, 'image');
  return url ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(text)}"${title ? ` title="${escapeHtml(title)}"` : ''}>` : escapeHtml(text);
};
// Only renderer-generated markup reaches the DOM; input HTML stays visible text.
renderer.html = ({text}) => escapeHtml(text);
const parser = new Marked({gfm: true, breaks: false, renderer});
parser.use({extensions: [
  {name:'literalMathBlock',level:'block',start(src){return src.search(/^(?:\\\[|\$\$)\s*$/m)},
   tokenizer(src){const match=/^(\$\$|\\\[)[ \t]*\n[\s\S]*?(?:\n(?:\$\$|\\\])[ \t]*(?:\n|$)|$)/.exec(src);if(match)return {type:'literalMathBlock',raw:match[0],text:match[0].trimEnd()}},
   renderer(token){return `<pre class="math-literal">${escapeHtml(token.text as string)}</pre>\n`}},
  {name:'literalMathInline',level:'inline',start(src){return src.search(/\$[^$\n]|\\\(/)},
   tokenizer(src){const match=/^(?:\$[^$\n]+\$|\\\([^\n]*?\\\))/.exec(src);if(match)return {type:'literalMathInline',raw:match[0],text:match[0]}},
   renderer(token){return escapeHtml(token.text as string)}}
]});
export const markdownToHtml = (raw: string): string => {
  const normalized = segmentByProtectedRegions(raw.replace(/\r\n?/g, '\n')).map(region => {
    if (!region.active) return region.text;
    const {masked, restore} = maskInlineVerbatim(region.text);
    return restore(normalizeMarkdownStructure(masked));
  }).join('\n').trim();
  return normalized ? (parser.parse(normalized, {async:false}) as string).trim() : '';
};

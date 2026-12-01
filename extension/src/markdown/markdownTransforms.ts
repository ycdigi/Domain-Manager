// Adapted from the user-provided Project-Flow cleanup rules.
import {
  joinBrokenLinkTarget,
  joinBrokenLinkText,
  transformOutsideInline,
  segmentByProtectedRegions,
} from './markdownRegions';

export interface RegexRule {
  id: string;
  name: string;
  description: string;
  pattern: string;
  replacement: string;
  flags: string;
  enabled: boolean;
}

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------

// A thematic break / setext-adjacent separator line. Covers -, *, _ forms.
const MARKDOWN_SEPARATOR_PATTERN = String.raw`^\s*(?:-{3,}|\*{3,}|_{3,})\s*$\n?`;

// Domain-style anchor text (orf.od.nih, pjm|my.site, eia) — never Chinese,
// never spaces. Used to strip machine-scraped reference links.
const DOMAIN_ANCHOR_LINK_PATTERN =
  String.raw`\[(?![^\]]*[\u4e00-\u9fff])(?![^\]]*\s{2,})[A-Za-z0-9-|]{2,}(?:\.[A-Za-z0-9-|]+)*\s*\]\((https?:\/\/[^)]+)\)`;

// A reference-style link definition line: [1]: https://…
const REFERENCE_DEFINITION_PATTERN = String.raw`^\s*\[[^\]]{1,60}\]:\s*\S+.*$\n?`;

// Perplexity / S3 scraper upload links (Markdown or bare).
const PPL_UPLOAD_PATTERN = String.raw`(?:\[[^\]]*\]\()?https?:\/\/[^\s)]*ppl-ai-file-upload\.s3[^\s)]*\)?`;

// Legacy helper kept for paste-time separator stripping; fence/math safe.
export const stripMarkdownSeparators = (input: string) =>
  segmentByProtectedRegions(input)
    .map((seg) =>
      seg.active ? seg.text.replace(new RegExp(MARKDOWN_SEPARATOR_PATTERN, 'gm'), '') : seg.text
    )
    .join('\n');

// ---------------------------------------------------------------------------
// Rule factory helpers
// ---------------------------------------------------------------------------
export const createRegexRule = (): RegexRule => ({
  id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  name: '',
  description: '',
  pattern: '',
  replacement: '',
  flags: 'g',
  enabled: true,
});

const normalizeRule = (rule: Partial<RegexRule>): RegexRule => ({
  id: rule.id || createRegexRule().id,
  name: rule.name || '',
  description: rule.description || '',
  pattern: rule.pattern || '',
  replacement: rule.replacement || '',
  flags: typeof rule.flags === 'string' ? rule.flags : 'g',
  enabled: typeof rule.enabled === 'boolean' ? rule.enabled : true,
});

const rule = (
  id: string,
  name: string,
  description: string,
  pattern: string,
  replacement: string,
  flags = 'g',
  enabled = true
): Partial<RegexRule> => ({ id, name, description, pattern, replacement, flags, enabled });

// ---------------------------------------------------------------------------
// Default rule chain
// ---------------------------------------------------------------------------
// Ordered by pipeline stage. Earlier stages remove noise so later stages match
// cleanly: structure → references/links → text tidy → (off) heading guesses.
export const defaultRegexRules: RegexRule[] = [
  // --- Stage 1: structure -------------------------------------------------
  rule(
    'rule-remove-markdown-separators',
    '清理分割线',
    '删除单独成行的 --- / *** / ___ 分割线，避免正文残留无意义分隔符。代码块与公式区不处理。',
    MARKDOWN_SEPARATOR_PATTERN,
    '',
    'gm'
  ),
  rule(
    'rule-remove-ai-scaffold-headers',
    '清理 AI 文档开头',
    '仅当 Page Title → Meta Description → Article Body 按顺序完整出现在文档开头时，删除从开头到 Article Body 标记行的整个开头部（含标题与描述正文）；缺任一、顺序错、不在开头则不动。兼容有无数字编号、# 层级、加粗与大小写。',
    String.raw`(?<![\s\S])(?:[ \t]*\r?\n)*^[ \t]*(?:#{1,6}[ \t]*\d*[.)]?[ \t]*|\*{2}[ \t]*\d*[.)]?[ \t]*|\d{1,2}[.)][ \t]*)Page[ \t]+Title[ \t]*:?[ \t]*(?:\*{2}[ \t]*)?$\r?\n[\s\S]*?^[ \t]*(?:#{1,6}[ \t]*\d*[.)]?[ \t]*|\*{2}[ \t]*\d*[.)]?[ \t]*|\d{1,2}[.)][ \t]*)Meta[ \t]+Description[ \t]*:?[ \t]*(?:\*{2}[ \t]*)?$\r?\n[\s\S]*?^[ \t]*(?:#{1,6}[ \t]*\d*[.)]?[ \t]*|\*{2}[ \t]*\d*[.)]?[ \t]*|\d{1,2}[.)][ \t]*)Article[ \t]+Body[ \t]*:?[ \t]*(?:\*{2}[ \t]*)?$\r?\n?`,
    '',
    'gmi'
  ),

  // --- Stage 2: references & links ---------------------------------------
  rule(
    'rule-remove-ppl-upload-links',
    '删除 PPL/S3 抓取链接',
    '删除 Perplexity 等工具生成的 S3 上传文件链接（Markdown 形式与裸链接）。',
    PPL_UPLOAD_PATTERN,
    '',
    'gi'
  ),
  rule(
    'rule-remove-domain-anchor-links',
    '删除域名式锚文本外链',
    '删除锚文本呈域名或纯英文品牌串的 Markdown 外链（含多级域名、竖线分隔形式），保留中文锚文本、型号编号与普通正文。',
    DOMAIN_ANCHOR_LINK_PATTERN,
    '',
    'g'
  ),
  rule(
    'rule-remove-markdown-citation-links',
    '删除编号引用链接',
    '删除 [1](https://…) 形式的编号引用链接，避免残留机器抓取引用。',
    String.raw`\[(\d{1,3})\]\((https?:\/\/[^)]+)\)`,
    '',
    'g'
  ),
  rule(
    'rule-remove-reference-definitions',
    '删除引用定义行',
    '删除 [1]: https://… 形式的引用定义行，常见于 AI 抓取文档末尾。',
    REFERENCE_DEFINITION_PATTERN,
    '',
    'gm'
  ),
  rule(
    'rule-remove-isolated-citations',
    '删除孤立引用编号',
    '删除正文中残留的孤立引用编号，如 [22]。',
    String.raw`\[(\d{1,3})\]`,
    '',
    'g'
  ),
  rule(
    'rule-remove-web-citation-space',
    '删除 Web 引用（前带空格）',
    '删除正文中前面带空格的 [web:15] 之类引用标记，仅收行内空格、不跨行。',
    String.raw`[ \t]+\[web:\d+\]`,
    '',
    'g'
  ),
  rule(
    'rule-remove-web-citation-inline',
    '删除 Web 引用（连续标记）',
    '删除类似 [web:16][web:17] 的连续 Web 引用标记。',
    String.raw`(?:\[web:\d+\])+`,
    '',
    'g'
  ),

  // --- Stage 3: text tidy -------------------------------------------------
  rule(
    'rule-tidy-link-remnant-punct',
    '收尾链接残留标点',
    '清理删除外链后残留的空格+标点，例如句末多余空格。只收行内空格，不动正常内链、表格竖线与段落换行。',
    String.raw`[ \t]+([.,;；，。、])`,
    '$1',
    'g'
  ),
  rule(
    'rule-tidy-sentence-double-space',
    '收尾多余空格',
    '删除外链后句号后的多余空格，避免出现两个空格。只处理行内空格，永不断行、不合并段落。',
    String.raw`([.!?。！？])[ \t]{2,}(?=[A-Z#|\n])`,
    '$1 ',
    'g'
  ),
  // Deleting links, citations and reference definitions leaves the spaces
  // that surrounded them behind. Without these two rules a removed citation
  // renders as "Cite  and" and every stripped sentence ends with a dangling
  // space before the block tag.
  rule(
    'rule-collapse-multi-space',
    '合并连续多余空格',
    '把行内连续 2 个及以上的空格合并为 1 个，清除删除外链/引用后残留的空洞。代码块、行内代码与公式区不处理。',
    String.raw`[ \t]{2,}`,
    ' ',
    'g'
  ),
  rule(
    'rule-strip-trailing-space',
    '清除行尾空格',
    '删除每行末尾的多余空格，清除删除外链/引用后残留的行尾空白。代码块、行内代码与公式区不处理。',
    String.raw`[ \t]+$`,
    '',
    'gm'
  ),

  // --- Stage 4: heading heuristics (OFF by default) -----------------------
  // AI output marks real headings with "#". Guessing promotes ordinary
  // paragraphs into headings — the exact regression this chain avoids.
  rule(
    'rule-title-trailing-space-to-h3',
    '尾随空格转 H3 标题',
    '默认关闭：会把以两个及以上空格结尾的普通段落误判为标题。仅在确认文档需要该启发式时手动开启。',
    String.raw`^(?![#>\-*])(?!.*[:.!?。！？]$)([A-Z][A-Za-z0-9&()/',:;\- ]{3,90}?)\s{2,}$`,
    '### $1',
    'gm',
    false
  ),
  rule(
    'rule-title-plus-blank-to-h3',
    '标题 + 空行转 H3',
    '默认关闭：会把“无句末标点的段落行 + 空行 + 大写开头”的普通段落误判为标题。仅在确认文档需要该启发式时手动开启。',
    String.raw`^(?![#>\-*])(?!.*[:.!?。！？]$)([A-Z][A-Za-z0-9&()/',:;\- ]{3,90})\n{2}(?=[A-Z])`,
    '### $1\n\n',
    'gm',
    false
  ),
  rule(
    'rule-capitalized-short-line-to-h3',
    '首字母大写短行转 H3',
    '默认关闭：会把 Title Case 普通段落误判为标题。仅在确认文档需要该启发式时手动开启。',
    String.raw`^(?![#>\-*])(?!.*[:.!?。！？]$)([A-Z][A-Za-z0-9'’()\-]+(?:\s+[A-Z][A-Za-z0-9'’()\-]+){1,7})$`,
    '### $1',
    'gm',
    false
  ),
  rule(
    'rule-numbered-line-to-h3',
    '数字编号标题转 H3',
    '默认关闭：AI 文档中的编号行通常是有序列表。如需把孤立编号行转标题可手动开启（仅前后都是空行的单行生效）。',
    String.raw`(?:(?<![\s\S])|(\n[ \t]*\r?\n))(\d+(?:\.\d+)?[.)]?\s+[A-Z][^\n]{2,90})$(?=(?:\r?\n[ \t]*(?:\r?\n|$))|(?![\s\S]))`,
    '$1### $2',
    'gm',
    false
  ),

  // --- Stage 5: optional final cleanup (OFF by default) -------------------
  rule(
    'rule-remove-markdown-bold',
    '删除 Markdown 加粗',
    '删除 **text** 加粗标记，仅保留正文内容。',
    String.raw`\*\*([^*]+)\*\*`,
    '$1',
    'g',
    false
  ),
  rule(
    'rule-remove-html-tags',
    '删除 HTML 标签',
    '删除所有 HTML 标签，仅保留文本内容。',
    String.raw`<[^>]+>`,
    '',
    'g',
    false
  ),
  rule(
    'rule-collapse-blank-lines',
    '删除多余空行',
    '将 3 个或以上连续空行压缩为 2 个，适合正文最终清洗。',
    String.raw`\n{3,}`,
    '\n\n',
    'g',
    false
  ),
].map(normalizeRule);

export const cloneRegexRules = (rules: RegexRule[] = defaultRegexRules): RegexRule[] =>
  rules.map((item) => normalizeRule(item));

// ---------------------------------------------------------------------------
// A saved chain is authoritative: preserve order, deletion and explicit flags.
export const hydrateRegexRules = (value: unknown, fallback: RegexRule[] = defaultRegexRules): RegexRule[] => {
  if (!Array.isArray(value)) return cloneRegexRules(fallback);
  return value.filter((item) => item && typeof item === 'object').map((item) => normalizeRule(item));
};

export const moveRegexRule = (rules: RegexRule[], fromIndex: number, toIndex: number): RegexRule[] => {
  if (toIndex < 0 || toIndex >= rules.length || fromIndex === toIndex) return rules;
  const next = [...rules];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
};

// Apply the rule chain to active regions only. Fenced code and display math
// pass through verbatim; inline code and inline math are masked within active
// text so no rule can rewrite them.
export const applyRegexRules = (input: string, rules: RegexRule[]) => {
  const enabledRules = rules.filter((rule) => rule.enabled && rule.pattern);
  return segmentByProtectedRegions(input)
    .map((segment) => {
      if (!segment.active) return segment.text;
      return transformOutsideInline(segment.text, (text) => {
      const prepared = joinBrokenLinkTarget(joinBrokenLinkText(text));
      return enabledRules.reduce((output, currentRule) => {
        try {
          return output.replace(new RegExp(currentRule.pattern, currentRule.flags), currentRule.replacement);
        } catch {
          return output;
        }
      }, prepared);
      });
    })
    .join('\n');
};

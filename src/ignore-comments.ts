// ─────────────────────────────────────────────────────────────────────────────
// Inline ignore-comment parser
//
// Supports two directives:
//   # eco-lint-disable rule-id          ← disables for current line
//   # eco-lint-disable-next-line rule-id ← disables for next line
//   # eco-lint-disable-file rule-id      ← disables for entire file
// ─────────────────────────────────────────────────────────────────────────────

export interface IgnoreDirectives {
  /** Lines suppressed for the whole file: Set<ruleId> */
  fileLevel: Set<string>;
  /** Per-line suppressions: Map<line, Set<ruleId>> */
  lineLevel: Map<number, Set<string>>;
}

const DISABLE_RE         = /(?:#|\/\/)\s*eco-lint-disable\s+(.+)/i;
const DISABLE_NEXT_RE    = /(?:#|\/\/)\s*eco-lint-disable-next-line\s+(.+)/i;
const DISABLE_FILE_RE    = /(?:#|\/\/)\s*eco-lint-disable-file\s+(.+)/i;

function parseRuleList(raw: string): string[] {
  return raw.split(/[\s,]+/).map(r => r.trim()).filter(Boolean);
}

/**
 * Parse ignore directives from file content.
 * Called once per file before running rules.
 */
export function parseIgnoreDirectives(content: string): IgnoreDirectives {
  const lines = content.split(/\r?\n/);
  const fileLevel = new Set<string>();
  const lineLevel = new Map<number, Set<string>>();

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1; // 1-based
    const line = lines[i];

    // eco-lint-disable-file (affects whole file)
    const fileMatch = line.match(DISABLE_FILE_RE);
    if (fileMatch) {
      parseRuleList(fileMatch[1]).forEach(r => fileLevel.add(r));
      continue;
    }

    // eco-lint-disable-next-line (affects next line)
    const nextMatch = line.match(DISABLE_NEXT_RE);
    if (nextMatch) {
      const rules = parseRuleList(nextMatch[1]);
      const targetLine = lineNum + 1;
      if (!lineLevel.has(targetLine)) lineLevel.set(targetLine, new Set());
      rules.forEach(r => lineLevel.get(targetLine)!.add(r));
      continue;
    }

    // eco-lint-disable (affects current line, inline)
    const inlineMatch = line.match(DISABLE_RE);
    if (inlineMatch) {
      const rules = parseRuleList(inlineMatch[1]);
      if (!lineLevel.has(lineNum)) lineLevel.set(lineNum, new Set());
      rules.forEach(r => lineLevel.get(lineNum)!.add(r));
    }
  }

  return { fileLevel, lineLevel };
}

/**
 * Returns true if a finding should be suppressed given the ignore directives.
 */
export function isSuppressed(
  ruleId: string,
  line: number | undefined,
  directives: IgnoreDirectives
): boolean {
  if (directives.fileLevel.has(ruleId)) return true;
  if (line !== undefined) {
    const lineRules = directives.lineLevel.get(line);
    if (lineRules?.has(ruleId)) return true;
  }
  return false;
}

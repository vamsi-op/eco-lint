// ─────────────────────────────────────────────────────────────────────────────
// Python requirements.txt parser
// ─────────────────────────────────────────────────────────────────────────────

export interface PythonRequirement {
  /** Original line in the file */
  raw: string;
  /** Package name (lowercased) */
  name: string;
  /** Version specifier string, e.g. "==1.2.3" or ">=2.0" */
  version: string | null;
  /** Whether the version is pinned exactly (e.g. ==1.2.3) */
  isPinned: boolean;
  /** 1-based line number */
  line: number;
}

/**
 * Parse a requirements.txt file into a list of requirements.
 * Handles:
 *   package==1.2.3
 *   package>=1.0,<2.0
 *   package          (unpinned)
 *   -r other.txt     (recursive includes — skipped)
 *   # comments       (skipped)
 */
export function parseRequirements(content: string): PythonRequirement[] {
  const lines = content.split(/\r?\n/);
  const requirements: PythonRequirement[] = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    const lineNum = i + 1;

    // Skip blanks, comments, options flags
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('-')) continue;

    // Strip inline comment
    const withoutComment = trimmed.split('#')[0].trim();
    if (!withoutComment) continue;

    // Split name from version specifier
    // e.g. "numpy==1.24.0", "flask>=2.0", "requests"
    const match = withoutComment.match(/^([A-Za-z0-9_.\-\[\]]+)\s*([=><!~^].+)?$/);
    if (!match) continue;

    const name = match[1].toLowerCase().replace(/\[.+\]$/, ''); // strip extras
    const version = match[2]?.trim() ?? null;
    const isPinned = !!version && version.startsWith('==');

    requirements.push({ raw, name, version, isPinned, line: lineNum });
  }

  return requirements;
}

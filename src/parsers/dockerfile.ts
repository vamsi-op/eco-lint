// ─────────────────────────────────────────────────────────────────────────────
// Dockerfile parser
// ─────────────────────────────────────────────────────────────────────────────

export interface DockerInstruction {
  /** Instruction name, uppercased (e.g. "FROM", "RUN", "COPY") */
  name: string;
  /** The rest of the line after the instruction keyword */
  args: string;
  /** 1-based line number in the original file */
  line: number;
}

/**
 * Parse a Dockerfile into a list of instructions, stripping comments and
 * handling line continuations (backslash at end of line).
 */
export function parseDockerfile(content: string): DockerInstruction[] {
  const instructions: DockerInstruction[] = [];
  const lines = content.split(/\r?\n/);

  let i = 0;
  while (i < lines.length) {
    let rawLine = lines[i];
    const startLine = i + 1; // 1-based

    // Skip blank lines and comments
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      i++;
      continue;
    }

    // Handle line continuations
    let combined = rawLine;
    while (combined.trimEnd().endsWith('\\') && i + 1 < lines.length) {
      combined = combined.trimEnd().slice(0, -1) + ' ';
      i++;
      combined += lines[i];
    }

    combined = combined.trim();

    // Match instruction keyword
    const match = combined.match(/^([A-Z]+)\s*(.*)/s);
    if (match) {
      instructions.push({
        name: match[1],
        args: match[2].trim(),
        line: startLine,
      });
    }

    i++;
  }

  return instructions;
}

/** Extract the base image name from a FROM instruction argument */
export function parseFromImage(args: string): { image: string; tag: string; alias: string | null } {
  // FROM <image>[:<tag>] [AS <alias>]
  const asMatch = args.match(/^(.*?)\s+AS\s+(\S+)$/i);
  const imageStr = asMatch ? asMatch[1].trim() : args.trim();
  const alias = asMatch ? asMatch[2] : null;

  const colonIdx = imageStr.lastIndexOf(':');
  if (colonIdx > 0 && colonIdx !== imageStr.indexOf('/')) {
    return { image: imageStr.slice(0, colonIdx), tag: imageStr.slice(colonIdx + 1), alias };
  }
  return { image: imageStr, tag: 'latest', alias };
}

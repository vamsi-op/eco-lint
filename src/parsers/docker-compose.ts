// ─────────────────────────────────────────────────────────────────────────────
// Docker Compose parser
// ─────────────────────────────────────────────────────────────────────────────

import yaml from 'js-yaml';

export interface ComposeService {
  image?: string;
  build?: string | { context?: string; dockerfile?: string };
  privileged?: boolean;
  restart?: string;
  deploy?: {
    resources?: {
      limits?: { cpus?: string; memory?: string };
      reservations?: { cpus?: string; memory?: string };
    };
  };
  mem_limit?: string;
  cpus?: string | number;
  environment?: Record<string, string> | string[];
  volumes?: string[];
  ports?: string[];
  [key: string]: unknown;
}

export interface ComposeFile {
  version?: string;
  services?: Record<string, ComposeService>;
  [key: string]: unknown;
}

/**
 * Parse a docker-compose.yml file. Returns null if parsing fails.
 */
export function parseDockerCompose(content: string): ComposeFile | null {
  try {
    return yaml.load(content) as ComposeFile;
  } catch {
    return null;
  }
}

/** Check if a service has resource limits set (old or new format) */
export function hasResourceLimits(service: ComposeService): boolean {
  if (service.mem_limit) return true;
  if (service.cpus) return true;
  if (service.deploy?.resources?.limits) return true;
  return false;
}

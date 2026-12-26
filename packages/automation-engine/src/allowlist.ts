import { DEFAULT_LABORATORY_URL } from '@lexion/contracts';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/** Origins the Laboratory automation sandbox accepts when no override is supplied. */
export const DEFAULT_ALLOWED_ORIGINS: readonly string[] = [
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

/**
 * Normalises a URL or origin string to its serialized origin.
 * Returns null for anything that is not a plain http(s) origin, so callers fail closed.
 */
export function normalizeOrigin(input: string): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 300) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null;
  if (url.username || url.password) return null;
  if (url.origin === 'null' || !url.hostname) return null;
  const normalized = url.origin.toLowerCase().replace(/\/$/, '');
  return normalized;
}

export interface OriginAllowlist {
  readonly origins: ReadonlySet<string>;
  isAllowed(originOrUrl: string): boolean;
  assertAllowed(originOrUrl: string): string | null;
  describe(): string[];
}

export interface OriginAllowlistOptions {
  /** Extra origins (for example an explicit build-time Laboratory origin). Invalid entries are rejected. */
  additionalOrigins?: readonly string[];
  /** Replace the default list entirely. Defaults to DEFAULT_ALLOWED_ORIGINS. */
  baseOrigins?: readonly string[];
}

/**
 * Explicit, fail-closed origin allowlist. Wildcards, unknown schemes and malformed
 * values are never permitted, and an invalid entry throws instead of being ignored.
 */
export function createOriginAllowlist(options: OriginAllowlistOptions = {}): OriginAllowlist {
  const base = options.baseOrigins ?? DEFAULT_ALLOWED_ORIGINS;
  const origins = new Set<string>();
  for (const candidate of [...base, ...(options.additionalOrigins ?? [])]) {
    const normalized = normalizeOrigin(candidate);
    if (!normalized) {
      throw new Error(`Invalid origin in automation allowlist: ${JSON.stringify(candidate)}.`);
    }
    if (normalized.includes('*')) {
      throw new Error('Wildcard origins are not permitted in the automation allowlist.');
    }
    origins.add(normalized);
  }
  if (origins.size === 0) {
    throw new Error('The automation allowlist must contain at least one explicit origin.');
  }
  const isAllowed = (originOrUrl: string): boolean => {
    const normalized = normalizeOrigin(originOrUrl);
    return normalized !== null && origins.has(normalized);
  };
  return {
    origins,
    isAllowed,
    assertAllowed: (originOrUrl: string): string | null => {
      const normalized = normalizeOrigin(originOrUrl);
      return normalized !== null && origins.has(normalized) ? normalized : null;
    },
    describe: () => Array.from(origins).sort(),
  };
}

export function laboratoryOriginFromUrl(url: string = DEFAULT_LABORATORY_URL): string {
  const normalized = normalizeOrigin(url);
  if (!normalized) throw new Error(`Invalid Laboratory URL: ${url}`);
  return normalized;
}

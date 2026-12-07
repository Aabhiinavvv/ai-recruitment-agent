/**
 * Bounded TTL Cache + Concurrency Helpers for Multi-Agent Speed Optimization:
 * - Caches high-latency Gemini structured outputs by content hash (zero repeat waits).
 * - Preserves deterministic execution (Node V8 VM, ATS, Rubric math) with zero stale math.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
}

const DEFAULT_TTL_MS = 20 * 60 * 1000; // 20 minutes
const MAX_CACHE_ENTRIES = 120;
const MEMORY_CACHE = new Map<string, CacheEntry<unknown>>();
let totalCacheHits = 0;

function stableStringify(input: unknown): string {
  if (input === null || input === undefined) return String(input);
  if (typeof input !== 'object') return JSON.stringify(input);
  if (Array.isArray(input)) {
    return `[${input.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = input as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

/**
 * Fast non-cryptographic FNV-1a 32-bit hash for client cache keys.
 */
export function computeContentHash(payload: unknown): string {
  const str = typeof payload === 'string' ? payload : stableStringify(payload);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function buildAgentCacheKey(namespace: string, payload: unknown): string {
  return `${namespace}:${computeContentHash(payload)}`;
}

export function getCachedAgentOutput<T>(key: string): T | null {
  const now = Date.now();
  const entry = MEMORY_CACHE.get(key);
  if (entry) {
    if (entry.expiresAt > now) {
      totalCacheHits += 1;
      return entry.value as T;
    }
    MEMORY_CACHE.delete(key);
  }

  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(`agent_cache_${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CacheEntry<T>;
        if (parsed && parsed.expiresAt > now) {
          MEMORY_CACHE.set(key, parsed as CacheEntry<unknown>);
          totalCacheHits += 1;
          return parsed.value;
        }
        window.sessionStorage.removeItem(`agent_cache_${key}`);
      }
    } catch {
      // Ignore storage quota or serialization errors cleanly
    }
  }

  return null;
}

export function setCachedAgentOutput<T>(
  key: string,
  value: T,
  ttlMs: number = DEFAULT_TTL_MS
): void {
  const entry: CacheEntry<T> = {
    value,
    createdAt: Date.now(),
    expiresAt: Date.now() + ttlMs,
  };

  if (MEMORY_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = MEMORY_CACHE.keys().next().value;
    if (oldestKey) {
      MEMORY_CACHE.delete(oldestKey);
    }
  }
  MEMORY_CACHE.set(key, entry as CacheEntry<unknown>);

  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(`agent_cache_${key}`, JSON.stringify(entry));
    } catch {
      // Non-fatal if sessionStorage is full
    }
  }
}

export function clearAllAgentCaches(): void {
  MEMORY_CACHE.clear();
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith('agent_cache_')) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {
      // ignore
    }
  }
}

export function getAgentCacheStats(): { entries: number; sessionHits: number } {
  return {
    entries: MEMORY_CACHE.size,
    sessionHits: totalCacheHits,
  };
}

/**
 * Executes async tasks concurrently up to a fixed pool limit while preserving order.
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function runWorker(): Promise<void> {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

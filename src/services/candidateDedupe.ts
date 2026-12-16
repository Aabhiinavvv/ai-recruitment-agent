import type { Candidate } from '../types';

function normalizeStr(val?: string): string {
  return (val || '').trim().toLowerCase();
}

function isLikelyDuplicateRecord(a: Candidate, b: Candidate): boolean {
  const nameA = normalizeStr(a.name);
  const nameB = normalizeStr(b.name);
  const emailA = normalizeStr(a.email);
  const emailB = normalizeStr(b.email);

  if (nameA && nameB && nameA === nameB && (!emailA || !emailB || emailA === emailB)) {
    return true;
  }

  const textA = normalizeStr(a.resume_text).slice(0, 140);
  const textB = normalizeStr(b.resume_text).slice(0, 140);
  if (textA && textB && textA === textB) {
    return true;
  }

  return false;
}

function generateCollisionFreeId(seenIds: Set<string>): string {
  for (let i = 0; i < 40; i++) {
    const candidate = `CAN-${Math.floor(100000 + Math.random() * 900000)}`;
    if (!seenIds.has(candidate)) {
      return candidate;
    }
  }
  return `CAN-${Date.now().toString(36).toUpperCase()}-${seenIds.size}`;
}

/**
 * Ensures every Candidate in an array has a unique candidate_id so React list keys
 * never collide (e.g. from stale storage duplicates or random ID collisions).
 * - Identical duplicate entries sharing the same candidate_id are collapsed cleanly.
 * - Distinct candidates that collided on the same candidate_id receive a new unique ID.
 */
export function deduplicateCandidates(list: Candidate[]): Candidate[] {
  if (!Array.isArray(list) || list.length <= 1) return Array.isArray(list) ? list : [];

  const seenById = new Map<string, Candidate>();
  const seenIds = new Set<string>();
  const result: Candidate[] = [];

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const rawId = typeof raw.candidate_id === 'string' ? raw.candidate_id.trim() : '';

    if (!rawId) {
      const nextId = generateCollisionFreeId(seenIds);
      const patched = { ...raw, candidate_id: nextId };
      seenIds.add(nextId);
      seenById.set(nextId, patched);
      result.push(patched);
      continue;
    }

    const existing = seenById.get(rawId);
    if (!existing) {
      seenIds.add(rawId);
      seenById.set(rawId, raw);
      result.push(raw);
      continue;
    }

    // Same ID already present: collapse exact duplicate or re-key distinct person
    if (isLikelyDuplicateRecord(existing, raw)) {
      continue;
    }

    const freshId = generateCollisionFreeId(seenIds);
    const rekeyed = { ...raw, candidate_id: freshId };
    seenIds.add(freshId);
    seenById.set(freshId, rekeyed);
    result.push(rekeyed);
  }

  return result;
}

export interface DiffLine {
  type: 'equal' | 'add' | 'remove';
  content: string;
  oldLineNo?: number;
  newLineNo?: number;
}

/**
 * Computes a clean, deterministic line-by-line diff (LCS-based with bounded size)
 * for starter code vs candidate submission replay in the Decision Dossier.
 */
export function computeLineDiff(beforeText: string, afterText: string): {
  lines: DiffLine[];
  addedCount: number;
  removedCount: number;
} {
  const before = (beforeText || '').replace(/\r\n/g, '\n').split('\n').slice(0, 220);
  const after = (afterText || '').replace(/\r\n/g, '\n').split('\n').slice(0, 220);

  if (!beforeText.trim()) {
    return {
      lines: after.map((line, i) => ({
        type: 'add' as const,
        content: line,
        newLineNo: i + 1,
      })),
      addedCount: after.length,
      removedCount: 0,
    };
  }

  const n = before.length;
  const m = after.length;

  // Build DP table for LCS
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (before[i] === after[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;

  while (i < n && j < m) {
    if (before[i] === after[j]) {
      lines.push({
        type: 'equal',
        content: before[i],
        oldLineNo: i + 1,
        newLineNo: j + 1,
      });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({
        type: 'remove',
        content: before[i],
        oldLineNo: i + 1,
      });
      removedCount++;
      i++;
    } else {
      lines.push({
        type: 'add',
        content: after[j],
        newLineNo: j + 1,
      });
      addedCount++;
      j++;
    }
  }

  while (i < n) {
    lines.push({ type: 'remove', content: before[i], oldLineNo: i + 1 });
    removedCount++;
    i++;
  }
  while (j < m) {
    lines.push({ type: 'add', content: after[j], newLineNo: j + 1 });
    addedCount++;
    j++;
  }

  return { lines, addedCount, removedCount };
}

/**
 * Extracts a crisp verbatim excerpt (up to maxLen chars) straight from a candidate transcript answer.
 */
export function extractExactTranscriptQuote(answer: string, maxLen = 190): string {
  const clean = (answer || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '(No verbal or text transcript captured for this turn.)';
  if (clean.length <= maxLen) return clean;

  // Prefer ending cleanly at a sentence boundary when possible
  const slice = clean.slice(0, maxLen);
  const lastPeriod = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastPeriod > maxLen * 0.55) {
    return slice.slice(0, lastPeriod + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > 0 ? slice.slice(0, lastSpace) : slice).trim()}...`;
}

export function formatClipTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

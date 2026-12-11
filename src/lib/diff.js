// Redline engine: turns Confluence storage XHTML into readable text blocks and computes a
// block + word level diff between two page versions. Pure functions, unit tested.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', ndash: '–', mdash: '—', micro: 'µ' };

function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** Extracts the human-readable text of a page, one entry per paragraph / list item / heading / cell. */
export function extractBlocks(storage) {
  if (!storage) return [];
  let s = String(storage);
  // Drop embedded app panels (our own control panel) and the controlled-document notice: not SOP content.
  s = s.replace(/<ac:adf-extension>[\s\S]*?<\/ac:adf-extension>/g, '');
  s = s.replace(/<ac:structured-macro ac:name="info"[\s\S]*?<\/ac:structured-macro>/g, '');
  s = s.replace(/<ac:parameter[\s\S]*?<\/ac:parameter>/g, '');
  s = s.replace(/<(br|hr)\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|li|h[1-6]|td|th|tr|div|blockquote|pre)>/gi, '\n');
  s = s.replace(/<li[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  return decode(s)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function lcsOps(a, b, eq = (x, y) => x === y) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) {
      ops.push({ op: 'same', a: a[i], b: b[j] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ op: 'del', a: a[i++] });
    } else {
      ops.push({ op: 'add', b: b[j++] });
    }
  }
  while (i < n) ops.push({ op: 'del', a: a[i++] });
  while (j < m) ops.push({ op: 'add', b: b[j++] });
  return ops;
}

/** Word-level diff of two sentences, merged into runs: [{ op: 'same'|'del'|'add', text }]. */
export function diffWords(before, after) {
  const tokens = (s) => s.split(/\s+/).filter(Boolean);
  const runs = [];
  for (const o of lcsOps(tokens(before), tokens(after))) {
    const text = o.op === 'add' ? o.b : o.a;
    const last = runs[runs.length - 1];
    if (last && last.op === o.op) last.text += ` ${text}`;
    else runs.push({ op: o.op, text });
  }
  return runs;
}

const similarity = (x, y) => {
  const a = new Set(x.toLowerCase().split(/\s+/));
  const b = new Set(y.toLowerCase().split(/\s+/));
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common / Math.max(a.size, b.size, 1);
};

/**
 * Diff between two versions of a page.
 * Returns { changes: [{ kind: 'changed'|'added'|'removed', before?, after?, words? }], summary }.
 */
export function diffPages(beforeStorage, afterStorage) {
  const a = extractBlocks(beforeStorage);
  const b = extractBlocks(afterStorage);
  const ops = lcsOps(a, b);
  const changes = [];
  for (let k = 0; k < ops.length; k++) {
    const o = ops[k];
    if (o.op === 'same') continue;
    // Pair a removed block with the next added block when they are clearly the same sentence edited.
    if (o.op === 'del') {
      const next = ops[k + 1];
      if (next && next.op === 'add' && similarity(o.a, next.b) >= 0.4) {
        changes.push({ kind: 'changed', before: o.a, after: next.b, words: diffWords(o.a, next.b) });
        k++;
        continue;
      }
      changes.push({ kind: 'removed', before: o.a });
    } else {
      changes.push({ kind: 'added', after: o.b });
    }
  }
  const count = (kind) => changes.filter((c) => c.kind === kind).length;
  const parts = [];
  if (count('changed')) parts.push(`${count('changed')} changed`);
  if (count('added')) parts.push(`${count('added')} added`);
  if (count('removed')) parts.push(`${count('removed')} removed`);
  return { changes, summary: parts.length ? parts.join(', ') : 'No text changes' };
}

/** Plain-text rendering of a diff (used by the Rovo agent and the evidence pack). */
export function diffToText(diff, max = 20) {
  return diff.changes.slice(0, max).map((c) => {
    if (c.kind === 'added') return `+ ADDED: ${c.after}`;
    if (c.kind === 'removed') return `- REMOVED: ${c.before}`;
    return `~ CHANGED: "${c.before}" -> "${c.after}"`;
  });
}

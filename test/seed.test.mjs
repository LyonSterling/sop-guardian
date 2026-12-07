import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/lib/logic.js';
import { buildEvidencePack } from '../src/lib/evidence.js';

let seed;
try { seed = await import('../src/lib/seed.js'); } catch (e) { seed = null; }

test('demo stories run through real business rules with valid audit chains', { skip: !seed && 'forge api not importable outside runtime' }, () => {
  const me = { accountId: 'u-me', name: 'Demo User' };
  const now = Date.parse('2026-12-10T10:00:00Z');
  const iso = new Date(now).toISOString();
  const items = seed.__test.SOPS.map((def, i) => {
    const { sop, log } = seed.__test.build(def.id, { id: String(100 + i), title: def.title }, me, now);
    assert.equal(L.verifyAudit(log).ok, true, def.id);
    return { sop, audit: log, summary: L.summarize(sop, iso, 1), pageUrl: null };
  });
  const by = Object.fromEntries(items.map((i) => [i.sop.sopId, i]));
  assert.equal(by['SOP-001'].sop.effectiveVersion, 3);
  assert.equal(by['SOP-001'].summary.training.pct, 67);
  assert.equal(by['SOP-002'].summary.reviewState, 'OVERDUE');
  assert.equal(by['SOP-003'].sop.status, 'IN_REVIEW');
  assert.deepEqual(by['SOP-003'].summary.pendingApprovers, ['Demo User']);
  assert.equal(by['SOP-005'].sop.status, 'DRAFT');
  const m = L.portfolioMetrics(items.map((i) => i.summary));
  console.log('demo metrics', m);
  const html = buildEvidencePack({ items, metrics: m, generatedBy: 'Demo User', now: iso, baseUrl: 'https://x.atlassian.net' });
  assert.ok(html.includes('SOP-006') && html.length > 5000);
});

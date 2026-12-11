import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/lib/logic.js';

let plan;
try { ({ plan } = await import('../src/lib/autopilot.js')); } catch (e) { plan = null; }

const owner = { accountId: 'u1', name: 'Owner' };
const appr = { accountId: 'u2', name: 'Approver' };
function effective(T) {
  let s = L.registerSop({ pageId: '9', title: 'SOP-009 Test', pageVersion: 3 }, owner, { sopId: 'SOP-009', approvers: [appr], trainees: [], reviewIntervalMonths: 12 }, T).sop;
  s = L.submitForReview(s, owner, 'First issue', 3, T).sop;
  return L.decide(s, appr, { decision: 'APPROVED', signature: 'Approver' }, 3, T).sop;
}

test('autopilot raises each risk exactly once', { skip: !plan && 'forge api not importable' }, () => {
  const s = effective('2025-01-01T00:00:00.000Z');
  assert.deepEqual(plan(s, 3, '2025-06-01T00:00:00Z'), [], 'healthy SOP: nothing to do');
  const later = '2026-03-01T00:00:00Z';
  const t = plan(s, 4, later);
  assert.deepEqual(t.map((x) => x.type).sort(), ['review', 'uncontrolled']);
  const done = { ...s, automation: { reviewTask: { key: 'X-1', dueDate: s.nextReviewDate }, uncontrolledTask: { key: 'X-2', pageVersion: 4 } } };
  assert.deepEqual(plan(done, 4, later), [], 'already raised: no duplicates');
  assert.equal(plan(done, 5, later).length, 1, 'a new edit raises a new task');
});

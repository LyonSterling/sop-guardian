import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/lib/logic.js';

const owner = { accountId: 'u-owner', name: 'Ada Okon' };
const appr1 = { accountId: 'u-a1', name: 'Dr. Amaka Obi' };
const appr2 = { accountId: 'u-a2', name: 'Tunde Bakare' };
const op1 = { accountId: 'u-o1', name: 'Ngozi Eze' };
const op2 = { accountId: null, name: 'Ibrahim Musa' };
const T0 = '2026-01-15T09:00:00.000Z';

function fresh() {
  return L.registerSop(
    { pageId: '100', title: 'Cleaning SOP', pageVersion: 3 },
    owner,
    { sopId: 'sop-001', approvers: [appr1, appr2, appr1], trainees: [op1, op2], reviewIntervalMonths: 12 },
    T0
  ).sop;
}

test('register normalises id and de-duplicates people', () => {
  const s = fresh();
  assert.equal(s.sopId, 'SOP-001');
  assert.equal(s.approvers.length, 2);
  assert.equal(s.status, 'DRAFT');
  assert.throws(() => L.registerSop({ pageId: '1' }, owner, { sopId: 'bad id' }, T0), L.RuleError);
});

test('full lifecycle: submit, sign, effective, train, revise', () => {
  let s = fresh();
  assert.throws(() => L.submitForReview(s, appr1, 'first issue', 3, T0), /owner/);
  s = L.submitForReview(s, owner, 'First issue', 3, T0).sop;
  assert.equal(s.status, 'IN_REVIEW');

  assert.throws(() => L.decide(s, op1, { decision: 'APPROVED', signature: 'Ngozi Eze' }, 3, T0), /not an assigned approver/);
  assert.throws(() => L.decide(s, appr1, { decision: 'APPROVED', signature: 'Amaka' }, 3, T0), /Signature does not match/);
  assert.throws(() => L.decide(s, appr1, { decision: 'APPROVED', signature: 'Dr. Amaka Obi' }, 4, T0), /edited after/);

  let r = L.decide(s, appr1, { decision: 'APPROVED', signature: '  dr. amaka   obi ' }, 3, T0);
  s = r.sop;
  assert.equal(s.status, 'IN_REVIEW');
  assert.deepEqual(L.pendingApprovers(s).map((p) => p.name), ['Tunde Bakare']);
  assert.throws(() => L.decide(s, appr1, { decision: 'APPROVED', signature: 'Dr. Amaka Obi' }, 3, T0), /already approved/);

  r = L.decide(s, appr2, { decision: 'APPROVED', signature: 'Tunde Bakare' }, 3, T0);
  s = r.sop;
  assert.equal(r.event.action, 'EFFECTIVE');
  assert.equal(s.effectiveVersion, 1);
  assert.equal(s.approvedPageVersion, 3);
  assert.equal(s.nextReviewDate.slice(0, 10), '2027-01-15');

  assert.equal(L.trainingStatus(s).pct, 0);
  s = L.acknowledge(s, op1, T0).sop;
  s = L.acknowledge(s, op2, T0).sop;
  assert.equal(L.trainingStatus(s).pct, 100);
  assert.throws(() => L.acknowledge(s, op1, T0), /already acknowledged/);
  assert.throws(() => L.acknowledge(s, appr1, T0), /not in the training audience/);

  // Revision: v1 stays effective, training still counts against v1 until v2 approved.
  s = L.startRevision(s, owner, 'Add new detergent', T0).sop;
  assert.equal(s.version, 2);
  assert.equal(s.effectiveVersion, 1);
  assert.equal(L.trainingStatus(s).pct, 100);
  s = L.submitForReview(s, owner, 'Add new detergent', 5, T0).sop;
  s = L.decide(s, appr1, { decision: 'APPROVED', signature: 'Dr. Amaka Obi' }, 5, T0).sop;
  s = L.decide(s, appr2, { decision: 'APPROVED', signature: 'Tunde Bakare' }, 5, T0).sop;
  assert.equal(s.effectiveVersion, 2);
  const t = L.trainingStatus(s);
  assert.equal(t.pct, 0, 'new version resets training');
  assert.equal(t.rows[0].staleVersion, 1);
});

test('rejection requires reason and returns to draft', () => {
  let s = L.submitForReview(fresh(), owner, 'First issue', 3, T0).sop;
  assert.throws(() => L.decide(s, appr1, { decision: 'REJECTED', signature: 'Dr. Amaka Obi', reason: '' }, 3, T0), /reason/);
  s = L.decide(s, appr1, { decision: 'REJECTED', signature: 'Dr. Amaka Obi', reason: 'Step 4 unclear' }, 3, T0).sop;
  assert.equal(s.status, 'DRAFT');
});

test('review state, uncontrolled edits and metrics', () => {
  let s = L.submitForReview(fresh(), owner, 'First issue', 3, T0).sop;
  s = L.decide(s, appr1, { decision: 'APPROVED', signature: 'Dr. Amaka Obi' }, 3, T0).sop;
  s = L.decide(s, appr2, { decision: 'APPROVED', signature: 'Tunde Bakare' }, 3, T0).sop;
  assert.equal(L.reviewState(s, '2026-06-01T00:00:00Z'), 'OK');
  assert.equal(L.reviewState(s, '2027-01-01T00:00:00Z'), 'DUE_SOON');
  assert.equal(L.reviewState(s, '2027-02-01T00:00:00Z'), 'OVERDUE');
  assert.equal(L.uncontrolledEdit(s, 3), false);
  assert.equal(L.uncontrolledEdit(s, 4), true);

  const sum = L.summarize(s, '2027-02-01T00:00:00Z', 4);
  const m = L.portfolioMetrics([sum]);
  assert.equal(m.overdueReviews, 1);
  assert.equal(m.uncontrolledEdits, 1);
  assert.equal(m.trainingPct, 0);
  assert.ok(m.readinessScore < 50);

  s = L.confirmPeriodicReview(s, owner, 'Still valid', '2027-02-01T00:00:00Z').sop;
  assert.equal(L.reviewState(s, '2027-02-02T00:00:00Z'), 'OK');
});

test('addMonths clamps month ends', () => {
  assert.equal(L.addMonths('2026-01-31T00:00:00.000Z', 1).slice(0, 10), '2026-02-28');
});

test('audit chain detects tampering', () => {
  let log = [];
  log = L.appendAudit(log, { action: 'A', details: 'one' }, owner, 1, T0);
  log = L.appendAudit(log, { action: 'B', details: 'two' }, appr1, 1, T0);
  log = L.appendAudit(log, { action: 'C', details: 'three' }, appr2, 1, T0);
  assert.deepEqual(L.verifyAudit(log).ok, true);

  const edited = structuredClone(log);
  edited[1].details = 'forged';
  assert.equal(L.verifyAudit(edited).ok, false);
  assert.equal(L.verifyAudit(edited).brokenAt, 2);

  const removed = [log[0], log[2]];
  assert.equal(L.verifyAudit(removed).ok, false);
});

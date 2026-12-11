// SOP Guardian: pure business logic (no Forge APIs), so it can be unit tested with `node --test`.
// Every state change returns { sop, event }: the new SOP record plus an audit event descriptor.

import { createHash } from 'node:crypto';

export const STATUS = {
  DRAFT: 'DRAFT',
  IN_REVIEW: 'IN_REVIEW',
  EFFECTIVE: 'EFFECTIVE',
  RETIRED: 'RETIRED',
};

export const STATUS_LABEL = {
  DRAFT: 'Draft',
  IN_REVIEW: 'In review',
  EFFECTIVE: 'Effective',
  RETIRED: 'Retired',
};

const DAY = 24 * 60 * 60 * 1000;
export const DUE_SOON_DAYS = 30;

export class RuleError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RuleError';
  }
}

const fail = (msg) => {
  throw new RuleError(msg);
};

/** Person = { accountId: string|null, name: string } */
export const personKey = (p) => (p && p.accountId ? `acc:${p.accountId}` : `name:${(p?.name || '').trim().toLowerCase()}`);
const samePerson = (a, b) => personKey(a) === personKey(b);
const normName = (s) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase();

export function addMonths(iso, months) {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}

function sanitizePeople(list) {
  const seen = new Set();
  const out = [];
  for (const p of list || []) {
    if (!p || (!p.accountId && !p.name)) continue;
    const k = personKey(p);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ accountId: p.accountId || null, name: (p.name || 'Unknown user').trim() });
  }
  return out;
}

function validateSopId(sopId) {
  const id = (sopId || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,9}-\d{1,5}$/.test(id)) fail('Document ID must look like SOP-014 (letters, a dash, then digits).');
  return id;
}

function validateInterval(n) {
  const v = Number(n);
  if (!Number.isInteger(v) || v < 1 || v > 60) fail('Review interval must be a whole number of months between 1 and 60.');
  return v;
}

const isOwner = (sop, actor) => samePerson(sop.owner, actor);
const isApprover = (sop, actor) => sop.approvers.some((a) => samePerson(a, actor));
function requireOwner(sop, actor) {
  if (!isOwner(sop, actor)) fail(`Only the document owner (${sop.owner.name}) can do this.`);
}
function requireStatus(sop, ...allowed) {
  if (!allowed.includes(sop.status)) {
    fail(`This action is not allowed while the SOP is ${STATUS_LABEL[sop.status]}.`);
  }
}

// ---------- transitions ----------

export function registerSop({ pageId, title, spaceKey, pageVersion }, actor, config, now) {
  if (!pageId) fail('Missing page id.');
  const sop = {
    pageId: String(pageId),
    title: title || 'Untitled SOP',
    spaceKey: spaceKey || null,
    sopId: validateSopId(config.sopId),
    status: STATUS.DRAFT,
    version: 1,
    effectiveVersion: null,
    owner: { accountId: actor.accountId || null, name: actor.name },
    approvers: sanitizePeople(config.approvers),
    trainees: sanitizePeople(config.trainees),
    reviewIntervalMonths: validateInterval(config.reviewIntervalMonths ?? 12),
    changeSummary: 'Initial version',
    effectiveDate: null,
    nextReviewDate: null,
    lastReviewedAt: null,
    approvedPageVersion: null,
    draftPageVersion: pageVersion ?? null,
    approvals: [],
    acks: {},
    capas: [],
    createdAt: now,
    updatedAt: now,
  };
  return {
    sop,
    event: { action: 'REGISTERED', details: `Registered as ${sop.sopId} v1 (owner ${actor.name})` },
  };
}

export function updateSettings(sop, actor, changes, now) {
  requireOwner(sop, actor);
  requireStatus(sop, STATUS.DRAFT, STATUS.EFFECTIVE, STATUS.IN_REVIEW);
  const next = { ...sop, updatedAt: now };
  const notes = [];
  if (changes.sopId !== undefined && changes.sopId !== sop.sopId) {
    next.sopId = validateSopId(changes.sopId);
    notes.push(`ID ${sop.sopId} -> ${next.sopId}`);
  }
  if (changes.approvers !== undefined) {
    if (sop.status === STATUS.IN_REVIEW) fail('Approvers cannot change while the SOP is in review. Withdraw it first.');
    next.approvers = sanitizePeople(changes.approvers);
    notes.push(`approvers: ${next.approvers.map((p) => p.name).join(', ') || 'none'}`);
  }
  if (changes.trainees !== undefined) {
    next.trainees = sanitizePeople(changes.trainees);
    notes.push(`training audience: ${next.trainees.length} people`);
  }
  if (changes.reviewIntervalMonths !== undefined && Number(changes.reviewIntervalMonths) !== sop.reviewIntervalMonths) {
    next.reviewIntervalMonths = validateInterval(changes.reviewIntervalMonths);
    if (next.effectiveDate) {
      next.nextReviewDate = addMonths(next.lastReviewedAt || next.effectiveDate, next.reviewIntervalMonths);
    }
    notes.push(`review every ${next.reviewIntervalMonths} months`);
  }
  if (!notes.length) fail('Nothing changed.');
  return { sop: next, event: { action: 'SETTINGS_CHANGED', details: notes.join('; ') } };
}

export function submitForReview(sop, actor, changeSummary, pageVersion, now) {
  requireOwner(sop, actor);
  requireStatus(sop, STATUS.DRAFT);
  if (!sop.approvers.length) fail('Add at least one approver before submitting for review.');
  const summary = (changeSummary || '').trim();
  if (summary.length < 5) fail('Describe what changed in this version (at least 5 characters).');
  return {
    sop: {
      ...sop,
      status: STATUS.IN_REVIEW,
      changeSummary: summary,
      draftPageVersion: pageVersion ?? sop.draftPageVersion,
      updatedAt: now,
    },
    event: { action: 'SUBMITTED', details: `v${sop.version} submitted for review: "${summary}"` },
  };
}

export function withdrawReview(sop, actor, now) {
  requireOwner(sop, actor);
  requireStatus(sop, STATUS.IN_REVIEW);
  return {
    sop: { ...sop, status: STATUS.DRAFT, approvals: sop.approvals.filter((a) => a.version !== sop.version), updatedAt: now },
    event: { action: 'WITHDRAWN', details: `v${sop.version} withdrawn from review; signatures for this version cleared` },
  };
}

/**
 * Approver decision with an electronic signature: the approver must type their full name exactly as
 * shown on their Atlassian profile, and state the meaning of the signature (approve / reject + reason).
 */
export function decide(sop, actor, { decision, reason, signature }, pageVersion, now) {
  requireStatus(sop, STATUS.IN_REVIEW);
  if (!isApprover(sop, actor)) fail('You are not an assigned approver for this SOP.');
  if (!['APPROVED', 'REJECTED'].includes(decision)) fail('Decision must be APPROVED or REJECTED.');
  if (normName(signature) !== normName(actor.name)) {
    fail(`Signature does not match. Type your full name exactly as "${actor.name}".`);
  }
  const why = (reason || '').trim();
  if (decision === 'REJECTED' && why.length < 5) fail('A rejection needs a reason (at least 5 characters).');
  if (sop.approvals.some((a) => a.version === sop.version && samePerson(a, actor) && a.decision === 'APPROVED')) {
    fail('You have already approved this version.');
  }
  if (pageVersion != null && sop.draftPageVersion != null && pageVersion !== sop.draftPageVersion) {
    fail(
      `The page was edited after it was submitted for review (page version ${sop.draftPageVersion} -> ${pageVersion}). ` +
        'The owner must withdraw and resubmit so approvers sign the exact content.'
    );
  }

  const record = {
    version: sop.version,
    accountId: actor.accountId || null,
    name: actor.name,
    decision,
    reason: why,
    signature: signature.trim(),
    meaning: decision === 'APPROVED' ? 'I approve this procedure for use' : 'I reject this version',
    pageVersion: pageVersion ?? sop.draftPageVersion ?? null,
    at: now,
  };
  const approvals = [...sop.approvals, record];

  if (decision === 'REJECTED') {
    return {
      sop: { ...sop, approvals, status: STATUS.DRAFT, updatedAt: now },
      event: { action: 'REJECTED', details: `v${sop.version} rejected by ${actor.name}: "${why}" (e-signed)` },
    };
  }

  const approvedBy = new Set(
    approvals.filter((a) => a.version === sop.version && a.decision === 'APPROVED').map((a) => personKey(a))
  );
  const allApproved = sop.approvers.every((p) => approvedBy.has(personKey(p)));
  if (!allApproved) {
    const remaining = sop.approvers.filter((p) => !approvedBy.has(personKey(p))).map((p) => p.name);
    return {
      sop: { ...sop, approvals, updatedAt: now },
      event: {
        action: 'APPROVED',
        details: `v${sop.version} approved by ${actor.name} (e-signed). Waiting for: ${remaining.join(', ')}`,
      },
    };
  }

  return {
    sop: {
      ...sop,
      approvals,
      status: STATUS.EFFECTIVE,
      effectiveVersion: sop.version,
      effectiveDate: now,
      lastReviewedAt: now,
      nextReviewDate: addMonths(now, sop.reviewIntervalMonths),
      approvedPageVersion: record.pageVersion,
      updatedAt: now,
    },
    event: {
      action: 'EFFECTIVE',
      details: `v${sop.version} approved by ${actor.name} (e-signed). All approvals complete. v${sop.version} is now EFFECTIVE; training required for ${sop.trainees.length} people`,
    },
  };
}

export function acknowledge(sop, actor, now) {
  if (sop.effectiveVersion == null || sop.status === STATUS.RETIRED) fail('There is no effective version to acknowledge yet.');
  if (!sop.trainees.some((t) => samePerson(t, actor))) fail('You are not in the training audience for this SOP.');
  const k = personKey(actor);
  if (sop.acks[k]?.version === sop.effectiveVersion) fail(`You already acknowledged v${sop.effectiveVersion}.`);
  return {
    sop: {
      ...sop,
      acks: { ...sop.acks, [k]: { version: sop.effectiveVersion, at: now, name: actor.name } },
      updatedAt: now,
    },
    event: {
      action: 'TRAINING_ACK',
      details: `${actor.name} confirmed they have read and understood v${sop.effectiveVersion}`,
    },
  };
}

export function startRevision(sop, actor, reason, now) {
  requireOwner(sop, actor);
  requireStatus(sop, STATUS.EFFECTIVE);
  const why = (reason || '').trim();
  if (why.length < 5) fail('Give a reason for the revision (at least 5 characters).');
  return {
    sop: { ...sop, status: STATUS.DRAFT, version: sop.version + 1, changeSummary: why, updatedAt: now },
    event: {
      action: 'REVISION_STARTED',
      details: `Revision v${sop.version + 1} started: "${why}". v${sop.effectiveVersion} stays effective until v${sop.version + 1} is approved`,
    },
  };
}

export function confirmPeriodicReview(sop, actor, notes, now) {
  requireOwner(sop, actor);
  requireStatus(sop, STATUS.EFFECTIVE);
  const n = (notes || '').trim() || 'No changes needed';
  const nextReviewDate = addMonths(now, sop.reviewIntervalMonths);
  return {
    sop: { ...sop, lastReviewedAt: now, nextReviewDate, updatedAt: now },
    event: {
      action: 'PERIODIC_REVIEW',
      details: `Periodic review completed for v${sop.effectiveVersion}: "${n}". Next review ${nextReviewDate.slice(0, 10)}`,
    },
  };
}

export function retire(sop, actor, reason, now) {
  requireOwner(sop, actor);
  if (sop.status === STATUS.RETIRED) fail('Already retired.');
  const why = (reason || '').trim();
  if (why.length < 5) fail('Give a reason for retiring this SOP (at least 5 characters).');
  return {
    sop: { ...sop, status: STATUS.RETIRED, updatedAt: now },
    event: { action: 'RETIRED', details: `Retired: "${why}"` },
  };
}

/** Rolls an uncontrolled edit back to the approved content (the page itself is restored by the caller). */
export function restoreApproved(sop, actor, { fromPageVersion, toPageVersion }, now) {
  requireOwner(sop, actor);
  requireStatus(sop, STATUS.EFFECTIVE);
  if (!uncontrolledEdit(sop, fromPageVersion)) fail('There is no uncontrolled change to restore.');
  return {
    sop: { ...sop, approvedPageVersion: toPageVersion, updatedAt: now },
    event: {
      action: 'RESTORED',
      details: `Uncontrolled change reverted: page restored to the approved v${sop.effectiveVersion} content (page version ${fromPageVersion} -> ${toPageVersion})`,
    },
  };
}

export function linkCapa(sop, actor, { key, summary, url }, now) {
  if (!key) fail('Missing Jira issue key.');
  if (sop.capas.some((c) => c.key === key)) fail(`${key} is already linked.`);
  return {
    sop: { ...sop, capas: [...sop.capas, { key, summary: summary || '', url: url || null, createdAt: now }], updatedAt: now },
    event: { action: 'CAPA_LINKED', details: `CAPA ${key} raised: "${summary || ''}"` },
  };
}

// ---------- computed views ----------

export function trainingStatus(sop) {
  const v = sop.effectiveVersion;
  const rows = sop.trainees.map((t) => {
    const ack = sop.acks[personKey(t)];
    const current = v != null && ack?.version === v;
    return {
      person: t,
      acknowledged: current,
      at: current ? ack.at : null,
      staleVersion: !current && ack ? ack.version : null,
    };
  });
  const done = rows.filter((r) => r.acknowledged).length;
  const total = rows.length;
  return { rows, done, total, pct: total ? Math.round((done / total) * 100) : v != null ? 100 : 0, version: v };
}

export function pendingApprovers(sop) {
  if (sop.status !== STATUS.IN_REVIEW) return [];
  const approved = new Set(
    sop.approvals.filter((a) => a.version === sop.version && a.decision === 'APPROVED').map((a) => personKey(a))
  );
  return sop.approvers.filter((p) => !approved.has(personKey(p)));
}

export function reviewState(sop, now) {
  if (!sop.nextReviewDate || sop.status === STATUS.RETIRED || sop.effectiveVersion == null) return 'NONE';
  const diff = new Date(sop.nextReviewDate).getTime() - new Date(now).getTime();
  if (diff < 0) return 'OVERDUE';
  if (diff < DUE_SOON_DAYS * DAY) return 'DUE_SOON';
  return 'OK';
}

/** Detects edits made to the Confluence page after the effective version was approved. */
export function uncontrolledEdit(sop, currentPageVersion) {
  return (
    sop.status === STATUS.EFFECTIVE &&
    sop.approvedPageVersion != null &&
    currentPageVersion != null &&
    Number(currentPageVersion) > Number(sop.approvedPageVersion)
  );
}

export function summarize(sop, now, currentPageVersion = null) {
  const t = trainingStatus(sop);
  return {
    pageId: sop.pageId,
    sopId: sop.sopId,
    title: sop.title,
    status: sop.status,
    statusLabel: STATUS_LABEL[sop.status],
    version: sop.version,
    effectiveVersion: sop.effectiveVersion,
    owner: sop.owner.name,
    nextReviewDate: sop.nextReviewDate,
    reviewState: reviewState(sop, now),
    training: { done: t.done, total: t.total, pct: t.pct },
    untrained: t.rows.filter((r) => !r.acknowledged).map((r) => r.person.name),
    pendingApprovers: pendingApprovers(sop).map((p) => p.name),
    openCapas: sop.capas.map((c) => c.key),
    uncontrolledEdit: uncontrolledEdit(sop, currentPageVersion),
  };
}

export function portfolioMetrics(summaries) {
  const active = summaries.filter((s) => s.status !== STATUS.RETIRED);
  const effective = active.filter((s) => s.effectiveVersion != null);
  const totalSeats = effective.reduce((n, s) => n + s.training.total, 0);
  const doneSeats = effective.reduce((n, s) => n + s.training.done, 0);
  const overdue = active.filter((s) => s.reviewState === 'OVERDUE');
  const inReview = active.filter((s) => s.status === STATUS.IN_REVIEW);
  const uncontrolled = active.filter((s) => s.uncontrolledEdit);
  const untrainedSeats = totalSeats - doneSeats;
  // Readiness score: start at 100, deduct for each open risk an inspector would cite.
  let score = 100;
  score -= overdue.length * 10;
  score -= uncontrolled.length * 15;
  score -= totalSeats ? Math.round(((totalSeats - doneSeats) / totalSeats) * 40) : 0;
  score -= active.filter((s) => s.status === STATUS.DRAFT && s.effectiveVersion == null).length * 2;
  return {
    totalSops: active.length,
    effective: effective.length,
    inReview: inReview.length,
    overdueReviews: overdue.length,
    dueSoon: active.filter((s) => s.reviewState === 'DUE_SOON').length,
    uncontrolledEdits: uncontrolled.length,
    trainingPct: totalSeats ? Math.round((doneSeats / totalSeats) * 100) : 100,
    untrainedSeats,
    openCapas: active.reduce((n, s) => n + s.openCapas.length, 0),
    readinessScore: Math.max(0, Math.min(100, score)),
  };
}

// ---------- tamper-evident audit trail ----------

export const GENESIS = '0'.repeat(64);

function entryHash(e) {
  const { seq, at, action, actor, details, version, prevHash } = e;
  return createHash('sha256')
    .update(JSON.stringify({ seq, at, action, actor, details, version, prevHash }))
    .digest('hex');
}

export function appendAudit(log, { action, details }, actor, version, now) {
  const prev = log.length ? log[log.length - 1] : null;
  const entry = {
    seq: prev ? prev.seq + 1 : 1,
    at: now,
    action,
    actor: { accountId: actor.accountId || null, name: actor.name },
    details,
    version,
    prevHash: prev ? prev.hash : GENESIS,
  };
  entry.hash = entryHash(entry);
  return [...log, entry];
}

/** Re-computes every hash. Any edited, removed or reordered entry breaks the chain. */
export function verifyAudit(log) {
  let prevHash = GENESIS;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.seq !== i + 1) return { ok: false, brokenAt: i + 1, reason: 'sequence gap' };
    if (e.prevHash !== prevHash) return { ok: false, brokenAt: e.seq, reason: 'chain link mismatch' };
    if (entryHash(e) !== e.hash) return { ok: false, brokenAt: e.seq, reason: 'entry content altered' };
    prevHash = e.hash;
  }
  return { ok: true, entries: log.length, head: prevHash };
}

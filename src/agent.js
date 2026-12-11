// Rovo agent actions: give the "SOP Audit Assistant" live, read-only access to SOP Guardian records.
import api, { route } from '@forge/api';
import * as L from './lib/logic.js';
import * as store from './lib/store.js';
import * as A from './lib/atlassian.js';
import { extractBlocks, diffPages, diffToText } from './lib/diff.js';
import { raiseCapa, nudgeTraining } from './lib/actions.js';

async function pageVersions(pageIds) {
  const out = {};
  const ids = [...pageIds];
  while (ids.length) {
    const chunk = ids.splice(0, 100);
    try {
      const res = await api.asApp().requestConfluence(route`/wiki/api/v2/pages?id=${chunk.join(',')}&limit=100`);
      if (!res.ok) continue;
      const d = await res.json();
      for (const p of d.results || []) out[String(p.id)] = { version: p.version?.number ?? null, title: p.title };
    } catch (e) {
      console.warn('pageVersions', e.message);
    }
  }
  return out;
}

async function snapshot() {
  const sops = await store.listSops();
  const versions = await pageVersions(sops.map((s) => s.pageId));
  const now = new Date().toISOString();
  const items = sops.map((sop) => {
    const v = versions[sop.pageId];
    const s = { ...sop, title: v?.title || sop.title };
    return { sop: s, summary: L.summarize(s, now, v?.version ?? null) };
  });
  items.sort((a, b) => a.sop.sopId.localeCompare(b.sop.sopId, undefined, { numeric: true }));
  return { items, now };
}

const brief = (s) => ({
  id: s.sopId,
  title: s.title,
  status: s.statusLabel,
  currentVersion: s.version,
  effectiveVersion: s.effectiveVersion,
  owner: s.owner,
  nextReviewDate: s.nextReviewDate ? s.nextReviewDate.slice(0, 10) : null,
  reviewState: s.reviewState,
  trainingCompliance: `${s.training.done}/${s.training.total} (${s.training.pct}%)`,
  notTrained: s.untrained,
  awaitingSignatureFrom: s.pendingApprovers,
  linkedCapas: s.openCapas,
  pageEditedAfterApproval: s.uncontrolledEdit,
});

function input(payload, name) {
  const v = payload?.[name];
  return typeof v === 'string' ? v.trim() : v;
}

export async function listSopsAction(payload) {
  const filter = (input(payload, 'filter') || 'all').toLowerCase();
  const { items } = await snapshot();
  const match = {
    all: () => true,
    overdue: (s) => s.reviewState === 'OVERDUE',
    'due-soon': (s) => s.reviewState === 'DUE_SOON',
    'in-review': (s) => s.status === 'IN_REVIEW',
    untrained: (s) => s.untrained.length > 0 && s.effectiveVersion != null,
    uncontrolled: (s) => s.uncontrolledEdit,
    draft: (s) => s.status === 'DRAFT',
    effective: (s) => s.status === 'EFFECTIVE',
  }[filter] || (() => true);
  const list = items.map((i) => i.summary).filter(match);
  return { filter, count: list.length, sops: list.map(brief) };
}

export async function sopDetailsAction(payload) {
  const q = (input(payload, 'sop') || '').toLowerCase();
  if (!q) return { error: 'Provide an SOP id (e.g. SOP-001) or words from its title.' };
  const { items } = await snapshot();
  const words = q.split(/\s+/).filter(Boolean);
  const hit =
    items.find((i) => i.sop.sopId.toLowerCase() === q) ||
    items.find((i) => words.every((w) => `${i.sop.sopId} ${i.sop.title}`.toLowerCase().includes(w))) ||
    items.find((i) => words.some((w) => w.length > 3 && i.sop.title.toLowerCase().includes(w)));
  if (!hit) return { error: `No SOP matches "${q}".`, available: items.map((i) => `${i.sop.sopId} ${i.sop.title}`) };
  const { sop, summary } = hit;
  const audit = await store.getAudit(sop.pageId);
  const chain = L.verifyAudit(audit);
  const t = L.trainingStatus(sop);
  return {
    ...brief(summary),
    changeSummary: sop.changeSummary,
    effectiveDate: sop.effectiveDate ? sop.effectiveDate.slice(0, 10) : null,
    approvers: sop.approvers.map((a) => a.name),
    signatures: sop.approvals
      .filter((a) => a.version === sop.version || a.version === sop.effectiveVersion)
      .map((a) => ({ version: a.version, by: a.signature, decision: a.decision, reason: a.reason || null, at: a.at.slice(0, 16) })),
    training: t.rows.map((r) => ({
      person: r.person.name,
      trainedOnCurrent: r.acknowledged,
      onlyTrainedOnVersion: r.staleVersion,
      at: r.at ? r.at.slice(0, 10) : null,
    })),
    capas: sop.capas.map((c) => ({ key: c.key, summary: c.summary, raised: c.createdAt.slice(0, 10) })),
    auditTrail: {
      entries: audit.length,
      integrity: chain.ok ? 'verified (SHA-256 hash chain intact)' : `BROKEN at entry ${chain.brokenAt}`,
      recent: audit.slice(-8).reverse().map((e) => ({ at: e.at.slice(0, 16), action: e.action, by: e.actor.name, details: e.details })),
    },
  };
}

export async function auditReadinessAction() {
  const { items } = await snapshot();
  const summaries = items.map((i) => i.summary);
  const metrics = L.portfolioMetrics(summaries);
  let chainsOk = 0;
  for (const i of items) if (L.verifyAudit(await store.getAudit(i.sop.pageId)).ok) chainsOk++;
  const findings = [];
  for (const s of summaries) {
    if (s.status === 'RETIRED') continue;
    if (s.uncontrolledEdit) findings.push({ severity: 'critical', sop: s.sopId, issue: `Page edited after v${s.effectiveVersion} was approved (uncontrolled change).` });
    if (s.reviewState === 'OVERDUE') findings.push({ severity: 'major', sop: s.sopId, issue: `Periodic review overdue since ${s.nextReviewDate.slice(0, 10)}.` });
    if (s.effectiveVersion != null && s.untrained.length)
      findings.push({ severity: 'major', sop: s.sopId, issue: `${s.untrained.length} people not trained on v${s.effectiveVersion}: ${s.untrained.join(', ')}.` });
    if (s.pendingApprovers.length) findings.push({ severity: 'info', sop: s.sopId, issue: `v${s.version} awaiting signature from ${s.pendingApprovers.join(', ')}.` });
    if (s.reviewState === 'DUE_SOON') findings.push({ severity: 'minor', sop: s.sopId, issue: `Review due ${s.nextReviewDate.slice(0, 10)}.` });
  }
  const order = { critical: 0, major: 1, minor: 2, info: 3 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return {
    readinessScore: `${metrics.readinessScore}/100`,
    metrics,
    auditTrailIntegrity: `${chainsOk}/${items.length} SOP audit trails verified`,
    findings,
    tip: 'Generate a full Inspection Evidence Pack from the SOP Guardian dashboard to hand to the inspector.',
  };
}

// ---------- content + agentic actions ----------

/** Finds the SOP from the "sop" input, or from the page the user is looking at. */
async function resolveSop(payload) {
  const q = (input(payload, 'sop') || '').toLowerCase();
  const sops = await store.listSops();
  if (q) {
    const words = q.split(/\s+/).filter(Boolean);
    return (
      sops.find((s) => s.sopId.toLowerCase() === q) ||
      sops.find((s) => words.every((w) => `${s.sopId} ${s.title}`.toLowerCase().includes(w))) ||
      sops.find((s) => words.some((w) => w.length > 3 && s.title.toLowerCase().includes(w))) ||
      null
    );
  }
  const pageId = payload?.context?.confluence?.contentId;
  return pageId ? sops.find((s) => s.pageId === String(pageId)) || null : null;
}

const notFound = async () => ({
  error: 'Which SOP? Give an id such as SOP-001, or open the SOP page and ask again.',
  available: (await store.listSops()).map((s) => `${s.sopId} ${s.title}`),
});

export async function sopContentAction(payload) {
  const sop = await resolveSop(payload);
  if (!sop) return notFound();
  const current = await A.getPageBody(sop.pageId);
  const approvedVersion = sop.approvedPageVersion;
  const approved = approvedVersion && approvedVersion !== current.version ? await A.getPageBody(sop.pageId, approvedVersion) : current;
  const out = {
    id: sop.sopId,
    title: sop.title,
    effectiveVersion: sop.effectiveVersion,
    status: L.STATUS_LABEL[sop.status],
    approvedText: approvedVersion ? extractBlocks(approved.storage) : null,
  };
  const target = sop.status === L.STATUS.IN_REVIEW && sop.draftPageVersion ? await A.getPageBody(sop.pageId, sop.draftPageVersion) : current;
  if (approvedVersion && target.version !== approvedVersion) {
    const d = diffPages(approved.storage, target.storage);
    out.pendingChanges = {
      kind: L.uncontrolledEdit(sop, current.version) ? 'UNCONTROLLED edit made after approval' : `v${sop.version} ${L.STATUS_LABEL[sop.status].toLowerCase()}`,
      summary: d.summary,
      changes: diffToText(d),
    };
  } else if (!approvedVersion) {
    out.draftText = extractBlocks(current.storage);
  }
  out.howToUse =
    'Summarise or explain the procedure from approvedText. For training checks, write short questions answerable only from approvedText and give the answer key separately.';
  return out;
}

export async function raiseCapaAction(payload) {
  const sop = await resolveSop(payload);
  if (!sop) return notFound();
  const user = await A.currentConfluenceUser();
  const now = new Date().toISOString();
  const base = await A.siteBaseUrl();
  const { issue, result } = await raiseCapa({
    sop,
    user,
    projectKey: input(payload, 'projectKey'),
    summary: input(payload, 'summary'),
    description: input(payload, 'description'),
    base,
    now,
  }).catch((e) => ({ error: e.message }));
  if (!issue) return { error: (result && result.error) || 'Could not create the CAPA. Raise it from the SOP page once so SOP Guardian learns your Jira project.' };
  await store.commit(result.sop, result.event, user, now);
  return { created: issue.key, url: base ? `${base}/browse/${issue.key}` : null, linkedTo: sop.sopId, note: 'Linked both ways and recorded in the SOP audit trail.' };
}

export async function nudgeTrainingAction(payload) {
  const sop = await resolveSop(payload);
  if (!sop) return notFound();
  const user = await A.currentConfluenceUser();
  const now = new Date().toISOString();
  try {
    const { reminded, result } = await nudgeTraining({ sop, user, now });
    await store.commit(result.sop, result.event, user, now);
    return { sop: sop.sopId, version: sop.effectiveVersion, reminded, how: 'Posted a comment on the SOP page @mentioning each person; Confluence notifies them.' };
  } catch (e) {
    return { error: e.message };
  }
}

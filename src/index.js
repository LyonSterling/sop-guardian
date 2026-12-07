import Resolver from '@forge/resolver';
import * as L from './lib/logic.js';
import * as store from './lib/store.js';
import * as A from './lib/atlassian.js';
import { seedDemo } from './lib/seed.js';
import { buildEvidencePack } from './lib/evidence.js';

export { listSopsAction, sopDetailsAction, auditReadinessAction } from './agent.js';

const resolver = new Resolver();
const nowIso = () => new Date().toISOString();

/** Wraps every resolver so business-rule errors reach the UI as friendly messages. */
function define(name, fn) {
  resolver.define(name, async (req) => {
    try {
      return { ok: true, data: await fn(req) };
    } catch (e) {
      const expected = e instanceof L.RuleError || e.name === 'RuleError';
      if (!expected) console.error(`[${name}]`, e);
      return { ok: false, error: e.message || String(e) };
    }
  });
}

const contentId = (req) => {
  const id = req.context?.extension?.content?.id || req.payload?.pageId;
  if (!id) throw new L.RuleError('This view is not attached to a Confluence page.');
  return String(id);
};

async function me(req) {
  const user = await A.currentConfluenceUser();
  if (req.context?.accountId && user.accountId !== req.context.accountId) throw new Error('User mismatch.');
  return user;
}

let cachedBase = null;
async function baseUrl(req) {
  if (req.context?.siteUrl) return req.context.siteUrl.replace(/\/$/, '');
  if (!cachedBase) cachedBase = await A.siteBaseUrl();
  return cachedBase;
}
const pageUrl = (base, pageId) => (base ? `${base}/wiki/pages/viewpage.action?pageId=${pageId}` : null);

async function load(pageId) {
  const sop = await store.getSop(pageId);
  if (!sop) throw new L.RuleError('This page is not registered as an SOP yet.');
  return sop;
}

async function panelView(req, pageId, user) {
  const [page, sop] = await Promise.all([A.getPage(pageId), store.getSop(pageId)]);
  if (!sop) return { page, me: user, sop: null };
  const audit = await store.getAudit(pageId);
  const now = nowIso();
  const training = L.trainingStatus(sop);
  const k = L.personKey(user);
  const capaStatus = await A.issueStatuses(sop.capas.map((c) => c.key)).catch(() => ({}));
  const base = await baseUrl(req);
  return {
    page,
    me: user,
    sop,
    summary: L.summarize(sop, now, page.version),
    training,
    pending: L.pendingApprovers(sop),
    currentApprovals: sop.approvals.filter((a) => a.version === sop.version),
    audit: [...audit].reverse().slice(0, 25),
    chain: L.verifyAudit(audit),
    capas: sop.capas.map((c) => ({ ...c, status: capaStatus[c.key]?.status || null, url: base ? `${base}/browse/${c.key}` : c.url })),
    perms: {
      isOwner: L.personKey(sop.owner) === k,
      isApprover: sop.approvers.some((a) => L.personKey(a) === k),
      hasApproved: sop.approvals.some((a) => a.version === sop.version && a.decision === 'APPROVED' && L.personKey(a) === k),
      isTrainee: sop.trainees.some((t) => L.personKey(t) === k),
      hasAcked: training.rows.some((r) => L.personKey(r.person) === k && r.acknowledged),
    },
  };
}

// ---------- page panel (byline + macro) ----------

define('getPanel', async (req) => {
  const pageId = contentId(req);
  return panelView(req, pageId, await me(req));
});

/** Runs a transition, persists it with an audit entry, and returns the refreshed panel. */
function transition(name, apply) {
  define(name, async (req) => {
    const pageId = contentId(req);
    const user = await me(req);
    const sop = await load(pageId);
    const page = await A.getPage(pageId);
    const now = nowIso();
    const { sop: next, event } = await apply({ sop: { ...sop, title: page.title }, user, page, now, p: req.payload || {}, req });
    await store.commit(next, event, user, now);
    return panelView(req, pageId, user);
  });
}

define('register', async (req) => {
  const pageId = contentId(req);
  const user = await me(req);
  if (await store.getSop(pageId)) throw new L.RuleError('This page is already registered.');
  const page = await A.getPage(pageId);
  const p = req.payload || {};
  const [approvers, trainees] = await Promise.all([A.confluenceUserNames(p.approverIds), A.confluenceUserNames(p.traineeIds)]);
  const now = nowIso();
  const { sop, event } = L.registerSop(
    { pageId, title: page.title, pageVersion: page.version },
    user,
    { sopId: p.sopId, approvers, trainees, reviewIntervalMonths: p.reviewIntervalMonths },
    now
  );
  await store.commit(sop, event, user, now);
  return panelView(req, pageId, user);
});

transition('updateSettings', async ({ sop, user, now, p }) => {
  const changes = {};
  if (p.sopId !== undefined) changes.sopId = p.sopId;
  if (p.reviewIntervalMonths !== undefined) changes.reviewIntervalMonths = p.reviewIntervalMonths;
  if (p.approverIds) changes.approvers = await A.confluenceUserNames(p.approverIds);
  if (p.traineeIds) {
    // Keep people who exist only as names (e.g. demo staff) unless explicitly removed.
    const named = (sop.trainees || []).filter((t) => !t.accountId && !(p.removeNames || []).includes(t.name));
    changes.trainees = [...named, ...(await A.confluenceUserNames(p.traineeIds))];
  }
  return L.updateSettings(sop, user, changes, now);
});

transition('submit', ({ sop, user, page, now, p }) => L.submitForReview(sop, user, p.changeSummary, page.version, now));
transition('withdraw', ({ sop, user, now }) => L.withdrawReview(sop, user, now));
transition('decide', ({ sop, user, page, now, p }) =>
  L.decide(sop, user, { decision: p.decision, reason: p.reason, signature: p.signature }, page.version, now)
);
transition('acknowledge', ({ sop, user, now }) => L.acknowledge(sop, user, now));
transition('startRevision', ({ sop, user, now, p }) => L.startRevision(sop, user, p.reason, now));
transition('confirmReview', ({ sop, user, page, now, p }) => {
  if (L.uncontrolledEdit(sop, page.version)) {
    throw new L.RuleError('The page was edited after approval. Start a revision so the change is reviewed and signed.');
  }
  return L.confirmPeriodicReview(sop, user, p.notes, now);
});
transition('retire', ({ sop, user, now, p }) => L.retire(sop, user, p.reason, now));

// ---------- CAPA (Jira) ----------

define('listJiraProjects', async () => {
  try {
    return await A.listJiraProjects();
  } catch (e) {
    throw new L.RuleError('Could not reach Jira. Make sure SOP Guardian is also installed in Jira on this site.');
  }
});

transition('raiseCapa', async ({ sop, user, now, p, req }) => {
  const summary = (p.summary || '').trim();
  if (summary.length < 5) throw new L.RuleError('Describe the CAPA (at least 5 characters).');
  if (!p.projectKey) throw new L.RuleError('Choose a Jira project.');
  const base = await baseUrl(req);
  const url = pageUrl(base, sop.pageId);
  const docName = sop.title.startsWith(sop.sopId) ? sop.title : `${sop.sopId} ${sop.title}`;
  const issue = await A.createJiraIssue({
    projectKey: p.projectKey,
    summary: `[CAPA][${sop.sopId}] ${summary}`,
    descriptionLines: [
      `Corrective / preventive action raised from "${docName}" (effective v${sop.effectiveVersion ?? '-'}) by ${user.name} via SOP Guardian.`,
      ...((p.description || '').trim() ? [(p.description || '').trim()] : []),
      url ? `Controlled document: ${url}` : '',
    ],
    labels: ['capa', 'sop-guardian', sop.sopId.toLowerCase()],
  });
  if (url) await A.addRemoteLink(issue.key, url, docName).catch((e) => console.warn('remote link', e.message));
  await store.linkIssue(issue.key, sop.pageId);
  return L.linkCapa(sop, user, { key: issue.key, summary, url: base ? `${base}/browse/${issue.key}` : null }, now);
});

// ---------- dashboard (global page) ----------

async function dashboardData(req) {
  const sops = await store.listSops();
  const versions = await A.getPageVersions(sops.map((s) => s.pageId));
  const base = await baseUrl(req);
  const now = nowIso();
  const items = [];
  const activity = [];
  for (const sop of sops) {
    const v = versions[sop.pageId];
    if (!v) continue; // page deleted or not visible to this user
    const audit = await store.getAudit(sop.pageId);
    const s = { ...sop, title: v.title || sop.title };
    items.push({ sop: s, audit, summary: L.summarize(s, now, v.version), pageUrl: pageUrl(base, sop.pageId) });
    for (const e of audit.slice(-5)) activity.push({ ...e, sopId: sop.sopId, pageId: sop.pageId });
  }
  items.sort((a, b) => a.sop.sopId.localeCompare(b.sop.sopId, undefined, { numeric: true }));
  activity.sort((a, b) => (a.at < b.at ? 1 : -1));
  const metrics = L.portfolioMetrics(items.map((i) => i.summary));
  return { items, metrics, activity: activity.slice(0, 12), base, now };
}

define('getDashboard', async (req) => {
  const { items, metrics, activity } = await dashboardData(req);
  return {
    metrics,
    activity,
    rows: items.map((i) => ({ ...i.summary, pageUrl: i.pageUrl, chainOk: L.verifyAudit(i.audit).ok })),
  };
});

define('listSpaces', async () => A.listSpaces());

define('seedDemo', async (req) => {
  const { spaceId } = req.payload || {};
  if (!spaceId) throw new L.RuleError('Choose a space for the demo SOPs.');
  return seedDemo(String(spaceId), await me(req));
});

define('evidencePack', async (req) => {
  const { spaceId } = req.payload || {};
  if (!spaceId) throw new L.RuleError('Choose a space for the evidence pack.');
  const user = await me(req);
  const data = await dashboardData(req);
  if (!data.items.length) throw new L.RuleError('No SOPs registered yet.');
  const now = nowIso();
  const html = buildEvidencePack({ items: data.items, metrics: data.metrics, generatedBy: user.name, now, baseUrl: data.base });
  const base = `Inspection Evidence Pack ${now.slice(0, 19).replace('T', ' ')} UTC`;
  let title = base;
  let page = null;
  for (let n = 2; !page; n++) {
    try {
      page = await A.createPage(String(spaceId), title, html);
    } catch (e) {
      if (e.status !== 400 || !/already exists/i.test(e.message) || n > 6) throw e;
      title = `${base} (${n})`; // a pack with this title exists: add a suffix
    }
  }
  await A.setFullWidth(page.id);
  return { title, url: pageUrl(data.base, page.id) };
});

// ---------- Jira issue panel ----------

define('getIssueSop', async (req) => {
  const issueKey = req.context?.extension?.issue?.key;
  if (!issueKey) throw new L.RuleError('No issue in context.');
  const link = await store.getIssueLink(issueKey);
  if (!link) return { linked: false };
  const sop = await store.getSop(link.pageId);
  if (!sop) return { linked: false };
  const base = await baseUrl(req);
  const now = nowIso();
  return { linked: true, summary: L.summarize(sop, now), pageUrl: pageUrl(base, sop.pageId) };
});

export const handler = resolver.getDefinitions();

// ---------- byline title (dynamic properties) ----------

export async function bylineProps(payload) {
  const id =
    payload?.extension?.content?.id || payload?.context?.extension?.content?.id || payload?.content?.id || payload?.contentId;
  const sop = id ? await store.getSop(String(id)) : null;
  if (!sop) return { title: 'SOP Guardian' };
  const now = nowIso();
  const s = L.summarize(sop, now);
  let state = s.statusLabel;
  if (sop.status === L.STATUS.EFFECTIVE && s.reviewState === 'OVERDUE') state = 'Review overdue';
  else if (sop.status !== L.STATUS.EFFECTIVE && sop.effectiveVersion) state = `v${sop.effectiveVersion} effective, v${sop.version} ${s.statusLabel.toLowerCase()}`;
  const ver = sop.status === L.STATUS.EFFECTIVE ? ` v${sop.effectiveVersion}` : sop.effectiveVersion ? '' : ` v${sop.version}`;
  return { title: `${sop.sopId} · ${state}${ver}`, tooltip: `SOP Guardian: training ${s.training.pct}%` };
}

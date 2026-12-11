import Resolver from '@forge/resolver';
import * as L from './lib/logic.js';
import * as store from './lib/store.js';
import * as A from './lib/atlassian.js';
import { seedDemo } from './lib/seed.js';
import { buildEvidencePack } from './lib/evidence.js';
import { diffPages } from './lib/diff.js';
import { raiseCapa, nudgeTraining, verifyUncontrolled } from './lib/actions.js';
import { runAutopilot } from './lib/autopilot.js';

export { listSopsAction, sopDetailsAction, auditReadinessAction, sopContentAction, raiseCapaAction, nudgeTrainingAction } from './agent.js';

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
const versionUrl = (base, pageId, v) => (base && v ? `${base}/wiki/pages/viewpage.action?pageId=${pageId}&pageVersion=${v}` : null);

/**
 * Redline for the situation that matters right now:
 *  - uncontrolled edit: approved content vs. current page
 *  - in review: approved (effective) content vs. the exact version submitted for signature
 *  - revision draft: approved content vs. the work in progress
 */
async function redline(sop, page, base) {
  let kind = null;
  let from = sop.approvedPageVersion;
  let to = page.version;
  if (L.uncontrolledEdit(sop, page.version)) kind = 'uncontrolled';
  else if (sop.status === L.STATUS.IN_REVIEW) {
    kind = 'review';
    to = sop.draftPageVersion ?? page.version;
  } else if (sop.status === L.STATUS.DRAFT && sop.effectiveVersion && from != null && page.version > from) kind = 'draft';
  if (!kind) return null;
  if (from == null) return { kind, isNew: true, toVersion: to };
  if (Number(from) === Number(to)) return { kind, fromVersion: from, toVersion: to, summary: 'No text changes', changes: [] };
  try {
    const [a, b] = await Promise.all([A.getPageBody(sop.pageId, from), A.getPageBody(sop.pageId, to)]);
    const d = diffPages(a.storage, b.storage);
    return {
      kind,
      fromVersion: from,
      toVersion: to,
      summary: d.summary,
      changes: d.changes.slice(0, 30),
      truncated: d.changes.length > 30,
      approvedUrl: versionUrl(base, sop.pageId, from),
    };
  } catch (e) {
    console.warn('redline', e.message);
    return { kind, fromVersion: from, toVersion: to, error: 'Could not load page history.' };
  }
}

async function load(pageId) {
  const sop = await store.getSop(pageId);
  if (!sop) throw new L.RuleError('This page is not registered as an SOP yet.');
  return sop;
}

async function panelView(req, pageId, user) {
  const [page, stored] = await Promise.all([A.getPage(pageId), store.getSop(pageId)]);
  if (!stored) return { page, me: user, sop: null };
  const sop = await verifyUncontrolled(stored, page.version);
  const audit = await store.getAudit(pageId);
  const now = nowIso();
  const training = L.trainingStatus(sop);
  const k = L.personKey(user);
  const capaStatus = await A.issueStatuses(sop.capas.map((c) => c.key)).catch(() => ({}));
  const base = await baseUrl(req);
  const diff = await redline(sop, page, base);
  return {
    page,
    me: user,
    sop,
    diff,
    approvedUrl: versionUrl(base, pageId, sop.approvedPageVersion),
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

/** Cheap check used by the page views to notice edits published without a full page reload. */
define('pageVersion', async (req) => (await A.getPage(contentId(req))).version);

define('getPanel', async (req) => {
  const pageId = contentId(req);
  return panelView(req, pageId, await me(req));
});

/** Runs a transition, persists it with an audit entry, and returns the refreshed panel. */
function transition(name, apply) {
  define(name, async (req) => {
    const pageId = contentId(req);
    const user = await me(req);
    const page = await A.getPage(pageId);
    const sop = await verifyUncontrolled(await load(pageId), page.version);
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
transition('restoreApproved', async ({ sop, user, page, now }) => {
  if (!L.uncontrolledEdit(sop, page.version)) throw new L.RuleError('There is no uncontrolled change to restore.');
  if (L.personKey(sop.owner) !== L.personKey(user)) throw new L.RuleError(`Only the document owner (${sop.owner.name}) can restore the approved version.`);
  const approved = await A.getPageBody(sop.pageId, sop.approvedPageVersion);
  const restored = await A.updatePage(
    sop.pageId,
    page.title,
    approved.storage,
    page.version,
    `Restored approved v${sop.effectiveVersion} content (SOP Guardian)`
  );
  return L.restoreApproved(sop, user, { fromPageVersion: page.version, toPageVersion: restored.version }, now);
});
transition('retire', ({ sop, user, now, p }) => L.retire(sop, user, p.reason, now));

// ---------- CAPA (Jira) ----------

define('listJiraProjects', async () => {
  try {
    const [projects, settings] = await Promise.all([A.listJiraProjects(), store.getSettings()]);
    return projects.map((x) => ({ ...x, isDefault: x.key === settings.defaultProjectKey }));
  } catch (e) {
    throw new L.RuleError('Could not reach Jira. Make sure SOP Guardian is also installed in Jira on this site.');
  }
});

transition('raiseCapa', async ({ sop, user, now, p, req }) => {
  const { result } = await raiseCapa({ sop, user, projectKey: p.projectKey, summary: p.summary, description: p.description, base: await baseUrl(req), now });
  return result;
});

transition('nudgeTraining', async ({ sop, user, now }) => (await nudgeTraining({ sop, user, now })).result);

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
    const checked = await verifyUncontrolled(sop, v.version);
    const audit = await store.getAudit(sop.pageId);
    const s = { ...checked, title: v.title || sop.title };
    items.push({ sop: s, audit, summary: L.summarize(s, now, v.version), pageUrl: pageUrl(base, sop.pageId) });
    for (const e of audit.slice(-5)) activity.push({ ...e, sopId: sop.sopId, pageId: sop.pageId });
  }
  items.sort((a, b) => a.sop.sopId.localeCompare(b.sop.sopId, undefined, { numeric: true }));
  activity.sort((a, b) => (a.at < b.at ? 1 : -1));
  const metrics = L.portfolioMetrics(items.map((i) => i.summary));
  return { items, metrics, activity: activity.slice(0, 12), base, now };
}

define('getDashboard', async (req) => {
  const [{ items, metrics, activity, base }, settings] = await Promise.all([dashboardData(req), store.getSettings()]);
  // Every Jira task the autopilot has opened, so links never disappear after the run that created them.
  const autopilotTasks = [];
  for (const i of items) {
    const auto = i.sop.automation || {};
    if (auto.uncontrolledTask) autopilotTasks.push({ key: auto.uncontrolledTask.key, type: 'uncontrolled', sopId: i.sop.sopId });
    if (auto.reviewTask) autopilotTasks.push({ key: auto.reviewTask.key, type: 'review', sopId: i.sop.sopId });
  }
  const taskStatus = await A.issueStatuses(autopilotTasks.map((t) => t.key)).catch(() => ({}));
  for (const t of autopilotTasks) {
    t.url = base ? `${base}/browse/${t.key}` : null;
    t.status = taskStatus[t.key]?.status || null;
  }
  return {
    metrics,
    activity,
    settings: { defaultProjectKey: settings.defaultProjectKey || null, lastAutopilotRun: settings.lastAutopilotRun || null },
    rows: items.map((i) => ({ ...i.summary, pageUrl: i.pageUrl, chainOk: L.verifyAudit(i.audit).ok })),
    autopilotTasks,
  };
});

define('listSpaces', async () => A.listSpaces());

// ---------- autopilot + settings ----------

define('runAutopilot', async (req) => {
  await me(req); // only signed-in users can trigger a manual run
  return runAutopilot({ asApp: true, trigger: 'manual' });
});

define('setDefaultProject', async (req) => {
  const key = req.payload?.projectKey;
  if (!key) throw new L.RuleError('Choose a Jira project.');
  await store.saveSettings({ defaultProjectKey: key });
  return { defaultProjectKey: key };
});

// ---------- bulk import ----------

const SOP_TITLE = /^([A-Z][A-Z0-9]{1,9}-d{1,5})/;

define('importPreview', async (req) => {
  const { spaceId } = req.payload || {};
  if (!spaceId) throw new L.RuleError('Choose a space.');
  const [pages, sops] = await Promise.all([A.listSpacePages(String(spaceId)), store.listSops()]);
  const known = new Set(sops.map((s) => s.pageId));
  return pages
    .filter((pg) => SOP_TITLE.test(pg.title) && !known.has(pg.id))
    .map((pg) => ({ pageId: pg.id, title: pg.title, sopId: SOP_TITLE.exec(pg.title)[1] }));
});

define('importSops', async (req) => {
  const { spaceId, reviewIntervalMonths = 12 } = req.payload || {};
  if (!spaceId) throw new L.RuleError('Choose a space.');
  const user = await me(req);
  const [pages, sops] = await Promise.all([A.listSpacePages(String(spaceId)), store.listSops()]);
  const known = new Set(sops.map((s) => s.pageId));
  const usedIds = new Set(sops.map((s) => s.sopId));
  const imported = [];
  for (const pg of pages) {
    const m = SOP_TITLE.exec(pg.title);
    if (!m || known.has(pg.id) || usedIds.has(m[1])) continue;
    const now = nowIso();
    const { sop, event } = L.registerSop(
      { pageId: pg.id, title: pg.title, pageVersion: pg.version },
      user,
      { sopId: m[1], approvers: [], trainees: [], reviewIntervalMonths },
      now
    );
    await store.commit(sop, { ...event, details: `${event.details}. Imported in bulk from the space` }, user, now);
    usedIds.add(m[1]);
    imported.push({ sopId: m[1], title: pg.title });
  }
  return imported;
});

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

/** Forge scheduled trigger: daily compliance autopilot. */
export async function dailyAutopilot() {
  const run = await runAutopilot({ asApp: true, trigger: 'schedule' });
  console.log('autopilot', JSON.stringify({ created: run.created.length, flagged: run.flagged.length }));
}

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

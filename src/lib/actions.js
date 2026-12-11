// Shared "do something" operations used by the UI, the Rovo agent and the daily autopilot.
import * as L from './logic.js';
import * as store from './store.js';
import * as A from './atlassian.js';
import { diffPages } from './diff.js';

export const pageUrl = (base, pageId) => (base ? `${base}/wiki/pages/viewpage.action?pageId=${pageId}` : null);
const docName = (sop) => (sop.title.startsWith(sop.sopId) ? sop.title : `${sop.sopId} ${sop.title}`);

/** Creates a CAPA issue in Jira, links it both ways, and returns the transition for the SOP record. */
export async function raiseCapa({ sop, user, projectKey, summary, description, base, now }) {
  const s = (summary || '').trim();
  if (s.length < 5) throw new L.RuleError('Describe the CAPA (at least 5 characters).');
  const key = projectKey || (await store.getSettings()).defaultProjectKey;
  if (!key) throw new L.RuleError('Choose a Jira project.');
  const url = pageUrl(base, sop.pageId);
  const issue = await A.createJiraIssue({
    projectKey: key,
    summary: `[CAPA][${sop.sopId}] ${s}`,
    descriptionLines: [
      `Corrective / preventive action raised from "${docName(sop)}" (effective v${sop.effectiveVersion ?? '-'}) by ${user.name} via SOP Guardian.`,
      ...((description || '').trim() ? [(description || '').trim()] : []),
      url ? `Controlled document: ${url}` : '',
    ],
    labels: ['capa', 'sop-guardian', sop.sopId.toLowerCase()],
  });
  if (url) await A.addRemoteLink(issue.key, url, docName(sop)).catch((e) => console.warn('remote link', e.message));
  await store.linkIssue(issue.key, sop.pageId);
  await store.saveSettings({ defaultProjectKey: key });
  return {
    issue,
    result: L.linkCapa(sop, user, { key: issue.key, summary: s, url: base ? `${base}/browse/${issue.key}` : null }, now),
  };
}

/**
 * Training nudge: posts a page comment @mentioning everyone not yet trained on the effective version.
 * Confluence then notifies them (in-app and by email). People without Atlassian accounts are listed by name.
 */
export async function nudgeTraining({ sop, user, now }) {
  const t = L.trainingStatus(sop);
  if (sop.effectiveVersion == null) throw new L.RuleError('There is no effective version to train on yet.');
  const missing = t.rows.filter((r) => !r.acknowledged).map((r) => r.person);
  if (!missing.length) throw new L.RuleError(`Everyone is already trained on v${sop.effectiveVersion}.`);
  const withAccount = missing.filter((p) => p.accountId);
  const nameOnly = missing.filter((p) => !p.accountId);
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const mentions = withAccount.map((p) => `<ac:link><ri:user ri:account-id="${esc(p.accountId)}" /></ac:link>`).join(' ');
  const html =
    `<p><strong>Training reminder from SOP Guardian.</strong> ${mentions} ` +
    `${nameOnly.length ? `${esc(nameOnly.map((p) => p.name).join(', '))} ` : ''}` +
    `please read <strong>${esc(sop.sopId)} v${sop.effectiveVersion}</strong> and click <em>I have read and understood</em> in the SOP Guardian banner at the top of this page.</p>` +
    `<p>Requested by ${esc(user.name)}.</p>`;
  await A.addFooterComment(sop.pageId, html);
  return {
    reminded: missing.map((p) => p.name),
    result: {
      sop: { ...sop, updatedAt: now },
      event: {
        action: 'TRAINING_REMINDER',
        details: `Training reminder for v${sop.effectiveVersion} sent to ${missing.length}: ${missing.map((p) => p.name).join(', ')}`,
      },
    },
  };
}

export const SYSTEM = { accountId: null, name: 'SOP Guardian' };

/**
 * A new page version is only an uncontrolled change if the words changed. If someone merely re-saved
 * the page (or only formatting changed), confirm the approved content is intact, record that in the
 * audit trail, and move the approved pointer forward. Returns the (possibly updated) SOP.
 */
export async function verifyUncontrolled(sop, currentPageVersion, { asApp = false } = {}) {
  if (!L.uncontrolledEdit(sop, currentPageVersion)) return sop;
  try {
    const [a, b] = await Promise.all([
      A.getPageBody(sop.pageId, sop.approvedPageVersion, asApp),
      A.getPageBody(sop.pageId, currentPageVersion, asApp),
    ]);
    if (diffPages(a.storage, b.storage).changes.length) return sop; // real text change: keep the alarm
    const now = new Date().toISOString();
    const next = { ...sop, approvedPageVersion: Number(currentPageVersion), updatedAt: now };
    await store.commit(
      next,
      {
        action: 'VERIFIED_UNCHANGED',
        details: `Page saved as version ${currentPageVersion} with no text changes: approved v${sop.effectiveVersion} wording confirmed intact`,
      },
      SYSTEM,
      now
    );
    return next;
  } catch (e) {
    console.warn('verifyUncontrolled', e.message);
    return sop;
  }
}

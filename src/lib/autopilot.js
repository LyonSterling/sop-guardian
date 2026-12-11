// Daily compliance autopilot: runs every day (Forge scheduled trigger) or on demand from the dashboard.
// It turns compliance risks into owned, trackable Jira work, exactly once per risk:
//   - periodic review overdue          -> Jira task for the SOP owner
//   - page edited after approval       -> Jira task for the SOP owner (one per offending page version)
import * as L from './logic.js';
import * as store from './store.js';
import * as A from './atlassian.js';
import { pageUrl, verifyUncontrolled } from './actions.js';

export const AUTOPILOT = { accountId: null, name: 'SOP Guardian autopilot' };

/** Decides what the autopilot should do for one SOP. Pure: unit tested. */
export function plan(sop, currentPageVersion, now) {
  const tasks = [];
  if (sop.status === L.STATUS.RETIRED || sop.effectiveVersion == null) return tasks;
  const auto = sop.automation || {};
  if (L.reviewState(sop, now) === 'OVERDUE' && auto.reviewTask?.dueDate !== sop.nextReviewDate) {
    tasks.push({
      type: 'review',
      summary: `[Review overdue][${sop.sopId}] Periodic review was due ${sop.nextReviewDate.slice(0, 10)}`,
      lines: [
        `The periodic review of ${sop.sopId} "${sop.title}" (effective v${sop.effectiveVersion}) was due on ${sop.nextReviewDate.slice(0, 10)}.`,
        'Open the SOP and click "Complete periodic review" if it is still valid, or "Start revision" if it needs changes.',
      ],
    });
  }
  if (L.uncontrolledEdit(sop, currentPageVersion) && auto.uncontrolledTask?.pageVersion !== currentPageVersion) {
    tasks.push({
      type: 'uncontrolled',
      summary: `[Uncontrolled change][${sop.sopId}] Page edited after v${sop.effectiveVersion} was approved`,
      lines: [
        `${sop.sopId} "${sop.title}" was edited after v${sop.effectiveVersion} was approved (approved page version ${sop.approvedPageVersion}, now ${currentPageVersion}).`,
        'Open the SOP: restore the approved version, or start a revision so the change is reviewed and e-signed.',
      ],
    });
  }
  return tasks;
}

export async function runAutopilot({ asApp = true, trigger = 'schedule' } = {}) {
  const now = new Date().toISOString();
  const settings = await store.getSettings();
  const projectKey = settings.defaultProjectKey;
  const sops = await store.listSops();
  const versions = await A.getPageVersions(
    sops.map((s) => s.pageId),
    asApp
  );
  const base = await A.siteBaseUrl(asApp).catch(() => null);
  const created = [];
  const flagged = [];
  for (const sop of sops) {
    const v = versions[sop.pageId];
    if (!v) continue;
    Object.assign(sop, await verifyUncontrolled(sop, v.version, { asApp })); // keep later saves in sync
    const tasks = plan(sop, v.version, now);
    for (const t of tasks) {
      flagged.push(`${sop.sopId}: ${t.type === 'review' ? 'review overdue' : 'uncontrolled change'}`);
      if (!projectKey) continue; // nothing to create until a Jira project is known
      const url = pageUrl(base, sop.pageId);
      try {
        const issue = await A.createJiraIssue({
          projectKey,
          summary: t.summary,
          descriptionLines: [...t.lines, url ? `Controlled document: ${url}` : null, 'Created automatically by SOP Guardian autopilot.'],
          labels: ['sop-guardian', 'autopilot', sop.sopId.toLowerCase()],
          assigneeId: sop.owner.accountId,
          asApp,
        });
        if (url) await A.addRemoteLink(issue.key, url, sop.title, asApp).catch(() => {});
        await store.linkIssue(issue.key, sop.pageId);
        const automation = { ...(sop.automation || {}) };
        if (t.type === 'review') automation.reviewTask = { key: issue.key, dueDate: sop.nextReviewDate };
        else automation.uncontrolledTask = { key: issue.key, pageVersion: v.version };
        Object.assign(sop, { automation });
        await store.commit(
          { ...sop, automation, updatedAt: now },
          { action: 'AUTOPILOT_TASK', details: `Autopilot created ${issue.key} for ${sop.owner.name}: ${t.summary}` },
          AUTOPILOT,
          now
        );
        created.push({ key: issue.key, sopId: sop.sopId, type: t.type, url: base ? `${base}/browse/${issue.key}` : null });
      } catch (e) {
        console.warn('autopilot', sop.sopId, e.message);
      }
    }
  }
  const run = { at: now, trigger, created, flagged, projectKey: projectKey || null };
  await store.saveSettings({ lastAutopilotRun: run });
  return run;
}

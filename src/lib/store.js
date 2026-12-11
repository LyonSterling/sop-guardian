// Persistence on Forge Key-Value Store (hosted by Atlassian; data never leaves the customer's site).
import { kvs, WhereConditions } from '@forge/kvs';
import { appendAudit } from './logic.js';

const sopKey = (pageId) => `sop:${pageId}`;
const auditKey = (pageId) => `audit:${pageId}`;
const capaKey = (issueKey) => `capa:${issueKey}`;

export async function getSop(pageId) {
  return (await kvs.get(sopKey(pageId))) || null;
}

export async function getAudit(pageId) {
  return (await kvs.get(auditKey(pageId))) || [];
}

export async function listSops() {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith('sop:')).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    out.push(...page.results.map((r) => r.value));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

/** Saves the SOP and appends its audit event in one atomic transaction. */
export async function commit(sop, event, actor, now) {
  const log = await getAudit(sop.pageId);
  const nextLog = appendAudit(log, event, actor, sop.version, now);
  await kvs.transact().set(sopKey(sop.pageId), sop).set(auditKey(sop.pageId), nextLog).execute();
  return { sop, audit: nextLog };
}

/** Writes a pre-built SOP + audit log (used by the demo seeder). */
export async function put(sop, log) {
  await kvs.transact().set(sopKey(sop.pageId), sop).set(auditKey(sop.pageId), log).execute();
}

export async function linkIssue(issueKey, pageId) {
  await kvs.set(capaKey(issueKey), { pageId: String(pageId) });
}

export async function getIssueLink(issueKey) {
  return (await kvs.get(capaKey(issueKey))) || null;
}

export async function getSettings() {
  return (await kvs.get('settings')) || {};
}

export async function saveSettings(patch) {
  const cur = await getSettings();
  await kvs.set('settings', { ...cur, ...patch });
}

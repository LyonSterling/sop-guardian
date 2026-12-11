// Thin wrappers around Confluence and Jira REST APIs, called as the signed-in user.
import api, { route } from '@forge/api';

/** Acts as the signed-in user by default, or as the app itself (scheduled jobs have no user). */
const client = (asApp) => (asApp ? api.asApp() : api.asUser());

async function json(res, what) {
  if (!res.ok) {
    let body = '';
    try {
      body = await res.text();
    } catch (e) {
      /* ignore */
    }
    const err = new Error(`${what} failed (${res.status}). ${body.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

// ---------- Confluence ----------

export async function currentConfluenceUser() {
  const u = await json(await api.asUser().requestConfluence(route`/wiki/rest/api/user/current`), 'Load current user');
  return { accountId: u.accountId, name: u.displayName || u.publicName || 'Unknown user' };
}

export async function confluenceUserNames(accountIds) {
  const out = [];
  for (const id of accountIds || []) {
    if (!id) continue;
    try {
      const u = await json(
        await api.asUser().requestConfluence(route`/wiki/rest/api/user?accountId=${id}`),
        'Load user'
      );
      out.push({ accountId: id, name: u.displayName || u.publicName || 'Unknown user' });
    } catch (e) {
      out.push({ accountId: id, name: 'Unknown user' });
    }
  }
  return out;
}

export async function getPage(pageId) {
  const p = await json(await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}`), 'Load page');
  return {
    id: String(p.id),
    title: p.title,
    version: p.version?.number ?? null,
    spaceId: p.spaceId,
    webui: p._links?.webui || null,
  };
}

/** Current version numbers for many pages in one call (used by the dashboard to detect uncontrolled edits). */
export async function getPageVersions(pageIds, asApp = false) {
  const versions = {};
  const ids = [...pageIds];
  while (ids.length) {
    const chunk = ids.splice(0, 100);
    const res = await client(asApp).requestConfluence(route`/wiki/api/v2/pages?id=${chunk.join(',')}&limit=100`);
    if (!res.ok) continue; // pages the viewer cannot see are simply skipped
    const data = await res.json();
    for (const p of data.results || []) versions[String(p.id)] = { version: p.version?.number ?? null, title: p.title };
  }
  return versions;
}

export async function siteBaseUrl(asApp = false) {
  try {
    // Every v2 list response carries the site base URL in _links.base (e.g. https://x.atlassian.net/wiki).
    const res = await client(asApp).requestConfluence(route`/wiki/api/v2/spaces?limit=1`);
    if (res.ok) {
      const d = await res.json();
      if (d._links?.base) return d._links.base.replace(/\/wiki\/?$/, '');
    }
  } catch (e) {
    /* fall through */
  }
  return null;
}

export async function listSpaces() {
  const d = await json(
    await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=100&status=current&sort=name`),
    'List spaces'
  );
  return (d.results || []).map((s) => ({ id: String(s.id), key: s.key, name: s.type === 'personal' ? `${s.name} (personal)` : s.name }));
}

export async function createPage(spaceId, title, storageXhtml, parentId) {
  const body = {
    spaceId,
    status: 'current',
    title,
    body: { representation: 'storage', value: storageXhtml },
  };
  if (parentId) body.parentId = String(parentId);
  const p = await json(
    await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    }),
    `Create page "${title}"`
  );
  return { id: String(p.id), title: p.title, version: p.version?.number ?? 1, webui: p._links?.webui || null };
}

export async function findPageByTitle(spaceId, title) {
  const d = await json(
    await api.asUser().requestConfluence(route`/wiki/api/v2/spaces/${spaceId}/pages?title=${title}&limit=1`),
    'Find page'
  );
  const p = (d.results || [])[0];
  return p ? { id: String(p.id), title: p.title, version: p.version?.number ?? 1 } : null;
}

// ---------- Jira ----------

export async function listJiraProjects() {
  const d = await json(
    await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=50&orderBy=name`),
    'List Jira projects'
  );
  return (d.values || []).map((p) => ({ id: p.id, key: p.key, name: p.name }));
}

async function pickIssueType(projectKey, asApp = false) {
  const d = await json(
    await client(asApp).requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`),
    'Load issue types'
  );
  const types = (d.issueTypes || d.values || []).filter((t) => !t.subtask);
  const prefer = ['Task', 'Bug', 'Story'];
  for (const name of prefer) {
    const t = types.find((x) => x.name === name);
    if (t) return t.id;
  }
  if (!types.length) throw new Error(`No usable issue type in project ${projectKey}.`);
  return types[0].id;
}

const adfParagraphs = (lines) => ({
  type: 'doc',
  version: 1,
  content: lines.map((text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })),
});

export async function createJiraIssue({ projectKey, summary, descriptionLines, labels, assigneeId, asApp = false }) {
  const issuetypeId = await pickIssueType(projectKey, asApp);
  const post = (withAssignee) =>
    client(asApp).requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        fields: {
          project: { key: projectKey },
          issuetype: { id: issuetypeId },
          summary,
          description: adfParagraphs(descriptionLines.filter((l) => l !== null)),
          labels: labels || [],
          ...(withAssignee && assigneeId ? { assignee: { accountId: assigneeId } } : {}),
        },
      }),
    });
  let res = await post(true);
  if (!res.ok && assigneeId) res = await post(false); // assignee not assignable in this project: create unassigned
  const created = await json(res, 'Create Jira issue');
  return { key: created.key, id: created.id };
}

export async function addRemoteLink(issueKey, url, title, asApp = false) {
  await json(
    await client(asApp).requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ object: { url, title, icon: { title: 'SOP Guardian' } } }),
    }),
    'Link issue to SOP page'
  );
}

export async function issueStatuses(keys) {
  if (!keys.length) return {};
  const jql = `key in (${keys.join(',')})`;
  try {
    const d = await json(
      await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jql, fields: ['status', 'summary'], maxResults: 100 }),
      }),
      'Load CAPA statuses'
    );
    const out = {};
    for (const i of d.issues || []) {
      out[i.key] = { status: i.fields?.status?.name, category: i.fields?.status?.statusCategory?.key };
    }
    return out;
  } catch (e) {
    return {};
  }
}

export async function currentJiraUser() {
  const u = await json(await api.asUser().requestJira(route`/rest/api/3/myself`), 'Load current user');
  return { accountId: u.accountId, name: u.displayName || 'Unknown user' };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Publishes new page content. Confluence can answer 409 when a page was saved moments ago
 * (the previous save is still committing) or someone else saved in between: we re-read the
 * live version number and retry.
 */
export async function updatePage(pageId, title, storageXhtml, currentVersion, message) {
  let version = Number(currentVersion);
  for (let attempt = 1; ; attempt++) {
    const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        id: String(pageId),
        status: 'current',
        title,
        body: { representation: 'storage', value: storageXhtml },
        version: { number: version + 1, message: message || 'Updated by SOP Guardian' },
      }),
    });
    if (res.status === 409 && attempt < 4) {
      await sleep(1200 * attempt);
      const live = await getPage(pageId).catch(() => null);
      if (live && live.version) version = Number(live.version);
      continue;
    }
    const p = await json(res, `Update page "${title}"`);
    return { id: String(p.id), title: p.title, version: p.version?.number ?? version + 1 };
  }
}

/** Shows the page in full-width layout (better for wide evidence tables). Best effort. */
export async function setFullWidth(pageId) {
  for (const key of ['content-appearance-published', 'content-appearance-draft']) {
    try {
      await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}/properties`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ key, value: 'full-width' }),
      });
    } catch (e) {
      console.warn('setFullWidth', e.message);
    }
  }
}

/** Storage-format body of a page at a given version (or the current version when omitted). */
export async function getPageBody(pageId, version, asApp = false) {
  const v2 = version
    ? route`/wiki/api/v2/pages/${pageId}?body-format=storage&version=${version}`
    : route`/wiki/api/v2/pages/${pageId}?body-format=storage`;
  const res = await client(asApp).requestConfluence(v2);
  if (res.ok) {
    const p = await res.json();
    if (p.body?.storage?.value != null) return { title: p.title, version: p.version?.number ?? version, storage: p.body.storage.value };
  }
  // Fallback: v1 API serves historical versions too.
  const v1 = version
    ? route`/wiki/rest/api/content/${pageId}?status=historical&version=${version}&expand=body.storage,version`
    : route`/wiki/rest/api/content/${pageId}?expand=body.storage,version`;
  const p = await json(await client(asApp).requestConfluence(v1), `Load page version ${version ?? 'current'}`);
  return { title: p.title, version: p.version?.number ?? version, storage: p.body?.storage?.value || '' };
}

export async function addFooterComment(pageId, storageXhtml) {
  return json(
    await api.asUser().requestConfluence(route`/wiki/api/v2/footer-comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ pageId: String(pageId), body: { representation: 'storage', value: storageXhtml } }),
    }),
    'Post page comment'
  );
}

/** All current pages in a space (titles only), for bulk import. */
export async function listSpacePages(spaceId) {
  const out = [];
  let cursor = null;
  for (let i = 0; i < 10; i++) {
    const r = cursor
      ? route`/wiki/api/v2/spaces/${spaceId}/pages?limit=250&status=current&cursor=${cursor}`
      : route`/wiki/api/v2/spaces/${spaceId}/pages?limit=250&status=current`;
    const d = await json(await api.asUser().requestConfluence(r), 'List space pages');
    for (const pg of d.results || []) out.push({ id: String(pg.id), title: pg.title, version: pg.version?.number ?? 1 });
    const next = d._links?.next;
    if (!next) break;
    const m = /cursor=([^&]+)/.exec(next);
    if (!m) break;
    cursor = decodeURIComponent(m[1]);
  }
  return out;
}

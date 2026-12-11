import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const STATUS_APPEARANCE = { DRAFT: 'default', IN_REVIEW: 'inprogress', EFFECTIVE: 'success', RETIRED: 'removed' };
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '-');
const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';

const tile = xcss({
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  backgroundColor: 'elevation.surface.raised',
  boxShadow: 'elevation.shadow.raised',
  minWidth: '150px',
});
const scoreTile = (score) =>
  xcss({
    padding: 'space.200',
    borderRadius: 'border.radius.200',
    minWidth: '210px',
    backgroundColor: score >= 85 ? 'color.background.success' : score >= 60 ? 'color.background.warning' : 'color.background.danger',
  });
const card = xcss({
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  backgroundColor: 'elevation.surface',
});
const todoRow = xcss({
  paddingBlock: 'space.100',
  paddingInline: 'space.150',
  borderRadius: 'border.radius.100',
  backgroundColor: 'color.background.neutral.subtle',
});
const narrow = xcss({ width: '280px' });

function Kpi({ label, value, hint, tone }) {
  return (
    <Box xcss={tile}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">
          {label}
        </Text>
        <Heading size="large" color={tone}>
          {String(value)}
        </Heading>
        {hint && (
          <Text size="small" color="color.text.subtlest">
            {hint}
          </Text>
        )}
      </Stack>
    </Box>
  );
}

/** Turns the register into a prioritised to-do list: what to fix first, with a direct link. */
function attentionItems(rows) {
  const items = [];
  for (const r of rows) {
    if (r.status === 'RETIRED') continue;
    if (r.uncontrolledEdit)
      items.push({ rank: 0, sev: 'Critical', tone: 'removed', text: `${r.sopId} was edited after approval (uncontrolled change)`, action: 'Review the change', url: r.pageUrl });
    if (r.reviewState === 'OVERDUE')
      items.push({ rank: 1, sev: 'Major', tone: 'removed', text: `${r.sopId} periodic review overdue since ${fmtDate(r.nextReviewDate)}`, action: 'Complete review', url: r.pageUrl });
    if (r.effectiveVersion && r.untrained.length)
      items.push({
        rank: 1,
        sev: 'Major',
        tone: 'moved',
        text: `${r.sopId}: ${r.untrained.length} not trained on v${r.effectiveVersion} (${r.untrained.slice(0, 3).join(', ')}${r.untrained.length > 3 ? '…' : ''})`,
        action: 'Remind them',
        url: r.pageUrl,
      });
    if (r.pendingApprovers.length)
      items.push({ rank: 2, sev: 'Waiting', tone: 'inprogress', text: `${r.sopId} v${r.version} needs a signature from ${r.pendingApprovers.join(', ')}`, action: 'Open', url: r.pageUrl });
    if (r.reviewState === 'DUE_SOON')
      items.push({ rank: 3, sev: 'Soon', tone: 'default', text: `${r.sopId} review due ${fmtDate(r.nextReviewDate)}`, action: 'Open', url: r.pageUrl });
    if (r.status === 'DRAFT' && !r.effectiveVersion)
      items.push({ rank: 3, sev: 'Draft', tone: 'default', text: `${r.sopId} is a draft and not yet in force`, action: 'Submit for approval', url: r.pageUrl });
  }
  return items.sort((a, b) => a.rank - b.rank);
}

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null); // name of the running action
  const [spaces, setSpaces] = useState([]);
  const [space, setSpace] = useState(null);
  const [projects, setProjects] = useState(null);
  const [project, setProject] = useState(null);
  const [preview, setPreview] = useState(null);

  const load = async () => {
    const r = await invoke('getDashboard');
    if (r.ok) setData(r.data);
    else setError(r.error);
  };

  useEffect(() => {
    load();
    loadProjects();
    invoke('listSpaces').then((r) => {
      if (r.ok) {
        const opts = r.data.map((s) => ({ label: s.name, value: s.id }));
        setSpaces(opts);
        // Prefer a quality / QMS space if there is one.
        const qms = opts.find((o) => /qms|quality|sop/i.test(o.label));
        if (opts.length) setSpace(qms || opts[0]);
        else setError('No Confluence spaces found. Create a space first.');
      } else setError(r.error);
    });
  }, []);

  function loadProjects() {
    invoke('listJiraProjects').then((r) => {
      if (!r.ok) return setProjects([]); // Jira not installed: automation still lists risks
      const opts = r.data.map((p) => ({ label: `${p.name} (${p.key})`, value: p.key, isDefault: p.isDefault }));
      setProjects(opts);
      setProject(opts.find((o) => o.isDefault) || null);
    });
  }

  const run = async (name, payload, onOk) => {
    setBusy(name);
    setError(null);
    setNotice(null);
    try {
      const r = await invoke(name, payload);
      if (!r.ok) setError(r.error);
      else {
        onOk(r.data);
        await load();
      }
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setBusy(null);
    }
  };
  const ok = (title, body) => setNotice({ title, body });

  const spacePicker = (id = 'space') => (
    <Box xcss={narrow}>
      <Stack space="space.050">
        <Label labelFor={id}>Confluence space</Label>
        <Select inputId={id} options={spaces} value={space} onChange={setSpace} />
      </Stack>
    </Box>
  );

  const evidenceButton = (
    <Button
      appearance="primary"
      isDisabled={!!busy || !space}
      onClick={() =>
        run('evidencePack', { spaceId: space.value }, (d) =>
          ok('Inspection Evidence Pack created', (
            <Link href={d.url} openNewTab>
              {`Open "${d.title}"`}
            </Link>
          ))
        )
      }
    >
      {busy === 'evidencePack' ? 'Building evidence pack…' : 'Generate evidence pack'}
    </Button>
  );

  if (!data) {
    return error ? (
      <SectionMessage appearance="error" title="Could not load the dashboard">
        <Text>{error}</Text>
      </SectionMessage>
    ) : (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" />
        <Text>Calculating inspection readiness…</Text>
      </Inline>
    );
  }

  const { metrics: m, rows, activity, settings, autopilotTasks = [] } = data;
  const todo = attentionItems(rows);
  const last = settings?.lastAutopilotRun;

  const messages = (
    <Stack space="space.100">
      {error && (
        <SectionMessage appearance="error" title="Something went wrong">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {notice && (
        <SectionMessage appearance="success" title={notice.title}>
          {typeof notice.body === 'string' ? <Text>{notice.body}</Text> : notice.body}
        </SectionMessage>
      )}
      {busy && (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text size="small">Working… this can take up to a minute on a slow connection.</Text>
        </Inline>
      )}
    </Stack>
  );

  const header = (
    <Inline spread="space-between" alignBlock="end" shouldWrap space="space.200">
      <Stack space="space.050">
        <Heading size="large">SOP Guardian</Heading>
        <Text color="color.text.subtle">Inspection readiness for your controlled procedures, live from Confluence and Jira.</Text>
      </Stack>
      {rows.length > 0 && (
        <Inline space="space.150" alignBlock="end" shouldWrap>
          {spacePicker('space-top')}
          <ButtonGroup>
            {evidenceButton}
            <Button isDisabled={!!busy} onClick={() => run('runAutopilot', {}, (d) => ok('Compliance check finished', autopilotSummary(d)))}>
              {busy === 'runAutopilot' ? 'Checking…' : 'Run compliance check'}
            </Button>
          </ButtonGroup>
        </Inline>
      )}
    </Inline>
  );

  // ---------- empty state: getting started ----------
  if (rows.length === 0) {
    return (
      <Box padding="space.300">
        <Stack space="space.300">
          {header}
          {messages}
          <SectionMessage appearance="discovery" title="Welcome! Let's make your procedures inspection-ready">
            <Text>Choose how to start. You can do all three.</Text>
          </SectionMessage>
          <Inline space="space.200" shouldWrap alignBlock="stretch">
            <Box xcss={card}>
              <Stack space="space.150">
                <Heading size="small">1. Explore with demo data</Heading>
                <Text>Load "Lagos BioPharma Ltd": 6 realistic SOPs with signatures, training records and a year of history.</Text>
                {spacePicker('space-demo')}
                <Box>
                  <Button appearance="primary" isDisabled={!!busy || !space} onClick={() => run('seedDemo', { spaceId: space.value }, (d) => ok('Demo company loaded', `Created ${d.length} demo SOPs.`))}>
                    Load demo company
                  </Button>
                </Box>
              </Stack>
            </Box>
            <Box xcss={card}>
              <Stack space="space.150">
                <Heading size="small">2. Import your existing SOPs</Heading>
                <Text>Already have pages titled like "SOP-012 …"? Register them all in one step from the Tools tab after loading, or right here.</Text>
                <Box>
                  <Button isDisabled={!!busy || !space} onClick={() => run('importSops', { spaceId: space.value }, (d) => ok('Import finished', d.length ? `Imported ${d.length}: ${d.map((x) => x.sopId).join(', ')}` : 'No unregistered SOP pages found in this space.'))}>
                    Import SOP pages from the selected space
                  </Button>
                </Box>
              </Stack>
            </Box>
            <Box xcss={card}>
              <Stack space="space.150">
                <Heading size="small">3. Control a single page</Heading>
                <Text>Edit any page, type /SOP Guardian, insert the control panel, publish, then click Register SOP.</Text>
              </Stack>
            </Box>
          </Inline>
        </Stack>
      </Box>
    );
  }

  // ---------- register table ----------
  const head = {
    cells: [
      { key: 'id', content: 'ID', isSortable: true, width: 9 },
      { key: 'title', content: 'Title', isSortable: true, width: 31 },
      { key: 'status', content: 'Status', width: 14 },
      { key: 'training', content: 'Training', isSortable: true, width: 13 },
      { key: 'review', content: 'Next review', isSortable: true, width: 12 },
      { key: 'flags', content: 'Attention' },
    ],
  };
  const tableRows = rows.map((r) => {
    const flags = [];
    if (r.uncontrolledEdit) flags.push(<Lozenge key="u" appearance="removed" isBold>Uncontrolled edit</Lozenge>);
    if (r.reviewState === 'OVERDUE') flags.push(<Lozenge key="o" appearance="removed">Review overdue</Lozenge>);
    if (r.reviewState === 'DUE_SOON') flags.push(<Lozenge key="d" appearance="moved">Review due soon</Lozenge>);
    if (r.pendingApprovers.length) flags.push(<Lozenge key="p" appearance="inprogress">{`Awaiting ${r.pendingApprovers.length} signature(s)`}</Lozenge>);
    if (r.effectiveVersion && r.untrained.length) flags.push(<Lozenge key="t" appearance="moved">{`${r.untrained.length} untrained`}</Lozenge>);
    if (r.openCapas.length) flags.push(<Lozenge key="c">{`${r.openCapas.length} CAPA`}</Lozenge>);
    if (!r.chainOk) flags.push(<Lozenge key="x" appearance="removed">Audit chain broken</Lozenge>);
    return {
      key: r.pageId,
      cells: [
        { key: r.sopId, content: <Text as="strong">{r.sopId}</Text> },
        { key: r.title, content: r.pageUrl ? <Link href={r.pageUrl}>{r.title.replace(`${r.sopId} `, '')}</Link> : r.title },
        {
          key: r.status,
          content: (
            <Stack space="space.050">
              <Lozenge appearance={STATUS_APPEARANCE[r.status]}>{`${r.statusLabel} v${r.version}`}</Lozenge>
              {r.effectiveVersion && r.status !== 'EFFECTIVE' && r.status !== 'RETIRED' && <Text size="small">{`v${r.effectiveVersion} in force`}</Text>}
            </Stack>
          ),
        },
        {
          key: r.effectiveVersion ? r.training.pct : -1,
          content: r.effectiveVersion ? (
            <Stack space="space.050">
              <ProgressBar value={r.training.pct / 100} appearance={r.training.pct === 100 ? 'success' : 'default'} ariaLabel={`${r.sopId} training`} />
              <Text size="small">{`${r.training.done}/${r.training.total} (${r.training.pct}%)`}</Text>
            </Stack>
          ) : (
            <Text size="small">-</Text>
          ),
        },
        { key: r.nextReviewDate || 'z', content: fmtDate(r.nextReviewDate) },
        { key: 'f', content: flags.length ? <Inline space="space.050" shouldWrap>{flags}</Inline> : <Lozenge appearance="success">OK</Lozenge> },
      ],
    };
  });

  return (
    <Box padding="space.300">
      <Stack space="space.250">
        {header}
        {messages}
        <Tabs id="dashboard-tabs">
          <TabList>
            <Tab>Overview</Tab>
            <Tab>{`Needs attention (${todo.length})`}</Tab>
            <Tab>Automation</Tab>
            <Tab>Activity</Tab>
            <Tab>Tools</Tab>
          </TabList>

          {/* ---------- Overview ---------- */}
          <TabPanel>
            <Box paddingBlock="space.200">
              <Stack space="space.300">
                <Inline space="space.200" shouldWrap alignBlock="stretch">
                  <Box xcss={scoreTile(m.readinessScore)}>
                    <Stack space="space.050">
                      <Text size="small">Inspection readiness</Text>
                      <Heading size="xlarge">{`${m.readinessScore}/100`}</Heading>
                      <Text size="small">{m.readinessScore >= 85 ? 'Ready for inspection' : m.readinessScore >= 60 ? 'Gaps to close' : 'High inspection risk'}</Text>
                    </Stack>
                  </Box>
                  <Kpi label="Controlled SOPs" value={m.totalSops} hint={`${m.effective} effective · ${m.inReview} in review`} />
                  <Kpi label="Training compliance" value={`${m.trainingPct}%`} hint={`${m.untrainedSeats} acknowledgements outstanding`} />
                  <Kpi label="Reviews overdue" value={m.overdueReviews} hint={`${m.dueSoon} due in 30 days`} tone={m.overdueReviews ? 'color.text.danger' : undefined} />
                  <Kpi label="Uncontrolled edits" value={m.uncontrolledEdits} hint="Pages changed after approval" tone={m.uncontrolledEdits ? 'color.text.danger' : undefined} />
                  <Kpi label="Linked CAPAs" value={m.openCapas} hint="Jira corrective actions" />
                </Inline>
                <Text size="small" color="color.text.subtlest">
                  How the score works: start at 100, minus 15 per uncontrolled edit, 10 per overdue review, up to 40 for training gaps, and 2 per draft not yet
                  in force.
                </Text>
                {todo.length > 0 && (
                  <SectionMessage appearance={todo[0].rank === 0 ? 'error' : 'warning'} title={`Fix first: ${todo[0].text}`}>
                    <Text>{`${todo.length} item(s) need attention. See the "Needs attention" tab for the full list.`}</Text>
                    {todo[0].url && (
                      <Link href={todo[0].url}>{`${todo[0].action} →`}</Link>
                    )}
                  </SectionMessage>
                )}
                <Stack space="space.100">
                  <Heading size="medium">SOP register</Heading>
                  <DynamicTable head={head} rows={tableRows} rowsPerPage={20} defaultSortKey="id" defaultSortOrder="ASC" />
                </Stack>
              </Stack>
            </Box>
          </TabPanel>

          {/* ---------- Needs attention ---------- */}
          <TabPanel>
            <Box paddingBlock="space.200">
              <Stack space="space.150">
                <Text>Everything an inspector would cite, most serious first. Click through to fix it on the SOP page.</Text>
                {todo.length === 0 && (
                  <SectionMessage appearance="success" title="Nothing needs attention">
                    <Text>Every SOP is approved, trained and within its review date.</Text>
                  </SectionMessage>
                )}
                {todo.map((t, i) => (
                  <Box key={i} xcss={todoRow}>
                    <Inline spread="space-between" alignBlock="center" space="space.200">
                      <Inline space="space.150" alignBlock="center">
                        <Lozenge appearance={t.tone} isBold={t.rank === 0}>
                          {t.sev}
                        </Lozenge>
                        <Text>{t.text}</Text>
                      </Inline>
                      {t.url && <Link href={t.url}>{`${t.action} →`}</Link>}
                    </Inline>
                  </Box>
                ))}
              </Stack>
            </Box>
          </TabPanel>

          {/* ---------- Automation ---------- */}
          <TabPanel>
            <Box paddingBlock="space.200">
              <Stack space="space.250">
                <SectionMessage appearance="information" title="Compliance autopilot runs every day">
                  <Text>
                    Every day SOP Guardian checks every SOP. When a periodic review becomes overdue, or an approved page is edited without a revision, it creates
                    a Jira task assigned to the SOP owner, once per problem, and records it in the SOP's audit trail.
                  </Text>
                </SectionMessage>
                <Inline space="space.200" alignBlock="end" shouldWrap>
                  <Box xcss={xcss({ width: '340px' })}>
                    <Stack space="space.050">
                      <Label labelFor="proj">Jira project for compliance tasks and CAPAs</Label>
                      <Select
                        inputId="proj"
                        options={projects || []}
                        value={project}
                        placeholder={projects ? 'Choose a project' : 'Loading projects…'}
                        onChange={setProject}
                      />
                    </Stack>
                  </Box>
                  <Button
                    isDisabled={!!busy || !project}
                    onClick={() => run('setDefaultProject', { projectKey: project.value }, (d) => ok('Saved', `Compliance tasks will be created in ${d.defaultProjectKey}.`))}
                  >
                    Save
                  </Button>
                  <Button appearance="primary" isDisabled={!!busy} onClick={() => run('runAutopilot', {}, (d) => ok('Compliance check finished', autopilotSummary(d)))}>
                    {busy === 'runAutopilot' ? 'Checking…' : 'Run check now'}
                  </Button>
                </Inline>
                <Text size="small" color="color.text.subtle">
                  {settings?.defaultProjectKey ? `Current project: ${settings.defaultProjectKey}` : 'No project chosen yet: risks are listed but no Jira tasks are created.'}
                </Text>
                <Box xcss={card}>
                  <Stack space="space.100">
                    <Heading size="small">{`Compliance tasks in Jira (${autopilotTasks.length})`}</Heading>
                    {autopilotTasks.length === 0 && <Text>No tasks yet. Choose a project above and click "Run check now".</Text>}
                    {autopilotTasks.map((t) => (
                      <Inline key={t.key} space="space.100" alignBlock="center" shouldWrap>
                        <Lozenge appearance={t.type === 'uncontrolled' ? 'removed' : 'moved'}>{t.type === 'uncontrolled' ? 'Uncontrolled change' : 'Review overdue'}</Lozenge>
                        {t.url ? (
                          <Link href={t.url} openNewTab>
                            {t.key}
                          </Link>
                        ) : (
                          <Text>{t.key}</Text>
                        )}
                        <Text>{t.sopId}</Text>
                        {t.status && <Lozenge appearance="inprogress">{t.status}</Lozenge>}
                      </Inline>
                    ))}
                  </Stack>
                </Box>
                <Box xcss={card}>
                  <Stack space="space.100">
                    <Heading size="small">Last run</Heading>
                    {!last && <Text>The autopilot has not run yet. Click "Run check now".</Text>}
                    {last && (
                      <Stack space="space.100">
                        <Text>{`${fmtDateTime(last.at)} · ${last.trigger === 'schedule' ? 'scheduled daily run' : 'run manually'} · ${last.flagged.length} risk(s) found · ${last.created.length} Jira task(s) created`}</Text>
                        {last.created.map((c) => (
                          <Inline key={c.key} space="space.100" alignBlock="center">
                            <Lozenge appearance={c.type === 'uncontrolled' ? 'removed' : 'moved'}>{c.type === 'uncontrolled' ? 'Uncontrolled change' : 'Review overdue'}</Lozenge>
                            {c.url ? <Link href={c.url} openNewTab>{c.key}</Link> : <Text>{c.key}</Text>}
                            <Text>{c.sopId}</Text>
                          </Inline>
                        ))}
                        {last.flagged.length > 0 && last.created.length === 0 && (
                          <Text size="small" color="color.text.subtle">{`Already tracked: ${last.flagged.join('; ')}`}</Text>
                        )}
                      </Stack>
                    )}
                  </Stack>
                </Box>
              </Stack>
            </Box>
          </TabPanel>

          {/* ---------- Activity ---------- */}
          <TabPanel>
            <Box paddingBlock="space.200">
              <Stack space="space.150">
                <Text>The latest entries from every SOP's tamper-evident audit trail.</Text>
                {activity.map((e) => (
                  <Stack key={`${e.pageId}-${e.seq}`} space="space.025">
                    <Text size="small" color="color.text.subtlest">{`${fmtDateTime(e.at)} · ${e.sopId} · ${e.actor.name}`}</Text>
                    <Text>{e.details}</Text>
                  </Stack>
                ))}
              </Stack>
            </Box>
          </TabPanel>

          {/* ---------- Tools ---------- */}
          <TabPanel>
            <Box paddingBlock="space.200">
              <Inline space="space.300" shouldWrap alignBlock="start">
                <Box xcss={xcss({ width: '420px' })}>
                  <Stack space="space.150">
                    <Heading size="small">Import existing SOP pages</Heading>
                    <Text>Finds pages titled like "SOP-012 …" in a space and registers them all as drafts, with you as owner.</Text>
                    {spacePicker('space-import')}
                    <ButtonGroup>
                      <Button isDisabled={!!busy || !space} onClick={() => run('importPreview', { spaceId: space.value }, (d) => setPreview(d))}>
                        Find SOP pages
                      </Button>
                      {preview && preview.length > 0 && (
                        <Button
                          appearance="primary"
                          isDisabled={!!busy}
                          onClick={() =>
                            run('importSops', { spaceId: space.value }, (d) => {
                              setPreview(null);
                              ok('Import finished', `Imported ${d.length}: ${d.map((x) => x.sopId).join(', ')}`);
                            })
                          }
                        >
                          {`Import ${preview.length} page(s)`}
                        </Button>
                      )}
                    </ButtonGroup>
                    {preview && preview.length === 0 && <Text size="small">No unregistered SOP pages found in this space.</Text>}
                    {preview && preview.map((p) => <Text key={p.pageId} size="small">{`• ${p.title}`}</Text>)}
                  </Stack>
                </Box>
                <Box xcss={xcss({ width: '420px' })}>
                  <Stack space="space.150">
                    <Heading size="small">Demo company</Heading>
                    <Text>Reset the Lagos BioPharma pages and records to their starting state (useful before a demo).</Text>
                    {spacePicker('space-reset')}
                    <Box>
                      <Button isDisabled={!!busy || !space} onClick={() => run('seedDemo', { spaceId: space.value }, (d) => ok('Demo reset', `${d.length} SOPs restored to their starting state.`))}>
                        {busy === 'seedDemo' ? 'Resetting…' : 'Reset demo company'}
                      </Button>
                    </Box>
                    <Heading size="small">Ask Rovo</Heading>
                    <Text>Open Ask Rovo, choose "SOP Audit Assistant" and try: "Are we ready for an inspection?" or "Quiz me on SOP-001".</Text>
                  </Stack>
                </Box>
              </Inline>
            </Box>
          </TabPanel>
        </Tabs>
      </Stack>
    </Box>
  );
}

function autopilotSummary(d) {
  if (!d.flagged.length) return 'No risks found. Every SOP is within its review date and matches its approved text.';
  if (!d.projectKey) return `${d.flagged.length} risk(s) found: ${d.flagged.join('; ')}. Choose a Jira project in the Automation tab to create tasks.`;
  if (!d.created.length) return `${d.flagged.length} risk(s) found, all already tracked in Jira.`;
  return `Created ${d.created.length} Jira task(s): ${d.created.map((c) => `${c.key} (${c.sopId})`).join(', ')}.`;
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

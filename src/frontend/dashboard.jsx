import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  EmptyState,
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
    minWidth: '190px',
    backgroundColor: score >= 85 ? 'color.background.success' : score >= 60 ? 'color.background.warning' : 'color.background.danger',
  });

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

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [spaces, setSpaces] = useState([]);
  const [space, setSpace] = useState(null);

  const load = async () => {
    const r = await invoke('getDashboard');
    if (r.ok) setData(r.data);
    else setError(r.error);
  };

  useEffect(() => {
    load();
    invoke('listSpaces').then((r) => {
      if (r.ok) {
        const opts = r.data.map((s) => ({ label: `${s.name} (${s.key})`, value: s.id }));
        setSpaces(opts);
        if (opts.length) setSpace(opts[0]);
        else setError("No Confluence spaces found. Create a space first.");
      } else setError(r.error);
    });
  }, []);

  const run = async (name, payload, onOk) => {
    setBusy(true);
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
      setBusy(false);
    }
  };

  const spacePicker = (
    <Stack space="space.050">
      <Label labelFor="space">Confluence space</Label>
      <Select inputId="space" options={spaces} value={space} onChange={setSpace} />
    </Stack>
  );

  if (!data) {
    return error ? (
      <SectionMessage appearance="error" title="Could not load dashboard">
        <Text>{error}</Text>
      </SectionMessage>
    ) : (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" />
        <Text>Calculating inspection readiness...</Text>
      </Inline>
    );
  }

  const { metrics: m, rows, activity } = data;

  const head = {
    cells: [
      { key: 'id', content: 'ID', isSortable: true, width: 9 },
      { key: 'title', content: 'Title', isSortable: true, width: 33 },
      { key: 'status', content: 'Status', width: 13 },
      { key: 'training', content: 'Training', isSortable: true, width: 12 },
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
              {r.effectiveVersion && r.status !== 'EFFECTIVE' && r.status !== 'RETIRED' && (
                <Text size="small">{`v${r.effectiveVersion} in force`}</Text>
              )}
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
      <Stack space="space.300">
        <Stack space="space.050">
          <Heading size="large">SOP Guardian</Heading>
          <Text color="color.text.subtle">Inspection readiness for your controlled procedures, updated live from Confluence and Jira.</Text>
        </Stack>

        {error && (
          <SectionMessage appearance="error">
            <Text>{error}</Text>
          </SectionMessage>
        )}
        {notice}

        {rows.length === 0 ? (
          <Stack space="space.200">
            <EmptyState
              header="No controlled SOPs yet"
              description="Open any Confluence page and click SOP Guardian in the page byline to register it, or load the Lagos BioPharma demo company to explore."
            />
            <Inline space="space.200" alignBlock="end">
              <Box xcss={xcss({ width: '320px' })}>{spacePicker}</Box>
              <Button
                appearance="primary"
                isDisabled={busy || !space}
                onClick={() => run('seedDemo', { spaceId: space.value }, (d) => setNotice(<SectionMessage appearance="success"><Text>{`Created ${d.length} demo SOPs.`}</Text></SectionMessage>))}
              >
                Load demo company (6 SOPs)
              </Button>
            </Inline>
          </Stack>
        ) : (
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

            <Stack space="space.100">
              <Heading size="medium">SOP register</Heading>
              <DynamicTable head={head} rows={tableRows} rowsPerPage={20} defaultSortKey="id" defaultSortOrder="ASC" />
            </Stack>

            <Inline space="space.400" shouldWrap alignBlock="start">
              <Box xcss={xcss({ minWidth: '320px', maxWidth: '460px' })}>
                <Stack space="space.150">
                  <Heading size="medium">Inspection Evidence Pack</Heading>
                  <Text>
                    One click creates a Confluence page with the SOP register, every e-signature, training records, findings and the verified audit
                    trail, ready to hand to an inspector.
                  </Text>
                  {spacePicker}
                  <Box>
                    <Button
                      appearance="primary"
                      isDisabled={busy || !space}
                      onClick={() =>
                        run('evidencePack', { spaceId: space.value }, (d) =>
                          setNotice(
                            <SectionMessage appearance="success" title="Evidence pack created">
                              <Text>
                                <Link href={d.url} openNewTab>
                                  {d.title}
                                </Link>
                              </Text>
                            </SectionMessage>
                          )
                        )
                      }
                    >
                      Generate evidence pack
                    </Button>
                  </Box>
                  {busy && <Spinner size="small" />}
                  <Text size="small" color="color.text.subtlest">
                    Rehearsing a demo? Reset the Lagos BioPharma pages and records in the selected space.
                  </Text>
                  <Box>
                    <Button
                      appearance="subtle"
                      isDisabled={busy || !space}
                      onClick={() => run('seedDemo', { spaceId: space.value }, (d) => setNotice(<SectionMessage appearance="success"><Text>{`Demo reset: ${d.length} SOPs restored.`}</Text></SectionMessage>))}
                    >
                      Reset demo company
                    </Button>
                  </Box>
                </Stack>
              </Box>
              <Box xcss={xcss({ minWidth: '320px', maxWidth: '560px' })}>
                <Stack space="space.150">
                  <Heading size="medium">Recent activity</Heading>
                  {activity.map((e) => (
                    <Stack key={`${e.pageId}-${e.seq}`} space="space.025">
                      <Text size="small" color="color.text.subtlest">{`${fmtDateTime(e.at)} · ${e.sopId} · ${e.actor.name}`}</Text>
                      <Text size="small">{e.details}</Text>
                    </Stack>
                  ))}
                </Stack>
              </Box>
            </Inline>
            <Text size="small" color="color.text.subtlest">
              Ask the SOP Audit Assistant in Rovo: "Are we ready for an inspection?"
            </Text>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

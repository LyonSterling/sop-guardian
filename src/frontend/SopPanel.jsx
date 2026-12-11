import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  ProgressBar,
  ProgressTracker,
  RadioGroup,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  UserPicker,
  Link,
  xcss,
} from '@forge/react';
import { invoke, events } from '@forge/bridge';

const UPDATED = 'sop-guardian:updated';

const STATUS_APPEARANCE = { DRAFT: 'default', IN_REVIEW: 'inprogress', EFFECTIVE: 'success', RETIRED: 'removed' };
const STATUS_LABEL = { DRAFT: 'Draft', IN_REVIEW: 'In review', EFFECTIVE: 'Effective', RETIRED: 'Retired' };
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '-');
const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
const ids = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((u) => u.id || u.accountId || u).filter(Boolean);

const card = xcss({
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

const INTERVALS = [6, 12, 24, 36].map((m) => ({ label: `Every ${m} months`, value: m }));


const redlineBox = xcss({
  padding: "space.150",
  borderRadius: "border.radius.200",
  borderWidth: "border.width",
  borderStyle: "solid",
  borderColor: "color.border",
  backgroundColor: "color.background.neutral.subtle",
});

const clip = (t, n = 14) => {
  const w = t.split(" ");
  return w.length > n ? `${w.slice(0, 5).join(" ")} … ${w.slice(-5).join(" ")}` : t;
};

/** One-line description of the first change, for compact banners. */
export const firstChange = (diff) => {
  const c = diff && diff.changes && diff.changes[0];
  if (!c) return null;
  if (c.kind === "added") return `Added: "${clip(c.after, 18)}"`;
  if (c.kind === "removed") return `Removed: "${clip(c.before, 18)}"`;
  const del = c.words.filter((w) => w.op === "del").map((w) => w.text).join(" ");
  const add = c.words.filter((w) => w.op === "add").map((w) => w.text).join(" ");
  return `Changed: "${del || "…"}" → "${add || "…"}"`;
};

const changeRow = xcss({ paddingBlock: "space.050" });

/** One redline entry: a small label above the text, so nothing is squeezed or cut off. */
function Change({ c }) {
  const label =
    c.kind === "added" ? (
      <Lozenge appearance="success">Added</Lozenge>
    ) : c.kind === "removed" ? (
      <Lozenge appearance="removed">Removed</Lozenge>
    ) : (
      <Lozenge appearance="moved">Changed</Lozenge>
    );
  let body;
  if (c.kind === "added") body = <Text color="color.text.success">{c.after}</Text>;
  else if (c.kind === "removed")
    body = (
      <Text as="strike" color="color.text.danger">
        {c.before}
      </Text>
    );
  else
    body = (
      <Inline space="space.050" shouldWrap>
        {c.words.map((w, i) =>
          w.op === "same" ? (
            <Text key={i}>{clip(w.text)}</Text>
          ) : w.op === "del" ? (
            <Text key={i} as="strike" color="color.text.danger">
              {w.text}
            </Text>
          ) : (
            <Text key={i} as="strong" color="color.text.success">
              {w.text}
            </Text>
          )
        )}
      </Inline>
    );
  return (
    <Box xcss={changeRow}>
      <Stack space="space.050">
        <Box>{label}</Box>
        {body}
      </Stack>
    </Box>
  );
}

/** Redline: what exactly changed between the approved content and another page version. */
function Redline({ diff, title }) {
  if (!diff) return null;
  if (diff.isNew) {
    return <Text size="small">First version: there is no previously approved content to compare with. Review the full page.</Text>;
  }
  if (diff.error) return <Text size="small">{diff.error}</Text>;
  return (
    <Box xcss={redlineBox}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text as="strong">{title}</Text>
          <Lozenge>{diff.summary}</Lozenge>
          <Text size="small" color="color.text.subtlest">{`approved page version ${diff.fromVersion} → ${diff.toVersion}`}</Text>
        </Inline>
        {diff.changes.length === 0 && <Text size="small">The text is identical to the approved version.</Text>}
        {diff.changes.map((c, i) => (
          <Change key={i} c={c} />
        ))}
        {diff.truncated && <Text size="small">More changes not shown.</Text>}
        {diff.approvedUrl && (
          <Link href={diff.approvedUrl} openNewTab>
            Open the approved version
          </Link>
        )}
      </Stack>
    </Box>
  );
}


/** Visual lifecycle: where this SOP is, and what comes next. */
function lifecycle(sop, summary, pendingCount) {
  const revision = sop.effectiveVersion && sop.status !== "EFFECTIVE" && sop.status !== "RETIRED";
  const approvedCount = sop.approvers.length - pendingCount;
  const reviewPct = sop.approvers.length ? Math.round((approvedCount / sop.approvers.length) * 100) : 0;
  const st = (on, current) => (current ? "current" : on ? "visited" : "unvisited");
  const draftLabel = revision ? `Revision v${sop.version}` : "Draft";
  const reviewLabel = sop.status === "IN_REVIEW" ? `Signatures ${approvedCount}/${sop.approvers.length}` : "Review & e-sign";
  const effLabel = sop.status === "EFFECTIVE" ? `Effective v${sop.effectiveVersion}` : revision ? `v${sop.effectiveVersion} in force` : "Effective";
  const nextLabel =
    sop.status === "RETIRED" ? "Retired" : summary.reviewState === "OVERDUE" ? "Review overdue" : `Next review ${fmtDate(sop.nextReviewDate)}`;
  const s = sop.status;
  return [
    { id: "draft", label: draftLabel, percentageComplete: s === "DRAFT" ? 0 : 100, status: st(s !== "DRAFT", s === "DRAFT") },
    { id: "review", label: reviewLabel, percentageComplete: s === "IN_REVIEW" ? reviewPct : s === "DRAFT" ? 0 : 100, status: st(s === "EFFECTIVE" || s === "RETIRED", s === "IN_REVIEW") },
    { id: "effective", label: effLabel, percentageComplete: s === "EFFECTIVE" ? 50 : s === "RETIRED" ? 100 : 0, status: st(s === "RETIRED", s === "EFFECTIVE") },
    { id: "periodic", label: nextLabel, percentageComplete: 0, status: s === "RETIRED" ? "current" : "unvisited" },
  ];
}

function Fact({ label, children }) {
  return (
    <Stack space="space.050">
      <Text size="small" color="color.text.subtlest">
        {label}
      </Text>
      <Text>{children}</Text>
    </Stack>
  );
}

function RegisterForm({ busy, onSubmit }) {
  const [sopId, setSopId] = useState('');
  const [approvers, setApprovers] = useState([]);
  const [trainees, setTrainees] = useState([]);
  const [interval, setInterval] = useState(INTERVALS[1]);
  return (
    <Stack space="space.200">
      <SectionMessage title="Make this page a controlled SOP" appearance="discovery">
        <Text>
          SOP Guardian adds version control, electronic sign-off, read-and-understood training records and a tamper-evident audit trail to
          this page.
        </Text>
      </SectionMessage>
      <Stack space="space.050">
        <Label labelFor="sopId">Document ID</Label>
        <Textfield id="sopId" placeholder="e.g. SOP-014" value={sopId} onChange={(e) => setSopId(e.target.value)} />
      </Stack>
      <UserPicker label="Approvers (must e-sign every version)" name="approvers" isMulti onChange={(v) => setApprovers(ids(v))} />
      <UserPicker label="Training audience (must confirm read & understood)" name="trainees" isMulti onChange={(v) => setTrainees(ids(v))} />
      <Stack space="space.050">
        <Label labelFor="interval">Periodic review</Label>
        <Select inputId="interval" options={INTERVALS} value={interval} onChange={(o) => setInterval(o)} />
      </Stack>
      <Box>
        <Button
          appearance="primary"
          isDisabled={busy || !sopId}
          onClick={() => onSubmit({ sopId, approverIds: approvers, traineeIds: trainees, reviewIntervalMonths: interval.value })}
        >
          Register SOP
        </Button>
      </Box>
    </Stack>
  );
}

export default function SopPanel({ variant = "panel" }) {
  const [expanded, setExpanded] = useState(variant !== "banner");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [projects, setProjects] = useState(null);

  const call = async (name, payload = {}, successMsg) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await invoke(name, payload);
      if (!r.ok) {
        setError(r.error);
        return false;
      }
      setData(r.data);
      if (successMsg) setNotice(successMsg);
      if (name !== 'getPanel') events.emit(UPDATED).catch(() => {}); // keep banner, byline and macro in sync
      return true;
    } catch (e) {
      setError(e.message || String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    call('getPanel');
    // Another SOP Guardian view on this page changed the record: quietly reload.
    const sub = events.on(UPDATED, async () => {
      const r = await invoke('getPanel');
      if (r.ok) setData(r.data);
    });
    return () => {
      sub.then((x) => x.unsubscribe()).catch(() => {});
    };
  }, []);

  // Confluence publishes edits without reloading the page: watch the page version and refresh when it changes.
  const knownVersion = data?.page?.version;
  useEffect(() => {
    if (!knownVersion) return undefined;
    const timer = setInterval(async () => {
      try {
        const r = await invoke('pageVersion');
        if (r.ok && r.data && r.data !== knownVersion) {
          const fresh = await invoke('getPanel');
          if (fresh.ok) setData(fresh.data);
        }
      } catch (e) {
        /* offline: try again next tick */
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [knownVersion]);

  const open = (name, initial = {}) => {
    setForm(initial);
    setError(null);
    setModal(name);
    if (name === 'capa' && !projects) {
      invoke('listJiraProjects').then((r) => (r.ok ? setProjects(r.data) : setError(r.error)));
    }
  };
  const close = () => setModal(null);
  const submitModal = async (name, payload, msg) => {
    if (await call(name, payload, msg)) {
      close();
    }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e?.target ? e.target.value : e });

  if (!data) {
    if (variant === 'banner') return null; // never flash a loading strip on ordinary pages
    return error ? (
      <SectionMessage appearance="error" title="SOP Guardian could not load">
        <Text>{error}</Text>
      </SectionMessage>
    ) : (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" />
        <Text>Loading document control record...</Text>
      </Inline>
    );
  }

  const { sop, page, me } = data;
  const banners = (
    <Stack space="space.100">
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {notice && (
        <SectionMessage appearance="success">
          <Text>{notice}</Text>
        </SectionMessage>
      )}
    </Stack>
  );

  if (!sop) {
    if (variant === 'banner') return null; // banner only appears on controlled documents
    return (
      <Stack space="space.200">
        {banners}
        <RegisterForm busy={busy} onSubmit={(p) => call('register', p, 'Registered. This page is now a controlled document (Draft v1).')} />
      </Stack>
    );
  }

  const { summary, training, perms, pending, currentApprovals, audit, chain, capas, diff } = data;
  const effectiveLabel = sop.effectiveVersion ? `v${sop.effectiveVersion} effective` : 'Not yet effective';
  const inRevision = sop.effectiveVersion && sop.status !== 'EFFECTIVE' && sop.status !== 'RETIRED';

  let bannerStrip = null;
  if (variant === 'banner') {
    // Slim strip: status + the single most urgent thing this person should do. Buttons open real dialogs.: status + the single most urgent thing this person should do.
    let tone = 'success';
    let headline = `Controlled document · ${STATUS_LABEL[sop.status]} v${sop.status === 'EFFECTIVE' ? sop.effectiveVersion : sop.version}`;
    let detail = `Training ${training.pct}% · Next review ${fmtDate(sop.nextReviewDate)} · Audit trail ${chain.ok ? 'verified' : 'BROKEN'}`;
    let cta = null; // nothing to do: no button, just status
    let go = () => {};
    if (summary.uncontrolledEdit) {
      tone = 'error';
      headline = `Uncontrolled change: this page was edited after v${sop.effectiveVersion} was approved`;
      detail = `${firstChange(diff) || 'The text differs from the signed version.'} An inspector would cite this: restore the approved text or start a revision.`;
      cta = 'Review the change';
      go = () => open('uncontrolled');
    } else if (sop.status === 'IN_REVIEW' && perms.isApprover && !perms.hasApproved) {
      tone = 'discovery';
      headline = `Your e-signature is required on v${sop.version}`;
      detail = `Change: "${sop.changeSummary}"`;
      cta = 'Review and sign';
      go = () => open('sign', { decision: 'APPROVED' });
    } else if (perms.isTrainee && !perms.hasAcked && sop.effectiveVersion && sop.status !== 'RETIRED') {
      tone = 'information';
      headline = `Training required: read v${sop.effectiveVersion} and confirm you understand it`;
      cta = 'Confirm training';
      go = () => open('ack');
    } else if (summary.reviewState === 'OVERDUE') {
      tone = 'warning';
      headline = `Periodic review overdue since ${fmtDate(sop.nextReviewDate)}`;
      detail = perms.isOwner ? 'You own this SOP: confirm it is still valid or start a revision.' : `Waiting for the owner (${sop.owner.name}).`;
      cta = perms.isOwner ? 'Review now' : null;
      go = () => open('overdue');
    } else if (sop.status === 'IN_REVIEW') {
      tone = 'information';
      headline = `v${sop.version} in review · waiting for ${pending.map((p) => p.name).join(', ')}`;
    }
    bannerStrip = (
      <SectionMessage appearance={tone} title={`SOP Guardian · ${sop.sopId} · ${headline}`}>
        {notice && <Text as="strong">{`✓ ${notice}`}</Text>}
        <Text>{detail}</Text>
        {cta && (
          <Inline space="space.100">
            <Button appearance="primary" onClick={go}>
              {cta}
            </Button>
          </Inline>
        )}
      </SectionMessage>
    );
  }

  const alerts = [];
  if (summary.uncontrolledEdit) {
    alerts.push(
      <SectionMessage key="unc" appearance="error" title="Uncontrolled change detected">
        <Stack space="space.150">
          <Text>
            This page was edited after v{sop.effectiveVersion} was approved. An inspector would treat this as an unapproved change to a controlled
            procedure.
          </Text>
          <Redline diff={diff} title="What was changed" />
          {perms.isOwner ? (
            <ButtonGroup>
              <Button
                appearance="primary"
                isDisabled={busy}
                onClick={() => call('restoreApproved', {}, `Restored the approved v${sop.effectiveVersion} text. The rollback is recorded in the audit trail.`)}
              >
                Restore approved version
              </Button>
              <Button isDisabled={busy} onClick={() => open('revise')}>
                {`Keep the change: start revision v${sop.version + 1}`}
              </Button>
            </ButtonGroup>
          ) : (
            <Text size="small">{`Ask the document owner (${sop.owner.name}) to restore the approved version or start a revision.`}</Text>
          )}
        </Stack>
      </SectionMessage>
    );
  }
  if (variant === 'banner' && sop.status === 'IN_REVIEW' && perms.isApprover && !perms.hasApproved) {
    alerts.push(
      <SectionMessage key="sign" appearance="discovery" title={`Your signature is required on v${sop.version}`}>
        <Text>Change: "{sop.changeSummary}"</Text>
        <Box>
          <Button appearance="primary" onClick={() => open('sign', { decision: 'APPROVED' })}>
            Review and sign
          </Button>
        </Box>
      </SectionMessage>
    );
  }
  if (variant === 'banner' && perms.isTrainee && !perms.hasAcked && sop.effectiveVersion && sop.status !== 'RETIRED') {
    alerts.push(
      <SectionMessage key="ack" appearance="information" title={`Training required: read v${sop.effectiveVersion} of this SOP`}>
        <Text>After reading the procedure, confirm that you understand it. This is recorded in your training file.</Text>
        <Box>
          <Button appearance="primary" isDisabled={busy} onClick={() => open('ack')}>
            I have read and understood
          </Button>
        </Box>
      </SectionMessage>
    );
  }
  if (variant === 'banner' && summary.reviewState === 'OVERDUE') {
    alerts.push(
      <SectionMessage key="rev" appearance="warning" title="Periodic review overdue">
        <Text>Review was due {fmtDate(sop.nextReviewDate)}. Confirm the SOP is still valid, or start a revision if it needs changes.</Text>
        {perms.isOwner ? (
          <ButtonGroup>
            <Button appearance="primary" onClick={() => open('review')}>
              Complete periodic review
            </Button>
            <Button onClick={() => open('revise')}>{`Start revision v${sop.version + 1}`}</Button>
          </ButtonGroup>
        ) : (
          <Text size="small">{`Ask the owner (${sop.owner.name}) to complete the review.`}</Text>
        )}
      </SectionMessage>
    );
  }

  const ownerActions = perms.isOwner && (
    <ButtonGroup>
      {sop.status === 'DRAFT' && (
        <Button appearance="primary" onClick={() => open('submit', { changeSummary: sop.changeSummary === 'Initial version' ? '' : sop.changeSummary })}>
          Submit v{sop.version} for review
        </Button>
      )}
      {sop.status === 'IN_REVIEW' && (
        <Button isDisabled={busy} onClick={() => call('withdraw', {}, 'Withdrawn from review.')}>
          Withdraw from review
        </Button>
      )}
      {sop.status === 'EFFECTIVE' && (
        <Button appearance={summary.uncontrolledEdit ? 'primary' : 'default'} onClick={() => open('revise')}>
          Start revision v{sop.version + 1}
        </Button>
      )}
      {sop.status === 'EFFECTIVE' && <Button onClick={() => open('review')}>Complete periodic review</Button>}
      {sop.status !== 'RETIRED' && (
        <Button
          onClick={() =>
            open('settings', { sopId: sop.sopId, interval: INTERVALS.find((i) => i.value === sop.reviewIntervalMonths) || { label: `Every ${sop.reviewIntervalMonths} months`, value: sop.reviewIntervalMonths } })
          }
        >
          Settings
        </Button>
      )}
      {sop.status !== 'RETIRED' && (
        <Button appearance="subtle" onClick={() => open('retire')}>
          Retire
        </Button>
      )}
    </ButtonGroup>
  );

  const approvalRows = sop.approvers.map((a, i) => {
    const rec = [...currentApprovals].reverse().find((r) => (a.accountId ? r.accountId === a.accountId : r.name === a.name));
    const state = rec ? rec.decision : sop.status === 'IN_REVIEW' ? 'PENDING' : '-';
    return {
      key: `a${i}`,
      cells: [
        { key: 'n', content: a.name },
        {
          key: 's',
          content:
            state === 'APPROVED' ? (
              <Lozenge appearance="success">Signed</Lozenge>
            ) : state === 'REJECTED' ? (
              <Lozenge appearance="removed">Rejected</Lozenge>
            ) : state === 'PENDING' ? (
              <Lozenge appearance="inprogress">Awaiting signature</Lozenge>
            ) : (
              <Text>-</Text>
            ),
        },
        { key: 'm', content: rec ? `${rec.meaning}${rec.reason ? `: "${rec.reason}"` : ''}` : '' },
        { key: 'd', content: rec ? fmtDateTime(rec.at) : '' },
      ],
    };
  });

  const trainingRows = training.rows.map((r, i) => ({
    key: `t${i}`,
    cells: [
      { key: 'n', content: r.person.name },
      {
        key: 's',
        content: r.acknowledged ? (
          <Lozenge appearance="success">Trained v{training.version}</Lozenge>
        ) : r.staleVersion ? (
          <Lozenge appearance="moved">Only v{r.staleVersion}</Lozenge>
        ) : (
          <Lozenge appearance="removed">Not trained</Lozenge>
        ),
      },
      { key: 'd', content: fmtDate(r.at) },
    ],
  }));

  const auditRows = audit.map((e) => ({
    key: `e${e.seq}`,
    cells: [
      { key: 'q', content: `#${e.seq}` },
      { key: 'd', content: fmtDateTime(e.at) },
      { key: 'a', content: <Lozenge>{e.action.replace(/_/g, ' ')}</Lozenge> },
      { key: 'b', content: e.actor.name },
      { key: 't', content: e.details },
      { key: 'h', content: <Text size="small">{e.hash.slice(0, 10)}</Text> },
    ],
  }));

  const dialogs = (
    <ModalTransition>
      {modal === 'uncontrolled' && (
        <Modal onClose={close} width="large">
          <ModalHeader>
            <ModalTitle>{`Uncontrolled change: ${sop.sopId}`}</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.150">
              <Text>{`This page was edited after v${sop.effectiveVersion} was approved. An inspector would treat this as an unapproved change to a controlled procedure.`}</Text>
              <Redline diff={diff} title="What was changed" />
              {!perms.isOwner && <Text size="small">{`Ask the document owner (${sop.owner.name}) to restore the approved version or start a revision.`}</Text>}
              {error && (
                <SectionMessage appearance="error">
                  <Text>{error}</Text>
                </SectionMessage>
              )}
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={close}>
              Close
            </Button>
            {perms.isOwner && (
              <Button isDisabled={busy} onClick={() => open('revise')}>
                {`Keep the change: start revision v${sop.version + 1}`}
              </Button>
            )}
            {perms.isOwner && (
              <Button
                appearance="primary"
                isDisabled={busy}
                onClick={() => submitModal('restoreApproved', {}, `Restored the approved v${sop.effectiveVersion} text. The rollback is recorded in the audit trail.`)}
              >
                {busy ? 'Restoring…' : 'Restore approved version'}
              </Button>
            )}
          </ModalFooter>
        </Modal>
      )}
      {modal === 'overdue' && (
        <Modal onClose={close}>
          <ModalHeader>
            <ModalTitle>{`Periodic review overdue: ${sop.sopId}`}</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Text>{`The review of v${sop.effectiveVersion} was due ${fmtDate(sop.nextReviewDate)}. Read the procedure: if it is still correct, complete the review; if it needs changes, start a revision.`}</Text>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={close}>
              Close
            </Button>
            <Button onClick={() => open('revise')}>{`Start revision v${sop.version + 1}`}</Button>
            <Button appearance="primary" onClick={() => open('review')}>
              Complete periodic review
            </Button>
          </ModalFooter>
        </Modal>
      )}
      {modal === 'sign' && (
        <Modal onClose={close} width="large">
          <ModalHeader>
            <ModalTitle>Electronic signature: {sop.sopId} v{sop.version}</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.200">
              <Text>Change under review: "{sop.changeSummary}"</Text>
              <Redline diff={diff} title={`Redline: v${sop.effectiveVersion ?? 0} → v${sop.version}`} />
              <RadioGroup
                name="decision"
                value={form.decision}
                onChange={(e) => setForm({ ...form, decision: e.target.value })}
                options={[
                  { label: 'Approve: I approve this procedure for use', value: 'APPROVED' },
                  { label: 'Reject: this version needs changes', value: 'REJECTED' },
                ]}
              />
              <Stack space="space.050">
                <Label labelFor="reason">{form.decision === 'REJECTED' ? 'Reason (required)' : 'Comment (optional)'}</Label>
                <TextArea id="reason" value={form.reason || ''} onChange={set('reason')} />
              </Stack>
              <Stack space="space.050">
                <Label labelFor="sig">Type your full name to sign: {me.name}</Label>
                <Textfield id="sig" value={form.signature || ''} onChange={set('signature')} placeholder={me.name} />
              </Stack>
              <Text size="small" color="color.text.subtle">
                By signing you confirm you reviewed page version {page.version}. Your signature, its meaning and the time are written to the audit trail and
                cannot be changed.
              </Text>
              {error && (
                <SectionMessage appearance="error">
                  <Text>{error}</Text>
                </SectionMessage>
              )}
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={close}>
              Cancel
            </Button>
            <Button
              appearance={form.decision === 'REJECTED' ? 'danger' : 'primary'}
              isDisabled={busy || !form.signature}
              onClick={() =>
                submitModal('decide', { decision: form.decision, reason: form.reason, signature: form.signature }, form.decision === 'REJECTED' ? 'Rejected and signed.' : 'Signed.')
              }
            >
              {form.decision === 'REJECTED' ? 'Sign and reject' : 'Sign and approve'}
            </Button>
          </ModalFooter>
        </Modal>
      )}
      {modal === 'ack' && (
        <Modal onClose={close}>
          <ModalHeader>
            <ModalTitle>Confirm training: {sop.sopId} v{sop.effectiveVersion}</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Text>
              I, {me.name}, confirm that I have read and understood {sop.sopId} "{page.title}" version {sop.effectiveVersion}, and will follow it.
            </Text>
            {error && (
              <SectionMessage appearance="error">
                <Text>{error}</Text>
              </SectionMessage>
            )}
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={close}>
              Cancel
            </Button>
            <Button appearance="primary" isDisabled={busy} onClick={() => submitModal('acknowledge', {}, 'Thank you. Your training record is updated.')}>
              Confirm
            </Button>
          </ModalFooter>
        </Modal>
      )}
      {(modal === 'submit' || modal === 'revise' || modal === 'review' || modal === 'retire') && (
        <Modal onClose={close}>
          <ModalHeader>
            <ModalTitle>
              {
                {
                  submit: `Submit v${sop.version} for review`,
                  revise: `Start revision v${sop.version + 1}`,
                  review: 'Complete periodic review',
                  retire: `Retire ${sop.sopId}`,
                }[modal]
              }
            </ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.150">
              <Text>
                {
                  {
                    submit: `Approvers (${sop.approvers.map((a) => a.name).join(', ') || 'none'}) will be asked to e-sign. Approvers sign the current page version (${page.version}); further edits will block signing until resubmitted.`,
                    revise: `v${sop.effectiveVersion} stays effective while you edit the page. When v${sop.version + 1} is approved, everyone in the training audience must re-acknowledge it.`,
                    review: `Confirm that v${sop.effectiveVersion} is still accurate. The next review date moves to ${sop.reviewIntervalMonths} months from today.`,
                    retire: 'The SOP will be marked as retired. Its history stays in the audit trail.',
                  }[modal]
                }
              </Text>
              <Stack space="space.050">
                <Label labelFor="txt">{{ submit: 'What changed in this version?', revise: 'Reason for revision', review: 'Review notes', retire: 'Reason' }[modal]}</Label>
                <TextArea id="txt" value={form.text || form.changeSummary || ''} onChange={set('text')} />
              </Stack>
              {error && (
                <SectionMessage appearance="error">
                  <Text>{error}</Text>
                </SectionMessage>
              )}
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={close}>
              Cancel
            </Button>
            <Button
              appearance={modal === 'retire' ? 'danger' : 'primary'}
              isDisabled={busy}
              onClick={() => {
                const text = form.text ?? form.changeSummary;
                if (modal === 'submit') return submitModal('submit', { changeSummary: text }, 'Submitted for review.');
                if (modal === 'revise') return submitModal('startRevision', { reason: text }, `Revision v${sop.version + 1} started.`);
                if (modal === 'review') return submitModal('confirmReview', { notes: text }, 'Periodic review recorded.');
                return submitModal('retire', { reason: text }, 'SOP retired.');
              }}
            >
              Confirm
            </Button>
          </ModalFooter>
        </Modal>
      )}
      {modal === 'settings' && (
        <Modal onClose={close}>
          <ModalHeader>
            <ModalTitle>SOP settings</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.200">
              <Stack space="space.050">
                <Label labelFor="sid">Document ID</Label>
                <Textfield id="sid" value={form.sopId || ''} onChange={set('sopId')} />
              </Stack>
              <Stack space="space.050">
                <Label labelFor="int">Periodic review</Label>
                <Select inputId="int" options={INTERVALS} value={form.interval} onChange={(o) => setForm({ ...form, interval: o })} />
              </Stack>
              {sop.status !== 'IN_REVIEW' && (
                <UserPicker
                  label={`Replace approvers (currently: ${sop.approvers.map((a) => a.name).join(', ') || 'none'})`}
                  name="newApprovers"
                  isMulti
                  onChange={(v) => setForm({ ...form, approverIds: ids(v) })}
                />
              )}
              {error && (
                <SectionMessage appearance="error">
                  <Text>{error}</Text>
                </SectionMessage>
              )}
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={close}>
              Cancel
            </Button>
            <Button
              appearance="primary"
              isDisabled={busy}
              onClick={() => {
                const p = {};
                if (form.sopId && form.sopId !== sop.sopId) p.sopId = form.sopId;
                if (form.interval && form.interval.value !== sop.reviewIntervalMonths) p.reviewIntervalMonths = form.interval.value;
                if (form.approverIds && form.approverIds.length) p.approverIds = form.approverIds;
                submitModal('updateSettings', p, 'Settings saved.');
              }}
            >
              Save
            </Button>
          </ModalFooter>
        </Modal>
      )}
      {modal === 'trainees' && (
        <Modal onClose={close}>
          <ModalHeader>
            <ModalTitle>Add people to the training audience</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.150">
              <UserPicker label="People who must read this SOP" name="addTrainees" isMulti onChange={(v) => setForm({ ...form, traineeIds: ids(v) })} />
              {error && (
                <SectionMessage appearance="error">
                  <Text>{error}</Text>
                </SectionMessage>
              )}
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={close}>
              Cancel
            </Button>
            <Button
              appearance="primary"
              isDisabled={busy || !(form.traineeIds || []).length}
              onClick={() =>
                submitModal(
                  'updateSettings',
                  { traineeIds: [...sop.trainees.filter((t) => t.accountId).map((t) => t.accountId), ...form.traineeIds] },
                  'Training audience updated.'
                )
              }
            >
              Add
            </Button>
          </ModalFooter>
        </Modal>
      )}
      {modal === 'capa' && (
        <Modal onClose={close}>
          <ModalHeader>
            <ModalTitle>Raise a CAPA against {sop.sopId}</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.200">
              {!projects && !error && (
                <Inline space="space.100">
                  <Spinner size="small" />
                  <Text>Loading Jira projects...</Text>
                </Inline>
              )}
              {projects && (
                <Stack space="space.050">
                  <Label labelFor="proj">Jira project</Label>
                  <Select
                    inputId="proj"
                    options={projects.map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }))}
                    value={form.project}
                    onChange={(o) => setForm({ ...form, project: o })}
                  />
                </Stack>
              )}
              <Stack space="space.050">
                <Label labelFor="cs">Summary</Label>
                <Textfield id="cs" value={form.summary || ''} onChange={set('summary')} placeholder="e.g. Operators skipping conductivity check on final rinse" />
              </Stack>
              <Stack space="space.050">
                <Label labelFor="cd">Description / root cause</Label>
                <TextArea id="cd" value={form.description || ''} onChange={set('description')} />
              </Stack>
              {error && (
                <SectionMessage appearance="error">
                  <Text>{error}</Text>
                </SectionMessage>
              )}
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={close}>
              Cancel
            </Button>
            <Button
              appearance="primary"
              isDisabled={busy || !form.project || !form.summary}
              onClick={() =>
                submitModal('raiseCapa', { projectKey: form.project?.value, summary: form.summary, description: form.description }, 'CAPA created in Jira and linked.')
              }
            >
              Create in Jira
            </Button>
          </ModalFooter>
        </Modal>
      )}
    </ModalTransition>
  );

  if (variant === 'banner') {
    return (
      <Box>
        {bannerStrip}
        {dialogs}
      </Box>
    );
  }

  return (
    <Stack space="space.200">
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="medium">{`SOP Guardian · ${sop.sopId}`}</Heading>
          <Lozenge appearance={STATUS_APPEARANCE[sop.status]} isBold>
            {STATUS_LABEL[sop.status]} v{sop.version}
          </Lozenge>
          {inRevision && <Lozenge appearance="success">{effectiveLabel}</Lozenge>}
          {summary.reviewState === 'OVERDUE' && <Lozenge appearance="removed">Review overdue</Lozenge>}
          {summary.reviewState === 'DUE_SOON' && <Lozenge appearance="moved">Review due soon</Lozenge>}
          {chain.ok ? <Lozenge appearance="new">Audit trail verified</Lozenge> : <Lozenge appearance="removed">Audit trail BROKEN</Lozenge>}
        </Inline>
        <Text color="color.text.subtle">{page.title}</Text>
        <ProgressTracker label="SOP lifecycle" items={lifecycle(sop, summary, pending.length)} spacing="compact" />
      </Stack>
      {banners}
      {alerts}
      {dialogs}

      <Tabs id="sop-tabs">
        <TabList>
          <Tab>Overview</Tab>
          <Tab>Approvals ({pending.length ? `${pending.length} pending` : currentApprovals.filter((a) => a.decision === 'APPROVED').length})</Tab>
          <Tab>Training ({training.pct}%)</Tab>
          <Tab>CAPA ({capas.length})</Tab>
          <Tab>Audit trail</Tab>
        </TabList>
        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.200">
              <Inline space="space.400" shouldWrap>
                <Fact label="Effective version">{sop.effectiveVersion ? `v${sop.effectiveVersion}` : 'None yet'}</Fact>
                <Fact label="Effective since">{fmtDate(sop.effectiveDate)}</Fact>
                <Fact label="Next periodic review">{fmtDate(sop.nextReviewDate)}</Fact>
                <Fact label="Review cycle">{`${sop.reviewIntervalMonths} months`}</Fact>
                <Fact label="Owner">{sop.owner.name}</Fact>
              </Inline>
              {data.approvedUrl && sop.effectiveVersion && (
                <Link href={data.approvedUrl} openNewTab>
                  {`View the approved v${sop.effectiveVersion} text exactly as signed`}
                </Link>
              )}
              <Fact label={`Change in v${sop.version}`}>{sop.changeSummary}</Fact>
              {diff && diff.kind !== 'uncontrolled' && <Redline diff={diff} title={diff.kind === 'review' ? 'Submitted changes' : 'Draft changes since the approved version'} />}
              <Box xcss={card}>
                <Stack space="space.100">
                  <Text as="strong">Training compliance on {sop.effectiveVersion ? `v${sop.effectiveVersion}` : '-'}</Text>
                  <ProgressBar value={training.pct / 100} appearance={training.pct === 100 ? 'success' : 'default'} ariaLabel="Training compliance" />
                  <Text size="small">
                    {training.done} of {training.total} people trained
                  </Text>
                </Stack>
              </Box>
              {ownerActions}
              {!perms.isOwner && <Text size="small">Only the document owner ({sop.owner.name}) can submit, revise or retire this SOP.</Text>}
            </Stack>
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.150">
              <Text>
                Signatures for v{sop.version}. Each approver types their full name to sign. The signature records the meaning, date and exact page
                version signed.
              </Text>
              <DynamicTable
                head={{ cells: [{ key: 'n', content: 'Approver' }, { key: 's', content: 'Status' }, { key: 'm', content: 'Meaning' }, { key: 'd', content: 'Signed' }] }}
                rows={approvalRows}
                emptyView="No approvers assigned. Open Settings to add approvers."
              />
              {sop.status === 'IN_REVIEW' && perms.isApprover && !perms.hasApproved && (
                <Box>
                  <Button appearance="primary" onClick={() => open('sign', { decision: 'APPROVED' })}>
                    Review and sign
                  </Button>
                </Box>
              )}
            </Stack>
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.150">
              <ProgressBar value={training.pct / 100} appearance={training.pct === 100 ? 'success' : 'default'} ariaLabel="Training compliance" />
              <Text>
                {training.done} of {training.total} people have confirmed they read and understood {training.version ? `v${training.version}` : 'the effective version'}.
                A new effective version resets everyone automatically.
              </Text>
              <DynamicTable
                head={{ cells: [{ key: 'n', content: 'Person' }, { key: 's', content: 'Status' }, { key: 'd', content: 'Acknowledged' }] }}
                rows={trainingRows}
                emptyView="No training audience. Open Settings to add people."
              />
              <ButtonGroup>
                {perms.isTrainee && !perms.hasAcked && sop.effectiveVersion && sop.status !== 'RETIRED' && (
                  <Button appearance="primary" isDisabled={busy} onClick={() => open('ack')}>
                    I have read and understood
                  </Button>
                )}
                {sop.effectiveVersion && training.done < training.total && sop.status !== 'RETIRED' && (
                  <Button
                    appearance="primary"
                    isDisabled={busy}
                    onClick={() => call('nudgeTraining', {}, 'Reminder posted on this page. Everyone with an Atlassian account was @mentioned, so Confluence notifies them.')}
                  >
                    {`Remind ${training.total - training.done} untrained`}
                  </Button>
                )}
                {perms.isOwner && <Button onClick={() => open('trainees')}>Add people to training audience</Button>}
              </ButtonGroup>
            </Stack>
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.150">
              <Text>Corrective and preventive actions raised against this SOP are created as Jira issues and linked back here.</Text>
              {capas.length ? (
                <DynamicTable
                  head={{ cells: [{ key: 'k', content: 'Issue' }, { key: 's', content: 'Summary' }, { key: 'st', content: 'Status' }, { key: 'd', content: 'Raised' }] }}
                  rows={capas.map((c) => ({
                    key: c.key,
                    cells: [
                      { key: 'k', content: c.url ? <Link href={c.url} openNewTab>{c.key}</Link> : c.key },
                      { key: 's', content: c.summary },
                      { key: 'st', content: c.status ? <Lozenge appearance="inprogress">{c.status}</Lozenge> : '-' },
                      { key: 'd', content: fmtDate(c.createdAt) },
                    ],
                  }))}
                />
              ) : (
                <Text color="color.text.subtlest">No CAPAs linked.</Text>
              )}
              <Box>
                <Button appearance="primary" onClick={() => open('capa', { summary: '', description: '' })}>
                  Raise CAPA in Jira
                </Button>
              </Box>
            </Stack>
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.150">
              <SectionMessage appearance={chain.ok ? 'success' : 'error'} title={chain.ok ? 'Audit trail integrity verified' : 'Audit trail integrity BROKEN'}>
                <Text>
                  {chain.ok
                    ? `${chain.entries} entries. Each entry is sealed with a SHA-256 hash of its content and of the previous entry, so any edit, deletion or reordering is detected.`
                    : `Entry ${chain.brokenAt} failed verification (${chain.reason}).`}
                </Text>
              </SectionMessage>
              <DynamicTable
                head={{
                  cells: [
                    { key: 'q', content: '#' },
                    { key: 'd', content: 'When' },
                    { key: 'a', content: 'Action' },
                    { key: 'b', content: 'By' },
                    { key: 't', content: 'Details' },
                    { key: 'h', content: 'Hash' },
                  ],
                }}
                rows={auditRows}
                rowsPerPage={10}
              />
            </Stack>
          </Box>
        </TabPanel>
      </Tabs>


    </Stack>
  );
}


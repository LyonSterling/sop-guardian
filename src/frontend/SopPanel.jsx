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
  ProgressBar,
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

const dialogCard = xcss({
  padding: "space.200",
  borderRadius: "border.radius.200",
  borderWidth: "border.width.outline",
  borderStyle: "solid",
  borderColor: "color.border.brand",
  backgroundColor: "elevation.surface.raised",
});
// Inline "dialogs": render in-flow so they work inside the page banner, byline popup and macro alike.
const ModalTransition = ({ children }) => <>{children}</>;
const Modal = ({ children }) => (
  <Box xcss={dialogCard}>
    <Stack space="space.150">{children}</Stack>
  </Box>
);
const ModalHeader = ({ children }) => <Box>{children}</Box>;
const ModalTitle = ({ children }) => <Heading size="small">{children}</Heading>;
const ModalBody = ({ children }) => <Stack space="space.150">{children}</Stack>;
const ModalFooter = ({ children }) => (
  <Inline space="space.100" alignInline="end">
    {children}
  </Inline>
);

const INTERVALS = [6, 12, 24, 36].map((m) => ({ label: `Every ${m} months`, value: m }));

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
    if (await call(name, payload, msg)) close();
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

  const { summary, training, perms, pending, currentApprovals, audit, chain, capas } = data;
  const effectiveLabel = sop.effectiveVersion ? `v${sop.effectiveVersion} effective` : 'Not yet effective';
  const inRevision = sop.effectiveVersion && sop.status !== 'EFFECTIVE' && sop.status !== 'RETIRED';

  if (variant === 'banner' && !expanded) {
    // Compact strip: status + the single most urgent thing this person should do.
    let tone = 'success';
    let headline = `Controlled document · ${STATUS_LABEL[sop.status]} v${sop.status === 'EFFECTIVE' ? sop.effectiveVersion : sop.version}`;
    let detail = `Training ${training.pct}% · Next review ${fmtDate(sop.nextReviewDate)} · Audit trail ${chain.ok ? 'verified' : 'BROKEN'}`;
    let cta = 'Open SOP Guardian';
    let go = () => setExpanded(true);
    if (summary.uncontrolledEdit) {
      tone = 'error';
      headline = `Uncontrolled change: this page was edited after v${sop.effectiveVersion} was approved`;
      detail = 'An inspector would cite this. Start a revision so the change is reviewed and signed.';
      cta = 'Review now';
    } else if (sop.status === 'IN_REVIEW' && perms.isApprover && !perms.hasApproved) {
      tone = 'discovery';
      headline = `Your e-signature is required on v${sop.version}`;
      detail = `Change: "${sop.changeSummary}"`;
      cta = 'Review and sign';
      go = () => {
        setExpanded(true);
        open('sign', { decision: 'APPROVED' });
      };
    } else if (perms.isTrainee && !perms.hasAcked && sop.effectiveVersion && sop.status !== 'RETIRED') {
      tone = 'information';
      headline = `Training required: read v${sop.effectiveVersion} and confirm you understand it`;
      cta = 'Confirm training';
      go = () => {
        setExpanded(true);
        open('ack');
      };
    } else if (summary.reviewState === 'OVERDUE') {
      tone = 'warning';
      headline = `Periodic review overdue since ${fmtDate(sop.nextReviewDate)}`;
    } else if (sop.status === 'IN_REVIEW') {
      tone = 'information';
      headline = `v${sop.version} in review · waiting for ${pending.map((p) => p.name).join(', ')}`;
    }
    return (
      <SectionMessage appearance={tone} title={`SOP Guardian · ${sop.sopId} · ${headline}`}>
        <Text>{detail}</Text>
        <Inline space="space.100">
          <Button appearance="primary" onClick={go}>
            {cta}
          </Button>
        </Inline>
      </SectionMessage>
    );
  }

  const alerts = [];
  if (summary.uncontrolledEdit) {
    alerts.push(
      <SectionMessage key="unc" appearance="error" title="Uncontrolled change detected">
        <Text>
          This page was edited after v{sop.effectiveVersion} was approved (approved page version {sop.approvedPageVersion}, current {page.version}). An
          inspector would treat this as an unapproved change. Start a revision so the change is reviewed and signed.
        </Text>
      </SectionMessage>
    );
  }
  if (sop.status === 'IN_REVIEW' && perms.isApprover && !perms.hasApproved) {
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
  if (perms.isTrainee && !perms.hasAcked && sop.effectiveVersion && sop.status !== 'RETIRED') {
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
  if (summary.reviewState === 'OVERDUE') {
    alerts.push(
      <SectionMessage key="rev" appearance="warning" title="Periodic review overdue">
        <Text>Review was due {fmtDate(sop.nextReviewDate)}. The owner should confirm the SOP is still valid or start a revision.</Text>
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
          {variant === 'banner' && (
            <Button appearance="subtle" spacing="compact" onClick={() => setExpanded(false)}>
              Collapse
            </Button>
          )}
        </Inline>
        <Text color="color.text.subtle">{page.title}</Text>
      </Stack>
      {banners}
      {alerts}
      <ModalTransition>
        {modal === 'sign' && (
          <Modal onClose={close}>
            <ModalHeader>
              <ModalTitle>Electronic signature: {sop.sopId} v{sop.version}</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.200">
                <Text>Change under review: "{sop.changeSummary}"</Text>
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
              <Fact label={`Change in v${sop.version}`}>{sop.changeSummary}</Fact>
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
              {perms.isOwner && (
                <Box>
                  <Button onClick={() => open('trainees')}>Add people to training audience</Button>
                </Box>
              )}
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


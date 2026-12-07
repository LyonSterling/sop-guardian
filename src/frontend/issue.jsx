import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

const STATUS_APPEARANCE = { DRAFT: 'default', IN_REVIEW: 'inprogress', EFFECTIVE: 'success', RETIRED: 'removed' };

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    invoke('getIssueSop').then((r) => (r.ok ? setData(r.data) : setError(r.error)));
  }, []);

  if (error) return <Text>{error}</Text>;
  if (!data) return <Spinner size="small" />;
  if (!data.linked) return <Text color="color.text.subtlest">This issue is not linked to a controlled SOP. Raise CAPAs from the SOP page in Confluence.</Text>;

  const s = data.summary;
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text as="strong">{s.sopId}</Text>
        <Lozenge appearance={STATUS_APPEARANCE[s.status]}>{`${s.statusLabel} v${s.version}`}</Lozenge>
        {s.reviewState === 'OVERDUE' && <Lozenge appearance="removed">Review overdue</Lozenge>}
      </Inline>
      {data.pageUrl ? (
        <Link href={data.pageUrl} openNewTab>
          {s.title}
        </Link>
      ) : (
        <Text>{s.title}</Text>
      )}
      <Text size="small">{`Training on effective version: ${s.training.done}/${s.training.total} (${s.training.pct}%) · Owner: ${s.owner}`}</Text>
      <SectionMessage appearance="information">
        <Text>When this CAPA requires a procedure change, the SOP owner starts a revision in Confluence; approvers e-sign and staff re-train automatically.</Text>
      </SectionMessage>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

# SOP Guardian

**Inspection-ready SOP control inside Confluence and Jira, without buying a separate eQMS.**

SOP Guardian turns ordinary Confluence pages into controlled standard operating procedures (SOPs). It adds an approval workflow with electronic signatures, "read and understood" training records, periodic review tracking, Jira CAPA linking, a tamper-evident audit trail, a one-click *Inspection Evidence Pack*, and a Rovo agent that answers audit questions in seconds.

Built on Atlassian Forge for **Codegeist 2026** (category: *Apps for Specialized Industries*; bonus: *Best Rovo Agent*).

---

## Who it is for

The **quality manager at a small or mid-sized regulated company** (about 20–250 employees) in pharmaceuticals, medical devices, food production or testing laboratories. They already use Confluence and Jira, run document control on Word, email and spreadsheets today, and cannot justify the cost or rollout time of a full eQMS. Their job depends on passing inspections.

## The problem

Regulators (FDA, EMA, NAFDAC, ISO auditors) expect proof that every SOP is:

1. the **current approved version**,
2. **signed off** by the right people,
3. **read and understood** by everyone who performs the task,
4. **reviewed on schedule**, and
5. linked to the **corrective actions** that changed it,

with an audit trail that cannot be altered. Doing this with paper, Word files and spreadsheets means days of audit preparation, and these gaps are among the most commonly cited inspection findings.

## What it does

| Capability | How it works |
|---|---|
| **Lifecycle control** | Draft → In review → Effective → (Revision) → Retired. The previous version stays effective while a revision is drafted. |
| **Electronic signatures** | Approvers type their full name to sign. Each signature records its meaning (approve or reject), the reason, the time, and the **exact Confluence page version** signed. Signing is blocked if the page changes after submission. |
| **Training proof** | Assigned staff confirm "I have read and understood vN". A new effective version automatically resets training. |
| **Uncontrolled change detection** | If someone edits an effective SOP page without a revision, SOP Guardian flags it as an uncontrolled change, the finding an inspector would raise first. |
| **Periodic review** | Each SOP has a review cycle; overdue and due-soon reviews are flagged everywhere. |
| **CAPA in Jira** | "Raise CAPA" creates a Jira issue linked back to the SOP page (remote link + issue panel). |
| **Tamper-evident audit trail** | Every event is sealed in a SHA-256 hash chain. Any edit, deletion or reordering is detected and shown. |
| **Inspection Evidence Pack** | One click generates a Confluence page containing the register, findings, signatures, training matrix and verified audit trail. |
| **Inspection readiness score** | The dashboard scores readiness 0–100 from overdue reviews, uncontrolled edits, training gaps and drafts. |
| **SOP Audit Assistant (Rovo agent)** | Answers questions such as "Are we ready for an inspection?", "Who hasn't trained on SOP-001?" or "Show me the signatures for SOP-003", using live data. |

## Why Forge

- **Runs on Atlassian.** All data lives in Forge storage on the customer's own site. There are no external servers and no data leaves Atlassian, which removes the longest step in buying software for regulated companies: vendor security review.
- **Native data.** The app works with real Confluence page versions, Atlassian identities and Jira issues, not copies of them.
- **$0 to run** for a small team within Forge's free usage allowances.

## Architecture

```
Confluence                         Forge functions (Node 24)                 Forge KVS
┌────────────────────────┐ invoke ┌───────────────────────────┐            ┌──────────────┐
│ Byline item + macro    │──────▶│ resolver (src/index.js)   │──────────▶│ sop:{pageId} │
│  (src/frontend/panel)  │        │  ├─ business rules (logic)│            │ audit:{page} │
│ Global page dashboard  │──────▶│  ├─ evidence pack builder │            │ capa:{issue} │
│  (src/frontend/dash)   │        │  └─ demo seeder           │            └──────────────┘
└────────────────────────┘        │                           │
Jira                              │ Confluence REST (as user) │
┌────────────────────────┐        │ Jira REST (as user)       │
│ Issue panel (CAPA→SOP) │──────▶│                           │
└────────────────────────┘        └───────────────────────────┘
Rovo                                          ▲
┌────────────────────────┐   actions (GET)    │
│ SOP Audit Assistant    │────────────────────┘ src/agent.js
└────────────────────────┘
```

- `src/lib/logic.js` holds pure, unit-tested business rules: state machine, e-signature checks, training, review scheduling, readiness score and the hash-chained audit log.
- `src/lib/store.js` handles Forge KVS persistence; the SOP record and its audit entry are written in one transaction.
- `src/lib/atlassian.js` wraps the Confluence and Jira REST calls.
- `src/lib/evidence.js` builds the Inspection Evidence Pack (Confluence storage format).
- `src/lib/seed.js` creates the demo company *Lagos BioPharma Ltd*. Its six SOPs have realistic histories generated by running the real business rules with back-dated timestamps.
- `src/agent.js` contains the Rovo agent actions.

## Install (for judges)

**Installation link:** see the Devpost submission. Install into **Confluence first**, then **Jira** on the same site (Jira enables CAPA creation).

### Testing instructions

1. In Confluence, open **Apps → SOP Guardian** (global page). Pick a space and click **Load demo company (6 SOPs)**.
2. The dashboard shows the readiness score, the SOP register and recent activity.
3. Open **SOP-003** and click **SOP Guardian** in the page byline. You are an approver: click **Review and sign** and type your full name. The SOP becomes effective (v2) and training resets.
4. Open **SOP-001** and complete your training with **I have read and understood**.
5. Open **SOP-006**, edit the page text and publish. Back in SOP Guardian, the page is flagged **Uncontrolled change detected** and the readiness score drops.
6. On **SOP-002** (review overdue), click **Complete periodic review**.
7. On any SOP, open the **CAPA** tab and click **Raise CAPA in Jira**. Open the created issue in Jira to see the *Controlled document* panel.
8. Open the **Audit trail** tab to see the hash chain verified.
9. On the dashboard, click **Generate evidence pack** and open the created page.
10. In Rovo chat, choose **SOP Audit Assistant** and ask: *"Are we ready for an inspection?"* or *"Who hasn't trained on SOP-001?"*

To register your own page: open any page → **SOP Guardian** byline → **Register SOP**.

## Development

```bash
npm install
npm test            # unit tests for business rules, demo data and evidence pack
forge register      # first time only
forge deploy
forge install -p confluence    # then: forge install -p jira
```

Requires Node.js 22.23.4+ / 24.22.1+ and the Forge CLI.

## Honest scope

SOP Guardian is **designed to support** electronic records and signatures requirements (such as 21 CFR Part 11 and EU Annex 11 concepts: signature manifestation, audit trails, version control). It is **not** a validated or certified system. Validation is the regulated company's responsibility.

Roadmap: training quizzes, controlled PDF export with watermark, re-authentication on signing, multi-site support, change-request workflow, supplier documents.

## License

MIT

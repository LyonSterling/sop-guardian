# SOP Guardian

**Inspection-ready SOP control inside Confluence and Jira, without buying a separate eQMS.**

SOP Guardian turns ordinary Confluence pages into controlled standard operating procedures (SOPs). It adds an approval workflow with electronic signatures, "read and understood" training records, periodic review tracking, Jira CAPA linking, a tamper-evident audit trail, a one-click *Inspection Evidence Pack*, and a Rovo agent that answers audit questions in seconds.

Built on Atlassian Forge for **Codegeist 2026** (category: *Apps for Specialized Industries*; bonus: *Best Rovo Agent*).

**▶ Demo video (3 min):** https://youtu.be/4goyct4LZT4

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
| **Redline before signing** | Approvers see a word-level diff of exactly what changed since the approved version. |
| **One-click restore** | An uncontrolled edit can be reverted to the approved text in one click (or turned into a revision); the rollback is audited. Re-saves with identical wording are verified, not flagged. |
| **Daily compliance autopilot** | A scheduled trigger creates Jira tasks for SOP owners when a review is overdue or an approved page is edited, once per problem. "Run check now" on the dashboard. |
| **Action banners** | Each controlled page shows a slim banner with *your* next action (sign, train, review a change) that opens the right dialog; a lifecycle tracker shows the SOP's stage. |
| **Bulk import** | Registers every "SOP-xxx" page in a space in one step (dashboard → Tools). |
| **Uncontrolled change detection** | If someone edits an effective SOP page without a revision, SOP Guardian flags it as an uncontrolled change, the finding an inspector would raise first. |
| **Periodic review** | Each SOP has a review cycle; overdue and due-soon reviews are flagged everywhere. |
| **CAPA in Jira** | "Raise CAPA" creates a Jira issue linked back to the SOP page (remote link + issue panel). |
| **Tamper-evident audit trail** | Every event is sealed in a SHA-256 hash chain. Any edit, deletion or reordering is detected and shown. |
| **Inspection Evidence Pack** | One click generates a Confluence page containing the register, findings, signatures, training matrix and verified audit trail. |
| **Inspection readiness score** | The dashboard scores readiness 0–100 from overdue reviews, uncontrolled edits, training gaps and drafts. |
| **SOP Audit Assistant (agentic Rovo agent)** | Answers "Are we ready for an inspection?", "What changed in SOP-003?", "Quiz me on SOP-001" from live data, and, after you confirm, **raises CAPAs in Jira** and **reminds untrained staff**. |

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

**Installation link:** [Install SOP Guardian](https://developer.atlassian.com/console/install/3466e047-4393-4d76-b2ae-5fe00846bea2?signature=AYABeOOd0GGwiAxbqp%2FbA8AQVVIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnTLskDgFv2iW6aAO2uJPdgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBxGJnAjGL0%2FMq7H6AIBEIA7TirJPlLa%2Fyx6aksmIAs4zUGMjkoV4jphSAats9AKHUZMaOVIT1KLcPqQkADAUGwceRtsjJj6QZAE3FYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEZ3ufgAIyOca4ssCSYVWMJAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMUHYYHbUX1TRQ437UAgEQgDtBSUis0Jyf5SF%2Fr%2F94javp8KVY9dXQz%2Be8RRMW0M%2FQ6pfX9iZGEJxxRSN2uGhFcqJadTcuOdafseU4gwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdxmxLnfOgMUDNQaXXI8w8kAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyMoEl1vGTS6t%2BoFdQCARCAOzPbsIoXT1UypY7F4mj8645d0RVvWcRtAdPAPbaQDhRINXko1cWK4rUy3q8Eh0z3XIdWh7wliKR87p3%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAAOYD8XOcHvOo1lhyOmel%2F9r%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJEKnBIDm08u8sSjJKeMNwnUubeIaJ7ED7acqnvT1KPfo1Hx9sx73GUKw10jMPPHnMd41caTCSU%2Bwa%2FZshrjOLA4CQ%3D&product=confluence&product=jira)

The link installs into **Confluence** and **Jira** on the same site (Jira enables CAPA creation). The **Rovo agent** requires a site with Rovo enabled (for example a Forge demo site created with `forge site provision`); free developer sites do not include Rovo chat. Everything else works on any Confluence Cloud site.

### Testing instructions

1. In Confluence, create a space (e.g. "Lagos BioPharma QMS"), then open **Apps → SOP Guardian**. Pick the space and click **Load demo company**. If prompted, click **Allow access**.
2. **Dashboard:** readiness score, the "Fix first" box and the **Needs attention** tab (ranked to-do list).
3. **Redlined signature:** open **SOP-003**. The purple banner says your e-signature is required: click **Review and sign**, read the redline (30 → 15 minutes, new SMS-alarm step), type your full name and sign. The SOP becomes effective v2 and training resets.
4. **Training:** open **SOP-001** and click **Confirm training** in the blue banner.
5. **Uncontrolled change:** open **SOP-006**, edit step 1 ("2 working days" → "5") and publish. Within seconds the banner turns red; click **Review the change** to see the redline, then **Restore approved version**.
6. **Autopilot:** dashboard → **Automation** tab → choose a Jira project → **Save** → **Run check now**. A Jira task is created for SOP-002 (review overdue); open it to see the *Controlled document* panel.
7. **CAPA:** on any SOP, open the **CAPA** tab → **Raise CAPA in Jira**.
8. **Audit trail:** any SOP → **Audit trail** tab shows the verified hash chain.
9. **Evidence pack:** dashboard → **Generate evidence pack** → open the created page.
10. **Rovo** (site with Rovo enabled): choose **SOP Audit Assistant** and ask *"Are we ready for an inspection?"*, *"What changed in SOP-003?"*, *"Quiz me on SOP-001"*, or *"Remind everyone who has not trained on SOP-006"* (confirm when asked).
11. **Reset:** dashboard → **Tools** → **Reset demo company** restores the starting state.

To register your own page: edit any page, type `/SOP Guardian` to insert the **SOP Guardian control panel** macro, publish, then click **Register SOP**. (The SOP Guardian byline item below the title also opens the panel.)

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

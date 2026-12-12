# Devpost submission: SOP Guardian

> Copy each section into the matching Devpost field.

## Project name
SOP Guardian

## Tagline (max ~200 characters)
Inspection-ready SOPs inside Confluence & Jira: redlined e-signatures, training proof, uncontrolled-change detection with one-click restore, a daily compliance autopilot and an agentic Rovo assistant.

## Category
Apps for Specialized Industries
Bonus prize: Best Agents (Rovo)

---

## Inspiration
In regulated industries such as pharmaceuticals, medical devices, food production and testing labs, every task is governed by a standard operating procedure (SOP). When an inspector arrives, the quality manager must prove that each SOP is the current approved version, was signed off by the right people, has been read and understood by everyone who does the work, and is reviewed on schedule, with an audit trail nobody can alter.

Large companies pay for dedicated eQMS platforms. Most small and mid-sized manufacturers, including many I know of in Nigeria and other emerging markets, run all of this on Word files, printed signature sheets and spreadsheets. Audit prep takes days, and document-control and training gaps are among the most frequently cited inspection findings.

Many of these teams already write their procedures in Confluence and track work in Jira. I asked: what if the tools they already use could make them inspection-ready?

## What it does
SOP Guardian turns any Confluence page into a **controlled SOP**:

- **Lifecycle control**: Draft → In review → Effective → Revision → Retired. The old version stays in force while the new one is drafted.
- **Redlined electronic signatures**: before signing, approvers see a word-level redline of exactly what changed since the approved version. They type their full name to sign; each signature records its meaning, reason, timestamp and the **exact Confluence page version** signed. If the page changes after submission, signing is blocked.
- **Training proof**: assigned staff click "I have read and understood vN". A new effective version automatically resets everyone's training.
- **Uncontrolled change detection and one-click restore**: if someone edits an effective SOP without a revision, a red banner appears within seconds showing exactly what was changed (e.g. ~~2~~ → **5** working days). The owner restores the approved text in one click, or turns the edit into a proper revision. Re-saves with identical wording are verified and not flagged.
- **Periodic review tracking**: overdue and due-soon reviews are flagged on every page and on the dashboard.
- **CAPA in Jira**: "Raise CAPA" creates a linked Jira issue; the issue shows a *Controlled document* panel pointing back to the SOP.
- **Tamper-evident audit trail**: every event is sealed with a SHA-256 hash chain, and any edit, deletion or reordering is detected.
- **Inspection readiness score and dashboard**: one view of every SOP, training compliance, overdue reviews and risks.
- **One-click Inspection Evidence Pack**: generates a Confluence page with the register, findings, every e-signature, the training matrix and the verified audit trail, ready to hand to an inspector.
- **Daily compliance autopilot**: a scheduled job checks every SOP each day and creates a Jira task, assigned to the SOP owner, for each overdue review or uncontrolled change, exactly once per problem, recorded in the audit trail.
- **Action banners**: every controlled page carries a slim banner that tells *you* what to do (sign, confirm training, review a change) and opens the right dialog. A lifecycle tracker shows where each SOP is.
- **Bulk import**: register every "SOP-xxx" page in a space in one step.
- **SOP Audit Assistant (agentic Rovo agent)**: ask *"Are we ready for an inspection?"*, *"What changed in SOP-003?"* or *"Quiz me on SOP-001"*. With your confirmation it also **raises CAPAs in Jira** and **reminds untrained staff** (an @mention comment, so Confluence notifies them).

## How I built it
- **Atlassian Forge**, entirely *Runs on Atlassian*: no external servers, and all data stays in Forge storage on the customer's own site.
- **Confluence modules**: a page banner (the personal action centre), an embedded macro (the full record), a content byline item and a global-page dashboard, all in **UI Kit**, kept in sync with Forge bridge events and page-version polling.
- **Redline engine**: SOP Guardian reads Confluence page history (storage format), extracts the procedure text and computes a block- and word-level diff (LCS), used for signing, uncontrolled-change alerts, the agent and the autopilot.
- **Scheduled trigger**: the daily autopilot runs as the app (no user present), deduplicates by tracking which risks already have tasks, and writes to Jira across products.
- **Jira module**: an issue panel showing the SOP behind each CAPA. The same app is installed across Confluence and Jira.
- **Rovo**: a `rovo:agent` with six `action` modules: four GET (list SOPs, SOP details, audit readiness, content + redline) and two CREATE (raise CAPA, nudge training) that act only after the user confirms. The prompt makes the agent rank risks like an inspector and quiz staff only from the approved text.
- **Forge KVS** stores the records; each SOP record and its audit entry are written in a single transaction.
- **Business rules** live in a pure JavaScript module (state machine, signature validation, training resets, review scheduling, readiness scoring, hash chain) covered by unit tests.
- **Demo company**: *Lagos BioPharma Ltd*, six realistic SOPs whose year-long histories are generated by running the real business rules with back-dated timestamps, so every signature and hash in the demo is genuine.

## Challenges I ran into
- **Making signatures meaningful.** A signature must bind to the exact content approved, so SOP Guardian records the Confluence page version at signing and block signatures if the page changed after submission.
- **Revisions without gaps.** The previous version must stay effective, and training must keep counting against it, until the new version is fully approved. I modelled `version` and `effectiveVersion` separately.
- **Proving integrity.** I wanted a guarantee, not just a log, so I built the audit trail as a hash chain and verify it on every view, in the evidence pack, and in the Rovo agent's answers.
- **Telling real changes from noise.** Confluence creates a new page version on every save. SOP Guardian compares the actual procedure text, so a re-save is verified and logged instead of raising a false alarm.
- **Concurrent saves.** Confluence can reject a save made moments after another (409 conflict); page updates re-read the live version and retry.
- **Working across products.** One Forge app serves Confluence pages, a Confluence dashboard, a Jira issue panel and a Rovo agent from the same data.

## Accomplishments that I'm proud of
- A complete document-control workflow (sign → effective → train → review → CAPA → evidence) inside the tools teams already use.
- Uncontrolled-change detection, which most paper-based systems can't do at all.
- An AI agent that answers real audit questions from verifiable data instead of guessing.
- Zero infrastructure and zero data leaving the customer's Atlassian site.

## What I learned
- In regulated work, the hard part is not storing documents; it is **proving** who approved what, when, and that people were trained. That makes the data model (versions, signatures, acknowledgements, audit chain) the product.
- Rovo agents are most useful when backed by precise, structured actions; the agent then explains facts instead of inventing them.
- Forge's Runs on Atlassian model is a real selling point for regulated buyers, who are wary of sending quality records to yet another vendor.

## What's next for SOP Guardian
- Re-authentication on signing and controlled PDF export with watermarks
- Training quizzes and competency matrices by role
- Change-request workflow and impact assessment across linked SOPs
- Multi-site support and Marketplace listing
- Pilots with small pharmaceutical and food manufacturers in Nigeria

## Built with
atlassian-forge, confluence, jira, rovo, forge-ui-kit, forge-kvs, javascript, react, node.js

## Video demo link
https://youtu.be/4goyct4LZT4

## Try it out
- Demo video: https://youtu.be/4goyct4LZT4
- GitHub: https://github.com/LyonSterling/sop-guardian
- Installation link: https://developer.atlassian.com/console/install/3466e047-4393-4d76-b2ae-5fe00846bea2?signature=AYABeOOd0GGwiAxbqp%2FbA8AQVVIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnTLskDgFv2iW6aAO2uJPdgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBxGJnAjGL0%2FMq7H6AIBEIA7TirJPlLa%2Fyx6aksmIAs4zUGMjkoV4jphSAats9AKHUZMaOVIT1KLcPqQkADAUGwceRtsjJj6QZAE3FYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEZ3ufgAIyOca4ssCSYVWMJAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMUHYYHbUX1TRQ437UAgEQgDtBSUis0Jyf5SF%2Fr%2F94javp8KVY9dXQz%2Be8RRMW0M%2FQ6pfX9iZGEJxxRSN2uGhFcqJadTcuOdafseU4gwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdxmxLnfOgMUDNQaXXI8w8kAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyMoEl1vGTS6t%2BoFdQCARCAOzPbsIoXT1UypY7F4mj8645d0RVvWcRtAdPAPbaQDhRINXko1cWK4rUy3q8Eh0z3XIdWh7wliKR87p3%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAAOYD8XOcHvOo1lhyOmel%2F9r%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJEKnBIDm08u8sSjJKeMNwnUubeIaJ7ED7acqnvT1KPfo1Hx9sx73GUKw10jMPPHnMd41caTCSU%2Bwa%2FZshrjOLA4CQ%3D&product=confluence&product=jira
- Testing instructions: https://github.com/LyonSterling/sop-guardian#install-for-judges

---

## Honest scope note (include at the end of the description)
SOP Guardian is designed to support electronic records and signature practices (signature manifestation, audit trails, version control). It is not a validated or certified 21 CFR Part 11 / EU Annex 11 system; validation remains the regulated company's responsibility.

# SOP Guardian: 3-minute demo video script

**Target length:** 2:50–3:00. **Tool:** free screen recorder (OBS Studio, or Windows `Win + Alt + R` / Clipchamp, both free).
**Setup before recording:**
- Record on the **demo site with Rovo**: https://one-atlas-tycb.atlassian.net (production version, no "Development" labels). Click **Reset demo company** on the dashboard right before recording.
- Browser at 1920×1080, zoom 110%. Close other tabs and turn off notifications.
- Demo company loaded (dashboard shows score **83/100**).
- Have these tabs open in order: (1) Dashboard, (2) SOP-003 page, (3) SOP-001 page, (4) SOP-006 page, (5) Jira project board, (6) Rovo chat.
- Record voice separately or live; speak slowly. Read the **VO** lines as written.

---

### Scene 1: The problem (0:00–0:20)
**Shot:** Title slide (a Confluence page titled "SOP Guardian" with the one-line pitch in big text), or the dashboard blurred.
**VO:** "If you make medicines, medical devices or food, every task follows a written procedure, an SOP. When the inspector arrives, you must prove every SOP is approved, current, and that every operator was trained on it. Most small manufacturers still do this with paper and spreadsheets. Audit prep takes days."

### Scene 2: Meet SOP Guardian (0:20–0:40)
**Shot:** Tab 1, the SOP Guardian dashboard. Slowly hover over the readiness score (83/100), then the KPI tiles, then the SOP register.
**VO:** "SOP Guardian makes Confluence and Jira inspection-ready. This is Lagos BioPharma. One dashboard shows our inspection readiness score, training compliance, overdue reviews, and every controlled SOP. It all runs on Atlassian: no extra servers, and the data never leaves our site."

### Scene 3: E-signature approval (0:40–1:05)
**Shot:** Tab 2, SOP-003 page. Point to the purple banner at the top: "SOP Guardian · SOP-003 · Your e-signature is required on v2". Click **Review and sign**, keep Approve, type your full name, click **Sign and approve**. Show the green "Signed" and the status change to **Effective v2**; open the **Training** tab showing it reset to 0%.
**VO:** "Our cold-chain SOP has a new version waiting for my signature. I type my name to sign. SOP Guardian records the meaning, the time, and the exact page version I approved. All approvals are in, so version 2 becomes effective, and everyone's training resets automatically."

### Scene 4: Training proof (1:05–1:20)
**Shot:** Tab 3, SOP-001. Show the blue banner "Training required", click **Confirm training** → **Confirm**. Show the progress bar move from 67% up.
**VO:** "Operators confirm they have read and understood the current version. That's their training record, captured the moment it happens."

### Scene 5: Uncontrolled change (1:20–1:45)
**Shot:** Tab 4, SOP-006. Click **Edit**, change one number in step 1 (e.g. "2 working days" to "5 working days"), **Publish**. The banner turns red: **"Uncontrolled change"**. Switch to the dashboard tab and refresh: red **Uncontrolled edit** flag, score drops.
**VO:** "Now someone quietly edits an approved procedure. On paper, nobody would notice until the inspector does. SOP Guardian flags it instantly as an uncontrolled change, and our readiness score drops."

### Scene 6: CAPA in Jira (1:45–2:05)
**Shot:** In SOP-006 panel → **CAPA** tab → **Raise CAPA in Jira**. Pick project, summary "Unapproved edit to batch release SOP", click **Create in Jira**. Click the issue key → Jira issue opens; click the SOP Guardian icon under the title to show the **Controlled document (SOP Guardian)** panel.
**VO:** "We raise a corrective action straight into Jira. It's linked both ways, so the issue shows exactly which controlled document it affects."

### Scene 7: Rovo agent (2:05–2:35)
**Shot:** Tab 6, Rovo chat → select **SOP Audit Assistant** → click starter "Are we ready for an inspection? Give me the top findings." Let the answer stream. Then type: "Who has not been trained on SOP-001?"
**VO:** "And when the inspector asks a question, I ask our Rovo agent. It pulls live records and ranks findings the way an inspector would: the uncontrolled change, the overdue review, who still needs training. Answers that used to take hours now take seconds."

### Scene 8: Evidence pack and audit trail (2:35–2:50)
**Shot:** Dashboard → **Generate evidence pack** → click the link → scroll the generated page (summary table, signatures, training matrix, audit trail with hashes). Quick cut to an SOP **Audit trail** tab showing "Audit trail integrity verified".
**VO:** "One click creates an inspection evidence pack: every signature, every training record, and an audit trail sealed with a SHA-256 hash chain, so any tampering is detected."

### Scene 9: Close (2:50–3:00)
**Shot:** Back to the dashboard (or a title card with "SOP Guardian · Built on Forge · Confluence + Jira + Rovo").
**VO:** "SOP Guardian. Inspection-ready SOPs, inside the tools you already use."

---

## After recording
1. Trim dead time; keep under 3:00 (the hard limit is 5:00).
2. Upload to **YouTube**, visibility **Public** (or Unlisted only if the rules allow; Public is safest). Title: "SOP Guardian, Codegeist 2026 demo".
3. Paste the YouTube link into Devpost.

---

# Screenshots to take (for the Devpost gallery, 1920×1080 PNG)

| # | Screen | What must be visible |
|---|---|---|
| 1 | **Dashboard** (hero image) | Readiness score tile, KPI tiles, full SOP register with coloured flags |
| 2 | **SOP panel: Overview** on SOP-001 | Status lozenges, facts row, training progress bar, owner buttons |
| 3 | **E-signature modal** on SOP-003 | Approve/Reject options, "Type your full name to sign", page version note |
| 4 | **Approvals tab** after signing | Both approvers "Signed" with meaning and timestamp |
| 5 | **Training tab** on SOP-001 | Table with Trained / Only v2 / Not trained lozenges |
| 6 | **Uncontrolled change detected** on SOP-006 | Red banner with page versions |
| 7 | **Audit trail tab** | "Audit trail integrity verified" + table with hashes |
| 8 | **Raise CAPA modal** + **Jira issue panel** | (two images) the modal, and the Jira issue showing "Controlled document (SOP Guardian)" |
| 9 | **Rovo agent answer** | SOP Audit Assistant answering "Are we ready for an inspection?" |
| 10 | **Inspection Evidence Pack page** | Summary table and part of the signatures/audit tables |
| 11 | **Page banner** | Purple "Your e-signature is required" banner at the top of SOP-003 |

Tip: use `Win + Shift + S` to capture, and save as `01-dashboard.png`, `02-overview.png`, and so on.

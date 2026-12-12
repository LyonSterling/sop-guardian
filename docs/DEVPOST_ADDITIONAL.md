# Devpost "Additional info" answers

Copy the text under each heading into the field with the same question.

---

## What date did you start this project?
12/07/2026  (December 7, 2026 — use the format the date box asks for)

## Is your project new, or did it exist before October 27, 2026?
New

## If it existed before, explain...
(leave empty)

## Installation link
Paste the full link from README.md line 84 (starts with https://developer.atlassian.com/console/install/...).
If the box says it is too long, use: https://github.com/LyonSterling/sop-guardian#install-for-judges

## Testing instructions

Install with the link into a site with Confluence (Jira optional, enables CAPA and autopilot tasks; Rovo needed only for the agent). Full steps with notes: https://github.com/LyonSterling/sop-guardian#install-for-judges

1. In Confluence create a space (e.g. "Lagos BioPharma QMS"). Open Apps > SOP Guardian, pick the space and click "Load demo company" (click "Allow access" if prompted). This creates six realistic SOP pages with full histories.
2. Dashboard: readiness score, "Fix first" box, and the "Needs attention" tab.
3. Redlined signature: open SOP-003, click "Review and sign" in the purple banner, read the redline (30 > 15 minutes, new SMS step), type your full name and sign. It becomes Effective v2.
4. Training: open SOP-001, click "Confirm training" in the blue banner.
5. Uncontrolled change: open SOP-006, edit step 1 ("2 working days" > "5") and publish. Within ~10 seconds the banner turns red; click "Review the change", then "Restore approved version".
6. Autopilot: dashboard > Automation tab > choose a Jira project > Save > "Run check now". A Jira task is created for SOP-002; open it and click the green shield icon to see the Controlled document panel.
7. CAPA: any SOP > CAPA tab > "Raise CAPA in Jira".
8. Audit trail: any SOP > Audit trail tab (verified SHA-256 hash chain).
9. Evidence pack: dashboard > "Generate evidence pack" > open the created page.
10. Rovo (site with Rovo): choose "SOP Audit Assistant" and ask "Are we ready for an inspection?", "What changed in SOP-003?", "Quiz me on SOP-001", or "Remind everyone who has not trained on SOP-006" (confirm when asked).
11. Reset anytime: dashboard > Tools > "Reset demo company".

No credentials are needed; everything runs inside your own site.

## App ID located in the Developer Console
3466e047-4393-4d76-b2ae-5fe00846bea2

## Explain how your project meets the main technology requirement

SOP Guardian is built entirely on Atlassian Forge (UI Kit, Forge resolvers, Forge KVS storage, scheduled trigger) and runs on Atlassian, with no external servers. It integrates three Atlassian products from one app:

- Confluence: turns pages into controlled SOPs. Modules: confluence:pageBanner (personal action banner), a macro (full SOP record with lifecycle, approvals, training, CAPA and audit trail tabs), contentBylineItem, and a globalPage dashboard. It reads page version history through the Confluence REST API to compute word-level redlines, restores approved text, creates evidence-pack pages and posts @mention reminder comments.
- Jira: raises CAPA issues with remote links back to the SOP; a daily scheduledTrigger autopilot creates Jira tasks for overdue reviews and uncontrolled edits; a jira:issuePanel shows the controlled SOP behind each issue.
- Rovo: a rovo:agent "SOP Audit Assistant" with six actions (four read actions: list SOPs, SOP details, audit readiness, SOP content with redline; two create actions: raise CAPA, remind untrained staff) that act only after user confirmation.

## Which Category are you submitting your project into?
Apps for Specialized Industries

## Please explain why you chose the above track

SOP Guardian is built for regulated manufacturing: pharmaceuticals, medical devices, food production and testing labs. These industries are legally required to control their standard operating procedures: every SOP must be approved with a signature, kept current, reviewed on schedule, and every operator must be trained on the current version, all provable to an inspector through an unalterable audit trail. Large companies buy dedicated eQMS software; small and mid-sized manufacturers, especially in emerging markets like Nigeria, still use paper and spreadsheets. SOP Guardian delivers these industry-specific controls (redlined e-signatures bound to page versions, training records, uncontrolled-change detection, CAPA, hash-chained audit trail and an inspection evidence pack) inside the Confluence and Jira they already use.

## Which Bonus Prize are you submitting your project into?
Choose the option about Rovo / agents (e.g. "Best Rovo Agent" or "Best use of Rovo").

## Best Marketplace published app Bonus Prize URL
(leave empty)

## Please tell us about your experience building with Forge

What worked well: UI Kit let me build native-looking banners, panels, modals, tabs and a dashboard quickly, and one app served Confluence, Jira and Rovo from the same data. Forge KVS transactions made it easy to write each SOP record and its audit entry atomically. Rovo actions were straightforward to define and turned the agent from a chatbot into something that does real work with user confirmation. The scheduled trigger made the daily compliance autopilot simple, and Runs on Atlassian is a strong selling point for regulated customers.

What I struggled with: Rovo is not available on free developer sites, so I needed a separate demo site to test the agent. A page banner has limited height, so forms inside it were cut off until I moved them into UI Kit modals. Keeping the banner, macro and byline in sync needed bridge events plus polling of the page version. Adding a new scope required a major version and re-approving the install. Confluence can return 409 conflicts on quick successive page updates, so I added retries. The Forge CLI also required a newer Node.js version than my system had.

What I would improve: Rovo on developer sites, a built-in way to subscribe to Confluence page-updated events in UI Kit, clearer documentation on banner and modal sizing, and an easier way to read historical page bodies.

## Which AI tools have you leveraged while working on this project?

I built SOP Guardian with Claude Code (Anthropic) as my AI pair-programmer: it generated the Forge code, unit tests and documentation from my direction. I chose the problem and defined the product (who it is for, the features and the workflow), made the design decisions, and tested every feature hands-on on live Confluence, Jira and Rovo sites. Many of the app's key UX improvements came from that testing: the action banner (users did not notice the byline buttons), moving signing into a dialog (the form was cut off), live refresh without reloading, and a recognisable Jira panel icon. I also recorded and edited the demo. Inside the product, the Rovo agent uses Atlassian's built-in AI.

## How much did this hackathon help you develop new skills or knowledge?
Your choice (honest answer).

## How likely are you to use Forge and/or Atlassian products again?
Your choice (honest answer).

## The three checkboxes
Tick each only if it is true for you: you are 18 or older; you live in an eligible country (Nigeria is not excluded); you are not an employee or agent of Atlassian, Devpost or their affiliates.

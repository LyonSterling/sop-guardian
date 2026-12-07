# SOP Guardian: Privacy Policy

_Last updated: 7 December 2026_

SOP Guardian is an Atlassian Forge app that runs entirely on Atlassian's infrastructure ("Runs on Atlassian").

## What data the app stores
To provide document control, the app stores the following in **Forge storage on the customer's own Atlassian site**:
- Confluence page IDs, titles and version numbers of pages registered as SOPs
- Atlassian account IDs and display names of SOP owners, approvers and training audience members
- Electronic signature records (name typed, meaning, reason, timestamp, page version)
- Training acknowledgements (person, version, timestamp)
- Jira issue keys of linked CAPAs
- A hash-chained audit log of these events

## Where data is processed
All data stays within the customer's Atlassian site. The app has **no external servers** and makes **no calls outside Atlassian**. Data is never sold, shared or transferred to third parties.

## Rovo agent
The SOP Audit Assistant reads the same records through read-only actions to answer questions from users who already have access to the site.

## Retention and deletion
Data remains in Forge storage while the app is installed. Uninstalling the app removes its storage according to Atlassian's Forge data retention policy.

## Contact
Questions: open an issue at https://github.com/LyonSterling/sop-guardian/issues

# Reconcile one flow at a time

An audit reports differences without writing. Reconciliation turns verified differences into a draft, not permission to save it. Use the [local Brain rules](../../../../brain/README.md#rules); the distinctions below are evidence for the handoff, not new persistent statuses.

## Establish the baseline

- Identify each repository's integration branch from local project configuration or confirmed guidance. Record the branch, commit and inspection date. Read the committed files at that revision even if another branch is checked out or the working tree is dirty.
- Compare relevant branch-only and local changes separately. Check the actual behavior on the integration branch: a feature branch can be stale or already integrated under different commits. A flag can hide integrated code. Do not infer deployment, enablement or user access.
- Check the local `odd/tasks/` directory directly for relevant records, even if Git ignores it. Label local-only sources as such. Cite the issue, date and decision in the draft so another checkout can understand the rule without that file. Never invent an approver or publish private logs.
- If the baseline is unknown, identify what you could inspect and leave integration unverified. In an audit, inspect existing evidence without running tests or changing repositories. Stay local unless remote reads were explicitly authorized.

## Follow each rule in both directions

| Evidence | What to check |
|---|---|
| Decisions → Brain | Match issue decisions, closures and relevant `odd/tasks/` specs and log entries by issue or flow. Cite the dated source and decision maker when available. Separate explicit approvals from proposals, implementation notes and superseded choices. |
| Brain → code | Verify cited paths and symbols at the pinned commits. Trace the outcome through affected repositories, including exclusions and failure paths. Check related glossary entries. Report broken references, missing flows, outstanding intent, contradictions and pending proposals. |
| Code → Brain | Look for undocumented restrictions: what gets copied, omitted, retained, replaced or shown to whom. Describe observed behavior as unconfirmed unless a decision supports it. Never convert an inference into a requirement. |
| Tests → evidence | Cite the scenario and assertion. Distinguish **present, not run**, **passed/failed at a known revision** and **no evidence found**. A test name, a mock or a result from another revision cannot establish current end-to-end behavior. |

If a required check is missing or failed, describe the code evidence and the verification gap separately. Do not promote the rule to `met` or refresh its verification date on that basis.

For example, retaining previous versions does not prove a user can reproduce an earlier document. Check which version is selected and whether the output reads saved values or today's data.

## Revisit open questions

Compare the flow's unverified items and `onboarding/open-questions.md`, if present, with the evidence above. Return each relevant question with its source and disposition:

- **Answered by decision:** cite the explicit answer and propose retiring the question.
- **Observable in code:** report how it works today. This can answer a technical question, not what the business wants.
- **Still open or conflicting:** identify the missing proof or the one decision needed. Do not silently choose between sources.

Missing task logs or question lists limit coverage; do not create them. Do not edit the issue, task log or onboarding register during Brain reconciliation.

## Return an actionable delta

For each affected rule, show **current note → confirmed intent → integrated behavior → evidence/gap → next action**. Distinguish a planned change from a violated current rule. If reporting counts, state the denominator and keep undocumented discoveries separate from existing rules.

Prioritize contradictions that could mislead the next implementation. Update an existing flow first. Propose a split only for a distinct trigger and outcome supported by evidence; extract a shared domain rule only when two flows need it. Avoid empty files and duplicate rules. For a reconciliation draft, name the destination, exact wording and sources for each change. Recheck the baseline before applying an approved draft; bring changed evidence back for review.

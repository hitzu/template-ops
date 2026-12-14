---
name: maintain-brain
description: "Trigger: Brain audit or reconciliation, business rule design, implementation verification, issue closure. Compare decisions with integrated behavior."
license: Apache-2.0
metadata:
  author: template-ops
  version: "1.2"
---

## Activation Contract

Run only the current stage for one issue or flow. Start with its note and [local Brain contract](../../../brain/README.md). Use the project's language, terms and repository map. No runner or scheduler is required.

## Hard Rules

- Keep dated business decisions separate from evidence of current behavior. Never infer intent from code or delivery from approval, a passing review or an issue label.
- Show the proposed wording and sources first. Save only explicitly approved rules in the local Brain. A design decision alone does not approve the draft. An audit is always read-only.
- Do not change product code, issues, labels or review state. Use supplied issues or authorized local evidence; remote access requires separate authorization. Exclude credentials, customer data and unfixed security flaws.
- Do not audit the backlog by default. Follow another flow only to explain this outcome. If there is no durable rule or change, skip drafting; still report closure status when due.

## Decision Gates

| Stage | Action |
|---|---|
| Design | Check the flow, shared rules and glossary for conflicts or new terms. Ask only one blocking question at a time. |
| Planning | Propose dated, sourced intent alongside current behavior. A future replacement is not a current defect. Keep tentative ideas out of the rules. |
| Verification | Compare each criterion with candidate code and test results. Report failures, gaps and deviations. Ask about conflicting decisions; never mark a candidate delivered. |
| Closure | After merge and human confirmation, verify integrated revisions in all affected repos. Missing or failed required checks prevent declaring a rule met. |
| Audit | Follow the [reconciliation guide](references/reconciliation.md) in read-only mode. Report gaps, not edits. |
| Reconciliation | Follow the same guide. Recheck the evidence, then propose the smallest useful batch of rule changes. Wait for approval of the exact draft before saving. |

## Execution Steps

1. Reuse decisions, closures and relevant `odd/tasks/` entries. Start from changed behavior and cited symbols. Pin each local integration revision separately from candidate and uncommitted changes. Use indexes only to locate source.
2. Compare the [two independent fields](../../../brain/README.md#rules). Cite symbols and revisions. Distinguish tests found from results observed on that revision. Name missing evidence and limit the conclusion. Keep test details in the handoff, not in the business rule.
3. For proposals only, group affected rules and glossary terms in one draft: destination, exact wording, source and gaps. Recheck the baseline before saving; return changed evidence for review. Apply only approved edits in place and read back. Preserve unrelated rules. Refresh verification dates only after rechecking.

## Output Contract

Return scope, current behavior, confirmed intent, proposed delta, sources and unresolved questions. For verification include scenario, expected vs observed result and test reference or missing proof. For audits and reconciliation include coverage limits, open-question findings and the next check. Distinguish proposed from saved changes.

At closure return `Brain: <state> — <reason and source>`. Choose exactly one of `updated`, `proposal pending` or `not applicable` using the [closure criteria](../../../brain/README.md#review-at-issue-closure).

After verification or closure, offer once per issue in chat: “Want to trace the change and its test?” Skip if already answered, another decision is pending or the user wants only the result. Never block closure. Load [learn-issue](../learn-issue/SKILL.md) only on request.

## References

- [Brain note format](../../../brain/README.md#note-format)
- [Issue decisions and guides](../../../CLAUDE.md#decisions-and-guides)

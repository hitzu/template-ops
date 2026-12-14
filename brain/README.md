# brain/

The Brain keeps **what the product does today** separate from **what the business has decided**, even before implementation. This applies to new projects and changes to existing flows. Use [maintain-brain](../.claude/skills/maintain-brain/SKILL.md) during design, planning, verification and closure, or for a read-only audit.
Issues describe changes and age when closed; agent memory is per session and its search is not deterministic. Agents read the brain to plan an issue without rebuilding the business from the code.

## One product brain

The product brain explains the business. The technical brain (`technical/`) records engineering rules that apply across product repositories. Use these locations for technical knowledge:

| Question | Where it lives |
|---|---|
| How the repositories connect (endpoints, contracts) | Each repository's `system.yaml` and the aggregated `graph/` |
| Why an expensive technical decision was taken | `docs/adr/` |
| Engineering rules shared across product repositories | [`technical/`](technical/) |
| The conventions of one repository | That repository's agent docs and skills |
| How an issue was built | The issue's Guides |

From the code, the brain keeps only the bridges: the code name of each term in the glossary, and a code anchor for each rule. To decide whether something belongs here, ask: **would it still be true if the implementation were rewritten?** If yes, it belongs in the brain. If it describes how the code does it, it belongs in one of the places above.

## Structure

| Path | Content |
|---|---|
| `glossary.md` | Business terms, one row each, with their code name and source |
| `flows/` | One note per flow, from the action that starts it to its outcome. This is the unit: start here. |
| `domain/` | A concept or rule shared by two or more flows. Extract it only when a second flow needs it. |

## Rules

A note lists the rules that change the flow's outcome. Each rule is one business statement with two statuses:

| Field | Values |
|---|---|
| **Confirmed** | Who confirmed it and when, with the decision source, or `unconfirmed` when it comes only from the code. |
| **In code** | `met`: integrated behavior satisfies the rule. `not met`: it contradicts a rule that already applies. Describe actual behavior and cite its anchors. `not built`: confirmed future behavior not yet implemented. |
| **Issue** | Link the planned change when available. For a known defect, link its corrective issue or flag the missing issue. |

An unconfirmed rule describes what the code does today; never present it as what the business wants. A confirmed rule that already applies but is `not met` is a known defect: link its issue. A planned change is not a defect.

When a future decision replaces a current rule, keep both clearly scoped (current vs planned) until integration. Do not overwrite the current behavior or mark the replacement `met` from a branch. After verifying the merged change, propose consolidating the two into the current rule. Keep decision history in the issue.

Doubts go under **Unverified**: the doubt, the decision it affects, and the missing evidence. Never use them to state how the system works. When sources contradict each other, record the contradiction there instead of choosing one. Missing access or a missing test is not evidence of `not built` or `not met`.

## Note format

```markdown
---
title: Checkout
verified: 2026-01-01
sources:
  api: 1a2b3c4
  web: 5d6e7f8
---

Entry: what starts the flow. Outcome: what the customer or the team gets. Actors: who takes part.

## Rules

- **A paid order is never cancelled automatically.**
  - Confirmed: Jane Doe, 2026-01-01.
  - In code: not met. A paid order expires after 24 hours. `api:src/orders/expiry.ts#expireOrders`
  - Issue: #12

- **Planned: customers can request a paid order receipt by email.**
  - Confirmed: Jane Doe, 2026-01-03, decision in #15.
  - In code: not built.
  - Issue: #15

## Unverified

- Whether refunds reopen the order. It decides who is notified. Missing: the payment provider's behavior.
```

`sources` names each repository the note cites and the commit its claims were checked at, so an agent can pick the notes for an issue without reading the whole brain. Cite code as `repo:path#symbol`. When a claim was checked at a different commit, cite it in full as `repo@commit:path#symbol`. When you re-verify a note, update `sources` and `verified` together. The glossary cites in full, because its rows are checked at different times.

For an intent-only note, cite the reviewed decision and its date, use `sources: {}` when no code was checked, and make clear that `verified` refers only to that decision. Adding intent to an existing note does not refresh its code verification. For partial checks, keep the original note-wide references and cite the rechecked rule's revision in full.

## Review at issue closure

Compare the behavior before and after the change, and review only the affected flow. Follow other flows only when the evidence shows they are needed to explain the outcome. Do not open a note just because a topic is undocumented.

| State | When |
|---|---|
| **Updated** | A business rule changed or a durable rule was found. The new or changed note was approved and saved with its source. A rule the issue fixed changes to `met`. |
| **Proposal pending** | A relevant change still needs evidence or approval. Name the gap and keep the proposed change out of the Brain. Use this state if any relevant proposal remains unresolved, even if others were saved. |
| **Not applicable** | The change does not modify or add a verifiable business rule, for example a formatting-only change to a receipt. |

Record one state in the issue's **Closure**, with a short reason and its source. If a contradiction prevents checking the rule, record the doubt in the Closure instead of writing the rule as current. Propose a separate issue only when resolving it requires investigation outside the change.

## Rules for the brain itself

- Plain Markdown with frontmatter, readable without any special editor. Relative links between notes are fine.
- Show a draft and get approval before saving it. Review it rule by rule with the person who can confirm each one.
- Use invented examples. **Never** write credentials, customer data, or unfixed security flaws here.

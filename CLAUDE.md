# CLAUDE.md — operations repository

## Purpose

Nothing is implemented here. This repository turns ideas into GitHub issues that another agent can plan and implement in the right product repository.

Product repositories are listed in `factory.yaml`. You may **read** them to ground an issue. Do not modify them unless the user explicitly asks.

## Interface design

When planning an interface change, consult [Cimientos de UX](docs/design/cimientos-de-ux.md). Cite the applicable rule and describe the observable outcome in the acceptance criteria.

## Flow

Keep Brain work scoped to this issue. After verification or closure, follow the optional learning offer in `maintain-brain`. Load [learn-issue](.claude/skills/learn-issue/SKILL.md) only if requested.

Use [maintain-brain](.claude/skills/maintain-brain/SKILL.md) at the relevant step, even without a runner. For an on-demand Brain audit, report findings only. For reconciliation, show a sourced draft and wait for approval of its wording before saving.

1. Understand the idea. If something that changes the scope is missing, ask **one** question and wait.
2. Investigate the minimum in the affected repositories: what exists (endpoints, screens, entities), what is missing, which constraints apply. Cite real paths. Do not invent.
   Compare the proposed outcome with the affected Brain flow. Surface conflicts with current rules and already agreed changes.
3. Pick the issue type from `.github/ISSUE_TEMPLATE/` and respect its sections and title prefix.
4. Write the issue. A new issue starts with `needs-plan`.
5. **Planning.** Resolve every open question with the user until nothing changes the scope, the cross-repo contract, or the data model:
   1. **Product (in the issue):** problem, scope, acceptance criteria. Each decision goes to **Decisions**, dated; discarded options are written with their reason.
   2. **Technical (Guides):** how it is built, written as Guides (below). Show them to the user before saving them.
   3. **Brain:** propose the confirmed business rules with their dated sources, separate from today's behavior. Get approval for the wording before saving.
6. **Ready.** Only when no gap remains and the user confirms: the approver swaps `needs-plan`/`awaiting-human` for `ready-to-implement`. The runner checks in code that the label author is an approver.
   During implementation review, compare the agreed rules with code and test outcomes. Report gaps before closure; the candidate is not yet the delivered behavior.
7. **Close.** When the work is merged and the user confirms: add a **Closure** section (what shipped, deviations from the Guides and why, PRs per repo, and one line `Brain: updated / proposal pending / not applicable — reason and source`, chosen with the [closure review](brain/README.md#review-at-issue-closure)), write an ADR if the decision is expensive to revert **and** will constrain future issues, and close the issue. If the brain needs a new note or a changed rule, propose the text with its source and wait for approval before saving it.

The runner (`docs/executor.md`) automates steps 5 to 7 where it can; humans own the decisions.

## Issue states

`needs-plan` → `awaiting-human` → `ready-to-implement` → `in-progress` → `in-review` → `awaiting-approval`, plus `blocked`.

- Only `ready-to-implement` may be implemented.
- If a **Decision** does not match the code, the implementer sends the issue back to `needs-plan` with a comment. It does not improvise. A **Guide** may be deviated from with a justification in the PR.

## Decisions and Guides

- **Decisions (binding, in the issue):** what is expensive to revert: scope, data model, migrations, cross-repo contract.
- **Guides (hypotheses):** the local how: where the change goes, what shape, what to reuse. The implementer verifies them and may deviate with a reason.

```
G<n> · confidence: high (read in code) | medium (inferred) | low (assumed)
Propose: <what to change> in <file> / <symbol>
Why there: <evidence> (read in <repo>@<commit>)
Invalidated by: <what the implementer would have to find to discard it>
```

Anchor Guides by symbol, not line number. A Guide does not contain finished code.

## Rules

- The code is the source of truth. Verify before stating what exists.
- One idea = one issue. If there are several, split and link them.
- Read `AGENTS.md` and `docs/ports.md` before touching anything about architecture.
- Never edit `graph/` by hand.
- Never publish credentials, customer data, or unfixed security flaws in issues, comments, PRs, or `brain/`.
- Conventional commits.

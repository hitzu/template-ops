# template-ops

Template for an **AI software factory**: the operations repository of a project.
It turns ideas into planned GitHub issues, and it keeps the business knowledge an agent needs to plan them.

Today a person runs every step with an agent. Automate a step only once the team has mastered it by hand; the [runner](docs/executor.md) is that later, optional stage.

This repository holds **no product code**. Product repositories are siblings; each one owns its `system.yaml`.

## Workflow

```
Idea ──► Issue ──► Plan ──► Ready ──► Implement ──► Close
```

| Step | Who | Label | What comes out |
|---|---|---|---|
| **Issue** | Human with an agent | `needs-plan` | The agent reads the affected repositories and writes the issue from a template. One idea, one issue. |
| **Plan** | Agent drafts, human decides | `awaiting-human` | Every open question resolved. Binding **Decisions** in the issue; **Guides** for the implementer. |
| **Ready** | An approver | `ready-to-implement` | The `ready-to-implement` label. Only these issues may be implemented. |
| **Implement** | Agent in worktrees, human reviews | `in-progress`, `in-review` | Pull requests in the product repositories. The agent never merges. |
| **Close** | Agent drafts, human confirms | closed | A **Closure** section, the brain status line, and an ADR when the decision is expensive to revert. |

[`CLAUDE.md`](CLAUDE.md) is the detailed contract for each step. A recommendation or a draft never authorizes implementation, and an implementer that finds a Decision contradicted by the code sends the issue back to `needs-plan` instead of improvising.

## Start a project

1. On GitHub, use **Use this template** (not fork: a fork of a public repository cannot be private, and it drags history).
2. Open an agent in the new repository and ask it to **onboard the project**. It loads the [onboarding skill](.claude/skills/onboard-project/SKILL.md) and follows the [onboarding guide](docs/onboarding.md):
   1. Choose the first flow that matters.
   2. Draft its brain note from the code or from your material.
   3. Review the draft with you, rule by rule.
   4. Check that the note works on its own.
   5. Draft the first issue.
3. To decide what to work on, ask the agent to [recommend an open issue](.claude/skills/recommend-issue/SKILL.md). It only reads; planning and execution stay separate steps.
4. Optional, later: the runner automates planning, implementation and review. Install it with `cd runner && pnpm install` and operate it with [`docs/executor.md`](docs/executor.md). Onboarding never installs the scheduler.

## What it contains

| Path | What |
|---|---|
| `CLAUDE.md`, `AGENTS.md` | How agents work here: idea, issue, plan, ready, close |
| `.github/` | Issue templates and the label set |
| `brain/` | Business knowledge: glossary, one note per flow, shared rules |
| `docs/` | Onboarding guide, runner contract, cross-repo ports, `system.yaml` spec, ADRs |
| `.claude/skills/` | Onboarding, issue recommendation, Brain maintenance and optional issue walkthroughs |
| `factory.yaml` | Project configuration for the runner (repositories, commands, approvers, providers) |
| `graph/` | Aggregated cross-repo graph, generated, never edited by hand |
| `prompts/`, `runner/`, `scripts/` | The optional runner: its prompts, code, and scheduling helpers |

## Formats

### Issues

| Type | Title prefix | Template |
|---|---|---|
| Feature | `feat: ` | `.github/ISSUE_TEMPLATE/feature.yml` |
| Bug | `fix: ` | `.github/ISSUE_TEMPLATE/bug.yml` |
| Chore | `chore: ` | `.github/ISSUE_TEMPLATE/chore.yml` |

Every new issue starts with `needs-plan`. Planning adds two kinds of content:

- **Decisions**: binding and dated, inside the issue. Scope, data model, migrations, cross-repo contracts. A discarded option is written down with its reason.
- **Guides**: hypotheses about how to build it, anchored by symbol and never containing finished code. The implementer verifies them and may deviate with a reason in the pull request.

```
G1 · confidence: high (read in code) | medium (inferred) | low (assumed)
Propose: <what to change> in <file> / <symbol>
Why there: <evidence> (read in <repo>@<commit>)
Invalidated by: <what the implementer would have to find to discard it>
```

The **Closure** lists what shipped, deviations from the Guides and why, the pull requests per repository, and one line `Brain: updated / proposal pending / not applicable — reason and source`.

### Brain notes

Use [maintain-brain](.claude/skills/maintain-brain/SKILL.md) without a scheduler. Ask the agent to compare a design with a flow, check an implementation against the agreed rules, or prepare the Brain update after merge.

Ask “What changed in the Brain for this issue?” Review the affected rules and terms together. No durable change means no new note.

For a walkthrough, ask “Show me the change and its test.” [learn-issue](.claude/skills/learn-issue/SKILL.md) explains the key files, decision and assertion in chat, without running tests or delaying closure.

- **Audit (read-only):** “Audit the checkout Brain against local code, task decisions and open questions. Separate integrated changes from work in progress and tests found from tests run.”
- **Reconcile:** “Draft the checkout rule changes supported by that evidence.” Review the [proposed differences](.claude/skills/maintain-brain/references/reconciliation.md) before approving any edits.

One note per flow in `brain/flows/`. Each rule states the business rule, who confirmed it, and whether the code meets it:

```markdown
---
title: Checkout
verified: 2026-01-01
sources:
  api: 1a2b3c4
---

- **A paid order is never cancelled automatically.**
  - Confirmed: Jane Doe, 2026-01-01.
  - In code: not met. A paid order expires after 24 hours. `api:src/orders/expiry.ts#expireOrders`
  - Issue: #12
```

An unmet rule that already applies is a defect. A confirmed future change is `not built`, not a defect. Keep the current behavior visible until the change is integrated and verified. Approve the exact draft before it is saved. See [`brain/README.md`](brain/README.md) for the format and closure review.

### ADRs

Write `docs/adr/NNNN-slug.md` only when a decision is expensive to revert **and** will constrain future issues. See [`docs/adr/README.md`](docs/adr/README.md).

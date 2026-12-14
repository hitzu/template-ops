# Context for agents

## What this repository is

The hub of the product repositories listed in `factory.yaml`. It holds no product code. It holds how the systems connect, the aggregated graph, the business brain, and the issue inbox.

## Interface design

When planning an interface change, consult [Cimientos de UX](docs/design/cimientos-de-ux.md). Cite the applicable rule and describe the observable outcome in the acceptance criteria.

## Reading order

1. `brain/README.md` — current behavior and confirmed intent, tracked separately.
2. `docs/ports.md` — **canonical**: what counts as a port. Do not contradict it.
3. `docs/system-yaml-spec.md` — the per-repository schema.
4. `docs/executor.md` — how the runner moves issues.

## Project skills

Work one issue at a time. After verification or closure, follow the learning offer in `maintain-brain`. For a requested code and test walkthrough, load `.claude/skills/learn-issue/SKILL.md`.

- To onboard or set up a project, load `.claude/skills/onboard-project/SKILL.md`.
- To recommend what open issue to work on next, load `.claude/skills/recommend-issue/SKILL.md`. A recommendation does not authorize implementation or label changes.
- For business rule design, planning, implementation verification, issue closure, read-only Brain audits or Brain reconciliation, load `.claude/skills/maintain-brain/SKILL.md`. Confirming a decision does not authorize saving the note.

## Rules

**The code is the source of truth. The graph is an index over it.** Use `graph/` to narrow a question, then verify in the code. Never present something derived from the graph as if it were written in the source.

**The graph answers "can", not "should".** A technically possible edge may be forbidden by an ADR. Look for ADRs that touch both components before validating a new connection.

**Never edit `graph/` by hand.** It is generated.

**Never invent an edge.** If a call cannot be traced to real code, do not declare it.

**Labels belong to the runner.** Agents never add or remove issue labels; they return structured output and the runner decides.

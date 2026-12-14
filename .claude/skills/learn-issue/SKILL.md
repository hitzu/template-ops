---
name: learn-issue
description: "Trigger: explain an implemented issue, trace code and tests, profundizar en un issue. Follow one behavior from decision to proof."
license: Apache-2.0
metadata:
  author: template-ops
  version: "1.0"
---

## Activation Contract

Use on explicit request or acceptance of the learning offer. Explain one issue in the user's language. Start with one observable outcome, not a repository tour.

## Hard Rules

- Read only. Reuse the issue, diff and available verification evidence. Do not run tests, launch reviews, contact remotes or change files or issue state.
- Keep technical details in chat, not in the Brain or issue. Exclude private data, credentials and unresolved security details.

## Decision Gates

- If the target is unclear, ask for the issue or local diff and stop.
- Distinguish a candidate from integrated code. Name any missing revision or result. A review receipt is not a passing test.

## Execution Steps

1. Pick one acceptance criterion. Contrast the earlier outcome with the intended one. Identify any mismatch today.
2. Trace the shortest path from entry to decision to visible effect. Cite up to three key files as `repo@revision:path#symbol`, each with its responsibility. Prefer actual code over the plan.
3. Open the relevant test. Explain the input, action and assertion, what regression it detects and what it cannot prove. Identify mocks. If absent, describe the missing check, not a fictional test.

## Output Contract

Return a short walkthrough: **Rule → Code path → Test → Evidence gap**. Include the test reference, observed result and revision, or “found, not run” / “not found”. Give one reproducible check with synthetic input and expected outcome, without executing it. Stop there.

## References

- [Decisions and Guides](../../../CLAUDE.md#decisions-and-guides)
- [Brain maintenance](../maintain-brain/SKILL.md)

# Runner contract

The runner (`runner/`) moves issues through their labels. It is **code**: it picks the issue, checks who approved it, creates worktrees, runs commands, changes labels, and reports. It calls an agent only for the four steps that need judgment, and it validates every agent answer against a JSON Schema before acting on it.

## States

```
needs-plan ──plan agent──► awaiting-human ──approver comments──► needs-plan
                                  │
                     approver adds ready-to-implement
                                  ▼
                           ready-to-implement ──► in-progress ──► in-review ──► awaiting-approval ──► human merges
                                                     ▲   │              │
                                                     │   └──► blocked ◄─┤
                                                     └──────────────────┘
                                       red CI (max_fix_attempts) or changes_requested (max_review_rounds)
```

| State | Code does | Agent | Next |
|---|---|---|---|
| `needs-plan` | builds the package: issue, approver comments, `brain/`, every `system.yaml` | plan (read-only) | `awaiting-human` |
| `awaiting-human` | waits for a comment from an approver | — | `needs-plan` |
| `ready-to-implement` | checks in the issue events that an approver added the label; resets the run | — | `in-progress` |
| `in-progress` | worktree + port + setup per repository; the fix agent first, when CI or the review sent the issue back; then verification with up to `max_fix_attempts` fixes (files the agent left uncommitted fail verification, because only commits are delivered; what setup or verify themselves write, such as a copied `.env.test` or a coverage report, is ignored); in `pr` mode, push (every time) and open the PR once | implement, fix (write, worktrees only) | `in-review` |
| `in-review` | in `pr` mode, waits for CI, and on a red CI sends the failing checks and their failed logs back while `max_fix_attempts` lasts (then `blocked`); collects the diff; runs `gentle-ai review assess` per repository; a `changes_requested` review sends its blocker and major findings back while `max_review_rounds` lasts | review (read-only) | `awaiting-approval`, or `in-progress` |
| `awaiting-approval`, `blocked` | nothing: they belong to humans | — | — |

## Guarantees

- **One unit of work per tick**, under a file lock in `state_dir`. Started work is finished before new work is planned.
- **Only code changes labels.** Agents return JSON; an answer that does not match its schema blocks the issue with the reason.
- **Approval is checked in code**: `ready-to-implement` added by anyone outside `approvers` blocks the issue. `in-progress` and `in-review` re-check that the recorded approver is still an approver, so setting those labels by hand does not skip approval.
- **The approved text is frozen.** Implementation and review read the title and body as they were when approved; later edits do not reach the coding agent.
- **Only approvers' comments reach the agents.** On a public repository anyone can comment; those comments are ignored. The issue body itself is read by the read-only planning agent; a human approves before anything is written.
- **The run record** lives in one runner-owned comment (`<!-- factory:record … -->`). Only the runner account's record is trusted, and only when it points at configured repositories, at worktrees under their `-worktrees/` folder, and at GitHub PR URLs. Agent text in runner comments has `<!--` escaped, so it cannot forge the record. A tick that dies halfway resumes from it.
- **Sandbox.** Codex runs read-only steps in its read-only sandbox and writable steps in `workspace-write`. Claude Code is limited by its tool list: without `Bash` it cannot write outside the worktrees, but with `Bash` (needed to run tests) it is **not** a filesystem sandbox. Run the runner as a restricted user or put `codex` first when that matters.
- **Quota:** when a provider reports quota exhaustion, the next one in `agents.providers` is tried; when all are out, the issue keeps its state for a later tick.
- **No command can hang a tick.** Every command (setup, verify, git, gh, the agent CLIs) runs in its own process group. When it exits, whatever it left behind (a server started with `&`, a test browser) is killed; on a timeout the whole group gets SIGTERM, then SIGKILL. Stopping the runner (Ctrl-C, launchd) does the same to the running groups, so tools can clean up (git removes its `index.lock`), and the tick does not act on the commands it killed: the issue keeps its state. Commands have no terminal, so an ssh key passphrase or a gpg pin must come from an agent (ssh-agent, the keychain), never from a prompt.
- **Bounded correction loop.** A red CI or a `changes_requested` review goes back to the coding agent with what failed, never forever: CI fixes share `delivery.max_fix_attempts` with local verification, review send-backs have `delivery.max_review_rounds` (default 1; 0 turns it off). When they run out, a red CI blocks and a review goes to a human in `awaiting-approval`.
- **Never merges.** There is no merge call anywhere in the runner.
- **RDD as escalation.** The risk assessment is deterministic and costs no tokens. A `high` repository is flagged in the review comment with the exact command to start a gentle-ai RDD review; the runner never starts RDD itself, because RDD asks a human for consent on each candidate. An unavailable assessment is reported, never read as low risk.
- **Models per step.** `plan`, `implement`, `fix` and `review` each have a model per provider (`agents.<provider>.models`). Claude fills missing steps from gentle-ai (`claude_phase_assignments`: plan=`sdd-propose`, implement/fix=`sdd-apply`, review=`sdd-verify`). Opening a PR uses no model.

## Worktrees

One worktree per issue and repository, never in the main checkout: `<repo>-worktrees/issue-<n>-port-<4000+n>`, branch `feat/issue-<n>-<slug>`. The slug comes from the title when the worktree is created; a later title edit does not rename the branch. Setup and verify commands come from `factory.yaml` and receive `ISSUE`, `PORT`, `WORKTREE` and `MAIN_CHECKOUT`. A database or `.env` per worktree belongs in the setup commands.

Setup counts as done only when every command succeeded (a mark in the worktree's git directory). A setup that failed halfway runs again from the first command on the next attempt, so setup commands must be safe to run twice.

## Running it

```sh
cd runner && pnpm install
pnpm runner config    # validate factory.yaml
pnpm runner status    # what the runner sees; changes nothing
pnpm runner tick      # one unit of work
```

Schedule `tick` with `scripts/launchd/install.sh` (macOS). It runs on the machine where the Claude Code and Codex CLIs are logged in.

## Pausing (giving the quota to another project)

```sh
pnpm runner pause "priority to project B"   # this project: writes <state_dir>/PAUSED
pnpm runner pause --all                     # every project on this machine: ~/.factory/PAUSED
pnpm runner resume [--all]
```

A paused tick exits before reading GitHub or calling any agent. A tick already running finishes its current unit of work, so nothing is left half done. The schedule stays installed; `status` shows `PAUSED` and the reason.

## Unblocking

A `blocked` issue has a runner comment with the reason. Fix the cause, then add `ready-to-implement` (restart implementation from the current plan) or `needs-plan` (re-plan).

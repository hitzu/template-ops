# Onboarding a project (agent procedure)

Start with the outcome of the first issue, not with runner setup. An agent follows this procedure **with a human**. A project can start without product repositories, GitHub configuration, or a scheduled runner.

## When to proceed or ask

| Situation | Action |
| --- | --- |
| The code, manifests, or approved project material can answer it | Inspect the smallest relevant source and continue with evidence. |
| A reversible default does not change the scope or permissions | State the default and continue. |
| A missing fact or contradiction changes scope, safety, or permissions | Stop the affected step, say what you found and why it matters, and ask one question. Wait for the answer. |

Never present a default as a discovered fact. A default cannot authorize external access, publication, or unattended execution.
Talk to the human in their language; write artifacts in English unless the project already uses another language.

## 1. Choose the starting point

### New project

Ask what problem the project solves, who it serves, and what the first useful outcome looks like. Use the material the human already has: briefs, notes, local files, or pasted text. If the stack is undecided, propose one based on the outcome and constraints; keep it a proposal until the human decides.

If no product repository exists, skip repository inspection and runner setup. Continue to the project brain and draft a first issue. Report execution as pending a product repository and a verified setup; do not invent paths or commands.

### Existing project

Ask which product flow matters first. Add another repository only when the evidence shows that the flow depends on it.

### Inspect repositories when they exist

For either starting point, use the local paths of the repositories involved in the first issue. From `runner/`, inspect those repositories:

```sh
pnpm runner inspect <path> [<path> ...]
```

For each repository you get its facts, a proposed `factory.yaml` entry, and `concerns`. Then:

- Resolve routine concerns using local evidence. Record the resolution; ask only when the table above requires a decision.
- Read its `README.md` and agent docs (`CLAUDE.md`, `AGENTS.md`). **Stop and ask** when they contradict the facts (a different package manager, test command, or base branch), or when a verify script would touch real services (a production database, payments, emails).
- Ask how each worktree gets its environment: which env files to copy, whether it needs its own database, which port variable the server reads. Put the answer in `setup` as commands. Never print or copy secret values into the repository.
- Show the final entry for each repository and get a yes before keeping it.

### Bruno collections for backend repositories

- Find the existing Bruno collection for each backend API and reuse it. If there is no collection, agree with the human on its location in the backend repository and create a versioned starter collection there.
- Include a local environment with a configurable base URL and a runnable example request for an existing endpoint. Use placeholders for authentication values and use synthetic example data.
- Record the collection path and local setup in the backend repository's README. Run an example request against the local API with the human to confirm the collection works for manual QA and agent use.
- Follow the [API change rule](../brain/technical/bruno-collections.md) for keeping the collection current after onboarding.

## 2. Capture the project brain

Use the [brain structure](../brain/README.md). Write only what the first issue needs: one note for the selected flow in `brain/flows/<flow>.md`, and its terms in `brain/glossary.md`.

- Draft the entry, the outcome, the actors, the [rules](../brain/README.md#rules) that change the outcome, and what is still unverified.
- For existing behavior, record each repository's commit in `sources` and cite `repo:path#symbol` for what the code does. Rules found in code start as `unconfirmed`. If sources contradict one another, record the contradiction as unverified instead of treating it as a fact.
- Review the draft rule by rule with the human: for each rule, ask whether that is how the business should work. Record who confirmed it and when; a rule that already applies but is contradicted by code becomes `not met` and needs an issue.
- For new and existing projects, record confirmed future rules as `not built` before implementation, citing the decision or supplied material. Keep unconfirmed ideas in [open questions](../onboarding/open-questions.md), with their source.
- Never write credentials, customer data, or unfixed security flaws into `brain/`.
- Show the drafts and get a yes before writing them.

Then check that the note works on its own. Give it to another agent or person without the chat and ask: how does the flow start? Which rule changes its outcome? What cannot be determined? Each answer must point to the source that supports it. If an answer needs the chat, or a source does not support an important claim, fix the note before reusing it. Never turn an inference into a fact to pass the check.

## 3. Prepare local execution when repositories exist

Confirm the project name, issue repository, and who may approve implementation. For a client project, stop before publishing anything if the issue repository is public. Read the setup and verification scripts needed for the first issue; do not run commands that deploy, write to shared or production services, send messages, or delete data. If a command's effects are unclear, stop and ask.

Once the repository entries and approvers are confirmed, copy `factory.example.yaml` to `factory.yaml`, set `delivery.mode: local`, and check the resolved configuration from `runner/`:

```sh
pnpm runner config
```

Show the human the resolved values, especially the model per step and provider. **Stop and ask** if the delivery mode, fix attempts, review rounds, or models do not match what they expect. Use GitHub only when explicitly authorized: verify the issue repository and approvers, and separately obtain permission before bootstrapping labels or publishing an issue. Leave the scheduler uninstalled. The [launchd installer](../scripts/launchd/install.sh) remains available for an explicit request to enable unattended runs outside onboarding.

## 4. Hand off the first issue

Summarize what is confirmed, what still blocks execution, and the next step. If the project has no suitable issue, draft one with the outcome, known repositories, and how to verify it. If it already has open issues, use [recommend-issue](../.claude/skills/recommend-issue/SKILL.md) when the human asks what to work on next. A draft or recommendation is not approval to implement. A new project without a repository can finish intake with the brain and issue draft.

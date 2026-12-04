// in-progress: worktrees, coding agent, verification with bounded fixes, delivery.
// Every step is recorded, so a tick that dies halfway resumes where it stopped.
import type { RepoConfig } from '../../domain/config';
import type { ImplementOutput } from '../../domain/outputs';
import type { RepoRun, RunRecord } from '../../domain/record';
import {
  agentFailed,
  approvalProblem,
  askAgent,
  block,
  bullets,
  issueText,
  moveTo,
  render,
  saveRecord,
  tail,
  type HandlerResult,
  type StepContext,
} from '../step-kit';

function repoConfig(ctx: StepContext, id: string): RepoConfig {
  const repo = ctx.deps.config.repos.find((r) => r.id === id);
  if (!repo) throw new Error(`Repository ${id} is not in factory.yaml`);
  return repo;
}

function worktreeList(runs: RepoRun[]): string {
  return runs.map((r) => `- ${r.id}: ${r.worktree} (branch ${r.branch}, PORT=${r.port})`).join('\n');
}

// null when the agent finished; otherwise the handler result to return.
async function codingAgent(
  ctx: StepContext,
  record: RunRecord,
  step: 'implement' | 'fix',
  failures: string,
): Promise<HandlerResult | null> {
  const plan = record.plan!;
  const prompt = render(await ctx.deps.prompts.load(step), {
    issue: issueText(ctx, 'approved'),
    decisions: bullets(plan.decisions_proposed),
    guides: bullets(plan.guides),
    worktrees: worktreeList(record.repos),
    failures,
  });
  const [first, ...rest] = record.repos;
  const answer = await askAgent<ImplementOutput>(ctx, {
    step,
    prompt,
    cwd: first!.worktree,
    // Writable directories: only the issue worktrees, never the operations repo.
    extraDirs: rest.map((r) => r.worktree),
    writable: true,
  });
  if (!answer.ok) return agentFailed(ctx, answer);
  if (answer.output.status === 'blocked') return block(ctx, `The coding agent stopped: ${answer.output.blocked_reason}`);
  return null;
}

export async function implementIssue(ctx: StepContext): Promise<HandlerResult> {
  const { deps, issue } = ctx;
  if (!ctx.record?.plan) return block(ctx, 'There is no runner plan for this issue.');
  const unapproved = approvalProblem(ctx);
  if (unapproved) return block(ctx, unapproved);
  const record: RunRecord = structuredClone(ctx.record);

  for (const id of record.plan!.affected_repos) {
    if (record.repos.some((r) => r.id === id)) continue;
    record.repos.push(await deps.workspace.prepare(issue, repoConfig(ctx, id)));
    await saveRecord(ctx, record);
  }

  if (!record.implemented) {
    const stop = await codingAgent(ctx, record, 'implement', '');
    if (stop) return stop;
    record.implemented = true;
    await saveRecord(ctx, record);
  }

  // A red CI or a changes_requested review sent the issue back.
  if (record.feedback) {
    const stop = await codingAgent(ctx, record, 'fix', record.feedback);
    if (stop) return stop;
    record.feedback = null;
    await saveRecord(ctx, record);
  }

  const nothingChanged = 'The coding agent reported done, but no repository has changes on its issue branch.';
  const committed = async () =>
    (await Promise.all(record.repos.map((r) => deps.workspace.diff(r, repoConfig(ctx, r.id))))).some((d) => d.trim() !== '');
  if (!(await committed())) {
    // Work left uncommitted goes to the fix agent below; nothing at all is a stop.
    const loose = await Promise.all(record.repos.map((r) => deps.workspace.uncommitted(r)));
    if (loose.every((paths) => paths.length === 0)) return block(ctx, nothingChanged);
  }

  for (;;) {
    const failed: string[] = [];
    for (const run of record.repos) {
      // Verify sees the working tree, but only commits are delivered.
      const loose = await deps.workspace.uncommitted(run);
      if (loose.length) {
        failed.push(`#### ${run.id}\n\nNot committed, so never delivered. Commit what belongs to the change and delete the rest:\n\n${bullets(loose)}`);
        continue;
      }
      const result = await deps.workspace.verify(run, repoConfig(ctx, run.id));
      if (!result.passed) failed.push(`#### ${run.id}\n\n\`\`\`\n${tail(result.output)}\n\`\`\``);
    }
    if (failed.length === 0) break;
    if (record.fixAttempts >= deps.config.delivery.max_fix_attempts) {
      return block(ctx, `Verification failed after ${record.fixAttempts} fix attempt(s).\n\n${failed.join('\n\n')}`);
    }
    record.fixAttempts += 1;
    await saveRecord(ctx, record);
    const stop = await codingAgent(ctx, record, 'fix', failed.join('\n\n'));
    if (stop) return stop;
  }
  if (!(await committed())) return block(ctx, nothingChanged);

  if (deps.config.delivery.mode === 'pr') {
    // Pushes every time: after a send-back the fix goes to the open pull request.
    for (const run of record.repos) {
      run.prUrl = await deps.workspace.publish(
        issue,
        run,
        repoConfig(ctx, run.id),
        `Refs ${deps.config.issues_repo}#${issue.number}\n\nImplemented by the factory runner. Verification passed locally.`,
      );
      await saveRecord(ctx, record);
    }
    record.publishedAt = deps.now();
    await saveRecord(ctx, record);
  }

  const where = record.repos
    .map((r) => `- ${r.id}: ${r.prUrl ?? `branch \`${r.branch}\` in \`${r.worktree}\``}`)
    .join('\n');
  return moveTo(ctx, 'in-review', `### Implemented and verified\n\n${where}`);
}

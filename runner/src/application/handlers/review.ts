// in-review: wait for CI (pr mode), then the review agent checks the change
// against the issue. A human always makes the final call.
import type { RiskAssessment } from '../../domain/interfaces';
import type { ReviewFinding, ReviewOutput } from '../../domain/outputs';
import {
  agentFailed,
  approvalProblem,
  askAgent,
  block,
  bullets,
  idle,
  issueText,
  moveTo,
  render,
  runnerComment,
  saveRecord,
  type HandlerResult,
  type StepContext,
} from '../step-kit';

const MAX_DIFF_CHARS = 200_000;

// High risk asks a human to run the RDD review (it needs their consent);
// an unavailable assessment is stated, never treated as low risk.
function riskSection(risks: { id: string; risk: RiskAssessment }[]): string {
  const lines: string[] = [];
  for (const { id, risk } of risks) {
    if (risk.status === 'high') {
      lines.push(
        `### High risk in ${id}: human RDD review recommended before merging`,
        bullets(risk.reasons),
        risk.command ? `Start it from the worktree:\n\n\`\`\`sh\n${risk.command}\n\`\`\`` : '',
      );
    } else if (risk.status === 'unavailable') {
      lines.push(`### Risk assessment unavailable for ${id}`, bullets(risk.reasons));
    }
  }
  return lines.length ? `${lines.filter(Boolean).join('\n\n')}\n\n` : '';
}

export async function reviewIssue(ctx: StepContext): Promise<HandlerResult> {
  const { deps } = ctx;
  const record = ctx.record;
  if (!record?.plan || record.repos.length === 0) return block(ctx, 'There is no implementation record to review.');
  const unapproved = approvalProblem(ctx);
  if (unapproved) return block(ctx, unapproved);

  // Resume: a send-back or a review was saved, but the label did not move.
  if (record.feedback) return moveTo(ctx, 'in-progress');
  if (record.review) return moveTo(ctx, 'awaiting-approval');

  if (deps.config.delivery.mode === 'pr') {
    const red: string[] = [];
    const silent: string[] = [];
    let running = false;
    for (const run of record.repos) {
      if (!run.prUrl) return block(ctx, `Repository ${run.id} has no pull request.`);
      const repo = deps.config.repos.find((r) => r.id === run.id)!;
      const ci = await deps.workspace.ciStatus(run.prUrl);
      if (ci.mergeable === 'no') {
        // GitHub runs no workflow on a conflicting pull request: never green.
        await deps.workspace.refreshBase(run, repo);
        red.push(
          `#### ${run.id}: ${run.prUrl} conflicts with \`${repo.base_branch}\`\n\nMerge \`origin/${repo.base_branch}\` (already fetched) into the branch, resolve the conflicts, and commit.`,
        );
      } else if (ci.mergeable === 'unknown') silent.push(`- ${run.prUrl}: GitHub has not said whether it merges`);
      else if (repo.ci === 'none') continue;
      else if (ci.checks === 'pending') running = true;
      else if (ci.checks === 'none') silent.push(`- ${run.prUrl}: no check reported`);
      else if (ci.checks === 'failure') red.push(`#### ${run.id}: CI failed on ${run.prUrl}\n\n${await deps.workspace.ciFailures(run.prUrl)}`);
    }

    // Every repository gets a result first, so the agent sees all failures in one round.
    if (running) return idle;
    if (silent.length) {
      if (!record.publishedAt) {
        await saveRecord(ctx, { ...record, publishedAt: deps.now() });
        return idle;
      }
      const waited = (Date.parse(deps.now()) - Date.parse(record.publishedAt)) / 60_000;
      const limit = deps.config.delivery.ci_wait_minutes;
      if (waited < limit) return idle;
      if (!red.length) {
        return block(
          ctx,
          `No CI result ${limit} minutes after the push, and no check reported is never read as green:\n\n${silent.join('\n')}\n\nIf a repository has no CI on pull requests, set \`ci: none\` for it in factory.yaml.`,
        );
      }
    }

    if (red.length) {
      const failures = red.join('\n\n');
      const max = deps.config.delivery.max_fix_attempts;
      if (record.fixAttempts >= max) return block(ctx, `CI failed after ${record.fixAttempts} fix attempt(s).\n\n${failures}`);
      await saveRecord(ctx, { ...record, fixAttempts: record.fixAttempts + 1, feedback: failures });
      return moveTo(ctx, 'in-progress', `### CI failed: back to the coding agent (fix attempt ${record.fixAttempts + 1} of ${max})\n\n${failures}`);
    }
  }

  const diffs: string[] = [];
  const risks: { id: string; risk: RiskAssessment }[] = [];
  for (const run of record.repos) {
    const repo = deps.config.repos.find((r) => r.id === run.id)!;
    diffs.push(`## ${run.id}\n\n\`\`\`diff\n${await deps.workspace.diff(run, repo)}\n\`\`\``);
    risks.push({ id: run.id, risk: await deps.risk.assess(run, repo) });
  }
  const riskForAgent = risks
    .map(({ id, risk }) => `- ${id}: ${risk.status}${risk.reasons.length ? ` (${risk.reasons.join('; ')})` : ''}`)
    .join('\n');
  let diff = diffs.join('\n\n');
  if (diff.length > MAX_DIFF_CHARS) diff = `${diff.slice(0, MAX_DIFF_CHARS)}\n\n(diff truncated; read the branches directly)`;

  const [first, ...rest] = record.repos;
  const answer = await askAgent<ReviewOutput>(ctx, {
    step: 'review',
    prompt: render(await deps.prompts.load('review'), {
      issue: issueText(ctx, 'approved'),
      decisions: bullets(record.plan.decisions_proposed),
      guides: bullets(record.plan.guides),
      diff,
      risk: riskForAgent,
    }),
    cwd: first!.worktree,
    extraDirs: [...rest.map((r) => r.worktree), deps.opsRoot],
    writable: false,
  });
  if (!answer.ok) return agentFailed(ctx, answer);

  const review = answer.output;
  const line = (f: ReviewFinding) => `**${f.severity}** ${f.repo}${f.file ? `:${f.file}` : ''} — ${f.message}`;
  const max = deps.config.delivery.max_review_rounds;
  const sendBack = review.verdict === 'changes_requested' && record.reviewRounds < max;
  const next = sendBack
    ? `Back to the coding agent with the blocker and major findings (review round ${record.reviewRounds + 1} of ${max}).`
    : 'A human reviews and merges. The runner never merges.';
  await deps.tracker.comment(
    ctx.issue.number,
    runnerComment(
      `## Review (runner): ${review.verdict}\n\n${review.summary}\n\n${bullets(review.findings.map(line))}\n\n${riskSection(risks)}${next}`,
    ),
  );
  if (!sendBack) {
    await saveRecord(ctx, { ...record, review });
    return moveTo(ctx, 'awaiting-approval');
  }

  // Minor findings are optional; a verdict without blocker or major findings still sends every finding.
  const serious = review.findings.filter((f) => f.severity !== 'minor');
  const feedback = `### Review findings\n\n${review.summary}\n\n${bullets((serious.length ? serious : review.findings).map(line))}`;
  await saveRecord(ctx, { ...record, review: null, feedback, reviewRounds: record.reviewRounds + 1 });
  return moveTo(ctx, 'in-progress');
}

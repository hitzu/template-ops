// ready-to-implement: accepted only when an approver added the label.
import { block, moveTo, saveRecord, type HandlerResult, type StepContext } from '../step-kit';

export async function acceptApproval(ctx: StepContext): Promise<HandlerResult> {
  const { deps, issue } = ctx;
  const addedBy = await deps.tracker.labelAddedBy(issue.number, 'ready-to-implement');
  if (!addedBy || !deps.config.approvers.includes(addedBy)) {
    return block(
      ctx,
      `\`ready-to-implement\` was added by \`${addedBy ?? 'unknown'}\`, who is not an approver in factory.yaml.`,
    );
  }
  if (!ctx.record?.plan) {
    return block(ctx, 'There is no runner plan for this issue. Move it to `needs-plan` first.');
  }
  if (ctx.record.plan.affected_repos.length === 0) {
    return block(ctx, 'The plan affects no repository, so there is nothing to implement.');
  }

  // A fresh approval restarts implementation from the current plan.
  await saveRecord(ctx, {
    ...ctx.record,
    approvedBy: addedBy,
    approvedIssue: { title: issue.title, body: issue.body },
    repos: [],
    implemented: false,
    fixAttempts: 0,
    review: null,
    feedback: null,
    reviewRounds: 0,
    publishedAt: null,
  });
  return moveTo(ctx, 'in-progress', `Approved by @${addedBy}. Implementation started.`);
}

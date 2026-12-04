// needs-plan: the planning agent drafts a plan and questions; a human answers.
// awaiting-human: re-plan when an approver answers; otherwise wait.
import { emptyRecord } from '../../domain/record';
import type { PlanOutput } from '../../domain/outputs';
import {
  agentFailed,
  approverComments,
  askAgent,
  block,
  bullets,
  idle,
  issueText,
  moveTo,
  render,
  saveRecord,
  type HandlerResult,
  type StepContext,
} from '../step-kit';

export async function planIssue(ctx: StepContext): Promise<HandlerResult> {
  const { deps } = ctx;
  const repoIds = deps.config.repos.map((r) => r.id);
  const prompt = render(await deps.prompts.load('plan'), {
    issue: issueText(ctx),
    repos: deps.config.repos.map((r) => `- ${r.id}: ${r.github} (${r.path})`).join('\n'),
    context: await deps.context.planning(),
    previous_plan: ctx.record?.plan ? JSON.stringify(ctx.record.plan, null, 2) : '(none)',
  });

  const answer = await askAgent<PlanOutput>(ctx, {
    step: 'plan',
    prompt,
    cwd: deps.opsRoot,
    extraDirs: deps.config.repos.map((r) => r.path),
    writable: false,
  });
  if (!answer.ok) return agentFailed(ctx, answer);

  const plan = answer.output;
  const unknown = plan.affected_repos.filter((id) => !repoIds.includes(id));
  if (unknown.length) {
    return block(ctx, `The plan names repositories that are not in factory.yaml: ${unknown.join(', ')}.`);
  }

  await saveRecord(ctx, { ...(ctx.record ?? emptyRecord()), plan, plannedAt: deps.now() });
  return moveTo(
    ctx,
    'awaiting-human',
    [
      '## Plan (runner)',
      plan.summary,
      `**Affected repositories:** ${plan.affected_repos.join(', ') || '(none)'}`,
      '### Proposed decisions',
      bullets(plan.decisions_proposed),
      '### Guides',
      bullets(plan.guides),
      '### Questions for a human',
      bullets(plan.questions),
      '---',
      'An approver answers in a comment to re-plan, or adds `ready-to-implement` to approve this plan.',
    ].join('\n\n'),
  );
}

export async function awaitHuman(ctx: StepContext): Promise<HandlerResult> {
  const plannedAt = ctx.record?.plannedAt ?? null;
  if (approverComments(ctx, plannedAt).length === 0) return idle;
  return moveTo(ctx, 'needs-plan');
}

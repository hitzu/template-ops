// Helpers shared by every state handler.
import type { AgentRequest } from '../domain/interfaces';
import type { Comment, Issue } from '../domain/issue';
import { encodeRecord, type RunRecord } from '../domain/record';
import { RUNNER_MARKER, type State } from '../domain/state';
import type { Deps } from './deps';
import { SCHEMAS, validateOutput } from './schemas';

export type HandlerResult = { kind: 'idle' } | { kind: 'moved'; to: State };

export interface StepContext {
  deps: Deps;
  issue: Issue;
  self: string;
  record: RunRecord | null;
}

export const idle: HandlerResult = { kind: 'idle' };

// Comment bodies carry agent text. Escaping every HTML comment opener keeps that
// text from ever forging the runner or record markers.
export function runnerComment(markdown: string): string {
  return `${RUNNER_MARKER}\n${markdown.replace(/<!--/g, '&lt;!--')}`;
}

export async function moveTo(ctx: StepContext, to: State, markdown?: string): Promise<HandlerResult> {
  if (markdown) await ctx.deps.tracker.comment(ctx.issue.number, runnerComment(markdown));
  await ctx.deps.tracker.setState(ctx.issue.number, to);
  ctx.deps.log(`#${ctx.issue.number} → ${to}`);
  return { kind: 'moved', to };
}

export function block(ctx: StepContext, reason: string): Promise<HandlerResult> {
  return moveTo(ctx, 'blocked', `### Runner blocked\n\n${reason}\n\nFix the cause, then add \`ready-to-implement\` (or \`needs-plan\`) to resume.`);
}

export async function saveRecord(ctx: StepContext, record: RunRecord): Promise<void> {
  const summary = [
    '### Runner record',
    `- planned: ${record.plannedAt ?? '—'}`,
    `- approved by: ${record.approvedBy ?? '—'}`,
    `- repositories: ${record.repos.map((r) => `${r.id} (\`${r.branch}\`, port ${r.port})`).join(', ') || '—'}`,
    `- implemented: ${record.implemented ? 'yes' : 'no'} · fix attempts: ${record.fixAttempts}`,
    `- review: ${record.review?.verdict ?? '—'}`,
  ].join('\n');
  await ctx.deps.tracker.saveRecord(ctx.issue.number, `${runnerComment(summary)}\n${encodeRecord(record)}`);
  ctx.record = record;
}

// GitHub timestamps have second precision; compare at that precision.
function seconds(iso: string): number {
  return Math.floor(Date.parse(iso) / 1000);
}

// Comments a human approver wrote (never the runner's own).
export function approverComments(ctx: StepContext, after: string | null = null): Comment[] {
  return ctx.issue.comments.filter(
    (c) =>
      ctx.deps.config.approvers.includes(c.author) &&
      !c.body.includes(RUNNER_MARKER) &&
      (after === null || seconds(c.createdAt) > seconds(after)),
  );
}

// Implementation and review run only on an approval by a current approver,
// against the issue text as it was when approved.
export function approvalProblem(ctx: StepContext): string | null {
  const record = ctx.record;
  if (!record?.approvedBy || !ctx.deps.config.approvers.includes(record.approvedBy) || !record.approvedIssue) {
    return 'This issue has no approval from a current approver. An approver must add `ready-to-implement`.';
  }
  return null;
}

// retryable: every provider is out of quota; the issue keeps its state and a later tick retries.
export type AgentAnswer<T> = { ok: true; output: T } | { ok: false; retryable: boolean; reason: string };

export async function askAgent<T>(
  ctx: StepContext,
  request: Omit<AgentRequest, 'schema'>,
): Promise<AgentAnswer<T>> {
  const result = await ctx.deps.agent.run({ ...request, schema: SCHEMAS[request.step] });
  if (!result.ok) {
    ctx.deps.log(`#${ctx.issue.number} ${request.step}: ${result.provider} ${result.kind}: ${result.message}`);
    return {
      ok: false,
      retryable: result.kind === 'quota',
      reason: `Agent \`${result.provider}\` failed on the ${request.step} step (${result.kind}): ${result.message}`,
    };
  }
  const valid = validateOutput(request.step, result.output);
  if (!valid.ok) {
    return {
      ok: false,
      retryable: false,
      reason: `Agent \`${result.provider}\` returned output that does not match the ${request.step} schema: ${valid.errors}`,
    };
  }
  return { ok: true, output: result.output as T };
}

// Blocks on a real failure; stays put when the failure is only quota.
export function agentFailed(ctx: StepContext, answer: { retryable: boolean; reason: string }): Promise<HandlerResult> {
  return answer.retryable ? Promise.resolve(idle) : block(ctx, answer.reason);
}

export function render(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => vars[key] ?? match);
}

export function bullets(items: string[]): string {
  return items.length ? items.map((i) => `- ${i}`).join('\n') : '- (none)';
}

// 'approved' uses the title and body frozen at approval, so an edit after
// approval never reaches the coding or review agent.
export function issueText(ctx: StepContext, source: 'live' | 'approved' = 'live'): string {
  const { title, body } = source === 'approved' && ctx.record?.approvedIssue ? ctx.record.approvedIssue : ctx.issue;
  const answers = approverComments(ctx)
    .map((c) => `**${c.author}** (${c.createdAt}):\n${c.body}`)
    .join('\n\n');
  return [`# #${ctx.issue.number} ${title}`, body, answers ? `## Answers from approvers\n\n${answers}` : '']
    .filter(Boolean)
    .join('\n\n');
}

export function tail(text: string, max = 3000): string {
  return text.length <= max ? text : `…${text.slice(-max)}`;
}

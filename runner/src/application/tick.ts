// One tick: lock, list, pick, run the handler of the issue state, unlock.
// Exactly one unit of work per tick; the scheduler calls it again later.
import type { FactoryConfig } from '../domain/config';
import type { Issue } from '../domain/issue';
import { decodeRecord, isRecordComment, type RunRecord } from '../domain/record';
import { PICK_ORDER, stateOf, type State } from '../domain/state';
import type { Deps } from './deps';
import { acceptApproval } from './handlers/approve';
import { implementIssue } from './handlers/implement';
import { awaitHuman, planIssue } from './handlers/plan';
import { reviewIssue } from './handlers/review';
import { block, type HandlerResult, type StepContext } from './step-kit';

export type TickResult =
  | { outcome: 'paused'; reason: string }
  | { outcome: 'locked' }
  | { outcome: 'idle' }
  | { outcome: 'worked'; issue: number; from: State; to: State | null };

const HANDLERS: Partial<Record<State, (ctx: StepContext) => Promise<HandlerResult>>> = {
  'needs-plan': planIssue,
  'awaiting-human': awaitHuman,
  'ready-to-implement': acceptApproval,
  'in-progress': implementIssue,
  'in-review': reviewIssue,
};

const PR_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;

// A record only points at configured repositories, at worktrees under their
// <path>-worktrees/ folder, and at GitHub pull request URLs.
export function recordFits(record: RunRecord, config: FactoryConfig): boolean {
  const repo = (id: string) => config.repos.find((r) => r.id === id);
  const planOk = !record.plan || record.plan.affected_repos.every((id) => repo(id));
  const runsOk = record.repos.every((run) => {
    const configured = repo(run.id);
    return (
      configured !== undefined &&
      run.worktree.startsWith(`${configured.path}-worktrees/`) &&
      !run.worktree.split('/').includes('..') &&
      (run.prUrl === null || PR_URL.test(run.prUrl))
    );
  });
  return planOk && runsOk;
}

// Only the runner's own record comment is trusted; anyone can comment on a public issue.
export function readRecord(issue: Issue, self: string, config: FactoryConfig): RunRecord | null {
  const own = issue.comments.filter((c) => c.author === self && isRecordComment(c.body));
  const last = own[own.length - 1];
  const record = last ? decodeRecord(last.body) : null;
  return record && recordFits(record, config) ? record : null;
}

export async function tick(deps: Deps): Promise<TickResult> {
  const paused = await deps.pause.pausedReason();
  if (paused !== null) {
    deps.log(`Paused: ${paused}`);
    return { outcome: 'paused', reason: paused };
  }
  if (!(await deps.lock.acquire())) {
    deps.log('Another tick is running.');
    return { outcome: 'locked' };
  }
  try {
    const self = await deps.tracker.whoami();
    const issues = await deps.tracker.listByLabels(PICK_ORDER);
    const candidates: { issue: Issue; state: State }[] = [];
    for (const issue of issues) {
      const state = stateOf(issue.labels);
      if (state && PICK_ORDER.includes(state)) candidates.push({ issue, state });
      else deps.log(`#${issue.number} skipped: ambiguous state labels (${issue.labels.join(', ')}).`);
    }
    candidates.sort(
      (a, b) => PICK_ORDER.indexOf(a.state) - PICK_ORDER.indexOf(b.state) || a.issue.number - b.issue.number,
    );

    for (const { issue, state } of candidates) {
      const handler = HANDLERS[state]!;
      const ctx: StepContext = { deps, issue, self, record: readRecord(issue, self, deps.config) };
      let result: HandlerResult;
      try {
        result = await handler(ctx);
      } catch (error) {
        // A step failed outside the agent (worktree, setup command, push). If the
        // tracker itself is down, block() throws too and the state stays for a retry.
        result = await block(ctx, `Runner error in \`${state}\`: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (result.kind === 'moved') return { outcome: 'worked', issue: issue.number, from: state, to: result.to };
    }
    return { outcome: 'idle' };
  } finally {
    await deps.lock.release();
  }
}

import type { FactoryConfig, RepoConfig } from '../src/domain/config';
import type {
  AgentRequest,
  AgentResult,
  AgentRunner,
  AgentStep,
  CiReport,
  IssueTracker,
  Lock,
  RiskAssessment,
  RiskAssessor,
  VerifyResult,
  Workspace,
} from '../src/domain/interfaces';
import type { Issue } from '../src/domain/issue';
import { decodeRecord, type RepoRun, type RunRecord } from '../src/domain/record';
import { STATES, type State } from '../src/domain/state';
import type { Deps } from '../src/application/deps';

export const RUNNER = 'factory-bot';
export const APPROVER = 'alice';

export function config(overrides: Partial<FactoryConfig> = {}): FactoryConfig {
  return {
    project: 'demo',
    issues_repo: 'org/demo-ops',
    approvers: [APPROVER],
    state_dir: '/tmp/factory',
    delivery: { mode: 'local', max_fix_attempts: 1, max_review_rounds: 1, ci_wait_minutes: 30 },
    review: { risk_assessment: 'gentle-ai' },
    agents: {
      providers: ['claude'],
      timeout_minutes: 10,
      claude: { models: { plan: 'opus', implement: 'sonnet', fix: 'sonnet', review: 'opus' }, read_only_tools: [], write_tools: [] },
      codex: { models: { plan: 'sol', implement: 'terra', fix: 'terra', review: 'sol' } },
    },
    repos: [
      { id: 'api', github: 'org/api', path: '/src/api', base_branch: 'main', setup: [], verify: ['test'], ci: 'required' },
      { id: 'front', github: 'org/front', path: '/src/front', base_branch: 'main', setup: [], verify: ['test'], ci: 'required' },
    ],
    ...overrides,
  };
}

let clock = 0;
export function timestamp(): string {
  clock += 1;
  return new Date(Date.UTC(2026, 0, 1, 0, 0, clock)).toISOString();
}

export class FakeTracker implements IssueTracker {
  issues = new Map<number, Issue>();
  labelAuthors = new Map<string, string>();

  add(number: number, labels: string[], body = 'Body'): Issue {
    const issue: Issue = { number, title: `Issue ${number}`, body, author: APPROVER, labels, createdAt: timestamp(), comments: [] };
    this.issues.set(number, issue);
    return issue;
  }

  humanComment(number: number, author: string, body: string): void {
    this.issues.get(number)!.comments.push({ author, body, createdAt: timestamp() });
  }

  state(number: number): string[] {
    return this.issues.get(number)!.labels.filter((l) => (STATES as readonly string[]).includes(l));
  }

  record(number: number): RunRecord | null {
    const own = this.issues.get(number)!.comments.filter((c) => c.author === RUNNER);
    for (let i = own.length - 1; i >= 0; i--) {
      const record = decodeRecord(own[i]!.body);
      if (record) return record;
    }
    return null;
  }

  runnerComments(number: number): string[] {
    return this.issues.get(number)!.comments.filter((c) => c.author === RUNNER).map((c) => c.body);
  }

  async whoami() {
    return RUNNER;
  }
  async listByLabels(labels: readonly string[]) {
    return [...this.issues.values()]
      .filter((i) => i.labels.some((l) => labels.includes(l)))
      .map((i) => structuredClone(i));
  }
  async setState(number: number, to: State) {
    const issue = this.issues.get(number)!;
    issue.labels = [...issue.labels.filter((l) => !(STATES as readonly string[]).includes(l)), to];
  }
  async comment(number: number, body: string) {
    this.issues.get(number)!.comments.push({ author: RUNNER, body, createdAt: timestamp() });
  }
  async saveRecord(number: number, body: string) {
    const issue = this.issues.get(number)!;
    const existing = issue.comments.find((c) => c.author === RUNNER && decodeRecord(c.body));
    if (existing) existing.body = body;
    else issue.comments.push({ author: RUNNER, body, createdAt: timestamp() });
  }
  async labelAddedBy(number: number, label: string) {
    return this.labelAuthors.get(`${number}:${label}`) ?? null;
  }
}

type Reply = AgentResult | ((request: AgentRequest) => AgentResult);

export class FakeAgent implements AgentRunner {
  readonly name: string;
  calls: AgentRequest[] = [];
  private replies = new Map<AgentStep, Reply[]>();

  constructor(name = 'claude') {
    this.name = name;
  }

  reply(step: AgentStep, output: unknown): this {
    return this.queue(step, { ok: true, provider: this.name, output });
  }

  // Runs `act` when the step is called (what the agent did), then answers `output`.
  replyAfter(step: AgentStep, act: () => void, output: unknown): this {
    return this.queue(step, () => {
      act();
      return { ok: true, provider: this.name, output };
    });
  }

  fail(step: AgentStep, kind: 'quota' | 'timeout' | 'error', message = 'failed'): this {
    return this.queue(step, { ok: false, provider: this.name, kind, message });
  }

  private queue(step: AgentStep, reply: Reply): this {
    this.replies.set(step, [...(this.replies.get(step) ?? []), reply]);
    return this;
  }

  async run(request: AgentRequest): Promise<AgentResult> {
    this.calls.push(request);
    const queue = this.replies.get(request.step) ?? [];
    const reply = queue.shift();
    if (!reply) throw new Error(`No scripted reply for step ${request.step}`);
    return typeof reply === 'function' ? reply(request) : reply;
  }
}

export class FakeWorkspace implements Workspace {
  prepared: string[] = [];
  published: string[] = [];
  verifyResults: VerifyResult[] = [];
  uncommittedResults: string[][] = [];
  diffText = 'diff --git a/x b/x\n+change';
  ci: CiReport = { mergeable: 'yes', checks: 'success' };
  refreshed: string[] = [];
  ciFailureText = '- unit (fail): https://github.com/org/api/actions/runs/1/job/2';

  async prepare(issue: Issue, repo: RepoConfig): Promise<RepoRun> {
    this.prepared.push(repo.id);
    return {
      id: repo.id,
      worktree: `${repo.path}-worktrees/issue-${issue.number}`,
      branch: `feat/issue-${issue.number}`,
      port: 4000 + issue.number,
      prUrl: null,
    };
  }
  async verify(): Promise<VerifyResult> {
    return this.verifyResults.shift() ?? { passed: true, output: 'ok' };
  }
  async uncommitted(): Promise<string[]> {
    return this.uncommittedResults.shift() ?? [];
  }
  async diff() {
    return this.diffText;
  }
  async publish(_issue: Issue, run: RepoRun) {
    this.published.push(run.id);
    return `https://github.com/org/${run.id}/pull/1`;
  }
  async ciStatus() {
    return this.ci;
  }
  async ciFailures() {
    return this.ciFailureText;
  }
  async refreshBase(run: RepoRun) {
    this.refreshed.push(run.id);
  }
}

export class FakeRisk implements RiskAssessor {
  result: RiskAssessment = { status: 'normal', reasons: [], command: '' };
  async assess() {
    return this.result;
  }
}

export class FakeLock implements Lock {
  held = false;
  async acquire() {
    if (this.held) return false;
    this.held = true;
    return true;
  }
  async release() {
    this.held = false;
  }
}

export function deps(overrides: Partial<Deps> = {}): Deps & { tracker: FakeTracker; agent: FakeAgent; workspace: FakeWorkspace; lock: FakeLock; risk: FakeRisk } {
  return {
    config: config(),
    tracker: new FakeTracker(),
    agent: new FakeAgent(),
    workspace: new FakeWorkspace(),
    lock: new FakeLock(),
    pause: { pausedReason: async () => null },
    risk: new FakeRisk(),
    prompts: { load: async (step) => `${step} prompt\n{{issue}}\n{{failures}}\n{{risk}}` },
    context: { planning: async () => 'brain' },
    opsRoot: '/src/ops',
    now: timestamp,
    log: () => {},
    ...overrides,
  } as Deps & { tracker: FakeTracker; agent: FakeAgent; workspace: FakeWorkspace; lock: FakeLock; risk: FakeRisk };
}

export const PLAN = {
  summary: 'Add the thing',
  affected_repos: ['api'],
  decisions_proposed: ['D1'],
  guides: ['G1'],
  questions: ['Q1?'],
};

export const DONE = { status: 'done', summary: 'Implemented', blocked_reason: '' };

export const APPROVE = { verdict: 'approve', summary: 'Looks right', findings: [] };

export const CHANGES = {
  verdict: 'changes_requested',
  summary: 'Refunds are untested',
  findings: [
    { repo: 'api', file: 'src/orders.ts', severity: 'blocker', message: 'No test covers refunds' },
    { repo: 'api', file: '', severity: 'minor', message: 'Rename tmp to refund' },
  ],
};

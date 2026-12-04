// Domain interfaces. Adapters implement them; the application only sees these.
import type { RepoConfig } from './config';
import type { Issue } from './issue';
import type { RepoRun } from './record';
import type { State } from './state';

export interface IssueTracker {
  // Login of the account the runner acts as; only its record comments are trusted.
  whoami(): Promise<string>;
  // Open issues carrying ANY of the labels, with their comments.
  listByLabels(labels: readonly string[]): Promise<Issue[]>;
  // Removes every other state label and adds `to`.
  setState(issue: number, to: State): Promise<void>;
  comment(issue: number, body: string): Promise<void>;
  // Creates or edits the runner's single record comment.
  saveRecord(issue: number, body: string): Promise<void>;
  // Who added the label most recently, or null when unknown.
  labelAddedBy(issue: number, label: string): Promise<string | null>;
}

export type AgentStep = 'plan' | 'implement' | 'fix' | 'review';

export interface AgentRequest {
  step: AgentStep;
  prompt: string;
  schema: object;
  cwd: string;
  extraDirs: string[];
  writable: boolean;
}

export type AgentResult =
  | { ok: true; provider: string; output: unknown }
  | { ok: false; provider: string; kind: 'quota' | 'timeout' | 'error'; message: string };

export interface AgentRunner {
  readonly name: string;
  run(request: AgentRequest): Promise<AgentResult>;
}

export interface VerifyResult {
  passed: boolean;
  output: string;
}

// What GitHub says about a pull request. `checks: none` means no check is reported
// (none queued yet, a workflow that did not trigger, or a repository without CI).
export interface CiReport {
  mergeable: 'yes' | 'no' | 'unknown';
  checks: 'none' | 'pending' | 'success' | 'failure';
}

export interface Workspace {
  // Creates the worktree, branch, and setup for an issue in a repository. Idempotent.
  prepare(issue: Issue, repo: RepoConfig): Promise<RepoRun>;
  verify(run: RepoRun, repo: RepoConfig): Promise<VerifyResult>;
  // Paths changed or added since setup and not committed: they pass verify but are never delivered.
  uncommitted(run: RepoRun): Promise<string[]>;
  // Diff of the issue branch against the repository base branch.
  diff(run: RepoRun, repo: RepoConfig): Promise<string>;
  // Pushes the branch and opens a pull request. Returns its URL. Never merges.
  publish(issue: Issue, run: RepoRun, repo: RepoConfig, body: string): Promise<string>;
  ciStatus(prUrl: string): Promise<CiReport>;
  // The failing checks of a pull request, with the tail of their failed logs when available.
  ciFailures(prUrl: string): Promise<string>;
  // Fetches the base branch into the worktree, so the coding agent can merge it without network.
  refreshBase(run: RepoRun, repo: RepoConfig): Promise<void>;
}

// Deterministic risk of a change. 'high' asks for a human RDD review;
// 'unavailable' is reported as such, never read as low risk.
export interface RiskAssessment {
  status: 'high' | 'normal' | 'unavailable';
  reasons: string[];
  // Provider-issued command a human runs to start the RDD review.
  command: string;
}

export interface RiskAssessor {
  assess(run: RepoRun, repo: RepoConfig): Promise<RiskAssessment>;
}

// The off switch: a paused runner does no work, so other projects get the quota.
export interface PauseSwitch {
  pausedReason(): Promise<string | null>;
}

export interface Lock {
  acquire(): Promise<boolean>;
  release(): Promise<void>;
}

export interface PromptStore {
  load(step: AgentStep): Promise<string>;
}

// Read-only project context for agents: the brain and every system.yaml.
export interface ContextSource {
  planning(): Promise<string>;
}

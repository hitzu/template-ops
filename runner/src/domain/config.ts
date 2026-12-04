export interface RepoConfig {
  id: string;
  github: string;
  path: string;
  base_branch: string;
  setup: string[];
  verify: string[];
  // required: pr mode waits for the pull request checks. none: the repository has no CI.
  ci: 'required' | 'none';
}

import type { AgentStep } from './interfaces';

// One model per agent step, so planning and review can use a stronger model than coding.
export type StepModels = Record<AgentStep, string>;

export interface ClaudeConfig {
  models: StepModels;
  read_only_tools: string[];
  write_tools: string[];
}

export interface CodexConfig {
  models: StepModels;
}

export interface FactoryConfig {
  project: string;
  issues_repo: string;
  approvers: string[];
  state_dir: string;
  delivery: {
    mode: 'local' | 'pr';
    // Fixes after a failed verification or a red CI, shared within one approval.
    max_fix_attempts: number;
    // Times a changes_requested review goes back to the coding agent before a human takes it.
    max_review_rounds: number;
    // How long a pull request may have no check reported (or no merge state) before the issue blocks.
    ci_wait_minutes: number;
  };
  review: {
    // gentle-ai: flag high-risk changes for a human RDD review. off: skip the assessment.
    risk_assessment: 'gentle-ai' | 'off';
  };
  agents: {
    providers: string[];
    timeout_minutes: number;
    claude: ClaudeConfig;
    codex: CodexConfig;
  };
  repos: RepoConfig[];
}

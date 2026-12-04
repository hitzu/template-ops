// Onboarding support: turns the facts of a product repository into a proposed
// factory.yaml entry plus the concerns the onboarding agent must raise with a human.
// Pure: the facts come from adapters/fs/repo-inspector.ts.
import type { RepoConfig } from '../domain/config';

export interface RepoFacts {
  path: string;
  isGitRepo: boolean;
  github: string | null;
  defaultBranch: string | null;
  lockfiles: string[];
  nodeVersionFile: string | null;
  scripts: Record<string, string>;
  // File names only; their content is never read.
  envExamples: string[];
  hasSystemYaml: boolean;
  agentDocs: string[];
  docs: string[];
  uncommittedChanges: number;
  // At least one workflow in .github/workflows.
  hasCiWorkflows: boolean;
}

export interface RepoSuggestion {
  config: RepoConfig | null;
  concerns: string[];
}

const INSTALL: Record<string, string> = {
  'pnpm-lock.yaml': 'pnpm install --frozen-lockfile',
  'yarn.lock': 'yarn install --frozen-lockfile',
  'package-lock.json': 'npm ci',
  'bun.lockb': 'bun install --frozen-lockfile',
  'bun.lock': 'bun install --frozen-lockfile',
};

const RUNNER: Record<string, string> = {
  'pnpm-lock.yaml': 'pnpm run',
  'yarn.lock': 'yarn',
  'package-lock.json': 'npm run',
  'bun.lockb': 'bun run',
  'bun.lock': 'bun run',
};

// Scripts that check the code without serving it, in the order they should run.
const VERIFY_SCRIPTS = ['lint', 'typecheck', 'test', 'build'];

function repoId(path: string): string {
  return (path.split('/').filter(Boolean).at(-1) ?? 'repo').toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export function suggestRepo(facts: RepoFacts): RepoSuggestion {
  if (!facts.isGitRepo) {
    return { config: null, concerns: [`${facts.path} is not a git repository; worktrees need one.`] };
  }
  const concerns: string[] = [];
  if (!facts.github) concerns.push('It has no GitHub remote (origin), so pr mode cannot open pull requests.');
  if (!facts.defaultBranch) concerns.push('The default branch could not be detected; confirm the base branch.');
  if (facts.lockfiles.length > 1) {
    concerns.push(`It has several lockfiles (${facts.lockfiles.join(', ')}); which package manager is the real one?`);
  }
  if (facts.lockfiles.length === 0 && Object.keys(facts.scripts).length > 0) {
    concerns.push('It has package.json scripts but no lockfile; installs will not be reproducible.');
  }
  if (!facts.scripts.test) concerns.push('It has no test script; the runner cannot verify behavior, only build or lint.');
  if (facts.uncommittedChanges > 0) {
    concerns.push(`The main checkout has ${facts.uncommittedChanges} uncommitted changes; the runner never works there, but confirm nobody expects them in the base.`);
  }
  if (!facts.hasSystemYaml) concerns.push('It has no system.yaml yet; its cross-repo ports are unknown (docs/system-yaml-spec.md).');
  if (!facts.hasCiWorkflows) {
    concerns.push('It has no GitHub Actions workflow, so the proposal says ci: none and pr mode will not wait for checks. If CI runs elsewhere on pull requests, set ci: required.');
  }
  if (facts.envExamples.length > 0) {
    concerns.push(`It uses env files (${facts.envExamples.join(', ')}); setup must copy or create them per worktree without printing secrets.`);
  }

  const lockfile = facts.lockfiles[0];
  const run = lockfile ? RUNNER[lockfile] : undefined;
  return {
    config: {
      id: repoId(facts.path),
      github: facts.github ?? '',
      path: facts.path,
      base_branch: facts.defaultBranch ?? 'main',
      setup: lockfile && INSTALL[lockfile] ? [INSTALL[lockfile]!] : [],
      verify: run ? VERIFY_SCRIPTS.filter((s) => facts.scripts[s]).map((s) => `${run} ${s}`) : [],
      ci: facts.hasCiWorkflows ? 'required' : 'none',
    },
    concerns,
  };
}

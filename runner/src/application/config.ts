// Validates factory.yaml and fills defaults. Pure: the caller reads the files.
import type { FactoryConfig, RepoConfig, StepModels } from '../domain/config';
import type { AgentStep } from '../domain/interfaces';

const KNOWN_PROVIDERS = ['claude', 'codex'];
const STEPS: AgentStep[] = ['plan', 'implement', 'fix', 'review'];

// gentle-ai claude_phase_assignments role that matches each runner step.
export const GENTLE_ROLE: Record<AgentStep, string> = {
  plan: 'sdd-propose',
  implement: 'sdd-apply',
  fix: 'sdd-apply',
  review: 'sdd-verify',
};

const CLAUDE_DEFAULTS: StepModels = { plan: 'opus', implement: 'sonnet', fix: 'sonnet', review: 'opus' };
const CODEX_DEFAULTS: StepModels = {
  plan: 'gpt-5.6-sol',
  implement: 'gpt-5.6-terra',
  fix: 'gpt-5.6-terra',
  review: 'gpt-5.6-sol',
};

export type GentleAssignments = Record<string, { model?: string }>;

// Per step: `models.<step>`, then the single `model` key (older configs), then the
// gentle-ai role (Claude only), then the default.
function stepModels(provider: unknown, field: string, defaults: StepModels, gentle: GentleAssignments = {}): StepModels {
  const p = (provider ?? {}) as { models?: Record<string, unknown>; model?: unknown };
  const given = p.models ?? {};
  const models = {} as StepModels;
  for (const step of STEPS) {
    const value = given[step] ?? p.model ?? gentle[GENTLE_ROLE[step]]?.model ?? defaults[step];
    models[step] = text(value, `${field}.${step}`);
  }
  return models;
}

export class ConfigError extends Error {}

function ciMode(value: unknown, field: string): 'required' | 'none' {
  if (value === undefined) return 'required';
  if (value !== 'required' && value !== 'none') throw new ConfigError(`${field} must be required or none`);
  return value;
}

function strings(value: unknown, field: string, fallback?: string[]): string[] {
  if (value === undefined && fallback) return fallback;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new ConfigError(`${field} must be a list of strings`);
  }
  return value as string[];
}

function text(value: unknown, field: string, fallback?: string): string {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || value.trim() === '') throw new ConfigError(`${field} is required`);
  return value;
}

export function parseConfig(raw: unknown, home: string, gentle: GentleAssignments = {}): FactoryConfig {
  if (!raw || typeof raw !== 'object') throw new ConfigError('factory.yaml is empty or not a mapping');
  const r = raw as Record<string, any>;
  const expand = (p: string) => (p.startsWith('~/') ? `${home}/${p.slice(2)}` : p);

  const repos: RepoConfig[] = (Array.isArray(r.repos) ? r.repos : []).map((repo: any, i: number) => ({
    id: text(repo?.id, `repos[${i}].id`),
    github: text(repo?.github, `repos[${i}].github`),
    path: expand(text(repo?.path, `repos[${i}].path`)),
    base_branch: text(repo?.base_branch, `repos[${i}].base_branch`, 'main'),
    setup: strings(repo?.setup, `repos[${i}].setup`, []),
    verify: strings(repo?.verify, `repos[${i}].verify`, []),
    ci: ciMode(repo?.ci, `repos[${i}].ci`),
  }));
  if (repos.length === 0) throw new ConfigError('repos must list at least one product repository');
  const ids = repos.map((repo) => repo.id);
  if (new Set(ids).size !== ids.length) throw new ConfigError('repos ids must be unique');

  const approvers = strings(r.approvers, 'approvers');
  if (approvers.length === 0) throw new ConfigError('approvers must list at least one GitHub user');

  const mode = r.delivery?.mode ?? 'local';
  if (mode !== 'local' && mode !== 'pr') throw new ConfigError('delivery.mode must be local or pr');

  const riskAssessment = r.review?.risk_assessment ?? 'gentle-ai';
  if (riskAssessment !== 'gentle-ai' && riskAssessment !== 'off') {
    throw new ConfigError('review.risk_assessment must be gentle-ai or off');
  }

  const providers = strings(r.agents?.providers, 'agents.providers', ['claude']);
  const unknown = providers.filter((p) => !KNOWN_PROVIDERS.includes(p));
  if (unknown.length || providers.length === 0) {
    throw new ConfigError(`agents.providers must be a non-empty list of ${KNOWN_PROVIDERS.join(', ')}`);
  }

  return {
    project: text(r.project, 'project'),
    issues_repo: text(r.issues_repo, 'issues_repo'),
    approvers,
    state_dir: expand(text(r.state_dir, 'state_dir', `~/.factory/${r.project}`)),
    delivery: {
      mode,
      max_fix_attempts: Number(r.delivery?.max_fix_attempts ?? 1),
      max_review_rounds: Number(r.delivery?.max_review_rounds ?? 1),
      ci_wait_minutes: Number(r.delivery?.ci_wait_minutes ?? 30),
    },
    review: { risk_assessment: riskAssessment },
    agents: {
      providers,
      timeout_minutes: Number(r.agents?.timeout_minutes ?? 45),
      claude: {
        models: stepModels(r.agents?.claude, 'agents.claude.models', CLAUDE_DEFAULTS, gentle),
        read_only_tools: strings(r.agents?.claude?.read_only_tools, 'agents.claude.read_only_tools', ['Read', 'Glob', 'Grep']),
        write_tools: strings(r.agents?.claude?.write_tools, 'agents.claude.write_tools', ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash']),
      },
      // gentle-ai stores no per-role Codex models, so only factory.yaml and defaults apply.
      codex: { models: stepModels(r.agents?.codex, 'agents.codex.models', CODEX_DEFAULTS) },
    },
    repos,
  };
}

// RiskAssessor over `gentle-ai review assess`: read-only, no model, no review
// authority created. The runner never starts RDD itself, because `review start`
// needs a human's consent for each candidate.
import type { RepoConfig } from '../../domain/config';
import type { RiskAssessment, RiskAssessor } from '../../domain/interfaces';
import type { RepoRun } from '../../domain/record';
import { baseRefFor } from '../git/git-workspace';
import type { Exec } from '../shell';

interface Assessment {
  review_due?: boolean;
  reasons?: { code?: string; path?: string }[];
  next_transition?: { command?: string };
}

export class GentleRiskAssessor implements RiskAssessor {
  constructor(private readonly execFn: Exec) {}

  async assess(run: RepoRun, repo: RepoConfig): Promise<RiskAssessment> {
    const base = await baseRefFor(this.execFn, run.worktree, repo);
    let out;
    try {
      out = await this.execFn('gentle-ai', ['review', 'assess', '--cwd', run.worktree, '--base-ref', base, '--committed-only', '--json']);
    } catch (error) {
      return { status: 'unavailable', reasons: [`gentle-ai could not run: ${(error as Error).message}`], command: '' };
    }
    if (out.code !== 0) {
      return { status: 'unavailable', reasons: [(out.stderr || out.stdout).trim().slice(0, 300)], command: '' };
    }
    try {
      const parsed = JSON.parse(out.stdout) as Assessment;
      return {
        status: parsed.review_due ? 'high' : 'normal',
        reasons: (parsed.reasons ?? []).map((r) => `${r.code ?? 'reason'}: ${r.path ?? ''}`.trim()),
        command: parsed.next_transition?.command ?? '',
      };
    } catch {
      return { status: 'unavailable', reasons: ['gentle-ai returned output that is not JSON'], command: '' };
    }
  }
}

// For projects that turn the assessment off in factory.yaml.
export class NoRiskAssessor implements RiskAssessor {
  async assess(): Promise<RiskAssessment> {
    return { status: 'unavailable', reasons: ['risk assessment is off in factory.yaml'], command: '' };
  }
}

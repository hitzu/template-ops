// What each agent step must return. The runner validates it against the
// JSON Schemas in application/schemas.ts before acting on it.

export interface PlanOutput {
  summary: string;
  affected_repos: string[];
  decisions_proposed: string[];
  guides: string[];
  questions: string[];
}

export interface ImplementOutput {
  status: 'done' | 'blocked';
  summary: string;
  blocked_reason: string;
}

export interface ReviewFinding {
  repo: string;
  file: string;
  severity: 'blocker' | 'major' | 'minor';
  message: string;
}

export interface ReviewOutput {
  verdict: 'approve' | 'changes_requested';
  summary: string;
  findings: ReviewFinding[];
}

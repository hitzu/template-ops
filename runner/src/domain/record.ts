import type { PlanOutput, ReviewOutput } from './outputs';

// The run record is what the runner knows about an issue between ticks.
// It lives in one runner-owned issue comment, so a dead session resumes from it.

export interface RepoRun {
  id: string;
  worktree: string;
  branch: string;
  port: number;
  prUrl: string | null;
}

export interface RunRecord {
  version: 1;
  plan: PlanOutput | null;
  plannedAt: string | null;
  approvedBy: string | null;
  // Issue text frozen at approval time.
  approvedIssue: { title: string; body: string } | null;
  repos: RepoRun[];
  implemented: boolean;
  fixAttempts: number;
  review: ReviewOutput | null;
  // What a red CI or a changes_requested review sends back to the coding agent; null once it is handled.
  feedback: string | null;
  reviewRounds: number;
  // When the issue branch was last pushed in pr mode; the CI wait counts from it.
  publishedAt: string | null;
}

export function emptyRecord(): RunRecord {
  return {
    version: 1,
    plan: null,
    plannedAt: null,
    approvedBy: null,
    approvedIssue: null,
    repos: [],
    implemented: false,
    fixAttempts: 0,
    review: null,
    feedback: null,
    reviewRounds: 0,
    publishedAt: null,
  };
}

const OPEN = '<!-- factory:record ';
const CLOSE = ' -->';

// Base64 keeps the JSON from ever closing the HTML comment early.
export function encodeRecord(record: RunRecord): string {
  return OPEN + Buffer.from(JSON.stringify(record), 'utf8').toString('base64') + CLOSE;
}

export function decodeRecord(body: string): RunRecord | null {
  const start = body.indexOf(OPEN);
  if (start < 0) return null;
  const end = body.indexOf(CLOSE, start + OPEN.length);
  if (end < 0) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body.slice(start + OPEN.length, end), 'base64').toString('utf8'));
    // Records saved before a field existed read it as its empty value.
    return parsed?.version === 1 ? { ...emptyRecord(), ...parsed } : null;
  } catch {
    return null;
  }
}

export function isRecordComment(body: string): boolean {
  return body.includes(OPEN);
}

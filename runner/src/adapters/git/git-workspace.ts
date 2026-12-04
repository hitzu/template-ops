// Workspace over git worktrees: one worktree per issue and repository,
// at <repo>-worktrees/issue-<n>-port-<4000+n>, on branch feat/issue-<n>-<slug>.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RepoConfig } from '../../domain/config';
import type { CiReport, VerifyResult, Workspace } from '../../domain/interfaces';
import type { Issue } from '../../domain/issue';
import type { RepoRun } from '../../domain/record';
import { run, type Exec } from '../shell';

export const PORT_BASE = 4000;
// Total CI log text sent back to the coding agent. The feedback lands in GitHub
// comments, which hold 65,536 characters at most.
const CI_LOG_BUDGET = 12_000;
const SETUP_MARK = 'factory-setup.json';

export function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/^[a-z]+(\([^)]*\))?:\s*/, '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40)
      .replace(/-$/, '') || 'work'
  );
}

// The base an issue branch is compared against: the remote base when it exists.
export async function baseRefFor(execFn: Exec, cwd: string, repo: RepoConfig): Promise<string> {
  const remote = await execFn('git', ['-C', cwd, 'rev-parse', '--verify', '--quiet', `origin/${repo.base_branch}`]);
  return remote.code === 0 ? `origin/${repo.base_branch}` : repo.base_branch;
}

export class GitWorkspace implements Workspace {
  constructor(
    private readonly execFn: Exec,
    private readonly commandTimeoutMs = 30 * 60_000,
  ) {}

  private env(issue: number, run: RepoRun, repo: RepoConfig): Record<string, string> {
    return { ISSUE: String(issue), PORT: String(run.port), WORKTREE: run.worktree, MAIN_CHECKOUT: repo.path };
  }

  private baseRef(cwd: string, repo: RepoConfig): Promise<string> {
    return baseRefFor(this.execFn, cwd, repo);
  }

  // Written when every setup command succeeded. It lives in the worktree's own git
  // directory: outside the working tree, and removed with the worktree.
  private async setupMark(worktree: string): Promise<string> {
    const gitDir = (await run(this.execFn, 'git', ['-C', worktree, 'rev-parse', '--absolute-git-dir'])).trim();
    return join(gitDir, SETUP_MARK);
  }

  async prepare(issue: Issue, repo: RepoConfig): Promise<RepoRun> {
    const port = PORT_BASE + issue.number;
    const result: RepoRun = {
      id: repo.id,
      worktree: `${repo.path}-worktrees/issue-${issue.number}-port-${port}`,
      branch: `feat/issue-${issue.number}-${slugify(issue.title)}`,
      port,
      prUrl: null,
    };

    if (existsSync(result.worktree)) {
      // The branch was named after the title when the worktree was created; the title may have changed since.
      const current = (await run(this.execFn, 'git', ['-C', result.worktree, 'branch', '--show-current'])).trim();
      if (current) result.branch = current;
    } else {
      // A repository without a remote still works from its local base branch.
      await this.execFn('git', ['-C', repo.path, 'fetch', 'origin', repo.base_branch]);
      const branchExists =
        (await this.execFn('git', ['-C', repo.path, 'rev-parse', '--verify', '--quiet', `refs/heads/${result.branch}`])).code === 0;
      const args = branchExists
        ? ['-C', repo.path, 'worktree', 'add', result.worktree, result.branch]
        : ['-C', repo.path, 'worktree', 'add', '-b', result.branch, result.worktree, await this.baseRef(repo.path, repo)];
      await run(this.execFn, 'git', args);
    }

    // A setup that failed halfway runs again on the next prepare.
    const mark = await this.setupMark(result.worktree);
    if (existsSync(mark)) return result;
    for (const command of repo.setup) {
      const out = await this.execFn('sh', ['-c', command], {
        cwd: result.worktree,
        env: this.env(issue.number, result, repo),
        timeoutMs: this.commandTimeoutMs,
      });
      if (out.code !== 0) {
        throw new Error(`setup command failed in ${repo.id}: ${command}\n${(out.stderr || out.stdout).slice(-2000)}`);
      }
    }
    // What setup leaves uncommitted (a copied .env.test) is never the agent's to commit.
    writeFileSync(mark, JSON.stringify({ setupAt: new Date().toISOString(), uncommitted: await this.loose(result.worktree) }));
    return result;
  }

  // Changed or untracked paths, one per file. -z keeps names unquoted.
  private async loose(worktree: string): Promise<string[]> {
    const out = await run(this.execFn, 'git', ['-C', worktree, 'status', '--porcelain', '-z', '--untracked-files=all']);
    const entries = out.split('\0');
    const paths: string[] = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      if (!entry) continue;
      paths.push(entry.slice(3));
      // A rename or copy, staged or in the worktree (git add -N), is followed by its original path.
      if ('RC'.includes(entry[0]!) || 'RC'.includes(entry[1]!)) i++;
    }
    return paths;
  }

  // Paths that setup or verify left uncommitted (a copied .env.test, a coverage
  // report): never the agent's to commit.
  private ignoredPaths(mark: string): string[] {
    try {
      return JSON.parse(readFileSync(mark, 'utf8')).uncommitted ?? [];
    } catch {
      return [];
    }
  }

  async uncommitted(runInfo: RepoRun): Promise<string[]> {
    const ignored = this.ignoredPaths(await this.setupMark(runInfo.worktree));
    return (await this.loose(runInfo.worktree)).filter((path) => !ignored.includes(path));
  }

  async verify(runInfo: RepoRun, repo: RepoConfig): Promise<VerifyResult> {
    const issue = runInfo.port - PORT_BASE;
    const mark = await this.setupMark(runInfo.worktree);
    const before = await this.loose(runInfo.worktree);
    const log: string[] = [];
    let result: VerifyResult = { passed: true, output: '' };
    for (const command of repo.verify) {
      const out = await this.execFn('sh', ['-c', command], {
        cwd: runInfo.worktree,
        env: this.env(issue, runInfo, repo),
        timeoutMs: this.commandTimeoutMs,
      });
      log.push(`$ ${command}\n${out.stdout}${out.stderr}`);
      if (out.code !== 0 || out.timedOut) {
        result = { passed: false, output: `${log.join('\n')}\n(${out.timedOut ? 'timed out' : `exit ${out.code}`})` };
        break;
      }
    }
    if (result.passed) result = { passed: true, output: log.join('\n') };

    const written = (await this.loose(runInfo.worktree)).filter((path) => !before.includes(path));
    if (written.length && existsSync(mark)) {
      const ignored = this.ignoredPaths(mark);
      const marked = JSON.parse(readFileSync(mark, 'utf8'));
      writeFileSync(mark, JSON.stringify({ ...marked, uncommitted: [...new Set([...ignored, ...written])] }));
    }
    return result;
  }

  async diff(runInfo: RepoRun, repo: RepoConfig): Promise<string> {
    const base = await this.baseRef(runInfo.worktree, repo);
    return run(this.execFn, 'git', ['-C', runInfo.worktree, 'diff', `${base}...HEAD`]);
  }

  async publish(issue: Issue, runInfo: RepoRun, repo: RepoConfig, body: string): Promise<string> {
    await run(this.execFn, 'git', ['-C', runInfo.worktree, 'push', '-u', 'origin', runInfo.branch]);
    const existing = await this.execFn('gh', ['pr', 'view', runInfo.branch, '-R', repo.github, '--json', 'url', '--jq', '.url']);
    if (existing.code === 0 && existing.stdout.trim()) return existing.stdout.trim();
    const out = await run(
      this.execFn,
      'gh',
      ['pr', 'create', '-R', repo.github, '--head', runInfo.branch, '--base', repo.base_branch, '--title', issue.title, '--body-file', '-'],
      { input: body },
    );
    return out.trim().split('\n').at(-1) ?? '';
  }

  // Best effort: a check outside GitHub Actions, or a log gh cannot read, is reported by name and link.
  async ciFailures(prUrl: string): Promise<string> {
    const repo = prUrl.match(/github\.com\/([\w.-]+\/[\w.-]+)\/pull\//)?.[1];
    const out = await this.execFn('gh', ['pr', 'checks', prUrl, '--json', 'name,bucket,link']);
    let checks: { name: string; bucket: string; link: string }[] = [];
    try {
      checks = JSON.parse(out.stdout);
    } catch {
      return `Could not read the checks of ${prUrl}: ${(out.stderr || out.stdout).trim().slice(0, 500)}`;
    }
    const lines: string[] = [];
    let budget = CI_LOG_BUDGET;
    for (const check of checks.filter((c) => c.bucket === 'fail' || c.bucket === 'cancel')) {
      lines.push(`- ${check.name} (${check.bucket}): ${check.link}`);
      const job = check.link.match(/\/actions\/runs\/\d+\/job\/(\d+)/)?.[1];
      // Past the budget, every failing check is still named, without its log.
      if (!job || !repo || budget <= 0) continue;
      const log = await this.execFn('gh', ['run', 'view', '--job', job, '--log-failed', '-R', repo]);
      if (log.code !== 0 || !log.stdout.trim()) continue;
      const tail = log.stdout.slice(-Math.min(3000, budget));
      budget -= tail.length;
      lines.push(`\n\`\`\`\n${tail}\n\`\`\``);
    }
    return lines.join('\n') || `No failing check details for ${prUrl}.`;
  }

  async ciStatus(prUrl: string): Promise<CiReport> {
    const view = await this.execFn('gh', ['pr', 'view', prUrl, '--json', 'mergeable', '--jq', '.mergeable']);
    const state = view.stdout.trim();
    const mergeable = state === 'MERGEABLE' ? 'yes' : state === 'CONFLICTING' ? 'no' : 'unknown';

    const out = await this.execFn('gh', ['pr', 'checks', prUrl, '--json', 'bucket', '--jq', '.[].bucket']);
    const buckets = out.stdout.split('\n').filter(Boolean);
    let checks: CiReport['checks'];
    // No check reported is never success: CI may not have started, or may never start.
    if (buckets.length === 0) checks = out.stderr.includes('no checks') || out.code === 0 ? 'none' : 'pending';
    else if (buckets.some((b) => b === 'fail' || b === 'cancel')) checks = 'failure';
    else if (buckets.includes('pending')) checks = 'pending';
    else checks = 'success';
    return { mergeable, checks };
  }

  async refreshBase(runInfo: RepoRun, repo: RepoConfig): Promise<void> {
    await this.execFn('git', ['-C', runInfo.worktree, 'fetch', 'origin', repo.base_branch]);
  }
}

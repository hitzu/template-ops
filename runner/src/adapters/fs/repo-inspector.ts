// Collects the facts of a product repository for onboarding. Read-only; env
// files are listed by name and never opened.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { RepoFacts } from '../../application/onboarding';
import type { Exec } from '../shell';

const LOCKFILES = ['pnpm-lock.yaml', 'yarn.lock', 'package-lock.json', 'bun.lockb', 'bun.lock'];
const AGENT_DOCS = ['CLAUDE.md', 'AGENTS.md', 'README.md', 'CONTRIBUTING.md'];

function githubFromRemote(url: string): string | null {
  const match = url.trim().match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?$/);
  return match?.[1] ?? null;
}

function markdownUnder(root: string, dir: string, depth = 3): string[] {
  const full = join(root, dir);
  if (depth === 0 || !existsSync(full)) return [];
  return readdirSync(full).flatMap((name) => {
    const path = join(full, name);
    if (statSync(path).isDirectory()) return markdownUnder(root, join(dir, name), depth - 1);
    return name.endsWith('.md') ? [relative(root, path)] : [];
  });
}

function workflows(path: string): string[] {
  const dir = join(path, '.github', 'workflows');
  return existsSync(dir) ? readdirSync(dir).filter((name) => /\.ya?ml$/.test(name)) : [];
}

export async function inspectRepo(execFn: Exec, path: string): Promise<RepoFacts> {
  const git = (args: string[]) => execFn('git', ['-C', path, ...args]);
  const isGitRepo = existsSync(path) && (await git(['rev-parse', '--git-dir'])).code === 0;
  const remote = isGitRepo ? await git(['remote', 'get-url', 'origin']) : null;
  const head = isGitRepo ? await git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']) : null;
  const current = isGitRepo ? await git(['symbolic-ref', '--short', 'HEAD']) : null;
  const status = isGitRepo ? await git(['status', '--porcelain']) : null;

  let scripts: Record<string, string> = {};
  try {
    scripts = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')).scripts ?? {};
  } catch {
    scripts = {};
  }

  const files = existsSync(path) ? readdirSync(path) : [];
  return {
    path,
    isGitRepo,
    github: remote?.code === 0 ? githubFromRemote(remote.stdout) : null,
    defaultBranch:
      head?.code === 0 ? head.stdout.trim().replace(/^origin\//, '') : current?.code === 0 ? current.stdout.trim() : null,
    lockfiles: LOCKFILES.filter((f) => files.includes(f)),
    nodeVersionFile: ['.nvmrc', '.node-version', '.tool-versions'].find((f) => files.includes(f)) ?? null,
    scripts,
    envExamples: files.filter((f) => f.startsWith('.env')).sort(),
    hasSystemYaml: files.includes('system.yaml'),
    agentDocs: AGENT_DOCS.filter((f) => files.includes(f)),
    docs: markdownUnder(path, 'docs').sort(),
    uncommittedChanges: status?.code === 0 ? status.stdout.split('\n').filter(Boolean).length : 0,
    hasCiWorkflows: workflows(path).length > 0,
  };
}

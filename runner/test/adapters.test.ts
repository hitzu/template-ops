import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ClaudeCodeAgent } from '../src/adapters/agents/claude-code';
import { CodexAgent } from '../src/adapters/agents/codex';
import { FileLock } from '../src/adapters/fs/file-lock';
import { FilePause } from '../src/adapters/fs/file-pause';
import { GentleRiskAssessor } from '../src/adapters/gentle/risk-assessor';
import { GitWorkspace, slugify } from '../src/adapters/git/git-workspace';
import { GhIssueTracker } from '../src/adapters/github/gh-tracker';
import { exec, type Exec, type ExecResult } from '../src/adapters/shell';
import { ConfigError, parseConfig } from '../src/application/config';

const request = { step: 'plan' as const, prompt: 'do it', schema: { type: 'object' }, cwd: '/w', extraDirs: ['/x'], writable: false };
const models = { plan: 'opus', implement: 'sonnet', fix: 'sonnet', review: 'opus' };
const claudeConfig = { models, read_only_tools: ['Read', 'Grep'], write_tools: ['Read', 'Edit', 'Bash'] };

function fakeExec(results: Partial<ExecResult>[]): Exec & { calls: { command: string; args: string[]; input?: string }[] } {
  const calls: { command: string; args: string[]; input?: string }[] = [];
  const fn = (async (command, args, options) => {
    calls.push({ command, args, input: options?.input });
    return { code: 0, stdout: '', stderr: '', timedOut: false, ...results.shift() };
  }) as Exec & { calls: typeof calls };
  fn.calls = calls;
  return fn;
}

describe('ClaudeCodeAgent', () => {
  it('runs in print mode with the schema, read-only tools, and the prompt on stdin', async () => {
    const execFn = fakeExec([{ stdout: JSON.stringify({ subtype: 'success', is_error: false, structured_output: { a: 1 } }) }]);

    const result = await new ClaudeCodeAgent(claudeConfig, 1000, execFn).run(request);

    expect(result).toEqual({ ok: true, provider: 'claude', output: { a: 1 } });
    const { args, input } = execFn.calls[0]!;
    expect(input).toBe('do it');
    expect(args).toEqual(expect.arrayContaining(['-p', '--json-schema', '{"type":"object"}', '--permission-mode', 'dontAsk', '--add-dir', '/x']));
    expect(args[args.indexOf('--allowedTools') + 1]).toBe('Read,Grep');
  });

  it('uses the model assigned to the step', async () => {
    const ok = { stdout: JSON.stringify({ subtype: 'success', is_error: false, structured_output: {} }) };
    const execFn = fakeExec([ok, ok]);
    const agent = new ClaudeCodeAgent(claudeConfig, 1000, execFn);

    await agent.run(request);
    await agent.run({ ...request, step: 'implement', writable: true });

    const modelOf = (i: number) => execFn.calls[i]!.args[execFn.calls[i]!.args.indexOf('--model') + 1];
    expect([modelOf(0), modelOf(1)]).toEqual(['opus', 'sonnet']);
  });

  it('reports quota exhaustion so the next provider is tried', async () => {
    const execFn = fakeExec([{ code: 1, stdout: JSON.stringify({ subtype: 'error', is_error: true, result: 'Claude usage limit reached' }) }]);

    expect(await new ClaudeCodeAgent(claudeConfig, 1000, execFn).run(request)).toMatchObject({ ok: false, kind: 'quota' });
  });
});

describe('CodexAgent', () => {
  it('uses the read-only sandbox and never grants extra writable dirs on read-only steps', async () => {
    const execFn = fakeExec([{ code: 0 }]);

    const result = await new CodexAgent({ models: { plan: 'sol', implement: 'terra', fix: 'terra', review: 'sol' } }, 1000, execFn).run(request);

    const { args } = execFn.calls[0]!;
    expect(args).toEqual(expect.arrayContaining(['exec', '-s', 'read-only', '-C', '/w']));
    expect(args).not.toContain('--add-dir');
    // The fake never writes the answer file.
    expect(result).toMatchObject({ ok: false, kind: 'error' });
  });

  it('lets writable steps write in the other worktrees', async () => {
    const execFn = fakeExec([{ code: 0 }]);

    await new CodexAgent({ models: { plan: 'sol', implement: 'terra', fix: 'terra', review: 'sol' } }, 1000, execFn).run({ ...request, step: 'implement', writable: true });

    expect(execFn.calls[0]!.args).toEqual(expect.arrayContaining(['-s', 'workspace-write', '--add-dir', '/x', '--model', 'terra']));
  });
});

describe('GhIssueTracker', () => {
  it('lists issues with ANY of the labels, one query per label, without duplicates', async () => {
    const issue = { number: 1, title: 't', body: 'b', createdAt: 'c', author: { login: 'a' }, labels: [{ name: 'needs-plan' }], comments: [] };
    const execFn = fakeExec([{ stdout: JSON.stringify([issue]) }, { stdout: JSON.stringify([issue]) }]);

    const issues = await new GhIssueTracker('org/ops', execFn).listByLabels(['needs-plan', 'in-progress']);

    expect(issues.map((i) => i.number)).toEqual([1]);
    expect(execFn.calls.map((c) => c.args[c.args.indexOf('--label') + 1])).toEqual(['needs-plan', 'in-progress']);
  });

  it('replaces only state labels when moving an issue', async () => {
    const execFn = fakeExec([{ stdout: 'enhancement\nneeds-plan\n' }, {}]);

    await new GhIssueTracker('org/ops', execFn).setState(1, 'awaiting-human');

    expect(execFn.calls[1]!.args).toEqual(['issue', 'edit', '1', '-R', 'org/ops', '--add-label', 'awaiting-human', '--remove-label', 'needs-plan']);
  });

  it('returns who added a label most recently', async () => {
    const execFn = fakeExec([{ stdout: 'mallory\nalice\n' }]);

    expect(await new GhIssueTracker('org/ops', execFn).labelAddedBy(1, 'ready-to-implement')).toBe('alice');
  });
});

describe('FileLock', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('allows one holder and takes over a lock left by a dead process', async () => {
    dir = mkdtempSync(join(tmpdir(), 'factory-lock-'));
    const path = join(dir, 'runner.lock');
    const lock = new FileLock(path);

    expect(await lock.acquire()).toBe(true);
    expect(await new FileLock(path).acquire()).toBe(false);
    await lock.release();

    writeFileSync(path, '999999');
    expect(await lock.acquire()).toBe(true);
  });
});

describe('GentleRiskAssessor', () => {
  const run = { id: 'api', worktree: '/wt', branch: 'b', port: 4001, prUrl: null };
  const repo = { id: 'api', github: 'o/api', path: '/api', base_branch: 'main', setup: [], verify: [], ci: 'required' as const };

  it('reads review_due, the reasons and the provider-issued command from gentle-ai', async () => {
    const assessment = {
      risk: 'high',
      review_due: true,
      reasons: [{ code: 'process_boundary', path: 'src/run.ts' }],
      next_transition: { command: 'gentle-ai review status --cwd=/wt' },
    };
    const execFn = fakeExec([{ code: 0 }, { stdout: JSON.stringify(assessment) }]);

    const result = await new GentleRiskAssessor(execFn).assess(run, repo);

    expect(result).toEqual({ status: 'high', reasons: ['process_boundary: src/run.ts'], command: 'gentle-ai review status --cwd=/wt' });
    expect(execFn.calls[1]!.args).toEqual(['review', 'assess', '--cwd', '/wt', '--base-ref', 'origin/main', '--committed-only', '--json']);
  });

  it('reports unavailable instead of normal when gentle-ai fails', async () => {
    const execFn = fakeExec([{ code: 0 }, { code: 1, stderr: 'boom' }]);

    expect(await new GentleRiskAssessor(execFn).assess(run, repo)).toMatchObject({ status: 'unavailable' });
  });
});

describe('FilePause', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('pauses one project or every project, and resumes each scope', async () => {
    dir = mkdtempSync(join(tmpdir(), 'factory-pause-'));
    const a = new FilePause(join(dir, 'a'), dir);
    const b = new FilePause(join(dir, 'b'), dir);

    expect(await a.pausedReason()).toBeNull();

    a.pause('project', 'priority to b');
    expect(await a.pausedReason()).toBe('priority to b');
    expect(await b.pausedReason()).toBeNull();
    a.resume('project');
    expect(await a.pausedReason()).toBeNull();

    a.pause('all', '');
    expect(await b.pausedReason()).toBe('all projects paused');
    b.resume('all');
    expect(await a.pausedReason()).toBeNull();
  });
});

describe('parseConfig', () => {
  const minimal = { project: 'p', issues_repo: 'o/p', approvers: ['alice'], repos: [{ id: 'api', github: 'o/api', path: '~/api' }] };

  it('accepts ci: none for a repository and rejects any other value', () => {
    const withCi = (ci: unknown) => parseConfig({ ...minimal, repos: [{ ...minimal.repos[0], ci }] }, '/home/me');

    expect(withCi('none').repos[0]!.ci).toBe('none');
    expect(() => withCi('sometimes')).toThrow(ConfigError);
  });

  it('fills defaults and expands the home directory', () => {
    const config = parseConfig(minimal, '/home/me');

    expect(config.repos[0]).toMatchObject({ path: '/home/me/api', base_branch: 'main', setup: [], verify: [], ci: 'required' });
    expect(config.delivery).toEqual({ mode: 'local', max_fix_attempts: 1, max_review_rounds: 1, ci_wait_minutes: 30 });
    expect(config.agents.providers).toEqual(['claude']);
    expect(config.state_dir).toBe('/home/me/.factory/p');
  });

  it('resolves Claude models per step: factory.yaml, then gentle-ai roles, then defaults', () => {
    const gentle = { 'sdd-propose': { model: 'opus' }, 'sdd-apply': { model: 'haiku' }, 'sdd-verify': { model: 'sonnet' } };
    const raw = { ...minimal, agents: { claude: { models: { review: 'opus' } } } };

    expect(parseConfig(raw, '/h', gentle).agents.claude.models).toEqual({ plan: 'opus', implement: 'haiku', fix: 'haiku', review: 'opus' });
    expect(parseConfig(minimal, '/h').agents.claude.models).toEqual({ plan: 'opus', implement: 'sonnet', fix: 'sonnet', review: 'opus' });
  });

  it('keeps honoring a single `model` key for every step that `models` does not set', () => {
    const gentle = { 'sdd-propose': { model: 'opus' } };
    const raw = { ...minimal, agents: { claude: { model: 'haiku', models: { review: 'opus' } }, codex: { model: 'gpt-5.6-luna' } } };

    const config = parseConfig(raw, '/h', gentle);

    expect(config.agents.claude.models).toEqual({ plan: 'haiku', implement: 'haiku', fix: 'haiku', review: 'opus' });
    expect(config.agents.codex.models).toEqual({ plan: 'gpt-5.6-luna', implement: 'gpt-5.6-luna', fix: 'gpt-5.6-luna', review: 'gpt-5.6-luna' });
  });

  it('resolves Codex models per step from factory.yaml or defaults', () => {
    const raw = { ...minimal, agents: { codex: { models: { plan: 'gpt-5.6-luna' } } } };

    expect(parseConfig(raw, '/h').agents.codex.models).toEqual({
      plan: 'gpt-5.6-luna',
      implement: 'gpt-5.6-terra',
      fix: 'gpt-5.6-terra',
      review: 'gpt-5.6-sol',
    });
  });

  it('rejects a config without approvers, with duplicate repos, or with an unknown provider', () => {
    expect(() => parseConfig({ ...minimal, approvers: [] }, '/h')).toThrow(ConfigError);
    expect(() => parseConfig({ ...minimal, repos: [...minimal.repos, ...minimal.repos] }, '/h')).toThrow('unique');
    expect(() => parseConfig({ ...minimal, agents: { providers: ['gemini'] } }, '/h')).toThrow('providers');
  });
});

describe('GitWorkspace (real git)', () => {
  let root = '';
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('creates the issue worktree once, runs setup and verify with PORT, and diffs against the base', async () => {
    root = mkdtempSync(join(tmpdir(), 'factory-git-'));
    const path = join(root, 'api');
    const sh = (cmd: string, cwd = root) => exec('sh', ['-c', cmd], { cwd });
    await sh(`git init -q -b main api && cd api && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m init`);
    const repo = { id: 'api', github: 'o/api', path, base_branch: 'main', setup: ['echo "$PORT" > port.txt'], verify: ['test "$PORT" = 4007'], ci: 'required' as const };
    const issue = { number: 7, title: 'feat: Add orders', body: '', author: 'a', labels: [], createdAt: '', comments: [] };
    const workspace = new GitWorkspace(exec);

    const run = await workspace.prepare(issue, repo);
    expect(run).toEqual({ id: 'api', worktree: `${path}-worktrees/issue-7-port-4007`, branch: 'feat/issue-7-add-orders', port: 4007, prUrl: null });
    expect(readFileSync(join(run.worktree, 'port.txt'), 'utf8').trim()).toBe('4007');
    expect(await workspace.prepare(issue, repo)).toEqual(run);

    expect(await workspace.verify(run, repo)).toMatchObject({ passed: true });
    expect(await workspace.verify(run, { ...repo, verify: ['exit 3'] })).toMatchObject({ passed: false });

    expect(await workspace.diff(run, repo)).toBe('');
    await sh(`echo x > new.txt && git add new.txt && git -c user.email=t@t -c user.name=t commit -q -m change`, run.worktree);
    expect(await workspace.diff(run, repo)).toContain('new.txt');
  });

  it('keeps the branch the worktree is on when the issue title changes', async () => {
    root = mkdtempSync(join(tmpdir(), 'factory-git-'));
    const path = join(root, 'api');
    await exec('sh', ['-c', 'git init -q -b main api && cd api && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m init'], { cwd: root });
    const repo = { id: 'api', github: 'o/api', path, base_branch: 'main', setup: [], verify: [], ci: 'required' as const };
    const issue = { number: 7, title: 'feat: Add orders', body: '', author: 'a', labels: [], createdAt: '', comments: [] };
    const workspace = new GitWorkspace(exec);
    await workspace.prepare(issue, repo);

    const again = await workspace.prepare({ ...issue, title: 'feat: Add orders and refunds' }, repo);

    expect(again.branch).toBe('feat/issue-7-add-orders');
  });

  it('runs setup again on an existing worktree whose setup did not finish, and only then', async () => {
    root = mkdtempSync(join(tmpdir(), 'factory-git-'));
    const path = join(root, 'api');
    await exec('sh', ['-c', 'git init -q -b main api && cd api && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m init'], { cwd: root });
    const issue = { number: 7, title: 'feat: Add orders', body: '', author: 'a', labels: [], createdAt: '', comments: [] };
    const repo = { id: 'api', github: 'o/api', path, base_branch: 'main', setup: ['echo half > half.txt', 'exit 1'], verify: [], ci: 'required' as const };
    const workspace = new GitWorkspace(exec);
    await expect(workspace.prepare(issue, repo)).rejects.toThrow('setup command failed');

    const run = await workspace.prepare(issue, { ...repo, setup: ['echo done > done.txt'] });
    expect(readFileSync(join(run.worktree, 'done.txt'), 'utf8').trim()).toBe('done');

    // Setup finished: a later prepare does not run it again.
    await expect(workspace.prepare(issue, { ...repo, setup: ['exit 1'] })).resolves.toEqual(run);
  });

  it('lists files changed or added since setup and not committed, never what setup itself left', async () => {
    root = mkdtempSync(join(tmpdir(), 'factory-git-'));
    const path = join(root, 'api');
    const sh = (cmd: string, cwd = root) => exec('sh', ['-c', cmd], { cwd });
    const commit = 'git -c user.email=t@t -c user.name=t commit -q';
    await sh(`git init -q -b main api && cd api && echo a > a.txt && git add a.txt && ${commit} -m init`);
    const issue = { number: 7, title: 'feat: Add orders', body: '', author: 'a', labels: [], createdAt: '', comments: [] };
    const repo = { id: 'api', github: 'o/api', path, base_branch: 'main', setup: ['echo secret > .env.test'], verify: [], ci: 'required' as const };
    const workspace = new GitWorkspace(exec);
    const run = await workspace.prepare(issue, repo);
    expect(await workspace.uncommitted(run)).toEqual([]);

    await sh('echo b >> a.txt && mkdir -p src && echo y > src/new.ts', run.worktree);
    expect((await workspace.uncommitted(run)).sort()).toEqual(['a.txt', 'src/new.ts']);

    await sh(`git add a.txt src/new.ts && ${commit} -m change`, run.worktree);
    expect(await workspace.uncommitted(run)).toEqual([]);
  });

  it('reads renamed and oddly named paths exactly, and ignores what verify itself writes', async () => {
    root = mkdtempSync(join(tmpdir(), 'factory-git-'));
    const path = join(root, 'api');
    const sh = (cmd: string, cwd = root) => exec('sh', ['-c', cmd], { cwd });
    await sh('git init -q -b main api && cd api && echo a > a.txt && git add a.txt && git -c user.email=t@t -c user.name=t commit -q -m init');
    const issue = { number: 7, title: 'feat: Add orders', body: '', author: 'a', labels: [], createdAt: '', comments: [] };
    const repo = { id: 'api', github: 'o/api', path, base_branch: 'main', setup: [], verify: ['mkdir -p coverage && echo 90 > coverage/summary.txt'], ci: 'required' as const };
    const workspace = new GitWorkspace(exec);
    const run = await workspace.prepare(issue, repo);

    await sh('git mv a.txt b.txt && echo y > "pedido número 1.ts"', run.worktree);
    await workspace.verify(run, repo);

    expect((await workspace.uncommitted(run)).sort()).toEqual(['b.txt', 'pedido número 1.ts']);

    await sh(`git -c user.email=t@t -c user.name=t commit -q -m rename && mv b.txt c.txt && git add -N c.txt`, run.worktree);
    expect((await workspace.uncommitted(run)).sort()).toEqual(['c.txt', 'pedido número 1.ts']);
  });
});

// True once the process is gone (a killed child may linger briefly as a zombie).
async function gone(pid: number): Promise<boolean> {
  for (let i = 0; i < 40; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

describe('exec', () => {
  it('returns when the command exits even if a background child keeps its output open, and kills that child', async () => {
    const started = Date.now();

    const out = await exec('sh', ['-c', 'sleep 30 & echo $!']);

    expect(Date.now() - started).toBeLessThan(4000);
    expect(out).toMatchObject({ code: 0, timedOut: false });
    expect(await gone(Number(out.stdout.trim()))).toBe(true);
  });

  it('kills the whole process group on timeout', async () => {
    const started = Date.now();

    const out = await exec('sh', ['-c', 'sleep 30 & echo $!; wait'], { timeoutMs: 200 });

    expect(out.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(4000);
    expect(await gone(Number(out.stdout.trim()))).toBe(true);
  });

  it('does not report a timeout for a command that already exited', async () => {
    const out = await exec('sh', ['-c', 'sleep 9 & echo ok; exit 0'], { timeoutMs: 500 });

    expect(out).toMatchObject({ code: 0, stdout: 'ok\n', timedOut: false });
  });

  it('keeps the output and exit code of a command that leaves nothing behind', async () => {
    expect(await exec('sh', ['-c', 'echo out; echo err >&2; exit 3'])).toEqual({ code: 3, stdout: 'out\n', stderr: 'err\n', timedOut: false });
  });
});

describe('GitWorkspace.ciStatus', () => {
  const url = 'https://github.com/o/api/pull/5';

  it('reads the merge state and reports no check as none, never as success', async () => {
    const execFn = fakeExec([{ stdout: 'CONFLICTING\n' }, { code: 1, stderr: "no checks reported on the 'feat/x' branch" }]);

    expect(await new GitWorkspace(execFn).ciStatus(url)).toEqual({ mergeable: 'no', checks: 'none' });
    expect(execFn.calls[0]).toMatchObject({ command: 'gh', args: ['pr', 'view', url, '--json', 'mergeable', '--jq', '.mergeable'] });
  });

  it('maps the check buckets, and an unreadable answer to pending', async () => {
    const status = (view: string, checks: Partial<ExecResult>) => new GitWorkspace(fakeExec([{ stdout: view }, checks])).ciStatus(url);

    expect(await status('MERGEABLE\n', { stdout: 'pass\nfail\n' })).toEqual({ mergeable: 'yes', checks: 'failure' });
    expect(await status('MERGEABLE\n', { code: 8, stdout: 'pass\npending\n' })).toEqual({ mergeable: 'yes', checks: 'pending' });
    expect(await status('MERGEABLE\n', { stdout: 'pass\nskipping\n' })).toEqual({ mergeable: 'yes', checks: 'success' });
    expect(await status('UNKNOWN\n', { code: 1, stderr: 'HTTP 502' })).toEqual({ mergeable: 'unknown', checks: 'pending' });
  });

  it('fetches the base branch into the worktree before a conflict goes to the agent', async () => {
    const execFn = fakeExec([]);
    const run = { id: 'api', worktree: '/w', branch: 'feat/x', port: 4001, prUrl: url };

    await new GitWorkspace(execFn).refreshBase(run, { id: 'api', github: 'o/api', path: '/p', base_branch: 'develop', setup: [], verify: [], ci: 'required' });

    expect(execFn.calls[0]).toMatchObject({ command: 'git', args: ['-C', '/w', 'fetch', 'origin', 'develop'] });
  });
});

describe('GitWorkspace.ciFailures', () => {
  it('lists only the failing checks, with the tail of their failed GitHub Actions log', async () => {
    const execFn = fakeExec([
      {
        stdout: JSON.stringify([
          { name: 'unit', bucket: 'fail', link: 'https://github.com/o/api/actions/runs/11/job/22' },
          { name: 'lint', bucket: 'pass', link: 'https://github.com/o/api/actions/runs/11/job/23' },
          { name: 'preview', bucket: 'fail', link: 'https://vercel.com/o/api/abc' },
        ]),
      },
      { stdout: 'orders.spec.ts expected 200, got 500' },
    ]);

    const out = await new GitWorkspace(execFn).ciFailures('https://github.com/o/api/pull/5');

    expect(execFn.calls[0]).toMatchObject({ command: 'gh', args: ['pr', 'checks', 'https://github.com/o/api/pull/5', '--json', 'name,bucket,link'] });
    expect(execFn.calls[1]).toMatchObject({ command: 'gh', args: ['run', 'view', '--job', '22', '--log-failed', '-R', 'o/api'] });
    expect(execFn.calls).toHaveLength(2);
    expect(out).toContain('expected 200, got 500');
    expect(out).toContain('https://vercel.com/o/api/abc');
    expect(out).not.toContain('lint');
  });

  it('keeps the report under a fixed size however many checks fail, still naming every check', async () => {
    const checks = Array.from({ length: 30 }, (_, i) => ({ name: `job-${i}`, bucket: 'fail', link: `https://github.com/o/api/actions/runs/1/job/${i}` }));
    const execFn = fakeExec([{ stdout: JSON.stringify(checks) }, ...checks.map(() => ({ stdout: 'x'.repeat(9000) }))]);

    const out = await new GitWorkspace(execFn).ciFailures('https://github.com/o/api/pull/5');

    expect(out.length).toBeLessThanOrEqual(16_000);
    expect(out).toContain('job-29');
  });
});

describe('slugify', () => {
  it('drops the conventional prefix and accents', () => {
    expect(slugify('feat(api): Añadir pagos con tarjeta')).toBe('anadir-pagos-con-tarjeta');
  });
});

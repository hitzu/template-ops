import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { inspectRepo } from '../src/adapters/fs/repo-inspector';
import { exec } from '../src/adapters/shell';
import { suggestRepo, type RepoFacts } from '../src/application/onboarding';

const facts = (overrides: Partial<RepoFacts> = {}): RepoFacts => ({
  path: '/src/api',
  isGitRepo: true,
  github: 'org/api',
  defaultBranch: 'main',
  lockfiles: ['pnpm-lock.yaml'],
  nodeVersionFile: '.nvmrc',
  scripts: { lint: 'eslint .', test: 'vitest run', build: 'tsc', dev: 'nest start' },
  envExamples: ['.env.example'],
  hasSystemYaml: false,
  agentDocs: ['CLAUDE.md'],
  docs: ['docs/architecture.md'],
  uncommittedChanges: 0,
  hasCiWorkflows: true,
  ...overrides,
});

describe('suggestRepo', () => {
  it('proposes setup and verify commands from the lockfile and the scripts that exist', () => {
    const suggestion = suggestRepo(facts());

    expect(suggestion.config).toEqual({
      id: 'api',
      github: 'org/api',
      path: '/src/api',
      base_branch: 'main',
      setup: ['pnpm install --frozen-lockfile'],
      verify: ['pnpm run lint', 'pnpm run test', 'pnpm run build'],
      ci: 'required',
    });
  });

  it('proposes ci: none for a repository without workflows, and says so', () => {
    const suggestion = suggestRepo(facts({ hasCiWorkflows: false }));

    expect(suggestion.config?.ci).toBe('none');
    expect(suggestion.concerns.join('\n')).toMatch(/ci: none/);
  });

  it('lists what does not make sense instead of guessing', () => {
    const { concerns } = suggestRepo(
      facts({ github: null, lockfiles: ['yarn.lock', 'package-lock.json'], scripts: { dev: 'next dev' }, uncommittedChanges: 3 }),
    );

    expect(concerns.join('\n')).toMatch(/no GitHub remote/);
    expect(concerns.join('\n')).toMatch(/several lockfiles/);
    expect(concerns.join('\n')).toMatch(/no test script/);
    expect(concerns.join('\n')).toMatch(/3 uncommitted/);
    expect(concerns.join('\n')).toMatch(/system.yaml/);
  });

  it('refuses to propose commands for a folder that is not a git repository', () => {
    const suggestion = suggestRepo(facts({ isGitRepo: false }));

    expect(suggestion.config).toBeNull();
    expect(suggestion.concerns[0]).toMatch(/not a git repository/);
  });
});

describe('inspectRepo (real files)', () => {
  let root = '';
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('reads the facts without reading the content of env files', async () => {
    root = mkdtempSync(join(tmpdir(), 'factory-inspect-'));
    const path = join(root, 'shop-api');
    mkdirSync(join(path, 'docs'), { recursive: true });
    await exec('git', ['init', '-q', '-b', 'main', path]);
    await exec('git', ['-C', path, 'remote', 'add', 'origin', 'git@github.com:acme/shop-api.git']);
    writeFileSync(join(path, 'package.json'), JSON.stringify({ scripts: { test: 'jest' } }));
    writeFileSync(join(path, 'yarn.lock'), '');
    writeFileSync(join(path, '.env.example'), 'SECRET=never-read');
    writeFileSync(join(path, 'docs', 'flows.md'), '# flows');
    mkdirSync(join(path, '.github', 'workflows'), { recursive: true });
    writeFileSync(join(path, '.github', 'workflows', 'ci.yml'), 'on: pull_request');

    const result = await inspectRepo(exec, path);

    expect(result).toMatchObject({
      isGitRepo: true,
      github: 'acme/shop-api',
      lockfiles: ['yarn.lock'],
      scripts: { test: 'jest' },
      envExamples: ['.env.example'],
      docs: ['docs/flows.md'],
      hasSystemYaml: false,
      hasCiWorkflows: true,
    });
    expect(JSON.stringify(result)).not.toContain('never-read');
  });
});

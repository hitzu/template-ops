// Composition root. Usage (from runner/):
//   pnpm runner tick     one unit of work, then exit (what the scheduler calls)
//   pnpm runner status   which issues the runner sees and in which state; changes nothing
//   pnpm runner config   validate factory.yaml and print the resolved config
//   pnpm runner pause [--all] [reason]   stop ticks for this project (or every project)
//   pnpm runner resume [--all]           start them again
//   pnpm runner inspect <path...>        onboarding: repository facts, proposed config, concerns (no factory.yaml needed)
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { constants, homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { ClaudeCodeAgent } from './adapters/agents/claude-code';
import { CodexAgent } from './adapters/agents/codex';
import { FileLock } from './adapters/fs/file-lock';
import { FilePause } from './adapters/fs/file-pause';
import { inspectRepo } from './adapters/fs/repo-inspector';
import { suggestRepo } from './application/onboarding';
import { FileContextSource, FilePromptStore } from './adapters/fs/ops-files';
import { GentleRiskAssessor, NoRiskAssessor } from './adapters/gentle/risk-assessor';
import { GitWorkspace } from './adapters/git/git-workspace';
import { GhIssueTracker } from './adapters/github/gh-tracker';
import { exec, shutdown } from './adapters/shell';
import { FallbackAgentRunner } from './application/agent-fallback';
import { parseConfig, type GentleAssignments } from './application/config';
import { tick } from './application/tick';
import type { FactoryConfig } from './domain/config';
import type { AgentRunner } from './domain/interfaces';
import { PICK_ORDER, stateOf } from './domain/state';

const opsRoot = process.env.FACTORY_OPS_ROOT ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// gentle-ai per-role Claude models, when gentle-ai is installed on this machine.
function gentleAssignments(): GentleAssignments {
  const file = process.env.GENTLE_AI_STATE ?? join(homedir(), '.gentle-ai', 'state.json');
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')).claude_phase_assignments ?? {};
  } catch {
    return {};
  }
}

function loadConfig(): FactoryConfig {
  const file = process.env.FACTORY_CONFIG ?? join(opsRoot, 'factory.yaml');
  if (!existsSync(file)) throw new Error(`${file} not found. Copy factory.example.yaml to factory.yaml and fill it.`);
  return parseConfig(parse(readFileSync(file, 'utf8')), homedir(), gentleAssignments());
}

function logger(config: FactoryConfig) {
  mkdirSync(config.state_dir, { recursive: true });
  const file = join(config.state_dir, 'runner.log');
  return (message: string) => {
    const line = `${new Date().toISOString()} ${message}`;
    console.error(line);
    appendFileSync(file, `${line}\n`);
  };
}

function agents(config: FactoryConfig): AgentRunner {
  const timeoutMs = config.agents.timeout_minutes * 60_000;
  const byName: Record<string, AgentRunner> = {
    claude: new ClaudeCodeAgent(config.agents.claude, timeoutMs, exec),
    codex: new CodexAgent(config.agents.codex, timeoutMs, exec),
  };
  return new FallbackAgentRunner(config.agents.providers.map((name) => byName[name]!));
}

async function main(command: string | undefined, rest: string[]): Promise<number> {
  // Onboarding runs before factory.yaml exists.
  if (command === 'inspect') {
    if (rest.length === 0) {
      console.error('Usage: pnpm runner inspect <repo-path> [...]');
      return 2;
    }
    const result = [];
    for (const path of rest) {
      const facts = await inspectRepo(exec, resolve(path.replace(/^~\//, `${homedir()}/`)));
      result.push({ facts, ...suggestRepo(facts) });
    }
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  const config = loadConfig();
  const tracker = new GhIssueTracker(config.issues_repo, exec);
  const pause = new FilePause(config.state_dir, process.env.FACTORY_HOME ?? join(homedir(), '.factory'));

  if (command === 'config') {
    console.log(JSON.stringify(config, null, 2));
    return 0;
  }

  if (command === 'pause' || command === 'resume') {
    const scope = rest.includes('--all') ? 'all' : 'project';
    if (command === 'pause') pause.pause(scope, rest.filter((a) => a !== '--all').join(' '));
    else pause.resume(scope);
    console.log(`${scope === 'all' ? 'all projects' : config.project}: ${command === 'pause' ? 'paused' : 'resumed'}`);
    const still = await pause.pausedReason();
    if (command === 'resume' && still) console.log(`still paused: ${still}`);
    return 0;
  }

  if (command === 'status') {
    const paused = await pause.pausedReason();
    console.log(paused ? `PAUSED: ${paused}` : 'running');
    for (const issue of await tracker.listByLabels(PICK_ORDER)) {
      console.log(`#${issue.number}\t${stateOf(issue.labels) ?? 'ambiguous'}\t${issue.title}`);
    }
    return 0;
  }

  if (command === 'tick') {
    const result = await tick({
      config,
      tracker,
      agent: agents(config),
      workspace: new GitWorkspace(exec),
      lock: new FileLock(join(config.state_dir, 'runner.lock')),
      pause,
      risk: config.review.risk_assessment === 'off' ? new NoRiskAssessor() : new GentleRiskAssessor(exec),
      prompts: new FilePromptStore(opsRoot),
      context: new FileContextSource(opsRoot, config.repos),
      opsRoot,
      now: () => new Date().toISOString(),
      log: logger(config),
    });
    console.log(JSON.stringify(result));
    return 0;
  }

  console.error('Usage: pnpm runner <tick|status|config|pause [--all] [reason]|resume [--all]|inspect <repo-path...>>');
  return 2;
}

// Commands run in their own process groups, out of reach of a Ctrl-C or of
// launchd stopping the job; take them down with the runner.
let stopped = false;
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    if (stopped) return;
    stopped = true;
    void shutdown().then(() => process.exit(128 + constants.signals[signal]));
  });
}

main(process.argv[2], process.argv.slice(3)).then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);

// AgentRunner over `codex exec` with an output schema. Read-only steps run in
// the read-only sandbox; writable steps may write only in the issue worktrees.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CodexConfig } from '../../domain/config';
import type { AgentRequest, AgentResult, AgentRunner } from '../../domain/interfaces';
import type { Exec } from '../shell';
import { looksLikeQuota } from './quota';

export class CodexAgent implements AgentRunner {
  readonly name = 'codex';

  constructor(
    private readonly config: CodexConfig,
    private readonly timeoutMs: number,
    private readonly execFn: Exec,
  ) {}

  args(request: AgentRequest, schemaFile: string, outFile: string): string[] {
    const args = [
      'exec',
      '--model', this.config.models[request.step],
      '-C', request.cwd,
      '-s', request.writable ? 'workspace-write' : 'read-only',
      '--output-schema', schemaFile,
      '-o', outFile,
      '--skip-git-repo-check',
    ];
    if (request.writable) for (const dir of request.extraDirs) args.push('--add-dir', dir);
    args.push('-');
    return args;
  }

  async run(request: AgentRequest): Promise<AgentResult> {
    const dir = mkdtempSync(join(tmpdir(), 'factory-codex-'));
    try {
      const schemaFile = join(dir, 'schema.json');
      const outFile = join(dir, 'answer.json');
      writeFileSync(schemaFile, JSON.stringify(request.schema));
      const out = await this.execFn('codex', this.args(request, schemaFile, outFile), {
        input: request.prompt,
        timeoutMs: this.timeoutMs,
      });
      if (out.timedOut) return { ok: false, provider: this.name, kind: 'timeout', message: `no answer after ${this.timeoutMs / 60_000} min` };
      if (out.code !== 0) {
        const message = (out.stderr || out.stdout).trim().slice(-1000);
        return { ok: false, provider: this.name, kind: looksLikeQuota(message) ? 'quota' : 'error', message };
      }
      try {
        return { ok: true, provider: this.name, output: JSON.parse(readFileSync(outFile, 'utf8')) };
      } catch {
        return { ok: false, provider: this.name, kind: 'error', message: 'the last message is not valid JSON' };
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

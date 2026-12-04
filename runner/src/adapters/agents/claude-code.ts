// AgentRunner over the Claude Code CLI in print mode with structured output.
// Tools outside the configured list are denied (permission mode dontAsk).
import type { ClaudeConfig } from '../../domain/config';
import type { AgentRequest, AgentResult, AgentRunner } from '../../domain/interfaces';
import type { Exec } from '../shell';
import { looksLikeQuota } from './quota';

export class ClaudeCodeAgent implements AgentRunner {
  readonly name = 'claude';

  constructor(
    private readonly config: ClaudeConfig,
    private readonly timeoutMs: number,
    private readonly execFn: Exec,
  ) {}

  args(request: AgentRequest): string[] {
    const tools = request.writable ? this.config.write_tools : this.config.read_only_tools;
    const args = [
      '-p',
      '--output-format', 'json',
      '--json-schema', JSON.stringify(request.schema),
      '--model', this.config.models[request.step],
      '--permission-mode', 'dontAsk',
      '--allowedTools', tools.join(','),
    ];
    for (const dir of request.extraDirs) args.push('--add-dir', dir);
    return args;
  }

  async run(request: AgentRequest): Promise<AgentResult> {
    const out = await this.execFn('claude', this.args(request), {
      cwd: request.cwd,
      input: request.prompt,
      timeoutMs: this.timeoutMs,
    });
    if (out.timedOut) return { ok: false, provider: this.name, kind: 'timeout', message: `no answer after ${this.timeoutMs / 60_000} min` };

    let parsed: { is_error?: boolean; subtype?: string; result?: string; structured_output?: unknown } | null = null;
    try {
      parsed = JSON.parse(out.stdout);
    } catch {
      parsed = null;
    }
    if (out.code !== 0 || !parsed || parsed.is_error || parsed.subtype !== 'success') {
      const message = (parsed?.result ?? (out.stderr || out.stdout)).toString().trim().slice(0, 1000);
      return { ok: false, provider: this.name, kind: looksLikeQuota(message) ? 'quota' : 'error', message };
    }
    if (parsed.structured_output === undefined) {
      return { ok: false, provider: this.name, kind: 'error', message: 'no structured output in the answer' };
    }
    return { ok: true, provider: this.name, output: parsed.structured_output };
  }
}

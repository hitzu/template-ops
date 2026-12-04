import type { AgentRequest, AgentResult, AgentRunner } from '../domain/interfaces';

// Tries providers in order and moves to the next one only when a provider
// reports quota exhaustion. Any other failure is returned as is.
export class FallbackAgentRunner implements AgentRunner {
  readonly name: string;

  constructor(private readonly providers: AgentRunner[]) {
    if (providers.length === 0) throw new Error('At least one agent provider is required');
    this.name = providers.map((p) => p.name).join('>');
  }

  async run(request: AgentRequest): Promise<AgentResult> {
    let last: AgentResult | null = null;
    for (const provider of this.providers) {
      last = await provider.run(request);
      if (last.ok || last.kind !== 'quota') return last;
    }
    return last as AgentResult;
  }
}

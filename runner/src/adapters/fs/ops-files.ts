// Prompts and planning context read from the operations repository.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { RepoConfig } from '../../domain/config';
import type { AgentStep, ContextSource, PromptStore } from '../../domain/interfaces';

const MAX_CONTEXT_CHARS = 120_000;

function markdownFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return markdownFiles(path);
    return name.endsWith('.md') ? [path] : [];
  });
}

export class FilePromptStore implements PromptStore {
  constructor(private readonly opsRoot: string) {}

  async load(step: AgentStep): Promise<string> {
    return readFileSync(join(this.opsRoot, 'prompts', `${step}.md`), 'utf8');
  }
}

// The brain plus every product repository's system.yaml, capped in size.
export class FileContextSource implements ContextSource {
  constructor(
    private readonly opsRoot: string,
    private readonly repos: RepoConfig[],
  ) {}

  async planning(): Promise<string> {
    const parts: string[] = [];
    for (const file of markdownFiles(join(this.opsRoot, 'brain')).sort()) {
      parts.push(`--- brain/${relative(join(this.opsRoot, 'brain'), file)}\n${readFileSync(file, 'utf8')}`);
    }
    for (const repo of this.repos) {
      const file = join(repo.path, 'system.yaml');
      parts.push(`--- ${repo.id}/system.yaml\n${existsSync(file) ? readFileSync(file, 'utf8') : '(missing)'}`);
    }
    const text = parts.join('\n\n');
    return text.length > MAX_CONTEXT_CHARS ? `${text.slice(0, MAX_CONTEXT_CHARS)}\n\n(context truncated)` : text;
  }
}

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The variables each handler renders. A placeholder outside this list would
// reach the agent as literal {{text}}.
const RENDERED: Record<string, string[]> = {
  plan: ['issue', 'repos', 'context', 'previous_plan'],
  implement: ['issue', 'decisions', 'guides', 'worktrees', 'failures'],
  fix: ['issue', 'decisions', 'guides', 'worktrees', 'failures'],
  review: ['issue', 'decisions', 'guides', 'diff', 'risk'],
};

describe('shipped prompts', () => {
  for (const [step, vars] of Object.entries(RENDERED)) {
    it(`${step}.md uses only variables its handler renders, including the issue`, () => {
      const text = readFileSync(join(__dirname, '..', '..', 'prompts', `${step}.md`), 'utf8');
      const used = [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);

      expect(used.filter((v) => !vars.includes(v!))).toEqual([]);
      expect(used).toContain('issue');
    });
  }
});

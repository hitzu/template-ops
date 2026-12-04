// IssueTracker over the gh CLI, using the account gh is logged in with.
import type { IssueTracker } from '../../domain/interfaces';
import type { Issue } from '../../domain/issue';
import { STATES, type State } from '../../domain/state';
import { run, type Exec } from '../shell';

interface GhIssue {
  number: number;
  title: string;
  body: string;
  createdAt: string;
  author: { login: string } | null;
  labels: { name: string }[];
  comments: { author: { login: string } | null; body: string; createdAt: string }[];
}

const RECORD_MARKER = '<!-- factory:record ';

export class GhIssueTracker implements IssueTracker {
  private login: string | null = null;

  constructor(
    private readonly repo: string,
    private readonly execFn: Exec,
  ) {}

  private gh(args: string[], input?: string): Promise<string> {
    return run(this.execFn, 'gh', args, { input });
  }

  async whoami(): Promise<string> {
    this.login ??= (await this.gh(['api', 'user', '--jq', '.login'])).trim();
    return this.login;
  }

  // gh --label is AND; the runner needs OR, so it queries one label at a time.
  async listByLabels(labels: readonly string[]): Promise<Issue[]> {
    const byNumber = new Map<number, Issue>();
    for (const label of labels) {
      const out = await this.gh([
        'issue', 'list', '-R', this.repo, '--state', 'open', '--label', label, '--limit', '100',
        '--json', 'number,title,body,createdAt,author,labels,comments',
      ]);
      for (const raw of JSON.parse(out) as GhIssue[]) {
        byNumber.set(raw.number, {
          number: raw.number,
          title: raw.title,
          body: raw.body,
          author: raw.author?.login ?? 'ghost',
          labels: raw.labels.map((l) => l.name),
          createdAt: raw.createdAt,
          comments: raw.comments.map((c) => ({ author: c.author?.login ?? 'ghost', body: c.body, createdAt: c.createdAt })),
        });
      }
    }
    return [...byNumber.values()];
  }

  async setState(issue: number, to: State): Promise<void> {
    const out = await this.gh(['issue', 'view', String(issue), '-R', this.repo, '--json', 'labels', '--jq', '.labels[].name']);
    const stale = out.split('\n').filter((l) => l !== to && (STATES as readonly string[]).includes(l));
    const args = ['issue', 'edit', String(issue), '-R', this.repo, '--add-label', to];
    if (stale.length) args.push('--remove-label', stale.join(','));
    await this.gh(args);
  }

  async comment(issue: number, body: string): Promise<void> {
    await this.gh(['issue', 'comment', String(issue), '-R', this.repo, '--body-file', '-'], body);
  }

  async saveRecord(issue: number, body: string): Promise<void> {
    const self = await this.whoami();
    const ids = await this.gh([
      'api', '--paginate', `repos/${this.repo}/issues/${issue}/comments`,
      '--jq', `.[] | select(.user.login == ${JSON.stringify(self)} and (.body | contains(${JSON.stringify(RECORD_MARKER)}))) | .id`,
    ]);
    const id = ids.split('\n').filter(Boolean).at(-1);
    const payload = JSON.stringify({ body });
    if (id) await this.gh(['api', '-X', 'PATCH', `repos/${this.repo}/issues/comments/${id}`, '--input', '-'], payload);
    else await this.gh(['api', '-X', 'POST', `repos/${this.repo}/issues/${issue}/comments`, '--input', '-'], payload);
  }

  async labelAddedBy(issue: number, label: string): Promise<string | null> {
    const actors = await this.gh([
      'api', '--paginate', `repos/${this.repo}/issues/${issue}/events`,
      '--jq', `.[] | select(.event == "labeled" and .label.name == ${JSON.stringify(label)}) | .actor.login`,
    ]);
    return actors.split('\n').filter(Boolean).at(-1) ?? null;
  }
}

// Pause files: <state_dir>/PAUSED stops one project, <factory home>/PAUSED stops
// every project on this machine. The file content is the reason shown in logs.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PauseSwitch } from '../../domain/interfaces';

export type PauseScope = 'project' | 'all';

export class FilePause implements PauseSwitch {
  constructor(
    private readonly projectDir: string,
    private readonly factoryHome: string,
  ) {}

  private file(scope: PauseScope): string {
    return join(scope === 'all' ? this.factoryHome : this.projectDir, 'PAUSED');
  }

  async pausedReason(): Promise<string | null> {
    for (const scope of ['all', 'project'] as const) {
      const file = this.file(scope);
      if (existsSync(file)) {
        return readFileSync(file, 'utf8').trim() || (scope === 'all' ? 'all projects paused' : 'project paused');
      }
    }
    return null;
  }

  pause(scope: PauseScope, reason: string): void {
    const file = this.file(scope);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, `${reason}\n`);
  }

  resume(scope: PauseScope): void {
    rmSync(this.file(scope), { force: true });
  }
}

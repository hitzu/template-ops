// One tick at a time per project. A lock left by a dead process is taken over.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Lock } from '../../domain/interfaces';

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export class FileLock implements Lock {
  constructor(private readonly path: string) {}

  async acquire(): Promise<boolean> {
    mkdirSync(dirname(this.path), { recursive: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        writeFileSync(this.path, String(process.pid), { flag: 'wx' });
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        const owner = Number(readFileSync(this.path, 'utf8'));
        if (owner && alive(owner)) return false;
        rmSync(this.path, { force: true });
      }
    }
    return false;
  }

  async release(): Promise<void> {
    try {
      if (Number(readFileSync(this.path, 'utf8')) === process.pid) rmSync(this.path, { force: true });
    } catch {
      // Already gone.
    }
  }
}

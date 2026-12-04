// shutdown() stops the shell module for good, as it does for the runner
// process, so each test loads a fresh copy of the module.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pending = (promise: Promise<unknown>) => Promise.race([promise.then(() => 'settled'), sleep(300).then(() => 'pending')]);

async function freshShell() {
  vi.resetModules();
  return import('../src/adapters/shell');
}

// True once the process is gone (a killed child may linger briefly as a zombie).
async function gone(pid: number): Promise<boolean> {
  for (let i = 0; i < 40; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await sleep(50);
  }
  return false;
}

describe('shutdown', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'factory-shutdown-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('gives running commands SIGTERM to clean up, and never hands their failure back to the tick', async () => {
    const { exec, shutdown } = await freshShell();
    const running = exec('sh', ['-c', `trap 'echo cleaned > "${dir}/term"; exit 1' TERM; sleep 30 & wait`]);
    await sleep(200);

    await shutdown(1000);

    expect(readFileSync(join(dir, 'term'), 'utf8').trim()).toBe('cleaned');
    expect(await pending(running)).toBe('pending');
  });

  it('sends SIGKILL to a command that ignores SIGTERM once the grace period is over', async () => {
    const { exec, shutdown } = await freshShell();
    void exec('sh', ['-c', `trap '' TERM; sleep 30 & echo $! > "${dir}/pid"; wait`]);
    await sleep(200);
    const pid = Number(readFileSync(join(dir, 'pid'), 'utf8'));

    await shutdown(300);

    expect(await gone(pid)).toBe(true);
  });

  it('starts no new command once the runner is stopping', async () => {
    const { exec, shutdown } = await freshShell();
    await shutdown(100);

    const late = exec('sh', ['-c', `touch "${dir}/late"`]);

    expect(await pending(late)).toBe('pending');
    expect(existsSync(join(dir, 'late'))).toBe(false);
  });
});

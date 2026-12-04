import { spawn } from 'node:child_process';

export interface ExecOptions {
  cwd?: string;
  env?: Record<string, string>;
  input?: string;
  timeoutMs?: number;
}

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export type Exec = (command: string, args: string[], options?: ExecOptions) => Promise<ExecResult>;

// After the program exits, how long its output may take to close. A child it
// left behind (a dev server started with `&`) keeps the pipes open forever.
const DRAIN_MS = 1000;
// Between SIGTERM and SIGKILL, on a timeout or when the runner stops.
const KILL_GRACE_MS = 2000;

// Process groups of the commands still running, for shutdown.
const running = new Set<number>();
// Set when the runner stops: the commands it kills then never settle, so the
// tick cannot act on their failure (block an issue) on its way out.
let stopping = false;

function killGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    // The group is already gone.
  }
}

function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Stops every command this process started, with whatever they spawned: SIGTERM
// so tools can clean up (git removes its index.lock), then SIGKILL after the
// grace period. Child groups do not receive the runner's own signals, so the
// CLI calls this on SIGINT, SIGTERM and SIGHUP.
export async function shutdown(graceMs = KILL_GRACE_MS): Promise<void> {
  stopping = true;
  for (const pid of running) killGroup(pid, 'SIGTERM');
  const deadline = Date.now() + graceMs;
  while ([...running].some(groupAlive) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  for (const pid of running) killGroup(pid, 'SIGKILL');
}

// Runs a program without a shell; arguments are never interpolated.
// The program leads its own process group, so it is killed with everything it
// spawned: when it times out, and when it exits leaving children behind.
export const exec: Exec = (command, args, options = {}) =>
  new Promise((resolve, reject) => {
    // A stopping runner starts nothing new: no late comment, push or label.
    if (stopping) return;
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: true,
    });
    const pid = child.pid;
    if (pid) running.add(pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let exited = false;
    let settled = false;
    const timers: NodeJS.Timeout[] = [];
    const settle = () => {
      settled = true;
      timers.forEach(clearTimeout);
      if (pid) {
        // Leftovers of the command. Accepted: if the whole group is already gone,
        // its id could in theory have been reused by a new group in the meantime.
        killGroup(pid, 'SIGKILL');
        running.delete(pid);
      }
    };
    if (options.timeoutMs && pid) {
      timers.push(
        setTimeout(() => {
          // A program that already exited did not time out; the drain handles its leftovers.
          if (exited) return;
          timedOut = true;
          killGroup(pid, 'SIGTERM');
          timers.push(setTimeout(() => killGroup(pid, 'SIGKILL'), KILL_GRACE_MS));
        }, options.timeoutMs),
      );
    }
    const finish = (code: number | null) => {
      if (settled || stopping) return;
      settle();
      child.stdout.destroy();
      child.stderr.destroy();
      resolve({ code: code ?? 1, stdout, stderr, timedOut });
    };
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', (error) => {
      if (settled || stopping) return;
      settle();
      reject(error);
    });
    child.on('exit', (code) => {
      exited = true;
      timers.push(setTimeout(() => finish(code), DRAIN_MS));
    });
    child.on('close', (code) => finish(code));
    child.stdin.end(options.input ?? '');
  });

// Runs and throws with the output when the exit code is not zero.
export async function run(execFn: Exec, command: string, args: string[], options?: ExecOptions): Promise<string> {
  const result = await execFn(command, args, options);
  if (result.code !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.code}): ${(result.stderr || result.stdout).trim()}`);
  }
  return result.stdout;
}

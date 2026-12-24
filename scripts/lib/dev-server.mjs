/**
 * A vite of our own for a driven check, on a port the OS picked.
 *
 * Vite is started directly (`node node_modules/vite/bin/vite.js`) rather than
 * through `npm run dev`. Killing an `npm run` wrapper on Windows leaves the
 * vite child alive holding its port — three orphans were created that way in one
 * session, and one of them served a poisoned cache for forty minutes. No
 * wrapper, no orphan.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SERVER_TIMEOUT_MS = 60_000;

/** Asks the OS for a free port rather than guessing one. */
function freePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolvePort(port));
    });
  });
}

async function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {
      /* not up yet */
    }
    await delay(200);
  }
  return false;
}

export async function startServer() {
  const port = await freePort();
  const url = `http://localhost:${port}/`;

  const child = spawn(
    process.execPath,
    [resolve(PROJECT, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort'],
    { cwd: PROJECT, stdio: 'ignore' },
  );

  const stop = () => {
    if (!child.killed) child.kill();
  };
  // Covers ctrl-C and an exception below, so a failed run cannot leave a server
  // behind either.
  process.once('exit', stop);
  process.once('SIGINT', () => {
    stop();
    process.exit(130);
  });

  if (!(await waitForServer(url, SERVER_TIMEOUT_MS))) {
    stop();
    throw new Error(`vite did not come up on ${url} within ${SERVER_TIMEOUT_MS / 1000}s`);
  }
  return { url, stop };
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const shQuote = (value) => `'${value.replaceAll("'", "'\\''")}'`;

// The bin entry in package.json points at the 100x CLI. A DSH shell normally
// has the DSH installation's directory on PATH, not this package's bin folder.
// Prepend a per-load temporary folder whose 100x command runs the same checked
// out or installed CLI. process.execPath is already the runtime that loaded
// this plugin: Node 22+ when DSH runs on Node, or DSH's bundled Electron Node
// when it runs from the desktop app. ELECTRON_RUN_AS_NODE makes both paths run
// a script as Node instead of opening Electron.
export function installCliShim({ packageRoot, env = process.env, execPath = process.execPath, platform = process.platform, tmpRoot = os.tmpdir() }) {
  const cli = path.join(packageRoot, 'bin', '100x.mjs');
  if (!fs.existsSync(cli)) throw new Error(`100x DSH plugin: CLI entry not found at ${cli}`);

  const dir = fs.mkdtempSync(path.join(tmpRoot, 'dsh-100x-bin-'));
  const restorePath = () => {
    if (previous === undefined) delete env.PATH;
    else env.PATH = previous;
  };
  let previous;
  try {
    if (platform === 'win32') {
      // cmd.exe resolves the bare command name through PATHEXT to 100x.cmd.
      // %* preserves the argument quoting the caller gave the batch file.
      const command = ['@echo off', 'set "ELECTRON_RUN_AS_NODE=1"', `"${execPath}" "${cli}" %*`, ''].join('\r\n');
      fs.writeFileSync(path.join(dir, '100x.cmd'), command);
    } else {
      const command = ['#!/bin/sh', 'export ELECTRON_RUN_AS_NODE=1', `exec ${shQuote(execPath)} ${shQuote(cli)} "$@"`, ''].join('\n');
      const file = path.join(dir, '100x');
      fs.writeFileSync(file, command, { mode: 0o755 });
      fs.chmodSync(file, 0o755);
    }
    previous = env.PATH;
    const separator = platform === 'win32' ? ';' : ':';
    env.PATH = previous ? `${dir}${separator}${previous}` : dir;
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw error;
  }

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    restorePath();
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

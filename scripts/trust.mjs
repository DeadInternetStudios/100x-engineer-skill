#!/usr/bin/env node
// `npm run trust`: the trust checks that CI runs, on this checkout, in one command, so a contributor sees the result before pushing.
//
//   node scripts/trust.mjs [--only skill-lint|audit-status|scorecard]
//
// Each step is the same script CI runs, and this file judges nothing itself. A step that cannot run here (no network for the live audit
// read, no `scorecard` command) is reported as SKIPPED. A skipped step, and an audit read that says NOT VERIFIED, are not a pass, and the headline says how many there were.
// CodeRabbit is not a step: it reviews a pull request, so it exists only there.
//
// Exit 0: every step that ran passed. Exit 1: one failed, or a script exited in a way that means a broken setup. Exit 3: bad usage.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// `unreadable` is the exit code that script uses for "I could not get what I judge" (offline, command missing), as its header says.
export const STEPS = [
  { name: 'skill-lint', script: 'skill-lint.mjs', args: [], unreadable: null },
  { name: 'audit-status', script: 'audit-status.mjs', args: [], unreadable: 2 },
  { name: 'scorecard', script: 'scorecard-gate.mjs', args: ['--mode', 'local'], unreadable: 2 },
];

export const NOT_HERE = 'CodeRabbit reviews pull requests, so it runs only there.';

// Pure. `outcome` is { status, stdout, stderr, error } of one run. Returns { state: 'pass' | 'fail' | 'skipped' | 'unverified', line }.
// `unverified` is a script that exited 0 and said NOT VERIFIED on its first line: its audits are still waiting for skills.sh, so the exit
// code is not the answer and nothing here may call it a pass.
export function classify(step, outcome) {
  const lines = (text) => String(text ?? '').split('\n').filter((line) => line.trim());
  const first = lines(outcome.stdout)[0] ?? '';
  const complaint = lines(outcome.stderr)[0] ?? '';
  if (outcome.error) return { state: 'fail', line: `could not start: ${outcome.error}` };
  if (outcome.status === 0) return /^NOT VERIFIED\b/.test(first) ? { state: 'unverified', line: first } : { state: 'pass', line: first || 'exit 0' };
  if (step.unreadable !== null && outcome.status === step.unreadable) return { state: 'skipped', line: complaint || 'could not be read here' };
  return { state: 'fail', line: first || complaint || `exit ${outcome.status}` };
}

// Pure. `rows` is [{ name, state, line }]. The headline says PASS only when every check ran and passed.
export function headlineOf(rows) {
  const failed = rows.filter((row) => row.state === 'fail').length;
  const open = rows.filter((row) => row.state === 'skipped' || row.state === 'unverified').length;
  if (failed) return `FAIL: ${failed} of ${rows.length} checks failed.`;
  if (open) return `NOT COMPLETE: ${rows.length - open} of ${rows.length} checks passed and ${open} could not be confirmed, because it could not run here or its audits are waiting for skills.sh. Not confirmed is not a pass.`;
  return `PASS: ${rows.length} of ${rows.length} checks passed.`;
}

export function runSteps(steps, { spawn = spawnSync, node = process.execPath, cwd = ROOT, env = process.env } = {}) {
  return steps.map((step) => {
    const run = spawn(node, [path.join(cwd, 'scripts', step.script), ...step.args], { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return { name: step.name, ...classify(step, { status: run.status, stdout: run.stdout, stderr: run.stderr, error: run.error?.message }) };
  });
}

export function parseArgs(args) {
  if (!args.length) return {};
  if (args.length !== 2 || args[0] !== '--only') throw new Error('Usage: node scripts/trust.mjs [--only <step>]');
  if (!STEPS.some((step) => step.name === args[1])) throw new Error(`Unknown step "${args[1]}". Steps: ${STEPS.map((step) => step.name).join(', ')}.`);
  return { only: args[1] };
}

function main(args) {
  let flags;
  try {
    flags = parseArgs(args);
  } catch (error) {
    console.error(error.message);
    return 3;
  }
  const rows = runSteps(flags.only ? STEPS.filter((step) => step.name === flags.only) : STEPS);
  console.log(headlineOf(rows));
  for (const row of rows) console.log(`- ${row.name} [${row.state}] ${row.line}`);
  if (!flags.only) console.log(`- coderabbit: ${NOT_HERE}`);
  return rows.some((row) => row.state === 'fail') ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));

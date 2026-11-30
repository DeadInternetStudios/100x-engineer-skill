// npm run trust: one command for the trust checks CI runs. It judges nothing itself, so these tests pin how it reads each script's exit code
// and that a skipped check never reads as a pass.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { NOT_HERE, STEPS, classify, headlineOf, parseArgs, runSteps, shorten } from '../scripts/trust.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const step = (name) => STEPS.find((item) => item.name === name);

test('exit 0 is a pass and shows the first line the script printed', () => {
  assert.deepEqual(classify(step('audit-status'), { status: 0, stdout: '\nPASS: 3 of 3 required audits pass\nmore' }), { state: 'pass', line: 'PASS: 3 of 3 required audits pass' });
});

test('the exit code a script uses for "could not read" is a skip for the live steps and a failure for skill-lint', () => {
  assert.equal(classify(step('audit-status'), { status: 2, stdout: '', stderr: 'fetch failed\n' }).state, 'skipped');
  assert.equal(classify(step('scorecard'), { status: 2, stdout: '', stderr: 'scorecard could not start\n' }).state, 'skipped');
  assert.equal(classify(step('skill-lint'), { status: 2, stdout: '', stderr: 'x' }).state, 'fail');
});

test('exit 1, exit 3 and a process that did not start are failures', () => {
  for (const name of ['skill-lint', 'audit-status', 'scorecard']) {
    assert.equal(classify(step(name), { status: 1, stdout: 'FAIL: 1 problem' }).state, 'fail');
    assert.equal(classify(step(name), { status: 3, stdout: '', stderr: 'bad usage' }).state, 'fail');
    assert.equal(classify(step(name), { status: null, error: 'spawn ENOENT' }).line, 'could not start: spawn ENOENT');
  }
});

test('an exit 0 with NOT VERIFIED on the first line is not a pass', () => {
  assert.deepEqual(classify(step('audit-status'), { status: 0, stdout: 'NOT VERIFIED: 3 of 3 required audits wait for skills.sh\n' }), { state: 'unverified', line: 'NOT VERIFIED: 3 of 3 required audits wait for skills.sh' });
  assert.equal(classify(step('audit-status'), { status: 0, stdout: 'PASS: 3 of 3 required audits pass\n' }).state, 'pass');
  assert.equal(classify(step('audit-status'), { status: 1, stdout: 'NOT VERIFIED and also broken\n' }).state, 'fail');
});

test('the headline says PASS only when every check ran and passed', () => {
  const row = (state) => ({ name: 'x', state, line: '' });
  assert.match(headlineOf([row('pass'), row('pass')]), /^PASS: 2 of 2/);
  assert.match(headlineOf([row('pass'), row('unverified')]), /^NOT COMPLETE: 1 of 2/);
  assert.match(headlineOf([row('pass'), row('skipped')]), /^NOT COMPLETE: 1 of 2 passed, 1 not confirmed \(could not run here, or waiting for skills\.sh\)\. Not confirmed is not a pass\./);
  assert.match(headlineOf([row('skipped'), row('fail')]), /^FAIL: 1 of 2/);
});

test('each step runs the script CI runs, with the flags CI uses', () => {
  const calls = [];
  const rows = runSteps(STEPS, { node: 'node', cwd: '/repo', spawn: (bin, args) => (calls.push([bin, ...args]), { status: 0, stdout: 'ok\n' }) });
  assert.deepEqual(calls.map((call) => call.slice(1).map((part) => path.basename(part))), [['skill-lint.mjs'], ['audit-status.mjs'], ['scorecard-gate.mjs', '--mode', 'local']]);
  assert.deepEqual(rows.map((item) => item.state), ['pass', 'pass', 'pass']);
  const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(ci, /node scripts\/skill-lint\.mjs/);
  assert.match(ci, /node scripts\/scorecard-gate\.mjs --mode local/);
});

test('flags are strict, and the steps are the ones named in package.json', () => {
  assert.deepEqual(parseArgs([]), {});
  assert.deepEqual(parseArgs(['--only', 'scorecard']), { only: 'scorecard' });
  assert.throws(() => parseArgs(['--only', 'nope']), /Unknown step "nope"/);
  assert.throws(() => parseArgs(['--olny', 'scorecard']), /Usage/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.trust, 'node scripts/trust.mjs');
  assert.match(NOT_HERE, /only there/);
});

test('the real command, run on this checkout for skill-lint alone, exits 0 and prints the headline first', () => {
  const out = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'trust.mjs'), '--only', 'skill-lint'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(out.stdout.split('\n')[0], /^PASS: 1 of 1 checks passed\.$/);
  assert.equal(spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'trust.mjs'), '--only'], { cwd: ROOT, encoding: 'utf8' }).status, 3);
});

test('a row is one screen line, a check can be read in full with --only, and --help exits 0', () => {
  assert.equal(shorten('x'.repeat(110)).length, 110);
  assert.equal(shorten('x'.repeat(300)).length, 110);
  assert.ok(shorten('x'.repeat(300)).endsWith('...'));
  assert.equal(shorten('short'), 'short');
  const all = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'trust.mjs'), '--only', 'skill-lint'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(all.stdout, /skill-lint is a guard for findings scanners reported before/, '--only prints everything the script printed, including its reminder');
  const help = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'trust.mjs'), '--help'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: node scripts\/trust\.mjs \[--only <step>\]\n[\s\S]*Example: node scripts\/trust\.mjs --only audit-status\n$/);
  const classified = classify(step('skill-lint'), { status: 0, stdout: 'skill-lint is a guard.\nok. 6 rules.\n' });
  assert.equal(classified.line, 'ok. 6 rules.', 'skill-lint sums itself up on its last line');
  for (const name of ['audit-status', 'scorecard']) assert.equal(classify(step(name), { status: 0, stdout: 'PASS: a\nmore\n' }).line, 'PASS: a');
});

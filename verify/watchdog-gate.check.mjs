#!/usr/bin/env node
// Property checker for the watchdog gate in lib/watchdog.mjs: `watchdogEnd`, `requireEnd`, `record` and `tickPrompt`.
// A watchdog is a scheduled task that outlives the command, so it may only be made while the owner has chosen an end.
// The model visits every combination of the three things the gate reads, builds each one on disk as the real tool does, and calls the real functions.
//
//   node verify/watchdog-gate.check.mjs gate | record | tick | all
//
//   state          watchdog.mode (schedule, off) x clock file (none, running, passed, damaged, no deadline) x night (none, open, ended, past its end, unreadable plan).
//                  50 states. Nothing else decides the answer.
//   preconditions  `gate`. watchdogEnd says yes in a state when and only when the mode is schedule and the clock is running, or the clock is not damaged and a night is open.
//                  The oracle below is written from the rule in skills/100x/references/watchdog.md, not from the code. requireEnd throws exactly when watchdogEnd says no,
//                  and every refusal names the way out.
//   postconditions `record`. After the command's own two calls, requireEnd and record, a yes state holds a watchdog.json with the id, the interval, the end and who set it,
//                  and a no state holds no file at all.
//   invariants     `tick`. In every state, the tick built from the end says when it ends and who set it, tells the thread to delete the task after that,
//                  and says it gives no new permission. A tick built with no end says so and asks for nothing but a delete.
//   liveness       none. Nothing here waits. What the thread does after the end is text the tick asks for, not something this model can run.
//   assumptions    one run folder, one clock reading (`now`), one night plan. A second night, two watchdogs and a clock that changes while a call runs are not modelled.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'x100-watchdog-model-'));
process.env.X100_HOME = home;
const { watchdogEnd, requireEnd, record, tickPrompt, recordFile } = await import(path.join(here, '..', 'lib', 'watchdog.mjs'));
const { startNight, endNight } = await import(path.join(here, '..', 'lib', 'night.mjs'));

const NOW = new Date('2026-11-29T22:00:00.000Z');
const at = (hours) => new Date(NOW.getTime() + hours * 3600000);
const MODES = ['schedule', 'off'];
const CLOCKS = ['none', 'running', 'passed', 'damaged', 'no-deadline'];
const NIGHTS = ['none', 'open', 'ended', 'past', 'unreadable'];

const CLOCK_END = at(2).toISOString();
const NIGHT_END = at(5).toISOString();

function build(clock, night) {
  const root = fs.mkdtempSync(path.join(home, 'run-'));
  fs.rmSync(path.join(home, 'night'), { recursive: true, force: true });
  fs.mkdirSync(path.join(root, '.100x'), { recursive: true });
  const file = path.join(root, '.100x', 'clock.json');
  if (clock === 'running') fs.writeFileSync(file, JSON.stringify({ setAt: at(-1).toISOString(), deadline: CLOCK_END }));
  if (clock === 'passed') fs.writeFileSync(file, JSON.stringify({ setAt: at(-4).toISOString(), deadline: at(-1).toISOString() }));
  if (clock === 'damaged') fs.writeFileSync(file, '{ not json');
  if (clock === 'no-deadline') fs.writeFileSync(file, JSON.stringify({ setAt: at(-1).toISOString() }));
  const base = path.join(root, 'night-projects');
  const plan = (until, now) => startNight({ briefs: ['a small app'], until, base, now });
  if (night === 'open') plan(NIGHT_END, NOW);
  if (night === 'ended') {
    plan(NIGHT_END, NOW);
    endNight();
  }
  if (night === 'past') plan(at(-0.5).toISOString(), at(-3));
  if (night === 'unreadable') {
    fs.mkdirSync(path.join(home, 'night'), { recursive: true });
    fs.writeFileSync(path.join(home, 'night', 'current'), 'night-broken\n');
    fs.writeFileSync(path.join(home, 'night', 'night-broken.json'), '{ not json');
  }
  return root;
}

// What the rule says, written without the code.
function oracle(mode, clock, night) {
  if (mode === 'off') return { ok: false };
  if (clock === 'running') return { ok: true, until: CLOCK_END, source: 'the clock' };
  if (clock === 'damaged' || clock === 'no-deadline') return { ok: false };
  if (night === 'open') return { ok: true, until: NIGHT_END, source: /^the night night-/ };
  return { ok: false };
}

const states = MODES.flatMap((mode) => CLOCKS.flatMap((clock) => NIGHTS.map((night) => ({ mode, clock, night }))));
const name = ({ mode, clock, night }) => `mode ${mode}, clock ${clock}, night ${night}`;
const config = (mode) => ({ watchdog: { mode, intervalMinutes: 20 } });
const failures = [];
const fail = (property, state, what) => failures.push(`FAIL ${property}. ${name(state)}: ${what}`);

const matches = (want, got) => (want instanceof RegExp ? want.test(got) : want === got);

function gate() {
  for (const state of states) {
    const root = build(state.clock, state.night);
    const want = oracle(state.mode, state.clock, state.night);
    const got = watchdogEnd(root, config(state.mode), NOW);
    if (got.ok !== want.ok) {
      fail('gate', state, `watchdogEnd said ${got.ok ? 'yes' : 'no'}, the rule says ${want.ok ? 'yes' : 'no'}`);
      continue;
    }
    if (want.ok) {
      if (got.until !== want.until) fail('gate', state, `the end is ${got.until}, the rule says ${want.until}`);
      if (!matches(want.source, got.source)) fail('gate', state, `the end was set by "${got.source}"`);
    } else {
      const reason = got.reason ?? '';
      const named = state.mode === 'off' ? /100x-continue/.test(reason) : state.clock === 'damaged' || state.clock === 'no-deadline' ? /clock\.json/.test(reason) : /100x clock set/.test(reason) && /100x night start/.test(reason);
      if (!named) fail('gate', state, `the refusal does not name the way out: ${reason.slice(0, 120)}`);
    }
    let threw = null;
    try {
      requireEnd(root, config(state.mode), NOW);
    } catch (error) {
      threw = error;
    }
    if (Boolean(threw) !== !want.ok) fail('gate', state, `requireEnd ${threw ? 'threw' : 'returned'} where the rule says ${want.ok ? 'yes' : 'no'}`);
    if (threw && !/^No watchdog\./.test(threw.message)) fail('gate', state, `the refusal does not open with "No watchdog.": ${threw.message.slice(0, 80)}`);
  }
  return `${states.length} states, ${states.filter((s) => oracle(s.mode, s.clock, s.night).ok).length} allowed, ${states.filter((s) => !oracle(s.mode, s.clock, s.night).ok).length} refused`;
}

function recorded() {
  for (const state of states) {
    const root = build(state.clock, state.night);
    const want = oracle(state.mode, state.clock, state.night);
    let wrote = false;
    try {
      const end = requireEnd(root, config(state.mode), NOW);
      record(root, 'task-1', 20, end);
      wrote = true;
    } catch {
      wrote = false;
    }
    const exists = fs.existsSync(recordFile(root));
    if (wrote !== want.ok || exists !== want.ok) {
      fail('record', state, `the file ${exists ? 'exists' : 'is missing'} where the rule says ${want.ok ? 'it is written' : 'nothing is written'}`);
      continue;
    }
    if (!want.ok) continue;
    const saved = JSON.parse(fs.readFileSync(recordFile(root), 'utf8'));
    if (saved.scheduledTaskId !== 'task-1' || saved.intervalMinutes !== 20) fail('record', state, 'the id or the interval is wrong');
    if (saved.endsAt !== want.until) fail('record', state, `endsAt is ${saved.endsAt}, the rule says ${want.until}`);
    if (!matches(want.source, saved.endsWith)) fail('record', state, `endsWith is ${saved.endsWith}`);
  }
  return `${states.length} states, a file only where the end is chosen, and it holds the end and who set it`;
}

function tick() {
  const must = (state, text, re, label) => {
    if (!re.test(text)) fail('tick', state, `the tick does not say ${label}`);
  };
  for (const state of states) {
    const root = build(state.clock, state.night);
    const want = oracle(state.mode, state.clock, state.night);
    const text = want.ok ? tickPrompt(root, watchdogEnd(root, config(state.mode), NOW)) : tickPrompt(root, null);
    must(state, text, /no new permission/, 'it gives no new permission');
    must(state, text, /never asks you to install anything/, 'what it never asks');
    if (want.ok) {
      must(state, text, new RegExp(want.until.replace(/[.]/g, '\\.')), 'when it ends');
      must(state, text, /set by (the clock|the night night-)/, 'who set the end');
      must(state, text, /After that moment a tick means one thing only: delete this scheduled task with your app's own tool/, 'to delete the task after the end');
    } else {
      must(state, text, /No end time is recorded for this watchdog\. Delete this scheduled task/, 'that no end is recorded and to delete the task');
    }
  }
  return `${states.length} states, ${states.length * 5} lines checked in the tick`;
}

const which = process.argv[2] ?? 'all';
const parts = { gate, record: recorded, tick };
if (which !== 'all' && !parts[which]) {
  console.error('Usage: node verify/watchdog-gate.check.mjs gate|record|tick|all');
  process.exit(2);
}
const lines = [];
for (const [key, run] of Object.entries(parts)) {
  if (which !== 'all' && which !== key) continue;
  const before = failures.length;
  const detail = run();
  if (failures.length === before) lines.push(`ok ${key}. ${detail}. EXHAUSTIVE over the model`);
}
fs.rmSync(home, { recursive: true, force: true });
for (const line of lines) console.log(line);
for (const line of failures.slice(0, 20)) console.log(line);
if (failures.length > 20) console.log(`FAIL more. ${failures.length - 20} more failing states`);
process.exitCode = failures.length ? 1 : 0;

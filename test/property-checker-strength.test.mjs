import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { cli, ROOT, sandbox } from './helpers.mjs';

// What the property checker asks of a model beyond "does the code agree with it": the values tried, how a refusal fails, and what a step pins.
// Issue 26 and the mutation test at plainreckoner.com found that the example of 0.1.4 passed with seven planted defects in place. These tests
// keep each of those seven shapes failing, and keep the number of defects the old and the new checker catch next to each other.
const CHECKER = path.join(ROOT, 'skills', '100x', 'assets', 'property-checker.mjs');
// The checker as 0.1.4 shipped it, byte for byte (git show v0.1.4:skills/100x/assets/property-checker.mjs). It stays as it was.
const FROZEN = path.join(ROOT, 'test', 'fixtures', 'property-checker-0.1.4.mjs');

const NEW = fs.readFileSync(CHECKER, 'utf8');
const OLD = fs.readFileSync(FROZEN, 'utf8');
const ENGINE_LINE = '// ---- ENGINE.';
const swap = (source, from, to) => {
  assert.ok(source.includes(from), 'the text to change is in the checker: ' + from);
  return source.replace(from, () => to);
};
const cleanEnv = (env = {}) => {
  const copy = { ...process.env, ...env };
  delete copy.NODE_TEST_CONTEXT;
  return copy;
};
function run(box, name, source, { args = [], env = {} } = {}) {
  const file = path.join(box.dir, name + '.mjs');
  fs.writeFileSync(file, source);
  return spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', env: cleanEnv(env) });
}
const failing = (result) => result.stdout.split('\n').filter((line) => line.startsWith('FAIL')).map((line) => line.split('.')[0].replace(/^FAIL {2}/, ''));
const lineOf = (result, name) => result.stdout.split('\n').find((line) => line.startsWith('FAIL  ' + name + '.') || line.startsWith('pass  ' + name + '.')) ?? '';

const GUARD = "  if (!Number.isInteger(amount) || amount < 1) throw new Error('the amount must be a positive whole number');\n";
const WITHOUT_WHOLE = "  if (amount < 1) throw new Error('the amount must be a positive whole number');\n";
const CLOSED = "if (state.status !== 'open') throw new Error('the order is not open');";
const CLOSED_NOOP = "if (state.status !== 'open') return state;";
const STATUS = "status: paid === state.total ? 'paid' : 'open'";
const STATUS_CANCELS = "status: paid === state.total ? 'paid' : 'cancelled'";
const PARAMS = 'params: () => [-1, 0, 0.5, 1, 1.5, 2, 3, 4],';
const STATUS_CLAUSE = "        (before, after) => after.status === (after.paid === after.total ? 'paid' : 'open') || 'the order is paid exactly when nothing is owed',\n";

test('the frozen 0.1.4 checker is the file that shipped, and it says no engine version', () => {
  const box = sandbox();
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(FROZEN)).digest('hex'), '9516b0e4aec2a4c2deda55c49b5d1a19c5d47502ea039d0799a155a3e11a6210', 'the fixture is frozen: it is the old file, and an edit to it would change the old number below');
  const old = run(box, 'old', OLD, { args: ['--json'] });
  assert.equal(old.status, 0, old.stdout);
  assert.equal(JSON.parse(old.stdout).engine, undefined, 'engines before this one carry no version');
  assert.equal(JSON.parse(run(box, 'new', NEW, { args: ['--json'] }).stdout).engine, 2);
  box.cleanup();
});

test('issue 26: deleting the whole-number test of pay passes the checker of 0.1.4 and fails the one that ships now, naming pay(1.5)', () => {
  const box = sandbox();
  const before = run(box, 'old-defect', swap(OLD, GUARD, WITHOUT_WHOLE));
  assert.equal(before.status, 0, 'this is the defect of the issue: nobody tried 1.5, so nothing noticed\n' + before.stdout);
  const after = run(box, 'new-defect', swap(NEW, GUARD, WITHOUT_WHOLE));
  assert.equal(after.status, 1, after.stdout);
  assert.deepEqual(failing(after), ['guard:pay']);
  assert.match(lineOf(after, 'guard:pay'), /^FAIL {2}guard:pay\. the model forbids pay\(1\.5\) but the implementation accepted it and changed the state to \{.*"paid":1\.5/);
  assert.match(after.stdout, /Steps: pay\(1\.5\)\./);
  box.cleanup();
});

test('issue 26 the literal way: with the whole guard line deleted the run ends at once with the value that got through, because a missing guard cannot open an endless search', () => {
  const box = sandbox();
  const started = Date.now();
  const gone = run(box, 'new-gone', swap(NEW, GUARD, ''));
  assert.equal(gone.status, 1, gone.stdout);
  assert.match(lineOf(gone, 'guard:pay'), /^FAIL {2}guard:pay\. the model forbids pay\(-1\) but the implementation accepted it and changed the state to \{.*"paid":-1/);
  assert.match(gone.stdout, /^BOUNDED\. The exploration stopped after following 2000 states that exist only because the code accepted a step the model forbids \(MAX_OFF_MODEL\)\. A pass means nothing was found/m);
  const states = Number(/^Model .*?\. (\d+) states/.exec(gone.stdout)[1]);
  assert.ok(states < 3000, 'it did not run on to the 200000 state limit, which took minutes: ' + states + ' states, ' + (Date.now() - started) + ' ms');
  assert.ok(!failing(gone).includes('values:pay'), 'states the code opened by accepting a forbidden step add no value to what the model was tried with');
  assert.equal(JSON.parse(run(box, 'new-gone-json', swap(NEW, GUARD, ''), { args: ['--json'] }).stdout).stoppedBy.join(), 'off-model', '--json says which limit ended the search');
  const few = run(box, 'new-gone-few', swap(NEW, GUARD, ''), { env: { MAX_OFF_MODEL: '10' } });
  assert.match(few.stdout, /after following 10 states/, 'MAX_OFF_MODEL sets how many are followed');
  assert.ok(Number(/^Model .*?\. (\d+) states/.exec(few.stdout)[1]) < 100);
  assert.equal(JSON.parse(run(box, 'example-json', NEW, { args: ['--json'] }).stdout).stoppedBy.length, 0, 'a search that ends by itself names no limit');
  box.cleanup();
});

test('a long run says on stderr that it is still going, and the answer on stdout is the same with or without those lines', () => {
  const box = sandbox();
  const source = swap(NEW, GUARD, '');
  const talking = run(box, 'talks', source, { env: { PROGRESS_SECONDS: '0.01' } });
  assert.match(talking.stderr, /^still going after \d+ s: visited \d+ of the \d+ states found so far, \d+ transitions$/m);
  const silent = run(box, 'silent', source, { env: { PROGRESS_SECONDS: '0' } });
  assert.equal(silent.stderr, '', 'PROGRESS_SECONDS=0 turns the lines off');
  assert.equal(talking.stdout, silent.stdout);
  assert.equal(run(box, 'example', NEW, { env: { PROGRESS_SECONDS: '0' } }).stderr, '');
  box.cleanup();
});

test('a refusal that quietly hands the state back fails under refuses throw, and keeps passing for a model that says nothing', () => {
  const box = sandbox();
  const noop = swap(NEW, CLOSED, CLOSED_NOOP);
  const strict = run(box, 'noop', noop);
  assert.equal(strict.status, 1, strict.stdout);
  assert.deepEqual(failing(strict), ['guard:pay']);
  assert.match(lineOf(strict, 'guard:pay'), /the model forbids pay\(-?\d(?:\.\d)?\) and expects an error, but the implementation returned the state unchanged/);
  assert.match(strict.stdout, /pass {2}guard:ship\. \d+ enabled and refused cases agree with the implementation, every refusal an error, exhaustive/);

  assert.equal(run(box, 'noop-either', swap(noop, "  refuses: 'throw',\n", '')).status, 0, 'a model that does not say how a refusal fails accepts either, as before');
  assert.equal(run(box, 'noop-old', swap(OLD, CLOSED, CLOSED_NOOP)).status, 0, 'and so did the checker of 0.1.4, which is how four of the seven passed');
  assert.equal(run(box, 'noop-step', swap(noop, '      apply: pay,\n', "      apply: pay,\n      refuses: 'either',\n")).status, 0, 'a step can say either for itself');
  box.cleanup();
});

test('refuses unchanged fails an implementation that raises, and a bad refuses value stops the run with a sentence', () => {
  const box = sandbox();
  const unchanged = run(box, 'unchanged', swap(NEW, "refuses: 'throw',", "refuses: 'unchanged',"));
  assert.equal(unchanged.status, 1, unchanged.stdout);
  assert.match(lineOf(unchanged, 'guard:pay'), /expects the state back as it was, but the implementation raised an error/);
  const bad = run(box, 'bad-refuses', swap(NEW, "refuses: 'throw',", "refuses: 'raise',"));
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^The model cannot be read\.\n {2}refuses on the model is 'throw', 'unchanged' or 'either', and it is "raise"/);
  box.cleanup();
});

test('a part payment that cancels the order fails post:pay in the new example and passes in the 0.1.4 one', () => {
  const box = sandbox();
  assert.equal(run(box, 'status-old', swap(OLD, STATUS, STATUS_CANCELS)).status, 0, 'no postcondition of 0.1.4 named the status of pay');
  const red = run(box, 'status-new', swap(NEW, STATUS, STATUS_CANCELS));
  assert.equal(red.status, 1, red.stdout);
  assert.deepEqual(failing(red), ['post:pay'], 'one failure for one cause: the field is not asked about again when its value was already rejected');
  assert.match(lineOf(red, 'post:pay'), /^FAIL {2}post:pay\. the order is paid exactly when nothing is owed/);
  box.cleanup();
});

test('values:pay names the kinds of value a list leaves out, and a reasoned leavesOut settles it and is printed', () => {
  const box = sandbox();
  const short = run(box, 'values-short', swap(NEW, PARAMS, 'params: () => [1, 2, 3, 4],'));
  assert.equal(short.status, 1, short.stdout);
  assert.deepEqual(failing(short), ['values:pay']);
  assert.match(lineOf(short, 'values:pay'), /pay was tried with \[1,2,3,4\] and the list is missing zero, a negative, a fraction and a value below 1, the least the model allows\. A guard against a value nobody tried is never checked/);
  const fraction = run(box, 'values-fraction', swap(NEW, PARAMS, 'params: () => [-1, 0, 1, 2, 3, 4],'));
  assert.match(lineOf(fraction, 'values:pay'), /the list is missing a fraction\./);
  const past = run(box, 'values-past', swap(NEW, PARAMS, 'params: () => [-1, 0, 0.5, 1, 1.5, 2, 3],'));
  assert.match(lineOf(past, 'values:pay'), /the list is missing a value above 3, the most the model allows/);

  const reason = 'amounts come from a menu of whole numbers, so zero and fractions cannot arrive';
  const left = run(box, 'values-left', swap(NEW, PARAMS, `params: () => [1, 2, 3, 4], leavesOut: '${reason}',`), { args: ['--json'] });
  assert.equal(left.status, 0, left.stdout);
  const json = JSON.parse(left.stdout);
  assert.match(json.checks.find((check) => check.name === 'values:pay').detail, /Some kinds of value are left out on purpose: amounts come from a menu/);
  assert.ok(json.assumptions.includes('pay is not tried with every kind of value: ' + reason), 'the reason is printed with the assumptions');
  box.cleanup();
});

test('pinned:pay names a field that nothing pins and a value that would pass, and each reasoned way out settles it', () => {
  const box = sandbox();
  const loose = swap(NEW, STATUS_CLAUSE, '');
  const red = run(box, 'pinned-missing', loose);
  assert.equal(red.status, 1, red.stdout);
  assert.deepEqual(failing(red), ['pinned:pay']);
  assert.match(lineOf(red, 'pinned:pay'), /^FAIL {2}pinned:pay\. nothing says what status is after pay: after pay\(\d\) status is "\w+" and "\w+" would pass too\. Add a postcondition clause for it, name the field under free with the reason, or write pinned on the step/);
  assert.match(red.stdout, /Steps: pay\(\d\)\./);

  const free = run(box, 'pinned-free', swap(loose, PARAMS, `${PARAMS} free: { status: 'the invariants judge the status, and this step only moves money' },`));
  assert.equal(free.status, 0, free.stdout);
  assert.match(free.stdout, /assumes pay may set status to anything the invariants allow: the invariants judge the status/);
  assert.match(lineOf(free, 'pinned:pay'), /^pass {2}pinned:pay\. paid pinned/);

  const step = run(box, 'pinned-step', swap(loose, PARAMS, `${PARAMS} pinned: 'this step only builds the input that the invariants judge',`));
  assert.equal(step.status, 0, step.stdout);
  assert.match(step.stdout, /assumes pay is not asked which fields it pins: this step only builds the input/);

  const whole = run(box, 'pinned-model', swap(loose, "  refuses: 'throw',\n", "  refuses: 'throw',\n  pinned: 'every step here is judged by the invariants and the liveness lines alone',\n"));
  assert.equal(whole.status, 0, whole.stdout);
  assert.match(whole.stdout, /assumes the model is not asked which fields its steps pin: every step here is judged/);
  assert.match(lineOf(whole, 'pinned:refund'), /left out on purpose/);
  box.cleanup();
});

test('an opt-out with no reason is refused with a sentence that asks for one, and nothing is explored', () => {
  const box = sandbox();
  const cases = [
    ['leaves', swap(NEW, PARAMS, 'params: () => [1, 2, 3, 4], leavesOut: true,'), /the step pay: leavesOut takes a sentence that says why the values are left out/],
    ['pinned', swap(NEW, PARAMS, `${PARAMS} pinned: true,`), /the step pay: pinned takes a sentence that says why the changed fields are not asked about/],
    ['model', swap(NEW, "  refuses: 'throw',\n", "  refuses: 'throw',\n  pinned: false,\n"), /pinned on the model takes a sentence/],
    ['short', swap(NEW, PARAMS, `${PARAMS} pinned: 'skip it',`), /the step pay: pinned takes a sentence/],
    ['free', swap(NEW, PARAMS, `${PARAMS} free: { status: 'x' },`), /the step pay: free is \{ field: 'why' \}, a sentence for each field/],
  ];
  for (const [name, source, message] of cases) {
    const result = run(box, 'bare-' + name, source);
    assert.equal(result.status, 2, name + '\n' + result.stdout + result.stderr);
    assert.match(result.stderr, message, name);
    assert.equal(result.stdout, '', name + ': nothing was explored, so nothing was said about the model');
  }
  box.cleanup();
});

test('a model with every opt-out given a reason exits 0 and prints each reason, so nothing is left out unseen', () => {
  const box = sandbox();
  let source = swap(NEW, PARAMS, `params: () => [1, 2, 3, 4], leavesOut: 'the amounts arrive from a fixed menu of whole numbers',`);
  source = swap(source, "  refuses: 'throw',\n", "  refuses: 'throw',\n  pinned: 'the invariants and the liveness lines judge every step of this order',\n");
  const result = run(box, 'every-opt-out', source, { args: ['--json'] });
  assert.equal(result.status, 0, result.stdout);
  const json = JSON.parse(result.stdout);
  assert.ok(json.checks.every((check) => check.ok));
  assert.ok(json.assumptions.some((line) => line.includes('the amounts arrive from a fixed menu')));
  assert.ok(json.assumptions.some((line) => line.includes('the invariants and the liveness lines judge every step')));
  box.cleanup();
});

test('MAX_PINS says how many transitions of a step the pinned check asks about, and the result says when it asked about fewer than all', () => {
  const box = sandbox();
  const result = run(box, 'few', NEW, { args: ['--json'], env: { MAX_PINS: '1' } });
  assert.equal(result.status, 0, result.stdout);
  assert.match(JSON.parse(result.stdout).checks.find((check) => check.name === 'pinned:pay').detail, /pinned on 1 of \d+ transitions/);
  box.cleanup();
});

test('a project that copies the new engine under an old model meets the new checks, and one that keeps its copy meets nothing new', () => {
  const box = sandbox();
  const upgraded = run(box, 'upgraded', OLD.slice(0, OLD.indexOf(ENGINE_LINE)) + NEW.slice(NEW.indexOf(ENGINE_LINE)));
  assert.equal(upgraded.status, 1, upgraded.stdout);
  assert.deepEqual(failing(upgraded).sort(), ['pinned:cancel', 'pinned:pay', 'pinned:ship', 'values:pay']);
  assert.match(lineOf(upgraded, 'values:pay'), /pay was tried with \[0,1,2,3,4\] and the list is missing a negative and a fraction/);
  assert.match(lineOf(upgraded, 'pinned:pay'), /nothing says what status is after pay/);
  assert.equal(run(box, 'kept', OLD).status, 0, 'the old engine under the old model is as it was');
  box.cleanup();
});

// ---- The planted case. The same single-edit defects, planted by 100x verify mutate in the implementation of each example. ----
function plant(box, name, checker) {
  const source = fs.readFileSync(checker, 'utf8').split('\n');
  const from = source.findIndex((line) => line.startsWith('// ---- The implementation under test')) + 1;
  const to = source.findIndex((line) => line.startsWith('// ---- The model.'));
  assert.ok(from > 0 && to > from, 'the implementation block is found by its header');
  const project = path.join(box.dir, name);
  fs.mkdirSync(path.join(project, 'verify'), { recursive: true });
  fs.copyFileSync(checker, path.join(project, 'verify', 'check.mjs'));
  // The command inherits this environment. A defect that opens an endless set of states stops at 20000 of them and is reported as BOUNDED, which is
  // a failure, instead of running to the 200000 of the default. The model has about 40 states, so nothing that is correct comes near the bound.
  const verify = (...args) => cli(['verify', '--root', project, ...args], { cwd: project, env: { ...box.env, MAX_STATES: '20000' } });
  const add = verify('add', 'order', '--kind', 'precondition', '--property', 'A payment is refused unless the order is open and the amount is a whole number inside what is owed', '--covers', 'verify/check.mjs', '--command', 'node verify/check.mjs', '--level', 'exhaustive');
  assert.equal(add.code, 0, add.err);
  assert.equal(verify('run').code, 0, 'the check is green before anything is planted');
  const result = verify('mutate', 'order', '--file', 'verify/check.mjs', '--lines', `${from}-${to}`, '--jobs', '4', '--timeout', '120', '--json');
  assert.equal(result.code, 0, result.err);
  return JSON.parse(result.out);
}

test('the same 95 planted defects: 77 are caught by the checker of 0.1.4, which misses the three kinds the article found, and all 95 by the one that ships now', { timeout: 1500000 }, () => {
  const box = sandbox();
  const old = plant(box, 'old', FROZEN);
  assert.deepEqual([old.planted, old.killed, old.survived, old.invalid], [95, 77, 18, 0], JSON.stringify(old.defects.filter((d) => d.status === 'survived').map((d) => d.label)));
  const alive = old.defects.filter((defect) => defect.status === 'survived').map((defect) => defect.label);
  assert.ok(alive.includes('operand: delete !Number.isInteger(amount) ||'), 'the value nobody tried: issue 26');
  assert.ok(alive.includes("word: 'open' becomes 'cancelled'"), 'the status no postcondition named: a part payment that cancels the order');
  assert.ok(alive.filter((label) => /^throw: .* becomes return state;$/.test(label)).length >= 4, 'a refusal that hands the state back counted as a refusal, at least four of them');

  const now = plant(box, 'now', CHECKER);
  assert.deepEqual([now.planted, now.killed, now.survived, now.invalid], [95, 95, 0, 0], JSON.stringify(now.defects.filter((d) => d.status === 'survived').map((d) => d.label)));
  assert.equal(now.score, 1);
  box.cleanup();
});

test('the guides name only flags, checks and options that exist, and the line range and numbers they print are the ones measured here', () => {
  const guide = fs.readFileSync(path.join(ROOT, 'skills', '100x', 'references', 'properties.md'), 'utf8');
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'verification.md'), 'utf8');
  const help = cli(['verify', '--help']).out;
  const ticks = (text) => [...text.matchAll(/`([^`\n]+)`/g)].map((hit) => hit[1]);
  const section = (text, heading) => { const at = text.indexOf('\n## ' + heading); assert.ok(at >= 0, heading); const end = text.indexOf('\n## ', at + 4); return text.slice(at, end === -1 ? undefined : end); };

  // Every flag that the sections about the measure put in backticks is in the command's own help.
  const about = section(guide, 'Write the model so that a defect cannot hide') + section(doc, 'What a pass can hide');
  const flags = new Set([...ticks(about), ...about.matchAll(/\$ (100x verify mutate .*)/g)].flatMap((tick) => [...String(Array.isArray(tick) ? tick[1] : tick).matchAll(/--[a-z][a-z-]*/g)].map((hit) => hit[0])));
  assert.ok(flags.size >= 5, 'the guides name the flags of mutate: ' + [...flags].join(' '));
  for (const flag of flags) assert.ok(help.includes(flag + ' ') || help.includes(flag + '\n'), `${flag} is in 100x verify --help`);

  // Every check and option name is one the engine has: the names printed for the example, and the words the model reads.
  const names = JSON.parse(spawnSync(process.execPath, [CHECKER, '--json'], { encoding: 'utf8', env: cleanEnv() }).stdout).checks.map((check) => check.name.split(':')[0]);
  for (const kind of ['values', 'pinned', 'guard']) {
    assert.ok(names.includes(kind), `the example prints ${kind}:<step>`);
    assert.ok(guide.includes('`' + kind + ':<step>`'), `the guide names ${kind}:<step>`);
  }
  for (const option of ['leavesOut', 'free', 'pinned', 'refuses', 'params', 'post']) assert.ok(NEW.includes(option) && guide.includes('`' + option), `${option} is read by the engine and named in the guide`);
  for (const style of ["'throw'", "'unchanged'"]) assert.ok(NEW.includes(style) && guide.includes(style), `${style} is a refusal style of the engine`);

  // The line range of the command in the guide is the implementation block of the file that ships, and the numbers are the ones the planted test asserts.
  const source = NEW.split('\n');
  const from = source.findIndex((line) => line.startsWith('// ---- The implementation under test')) + 1;
  const to = source.findIndex((line) => line.startsWith('// ---- The model.'));
  assert.ok(doc.includes(`--lines ${from}-${to}`), `docs/verification.md runs mutate on --lines ${from}-${to}, the implementation block of the example. Update it when the block moves`);
  assert.ok(doc.includes(`(lines ${from} to ${to})`), 'and its sample report names the same lines');
  assert.ok(help.includes(`mutate order --lines ${from}-${to} `), `the example in 100x verify --help uses the same lines, ${from}-${to}`);
  assert.ok(doc.includes('| as 0.1.4 shipped it | 95 | 77 | 18,'), 'the first row of the table is the planted test');
  assert.ok(doc.includes('| this version | 95 | 95 | 0 |'), 'and so is the second');
});

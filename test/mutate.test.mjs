import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { apply, progressWriter, readEdits, report, sample, say, sitesOf, tokenize } from '../lib/mutate.mjs';
import { bodyDigest, checkLedger, readLedger, readRedRun, redRun, verdictOf } from '../lib/verify.mjs';
import { cli, ROOT, sandbox, write } from './helpers.mjs';
import { CHECK, RED_BY_HAND, toy, tree } from './fixtures/toy-pay.mjs';

// 100x verify mutate: plant one small defect at a time in a copy of what a row covers, run the row's command, and count what the check noticed.
const lines = (text, pattern) => text.split('\n').filter((line) => pattern.test(line));

test('the tokenizer leaves strings, comments, regular expressions and template text alone', () => {
  const source = [
    '// a < b && c',
    "const re = /a\\/[/]<b/g; const s = 'x < y'; const t = `${ a < b ? '>' : \"<\" } and < here`;",
    "/* if (x) throw new Error('no'); */",
    'const ok = a < b;',
    '',
  ].join('\n');
  const kinds = tokenize(source).map((token) => token.type + ':' + token.text);
  assert.ok(kinds.includes('regex:/a\\/[/]<b/g'), 'a slash inside a character class does not end the regular expression');
  assert.ok(kinds.includes("string:'x < y'"));
  assert.ok(kinds.some((kind) => kind.startsWith('template:`${ a < b')), 'a template is one token, so nothing inside its ${} is edited');
  assert.ok(!kinds.some((kind) => /throw/.test(kind)), 'comments are not tokens');
  assert.deepEqual(sitesOf(source).map(say), ['compare: < becomes <='], 'only the comparison of real code is a place to edit');
});

test('every kind of edit is a defect a person makes by hand, and what is not code is not edited', () => {
  const source = [
    "import fs from 'node:fs';",
    'export function f(state, amount) {',
    "  if (state.status !== 'open' && !Number.isInteger(amount)) throw new Error('bad');",
    '  const x = -amount + 2 - state.n * 3 / 2 % 5;',
    '  while (x < 10) { x = x + 1; }',
    "  return state.status === 'open' ? 'paid' : 'open';",
    '}',
    "const g = (s, n) => { if (n) throw new TypeError('x'); };",
    '',
  ].join('\n');
  const said = sitesOf(source, { file: 'f.mjs' }).map(say);
  for (const expected of [
    "condition: state.status !== 'open' && !Number.isInteger(amount) becomes true",
    "condition: state.status !== 'open' && !Number.isInteger(amount) becomes false",
    "operand: delete state.status !== 'open' &&",
    'operand: delete && !Number.isInteger(amount)',
    'compare: !== becomes ===',
    'logic: && becomes ||',
    "throw: delete throw new Error('bad');",
    "throw: throw new Error('bad'); becomes return state;",
    'arithmetic: + becomes -',
    'arithmetic: - becomes +',
    'arithmetic: * becomes /',
    'arithmetic: / becomes *',
    'arithmetic: % becomes *',
    'number: 2 becomes 3',
    'number: 10 becomes 11',
    'number: 1 becomes 0',
    'compare: < becomes <=',
    'condition: x < 10 becomes false',
    'compare: === becomes !==',
    "word: 'open' becomes 'paid'",
    "word: 'paid' becomes 'open'",
    'throw: throw new TypeError(\'x\'); becomes return s;',
  ]) assert.ok(said.includes(expected), `${expected}\n${said.join('\n')}`);
  assert.equal(said.filter((edit) => edit === 'arithmetic: - becomes +').length, 1, 'the minus sign before a value is not a subtraction, the one between 2 and state.n is');
  assert.ok(!said.some((edit) => edit.includes('node:fs')), 'the name of a module is not swapped for a word');

  const region = sitesOf(source, { file: 'f.mjs', from: 6, to: 6 }).map(say);
  assert.deepEqual(region, ['compare: === becomes !==', "word: 'open' becomes 'paid'", "word: 'paid' becomes 'open'", "word: 'open' becomes 'paid'"], 'words to swap come from the lines being edited, not from the whole file');
  const where = sitesOf(source, { from: 4, to: 4 });
  assert.ok(where.length > 0 && where.every((site) => site.line === 4));
});

test('a line of code that an edit changes is shown whole up to 100 characters, and a longer one is cut at a space, never inside a word', () => {
  const message = 'the payment is more than what is still owed on this order, so the order cannot take it and nothing is changed';
  const inFunction = (statement) => `function pay(state) {\n  ${statement}\n}\n`;
  const sites = sitesOf(inFunction(`throw new Error('${message}');`)).filter((one) => one.op === 'throw');
  const deleted = say(sites.find((one) => one.to === ';'));
  const clipped = deleted.replace(/^throw: delete /, '').replace(/\.\.\.$/, '');
  const full = `throw new Error('${message}');`;
  assert.ok(deleted.endsWith('...'), deleted);
  assert.ok(full.startsWith(clipped) && /\s/.test(full[clipped.length]), 'it stops where a space was, and not inside a word: ' + deleted);
  assert.ok(clipped.length >= 50 && clipped.length <= 97, 'about a hundred characters of the code are shown, not forty: ' + clipped.length);
  assert.match(say(sites.find((one) => one.to !== ';')), /\.\.\. becomes return state;$/, 'the end of the edit is still said when the front is cut');
  const short = sitesOf(inFunction("throw new Error('the order is not open');")).filter((one) => one.op === 'throw' && one.to === ';');
  assert.equal(say(short[0]), "throw: delete throw new Error('the order is not open');", 'a line of 41 characters is shown whole');
});

test('a report with no survivor has no next step to give, and one that holds several runs says it once at the end', () => {
  const clean = { id: 'order', files: ['lib/pay.mjs'], lines: null, seed: 1, max: 300, edits: false, possible: 1, planted: 1, killed: 1, survived: 0, invalid: 0, timedOut: 0, score: 1, results: [{ status: 'killed', file: 'lib/pay.mjs', line: 3, label: 'compare: < becomes <=' }] };
  const text = report(clean);
  assert.doesNotMatch(text, /^next\. /m);
  assert.match(text, /^score {5}1 of 1 caught of the defects that ran, 100%\.$/m);
  const alive = { ...clean, killed: 0, survived: 1, score: 0, results: [{ status: 'survived', file: 'lib/pay.mjs', line: 3, label: 'compare: < becomes <=' }] };
  assert.match(report(alive), /^next\. Read each survivor/m);
  assert.doesNotMatch(report(alive, { next: false }), /^next\. /m, 'a report that holds several runs says it once at the end instead');
});

test('the progress line says how many defects ran and how many are alive, about every five seconds and once at the end, and not at all for --json', () => {
  const said = [];
  const quiet = [];
  const every = progressWriter({ every: 0, write: (text) => said.push(text) });
  every({ done: 1, of: 3, alive: 0, seconds: 0.4 });
  every({ done: 3, of: 3, alive: 2, seconds: 12.6 });
  assert.deepEqual(said, ['  1 of 3 defects run, 0 alive, 0 s\n', '  3 of 3 defects run, 2 alive, 13 s\n']);
  const slow = progressWriter({ every: 1e9, write: (text) => quiet.push(text) });
  slow({ done: 1, of: 3, alive: 0, seconds: 0.4 });
  slow({ done: 2, of: 3, alive: 1, seconds: 0.8 });
  assert.deepEqual(quiet, [], 'inside the interval nothing is said');
  slow({ done: 3, of: 3, alive: 1, seconds: 1.2 });
  assert.deepEqual(quiet, ['  3 of 3 defects run, 1 alive, 1 s\n'], 'the last line is always said');
  const none = [];
  progressWriter({ quiet: true, every: 0, write: (text) => none.push(text) })({ done: 3, of: 3, alive: 0, seconds: 1 });
  assert.deepEqual(none, []);
});

test('apply replaces one span, and sample picks the same defects for the same seed, in the order they appear', () => {
  const source = "if (a < b) return 'open';\n";
  const [site] = sitesOf(source).filter((one) => one.op === 'compare');
  assert.equal(apply(source, site), "if (a <= b) return 'open';\n");
  assert.equal(source, "if (a < b) return 'open';\n", 'the source is not changed');

  const many = Array.from({ length: 40 }, (_, index) => ({ index }));
  assert.equal(sample(many, 100).length, 40, 'all of them when there are not more than the limit');
  const first = sample(many, 7, 1).map((one) => one.index);
  assert.deepEqual(first, sample(many, 7, 1).map((one) => one.index), 'the same seed, the same defects');
  assert.equal(first.length, 7);
  assert.deepEqual(first, [...first].sort((a, b) => a - b), 'kept in the order they appear');
  assert.notDeepEqual(first, sample(many, 7, 2).map((one) => one.index), 'another seed, other defects');
});

test('a list of edits written by hand is read with a sentence for each fault in it', () => {
  const { box, verify } = toy();
  write(path.join(box.project, 'rules', 'limit.txt'), 'limit=3\nlimit=3 again\n');
  verify('amend', 'pay-rules', '--evidence', 'the rule file is part of what the row covers', '--covers', 'lib/pay.mjs,verify/pay.check.mjs,rules');
  const row = readLedger(box.project)[0];
  const asks = (list) => {
    const file = path.join(box.dir, 'edits.json');
    fs.writeFileSync(file, typeof list === 'string' ? list : JSON.stringify(list));
    return readEdits(box.project, row, file);
  };
  const good = asks([{ file: 'lib/pay.mjs', find: 'amount < 1', replace: 'amount < 0', why: 'the limit moved' }]);
  assert.deepEqual(good.errors, []);
  assert.deepEqual([good.sites[0].line, good.sites[0].why], [3, 'the limit moved']);
  assert.match(asks('not json').errors[0], /^cannot read .*edits\.json: it is not JSON\. The file holds a list of edits, such as \[\{"file"/);
  assert.doesNotMatch(asks('[{"file": }]').errors[0], /Unexpected|SyntaxError|valid JSON|position/, 'the words are the tool\'s, and not the parser\'s, which change with the version of Node');
  assert.match(readEdits(box.project, row, path.join(box.dir, 'no-such-edits.json')).errors[0], /no-such-edits\.json: there is no such file\. The file holds/);
  assert.match(readEdits(box.project, row, box.dir).errors[0], /: it is a folder\. The file holds/);
  assert.match(asks([]).errors[0], /must hold a list of edits, such as \[\{"file"/);
  assert.match(asks([{ file: 'README.md', find: 'a', replace: 'b' }]).errors[0], /edit 1 of .*edits\.json: README\.md is not covered by pay-rules/);
  assert.match(asks([{ file: 'lib/pay.mjs', find: 'no such text', replace: 'b' }]).errors[0], /the text to find is not in lib\/pay\.mjs/);
  assert.match(asks([{ file: 'rules/limit.txt', find: 'limit=3', replace: 'limit=4' }]).errors[0], /is in rules\/limit\.txt more than once\. Make it longer so that it names one place/);
  assert.match(asks([{ file: 'lib/pay.mjs', find: '', replace: 'b' }]).errors[0], /find and replace must be text, and find cannot be empty/);
  box.cleanup();
});

test('it plants every edit it can make, counts what the check noticed, lists what it did not, and leaves the project as it was', () => {
  const { box, verify, run } = toy();
  const temp = path.join(box.dir, 'temp');
  fs.mkdirSync(temp);
  assert.equal(run().code, 0);
  const before = tree(box.project);
  const ledger = fs.readFileSync(path.join(box.project, 'verify', 'ledger.tsv'), 'utf8');

  const result = cli(['verify', '--root', box.project, 'mutate', 'pay-rules', '--jobs', '4', '--timeout', '60'], { cwd: box.project, env: { ...box.env, TMPDIR: temp, TEMP: temp, TMP: temp } });
  assert.equal(result.code, 0, result.err + result.out);
  assert.match(result.out, /^\$ node verify\/pay\.check\.mjs$/m, 'the command that runs on each defect is printed first');
  assert.match(result.out, /^mutate pay-rules$/m);
  assert.match(result.out, /^files lib\/pay\.mjs$/m, 'the default is the covered code, and not the check that sits in verify/');
  assert.match(result.out, /^planted 25 edits, every one this command can make here\.$/m);
  assert.match(result.out, /^killed {4}21\. The check failed on a planted defect\.$/m);
  assert.match(result.out, /^survived {2}4\. The check passed with the defect in place\.$/m);
  assert.match(result.out, /^invalid {3}0\./m);
  assert.match(result.out, /^score {5}21 of 25 caught of the defects that ran, 84%\.$/m);
  const survivors = lines(result.out, /^ {2}lib\/pay\.mjs:\d+ {2}/);
  assert.equal(survivors.length, 4, survivors.join('\n'));
  assert.ok(survivors.some((line) => /lib\/pay\.mjs:2 {2}condition: state\.status !== 'open' becomes false/.test(line)), 'a closed order was never paid');
  assert.ok(survivors.some((line) => /lib\/pay\.mjs:2 {2}throw: delete throw new Error/.test(line)));
  assert.ok(survivors.some((line) => /lib\/pay\.mjs:2 {2}throw: .* becomes return state;/.test(line)));
  assert.ok(survivors.some((line) => /lib\/pay\.mjs:3 {2}operand: delete !Number\.isInteger\(amount\) \|\|/.test(line)), 'a fraction was never paid');
  assert.match(result.out, /^survivors\. Each is a defect the check did not notice\.$/m);
  assert.match(result.out, /^next\. Read each survivor: is it a gap in the check, or an edit that changes nothing\? For a gap, add a case that fails with that defect in, then run this again\. --min <percent> makes a lower score exit 1\.$/m, 'a report with survivors ends by saying what to do with them');
  assert.equal(lines(result.out, /^next\. /).length, 1);
  assert.match(result.out, /What this cannot show\. A survivor is a defect the check did not notice, or an edit that changes nothing a person could see/);
  assert.equal(lines(result.out, /^(What this cannot show|A count is about|Edits are single|The automatic edits)/).length, 4, 'the limits are four short lines and not one long one');
  assert.match(result.err, /25 of 25 defects run/);

  assert.deepEqual(tree(box.project, { evidence: false }), Object.fromEntries(Object.entries(before).filter(([name]) => !name.startsWith('verify/mutation') && !name.startsWith('verify/red') && name !== 'verify/history.tsv')), 'every file of the project is as it was');
  assert.deepEqual(fs.readdirSync(temp), [], 'the copies are gone from the temp folder');
  assert.equal(fs.readFileSync(path.join(box.project, 'verify', 'ledger.tsv'), 'utf8'), ledger, 'the ledger is for run and sync to change, not mutate');

  const report = fs.readFileSync(path.join(box.project, 'verify', 'mutation', 'pay-rules.txt'), 'utf8');
  assert.match(report, /^\$ node verify\/pay\.check\.mjs\nmutate pay-rules/);
  assert.equal(lines(report, /^ {2}survived /).length, 4, 'the report lists every defect and what became of it');
  assert.equal(lines(report, /^ {2}killed /).length, 21);
  const history = fs.readFileSync(path.join(box.project, 'verify', 'history.tsv'), 'utf8').trim().split('\n').pop();
  assert.match(history, /\tpay-rules\tmutate\t/);
  assert.match(history, /killed 21, survived 4, invalid 0\. 25 planted\. Report in verify\/mutation\/pay-rules\.txt/);
  assert.match(history, /killed 21 of 25$/);

  const red = fs.readFileSync(path.join(box.project, 'verify', 'red', 'pay-rules.txt'), 'utf8');
  assert.match(red, /^# made by 100x verify mutate\n# command: node verify\/pay\.check\.mjs\n# defect: lib\/pay\.mjs:\d+ .+\n# exit: 1\n# digest: [0-9a-f]{16}\nFAIL {2}pay-rules\. a planted defect made the check fail at lib\/pay\.mjs:\d+/);
  assert.doesNotMatch(red, /verify-mutate-|\/private\/|copy-0/, 'the folder the copy ran in is not written into a file that goes into git');
  const status = verify('status');
  assert.equal(status.code, 0, status.out);
  assert.match(status.out, /^holds +pay-rules/m);
  assert.doesNotMatch(status.out, /typed by hand/, 'a failing run the tool made is not named as typed by hand');
  assert.deepEqual(checkLedger(box.project).warnings.filter((line) => /typed by hand/.test(line)), []);
  box.cleanup();
});

test('the same seed picks the same defects, parallel copies agree with one, and --lines and --max narrow the plan', () => {
  const { box, run } = toy();
  assert.equal(run().code, 0);
  const mutate = (...args) => {
    const result = cli(['verify', '--root', box.project, 'mutate', 'pay-rules', '--json', '--timeout', '60', ...args], { cwd: box.project, env: box.env });
    assert.equal(result.code, 0, result.err + result.out);
    return JSON.parse(result.out);
  };
  const names = (result) => result.defects.map((defect) => `${defect.status} ${defect.line} ${defect.label}`);

  const one = mutate('--max', '6', '--seed', '2');
  assert.equal(one.planted, 6);
  assert.equal(one.possible, 25);
  assert.equal(one.max, 6);
  assert.equal(one.seed, 2);
  assert.deepEqual(names(mutate('--max', '6', '--seed', '2')), names(one), 'a number can be rerun');
  assert.notDeepEqual(names(mutate('--max', '6', '--seed', '3')), names(one), 'another seed plants other defects');
  assert.equal(one.killed + one.survived + one.invalid, one.planted, 'every defect planted reaches a result');

  const narrow = mutate('--lines', '3-3', '--jobs', '1');
  assert.ok(narrow.planted > 0 && narrow.defects.every((defect) => defect.line === 3), 'only edits that start on the lines asked for');
  assert.deepEqual(narrow.lines, { from: 3, to: 3 });
  assert.deepEqual(names(mutate('--lines', '3-3', '--jobs', '3')), names(narrow), 'parallel copies give the same result as one');
  assert.ok(narrow.defects.some((defect) => defect.status === 'survived' && /Number\.isInteger/.test(defect.label)));
  box.cleanup();
});

test('it refuses to measure when the check is red as it is, and when it is asked for what it cannot do, and writes nothing', () => {
  const { box, verify } = toy({ check: CHECK.replace('pay it all', 'pay it all wrong').replace("status: 'paid', paid: 3", "status: 'open', paid: 3") });
  const before = tree(box.project);
  const red = verify('mutate', 'pay-rules', '--timeout', '30');
  assert.equal(red.code, 1);
  assert.match(red.err, /the check is red on the code as it is \(exit 1\), so there is nothing to measure against\. Fix it first: 100x verify run pay-rules\. Its last lines:\n {4}FAIL {2}pay it all wrong/);
  assert.deepEqual(tree(box.project), before, 'nothing is written when nothing was measured');

  const fresh = toy();
  const refuse = (args, message) => {
    const result = fresh.verify('mutate', 'pay-rules', ...args);
    assert.equal(result.code, 1, args.join(' ') + '\n' + result.out);
    assert.match(result.err, message, args.join(' '));
    assert.doesNotMatch(result.out, /^\$ /m, 'a call that is refused before anything ran does not name a command that never ran');
  };
  refuse(['--file', 'README.md'], /README\.md is not covered by pay-rules, so a defect there is not this check's to catch/);
  refuse(['--lines', '5-2'], /--lines takes two line numbers, like --lines 40-66, the first not after the second\. Got "5-2"\./);
  refuse(['--lines', '3'], /--lines takes two line numbers.* Got "3"\./);
  refuse(['--max', '0'], /--max must be a whole number from 1\. Got "0"\./);
  refuse(['--jobs', '1.5'], /--jobs must be a whole number from 1\. Got "1\.5"\./);
  refuse(['--min', '150'], /--min is a percent from 0 to 100\. Got "150"\./);
  refuse(['--lines', '40-50'], /no edit this command knows how to make was found in lib\/pay\.mjs between lines 40 and 50/);
  refuse(['--edits', 'x.json', '--file', 'lib/pay.mjs'], /--edits names its own files and places, so it does not take --file or --lines/);
  refuse(['--edits', 'no-such-edits.json'], /cannot read no-such-edits\.json: there is no such file\. The file holds a list of edits, such as \[\{"file"/);
  assert.doesNotMatch(fresh.verify('mutate', 'pay-rules', '--edits', 'no-such-edits.json').err, /ENOENT|\/private\/|\/tmp\//, 'what the system said and the path of this machine are not shown');
  assert.match(fresh.verify('mutate', 'nope').err, /nope/);
  assert.match(fresh.verify('mutate').err, /Usage: 100x verify mutate <id>.*Or 100x verify mutate --all for every property\. 100x verify --help says what each option does\./);

  const only = toy({ covers: 'verify/pay.check.mjs' });
  const nothing = only.verify('mutate', 'pay-rules');
  assert.equal(nothing.code, 1);
  assert.match(nothing.err, /pay-rules covers no JavaScript or TypeScript code outside tests and verify\/.*Name a covered file with --file, or write the edits yourself and pass them with --edits <file>/s);
  assert.equal(only.verify('mutate', 'pay-rules', '--file', 'verify/pay.check.mjs', '--lines', '3-3', '--timeout', '30').code, 0, '--file reaches a file that the default leaves out');
  for (const one of [box, fresh.box, only.box]) one.cleanup();
});

test('--min turns a score under the percent into exit 1, and --json says every defect without the output of a run', () => {
  const { box, run } = toy();
  assert.equal(run().code, 0);
  const args = ['verify', '--root', box.project, 'mutate', 'pay-rules', '--lines', '2-3', '--jobs', '3', '--timeout', '60'];
  const strict = cli([...args, '--min', '95'], { cwd: box.project, env: box.env });
  assert.equal(strict.code, 1, strict.out);
  assert.match(strict.out, /^score {5}\d+ of \d+ caught of the defects that ran, \d+(?:\.\d)?%\.$/m);
  const lax = cli([...args, '--min', '10', '--json'], { cwd: box.project, env: box.env });
  assert.equal(lax.code, 0, lax.err);
  const json = JSON.parse(lax.out);
  for (const key of ['file', 'line', 'op', 'label', 'status']) assert.ok(key in json.defects[0], key);
  assert.ok(json.defects.every((defect) => !('output' in defect)), 'the output of a run is in the report file and not in the JSON');
  assert.deepEqual(json.written, ['verify/mutation/pay-rules.txt', 'verify/red/pay-rules.txt']);
  assert.ok(json.score > 0 && json.score < 1);
  box.cleanup();
});

test('a defect that never ends is stopped with everything it started, and no file or process is left behind', () => {
  const box = sandbox();
  const pidFile = path.join(box.dir, 'pid.txt');
  const temp = path.join(box.dir, 'temp');
  fs.mkdirSync(temp);
  write(path.join(box.project, 'lib', 'count.mjs'), 'export function count(n) {\n  let total = 0;\n  for (let i = 0; i < n; i = i + 1) total += 2;\n  return total;\n}\n');
  write(path.join(box.project, 'verify', 'count.check.mjs'), [
    "import fs from 'node:fs';",
    "import { count } from '../lib/count.mjs';",
    "if (process.env.PIDFILE) fs.appendFileSync(process.env.PIDFILE, process.pid + '\\n');",
    "if (count(3) !== 6) { console.log('FAIL  count. got ' + count(3)); process.exitCode = 1; } else console.log('pass  count');",
    '',
  ].join('\n'));
  const env = { ...box.env, PIDFILE: pidFile, TMPDIR: temp, TEMP: temp, TMP: temp };
  const verify = (...args) => cli(['verify', '--root', box.project, ...args], { cwd: box.project, env });
  assert.equal(verify('add', 'count-rules', '--kind', 'invariant', '--property', 'count doubles a whole number of steps', '--covers', 'lib/count.mjs', '--command', 'node verify/count.check.mjs', '--level', 'sampled').code, 0);
  const before = tree(box.project);
  fs.writeFileSync(path.join(box.dir, 'edits.json'), JSON.stringify([
    { file: 'lib/count.mjs', find: 'i = i + 1', replace: 'i = i - 1', why: 'the loop counts down and never ends' },
    { file: 'lib/count.mjs', find: 'return total;', replace: 'return total + 1;', why: 'one too many' },
  ]));
  const started = Date.now();
  const result = cli(['verify', '--root', box.project, 'mutate', 'count-rules', '--edits', path.join(box.dir, 'edits.json'), '--timeout', '8', '--jobs', '2', '--json'], { cwd: box.project, env });
  assert.equal(result.code, 0, result.err + result.out);
  assert.ok(Date.now() - started < 120000, 'the run ended');
  const json = JSON.parse(result.out);
  assert.deepEqual([json.planted, json.killed, json.survived, json.invalid, json.timedOut], [2, 2, 0, 0, 1]);
  assert.equal(json.defects[0].status, 'killed');
  assert.match(json.defects[0].how, /^timed out after 8 s/);
  assert.equal(json.defects[0].label, 'edit: the loop counts down and never ends');
  assert.match(json.note, /^verify\/red\/count-rules\.txt now holds the first defect caught/, 'a timeout is not kept as the failing run: the one that failed in words is');
  assert.match(fs.readFileSync(path.join(box.project, 'verify', 'red', 'count-rules.txt'), 'utf8'), /# defect: lib\/count\.mjs:\d+ edit: one too many/);

  const pids = fs.readFileSync(pidFile, 'utf8').trim().split('\n').map(Number);
  assert.ok(pids.length >= 3, 'the unmodified code ran once and each defect ran once: ' + pids);
  for (const pid of pids) assert.throws(() => process.kill(pid, 0), (error) => error.code === 'ESRCH', `process ${pid} is gone`);
  assert.deepEqual(fs.readdirSync(temp), [], 'no copy is left in the temp folder');
  const after = tree(box.project, { evidence: false });
  assert.deepEqual(after, Object.fromEntries(Object.entries(before).filter(([name]) => !name.startsWith('verify/mutation') && !name.startsWith('verify/red') && name !== 'verify/history.tsv')));
  box.cleanup();
});

test('a list of edits for any file runs each one: a changed rule is killed, a harmless one survives, and one that breaks the syntax is not run', () => {
  const box = sandbox();
  const temp = path.join(box.dir, 'temp');
  fs.mkdirSync(temp);
  write(path.join(box.project, 'rules', 'limit.txt'), '# the most one order may hold\nlimit=3\n');
  write(path.join(box.project, 'lib', 'limit.mjs'), "import fs from 'node:fs';\nexport const limit = () => Number(/limit=(\\d+)/.exec(fs.readFileSync(new URL('../rules/limit.txt', import.meta.url), 'utf8'))[1]);\n");
  write(path.join(box.project, 'verify', 'limit.check.mjs'), "import { limit } from '../lib/limit.mjs';\nconsole.log(limit() === 3 ? 'pass  limit' : 'FAIL  limit. got ' + limit());\nprocess.exitCode = limit() === 3 ? 0 : 1;\n");
  const env = { ...box.env, TMPDIR: temp, TEMP: temp, TMP: temp };
  const verify = (...args) => cli(['verify', '--root', box.project, ...args], { cwd: box.project, env });
  assert.equal(verify('add', 'limit', '--kind', 'invariant', '--property', 'An order holds at most three', '--covers', 'rules,lib/limit.mjs', '--command', 'node verify/limit.check.mjs', '--level', 'sampled').code, 0);
  const edits = (list) => { const file = path.join(box.dir, 'edits.json'); fs.writeFileSync(file, JSON.stringify(list)); return file; };

  const result = verify('mutate', 'limit', '--edits', edits([
    { file: 'rules/limit.txt', find: 'limit=3', replace: 'limit=4', why: 'the rule moved' },
    { file: 'rules/limit.txt', find: 'the most one order may hold', replace: 'the most an order holds', why: 'a comment reworded' },
    { file: 'lib/limit.mjs', find: 'export const limit =', replace: 'export const limit ==', why: 'a typo that breaks the file' },
  ]), '--timeout', '30', '--json');
  assert.equal(result.code, 0, result.err + result.out);
  const json = JSON.parse(result.out);
  assert.deepEqual([json.planted, json.killed, json.survived, json.invalid], [3, 1, 1, 1]);
  assert.equal(json.edits, true);
  assert.deepEqual(json.defects.map((defect) => [defect.label, defect.status]), [['edit: the rule moved', 'killed'], ['edit: a comment reworded', 'survived'], ['edit: a typo that breaks the file', 'invalid']]);
  assert.match(json.defects[2].how, /SyntaxError|Unexpected token/);
  assert.match(fs.readFileSync(path.join(box.project, 'rules', 'limit.txt'), 'utf8'), /^# the most one order may hold\nlimit=3\n$/, 'the project file is as it was');
  assert.deepEqual(fs.readdirSync(temp), []);

  const text = verify('mutate', 'limit', '--edits', edits([{ file: 'rules/limit.txt', find: 'limit=3', replace: 'limit=2', why: 'lower' }]), '--timeout', '30');
  assert.equal(text.code, 0, text.err);
  assert.match(text.out, /^planted 1 edits from the list you wrote\.$/m);
  assert.match(text.out, /^files rules\/limit\.txt$/m);
  box.cleanup();
});

test('a failing run the tool made is tied to the row command and to a digest, and one typed by hand still counts but is named', () => {
  const { box, verify, run } = toy();
  assert.equal(run().code, 0);
  const redFile = path.join(box.project, 'verify', 'red', 'pay-rules.txt');
  const mutate = (...extra) => verify('mutate', 'pay-rules', '--lines', '2-3', '--jobs', '3', '--timeout', '60', ...extra);

  write(redFile, RED_BY_HAND);
  const hand = verify('status');
  assert.equal(hand.code, 0, hand.out);
  assert.match(hand.out, /^holds +pay-rules/m);
  assert.match(hand.out, /^note {2}1 of 1 holding property rests on a failing run typed by hand, which nothing can tell from a real one: pay-rules\. 100x verify mutate <id> --replace-red replaces it with a failing run the tool made\.$/m);
  const warnings = checkLedger(box.project).warnings.filter((line) => /typed by hand/.test(line));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^1 property holds on a failing run typed by hand, which nothing can tell from a real one: pay-rules\. 100x verify mutate <id> --replace-red/);

  const kept = mutate();
  assert.equal(kept.code, 0, kept.err);
  assert.match(kept.out, /verify\/red\/pay-rules\.txt holds a failing run typed by hand and was kept\. Add --replace-red to replace it/);
  assert.equal(fs.readFileSync(redFile, 'utf8'), RED_BY_HAND, 'a person\'s file is not overwritten unless they say so');
  assert.match(fs.readFileSync(path.join(box.project, 'verify', 'mutation', 'pay-rules.txt'), 'utf8'), /every defect/, 'the report is written either way');

  const replaced = mutate('--replace-red');
  assert.equal(replaced.code, 0, replaced.err);
  assert.match(replaced.out, /verify\/red\/pay-rules\.txt now holds the first defect caught, made by this command for this command/);
  assert.ok(fs.readFileSync(redFile, 'utf8').startsWith('# made by 100x verify mutate\n'));
  assert.doesNotMatch(verify('status').out, /typed by hand/);
  assert.deepEqual(checkLedger(box.project).warnings.filter((line) => /typed by hand/.test(line)), []);

  const made = fs.readFileSync(redFile, 'utf8');
  fs.writeFileSync(redFile, made.replace(/(\nFAIL {2}pay-rules\. )/, '$1(edited) '));
  const edited = verify('status');
  assert.equal(edited.code, 1);
  assert.match(edited.out, /^unproven +pay-rules.*verify\/red\/pay-rules\.txt was changed after 100x verify mutate wrote it, so its digest does not match\. Run 100x verify mutate pay-rules again/m);

  fs.writeFileSync(redFile, made);
  assert.match(verify('status').out, /^holds/m);
  assert.equal(verify('amend', 'pay-rules', '--evidence', 'the command now runs with a flag, commit abc1234', '--command', 'node verify/pay.check.mjs --quiet').code, 0);
  assert.equal(verify('run').code, 0);
  const other = verify('status');
  assert.equal(other.code, 1);
  assert.match(other.out, /^unproven +pay-rules.*was made for another command \(node verify\/pay\.check\.mjs\), so it does not show this check failing\. Run 100x verify mutate pay-rules again/m);

  fs.writeFileSync(redFile, made.split('\n').slice(0, 3).join('\n') + '\n');
  assert.match(verify('status').out, /^unproven +pay-rules.*says 100x verify mutate made it, and its header is cut short/m);
  box.cleanup();
});

test('a failing run is a header and a body, the digest covers the body, and a run counts as passing only when it exits 0 with no FAIL line', () => {
  const body = 'FAIL  a. it broke\nsecond line\n';
  const text = redRun({ command: 'node  check.mjs', defect: 'lib/a.mjs:3\ncompare: < becomes <=', exit: 1, body });
  assert.match(text, /^# made by 100x verify mutate\n# command: node check\.mjs\n# defect: lib\/a\.mjs:3 compare: < becomes <=\n# exit: 1\n# digest: [0-9a-f]{16}\nFAIL {2}a\. it broke\nsecond line\n$/, 'each header field is one line');
  const read = readRedRun(text);
  assert.deepEqual([read.by, read.intact, read.command, read.body], ['tool', true, 'node check.mjs', body]);
  assert.equal(read.digest, bodyDigest(body));
  assert.equal(readRedRun(text.replace('second', 'other')).intact, false);
  assert.equal(readRedRun(text.replaceAll('\n', '\r\n')).intact, true, 'a checkout that changes the line ends does not break the digest');
  assert.deepEqual(readRedRun('FAIL  by hand\n'), { by: 'hand', body: 'FAIL  by hand\n' });
  assert.equal(readRedRun('# made by 100x verify mutate\n# command: x\n').broken, 'its header is cut short');

  const row = { level: 'sampled' };
  assert.deepEqual(verdictOf(row, { status: 0, output: 'pass  a. ok' }), { ok: true, note: 'exit 0' });
  assert.deepEqual(verdictOf(row, { status: 1 }), { ok: false, note: 'exit 1' });
  assert.deepEqual(verdictOf(row, { status: 0, timedOut: true, seconds: 8 }), { ok: false, note: 'timed out after 8 s' });
  assert.equal(verdictOf(row, { status: 0, output: 'pass a\nFAIL  b. no' }).note, 'exit 0 but the output has a FAIL line');
  assert.match(verdictOf({ level: 'exhaustive' }, { status: 0, output: 'BOUNDED. stopped' }).note, /the ledger says exhaustive but the checker reported BOUNDED/);
  assert.equal(verdictOf(row, { status: 0, output: 'BOUNDED. stopped' }).ok, true, 'a level that does not claim exhaustive is not refused for being bounded');
});

test('no script in assets starts a process, so the measure is a command of the tool and an agent never copies the power to run code into a project', () => {
  const folder = path.join(ROOT, 'skills', '100x', 'assets');
  const found = fs.readdirSync(folder).filter((name) => /\.(?:mjs|js|cjs)$/.test(name) && /\bchild_process\b|(?<![.\w])(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\s*\(/.test(fs.readFileSync(path.join(folder, name), 'utf8')));
  assert.deepEqual(found, []);
});

test('the help of 100x verify shows its examples on the first screen, and each one uses only a command and options that the usage lines name', () => {
  const help = cli(['verify', '--help']);
  assert.equal(help.code, 0, help.err);
  const [usage, rest] = help.out.split('\nExamples\n');
  assert.ok(rest, 'the help has an Examples block');
  assert.ok(help.out.split('\n').indexOf('Examples') < 24, 'a reader sees the examples without scrolling: they follow the usage lines');
  assert.ok(!usage.includes('mutate plants'), 'nothing but the usage lines comes before them');
  const examples = rest.split('\n\n')[0].split('\n').map((line) => line.trim()).filter(Boolean);
  assert.ok(examples.length >= 5, `${examples.length} examples`);
  for (const line of examples) {
    const [command] = line.split(/ {2,}/);
    const [, , sub, ...words] = command.split(' ');
    assert.ok(usage.includes(`100x verify ${sub}`), `${line}: the usage lines name 100x verify ${sub}`);
    for (const flag of words.filter((word) => word.startsWith('--'))) assert.ok(usage.includes(flag), `${line}: the help names ${flag}`);
    assert.match(line, / {2,}\S/, `${line}: says what it does`);
  }
});

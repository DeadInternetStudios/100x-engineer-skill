import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkPin, pinOnPage } from '../scripts/release-pin.mjs';
import { ROOT } from './helpers.mjs';

const DIR = path.join(ROOT, '.github', 'workflows');
const files = () => fs.readdirSync(DIR).filter((name) => name.endsWith('.yml')).sort();
const read = (name) => fs.readFileSync(path.join(DIR, name), 'utf8');

// A small reader for the two things these tests need from a workflow, without a YAML library: the `uses:` lines, and the `permissions:` blocks at the top and under each job.
const PINNED = /^[\w.-]+\/[\w.\/-]+@[0-9a-f]{40}$/;
const usesOf = (text) => [...text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)/gm)].map((hit) => hit[1]);

function permissionsOf(text) {
  const lines = text.split('\n');
  const block = (at, indent) => {
    const inline = /^\s*permissions:\s*(\S.*?)\s*(?:#.*)?$/.exec(lines[at]);
    if (inline) return inline[1] === '{}' ? {} : inline[1];
    const found = {};
    for (let i = at + 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.trim() || line.trim().startsWith('#')) continue;
      if (line.length - line.trimStart().length <= indent) break;
      const pair = /^\s*([\w-]+):\s*(\w+)/.exec(line);
      if (pair) found[pair[1]] = pair[2];
    }
    return found;
  };
  const top = lines.findIndex((line) => /^permissions:/.test(line));
  const jobsAt = lines.findIndex((line) => /^jobs:/.test(line));
  const jobs = {};
  for (let i = jobsAt + 1; i < lines.length; i += 1) {
    const job = /^ {2}([\w-]+):\s*$/.exec(lines[i]);
    if (!job) continue;
    let end = i + 1;
    while (end < lines.length && !/^ {2}[\w-]+:\s*$/.test(lines[end])) end += 1;
    const own = lines.slice(i + 1, end).findIndex((line) => /^ {4}permissions:/.test(line));
    jobs[job[1]] = own === -1 ? null : block(i + 1 + own, 4);
  }
  return { top: top === -1 ? null : block(top, 0), jobs };
}

const writes = (permissions) => (permissions && typeof permissions === 'object' ? Object.entries(permissions).filter(([, level]) => level === 'write').map(([name]) => name) : permissions === 'write-all' ? ['all'] : []);

// The rules, as code. A workflow that breaks one gets a line saying which.
function problemsOf(name, text) {
  const out = [];
  for (const use of usesOf(text)) if (!PINNED.test(use)) out.push(`${name}: "${use}" is not pinned to a 40 character commit`);
  const { top, jobs } = permissionsOf(text);
  if (top === null) out.push(`${name}: no permissions at the top, so the token gets the repository's default`);
  if (writes(top).length) out.push(`${name}: the workflow level grants write (${writes(top).join(', ')})`);
  if (name === 'ci.yml') {
    for (const [job, own] of Object.entries(jobs)) if (writes(own).length) out.push(`${name}: job ${job} grants write`);
    if (!top || top.contents !== 'read') out.push('ci.yml: contents is not read at the top');
  }
  if (name === 'release.yml') {
    if (!/^on:\n {2}push:\n {4}tags: \['v\*'\]/m.test(text)) out.push('release.yml: does not run on a v* tag');
    if (!/^ {2}publish:/m.test(text) || !jobs.publish) out.push('release.yml: no publish job with its own permissions');
    else if (JSON.stringify(Object.entries(jobs.publish).sort()) !== JSON.stringify([['attestations', 'write'], ['contents', 'write'], ['id-token', 'write']])) out.push('release.yml: publish asks for something other than contents, id-token and attestations write');
    if (jobs.build && writes(jobs.build).length) out.push('release.yml: the build job grants write');
    if (!jobs.build || jobs.build.contents !== 'read') out.push('release.yml: the build job does not hold contents: read only');
    const attest = /uses:\s*actions\/attest-build-provenance@[0-9a-f]{40}[^\n]*\n\s+with:\n\s+subject-path:\s*\|\n((?: {12}\S.*\n)+)/.exec(text);
    if (!attest) out.push('release.yml: no attest-build-provenance step with a subject-path');
    else if (!/\*\.tgz/.test(attest[1]) || !/SHA256SUMS/.test(attest[1])) out.push('release.yml: the attestation does not cover the file and SHA256SUMS');
    if (!/npm pack/.test(text) || !/sha256sum/.test(text)) out.push('release.yml: does not build with npm pack and write a checksum');
    if (!/scripts\/release-pin\.mjs/.test(text)) out.push('release.yml: does not compare the build with the install page');
    if (/pull_request_target/.test(text)) out.push('release.yml: runs on pull_request_target');
  }
  if (/secrets\.(?!GITHUB_TOKEN)/.test(text)) out.push(`${name}: reads a secret other than the workflow token`);
  return out;
}

test('every workflow pins every action to a commit, and holds only the permissions its steps need', () => {
  assert.deepEqual(files(), ['ci.yml', 'release.yml']);
  for (const name of files()) assert.deepEqual(problemsOf(name, read(name)), [], name);
  for (const name of files()) assert.ok(usesOf(read(name)).length > 0, `${name} uses at least one action, so the pin check has something to read`);
});

test('the release workflow builds in one job with read access, and publishes and attests in another', () => {
  const text = read('release.yml');
  const { top, jobs } = permissionsOf(text);
  assert.deepEqual(top, {}, 'nothing by default');
  assert.deepEqual(jobs.build, { contents: 'read' });
  assert.deepEqual(jobs.publish, { contents: 'write', 'id-token': 'write', attestations: 'write' });
  assert.match(text, /publish:\n(?: {4}.*\n)*? {4}needs: build/, 'publish waits for the build');
  assert.match(text, /publish:\n(?: {4}.*\n)*? {4}if: github\.event_name == 'push' && github\.ref_type == 'tag'/, 'a run started by hand publishes nothing, on a tag as well');
  assert.match(text, /IS_TAG: \$\{\{ github\.event_name == 'push' && github\.ref_type == 'tag' \}\}/, 'a run started by hand only reports the checksum, on a tag as well');
  assert.match(text, /The tag and package\.json name the same version\n {8}if: github\.event_name == 'push' && github\.ref_type == 'tag'/, 'the tag check runs for a pushed tag');
  assert.match(text, /persist-credentials: false/, 'the checkout keeps no token in the clone');
  assert.doesNotMatch(text, /\bgh release upload [^\n]*--clobber/, 'a file already on the release is never overwritten');
});

test('planted: a tag that moves, a missing attestation and write access at the top each fail the check', () => {
  const ci = read('ci.yml');
  const release = read('release.yml');
  assert.match(problemsOf('ci.yml', ci.replace(/actions\/checkout@[0-9a-f]{40} # v4\.4\.0/, 'actions/checkout@v4')).join('\n'), /"actions\/checkout@v4" is not pinned/);
  assert.match(problemsOf('ci.yml', ci.replace(/permissions:\n {2}contents: read\n\n/, '')).join('\n'), /no permissions at the top/);
  assert.match(problemsOf('ci.yml', ci.replace('contents: read', 'contents: write')).join('\n'), /grants write/);
  const noAttest = release.replace(/ {6}- uses: actions\/attest-build-provenance@[\s\S]*?dist\/SHA256SUMS\n/, '');
  assert.notEqual(noAttest, release, 'the plant changed the file');
  assert.match(problemsOf('release.yml', noAttest).join('\n'), /no attest-build-provenance step/);
  assert.match(problemsOf('release.yml', release.replace('permissions: {}', 'permissions:\n  contents: write')).join('\n'), /workflow level grants write \(contents\)/);
  assert.match(problemsOf('release.yml', release.replace('dist/SHA256SUMS\n      - name: Publish', 'dist/other\n      - name: Publish')).join('\n'), /does not cover the file and SHA256SUMS/);
  assert.match(problemsOf('release.yml', release.replace('      id-token: write\n', '')).join('\n'), /publish asks for something other than/);
  assert.match(problemsOf('release.yml', `${release}\n# ${'${{ secrets.NPM_TOKEN }}'}\n`).join('\n'), /reads a secret/);
});

test('dependabot keeps the pinned actions current, at most one pull request a week', () => {
  const text = fs.readFileSync(path.join(ROOT, '.github', 'dependabot.yml'), 'utf8');
  assert.match(text, /package-ecosystem: github-actions/);
  assert.match(text, /interval: weekly/);
  assert.match(text, /open-pull-requests-limit: 1/);
});

// ---- the pin check the workflow runs before it publishes ----

function rig(version, bytes, pin = bytes) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'pin-'));
  const file = path.join(dir, `100x-engineer-skill-${version}.tgz`);
  fs.writeFileSync(file, bytes);
  const page = path.join(dir, 'install.md');
  const sha = crypto.createHash('sha256').update(pin).digest('hex');
  fs.writeFileSync(page, `# Install\n\n- Version: \`${version}\`\n- SHA-256: \`${sha}\`\n`);
  return { dir, file, page, sha, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('the pin check passes the file the install page names and refuses every other one', () => {
  const same = rig('1.2.3', 'the release');
  assert.equal(checkPin(same.file, same.page).ok, true);
  assert.match(checkPin(same.file, same.page).message, new RegExp(same.sha));
  same.cleanup();

  const changed = rig('1.2.3', 'the release, one byte different', 'the release');
  const result = checkPin(changed.file, changed.page);
  assert.equal(result.ok, false);
  assert.match(result.message, /names SHA-256 [0-9a-f]{64} and this build is [0-9a-f]{64}/);
  changed.cleanup();

  const old = rig('1.2.3', 'x');
  fs.writeFileSync(old.page, fs.readFileSync(old.page, 'utf8').replace('1.2.3', '1.2.2'));
  assert.match(checkPin(old.file, old.page).message, /names version 1\.2\.2 and this file is version 1\.2\.3/);
  old.cleanup();

  const blank = rig('1.2.3', 'x');
  fs.writeFileSync(blank.page, '# nothing pinned here\n');
  assert.match(checkPin(blank.file, blank.page).message, /has no "- Version:" and "- SHA-256:" lines/);
  const odd = path.join(blank.dir, 'release.tgz');
  fs.writeFileSync(odd, 'x');
  assert.match(checkPin(odd, blank.page).message, /is not named 100x-engineer-skill-<version>\.tgz/);
  blank.cleanup();
});

test('the command exits 1 on a difference, and --report prints the checksum to pin and exits 0', () => {
  const r = rig('1.2.3', 'changed bytes', 'pinned bytes');
  const script = path.join(ROOT, 'scripts', 'release-pin.mjs');
  const refused = spawnSync(process.execPath, [script, r.file, '--page', r.page], { encoding: 'utf8' });
  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /SHA-256 of this build: [0-9a-f]{64}/);
  const reported = spawnSync(process.execPath, [script, r.file, '--page', r.page, '--report'], { encoding: 'utf8' });
  assert.equal(reported.status, 0);
  assert.match(reported.stdout, /SHA-256 of this build: [0-9a-f]{64}/);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2, 'no file is a usage error');
  r.cleanup();
});

test('the install page pins a version and a checksum that the check can read, and npm pack names its file the way the workflow expects', () => {
  const page = pinOnPage(fs.readFileSync(path.join(ROOT, 'docs', 'install.md'), 'utf8'));
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(page.version, version);
  assert.match(page.sha256, /^[0-9a-f]{64}$/);
  const packed = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
  assert.equal(packed.status, 0, packed.stderr);
  const [info] = JSON.parse(packed.stdout);
  assert.equal(info.filename, `100x-engineer-skill-${version}.tgz`, 'the one file the release publishes');
  const holdsPin = info.files.filter((file) => fs.readFileSync(path.join(ROOT, file.path)).includes(page.sha256));
  assert.deepEqual(holdsPin.map((file) => file.path), [], 'no file inside the release file names the checksum of the release file, so the pin does not chase itself');
});

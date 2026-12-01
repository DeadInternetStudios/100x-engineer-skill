import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { ROOT } from './helpers.mjs';

// The fuzz targets in fuzz/ run under ClusterFuzzLite, which this suite cannot start. What it can do is call each target the way the fuzzer does,
// on the inputs the fuzzer starts from and on the inputs that once made a target fail, so a target that no longer loads, or a bug that comes
// back, shows up here and not only in a weekly run.
const FUZZ = path.join(ROOT, 'fuzz');
const targets = fs.readdirSync(FUZZ).filter((name) => /^fuzz_[a-z_]+\.js$/.test(name)).map((name) => name.replace(/\.js$/, ''));
const READS_SKILLS = ['fuzz_skill_frontmatter', 'fuzz_skill_lint'];

// Inputs that made a target throw when it was first run. The fix for each is tested where the code lives; this keeps them in front of the target.
const ONCE_BROKEN = {
  fuzz_skill_frontmatter: ['---\nconstructor: x\n__proto__: y\nmetadata:\n  toString: "a"\n  __proto__: "b"\n---\nbody\n'],
  fuzz_deadline: ['2555555555555552m22m', '99999999999999999999 days'],
  fuzz_review_output: ['F1 accept - fixed in `src/save.ts`, commit abc1234\n- f2 rejected: the footer is the brand name, see README.md\n'],
};

const seedsOf = (name) => {
  const dir = path.join(FUZZ, 'seeds', name);
  const own = fs.existsSync(dir) ? fs.readdirSync(dir).sort().map((file) => fs.readFileSync(path.join(dir, file))) : [];
  const skills = READS_SKILLS.includes(name) ? fs.readdirSync(path.join(ROOT, 'skills')).map((skill) => fs.readFileSync(path.join(ROOT, 'skills', skill, 'SKILL.md'))) : [];
  return [...own, ...skills, ...(ONCE_BROKEN[name] ?? []).map((text) => Buffer.from(text))];
};

test('the fuzz targets are the ones the build script and the seeds expect', () => {
  assert.deepEqual(targets, ['fuzz_deadline', 'fuzz_helper_starts', 'fuzz_ready_line', 'fuzz_review_output', 'fuzz_skill_frontmatter', 'fuzz_skill_lint', 'fuzz_trust_gates']);
  const seedFolders = fs.readdirSync(path.join(FUZZ, 'seeds'));
  for (const folder of seedFolders) assert.ok(targets.includes(folder), `fuzz/seeds/${folder} has no target`);
  for (const name of targets) assert.ok(READS_SKILLS.includes(name) || seedFolders.includes(name), `${name} has no seed folder, and a target that starts from nothing finds little`);
  const build = fs.readFileSync(path.join(ROOT, '.clusterfuzzlite', 'build.sh'), 'utf8');
  assert.match(build, /for target in fuzz\/fuzz_\*\.js/);
  assert.match(build, /npm ci\)/, 'Jazzer.js is installed from the lock file, so every package is pinned by hash');
  assert.doesNotMatch(build, /npm install/);
  assert.equal(fs.statSync(path.join(ROOT, '.clusterfuzzlite', 'build.sh')).mode & 0o111, 0o111, 'build.sh is executable');
  for (const name of READS_SKILLS) assert.ok(build.includes(name), `build.sh seeds ${name} from the skills`);
});

test('the base image of the fuzz build is pinned by digest, and Jazzer.js by version and lock file', () => {
  const dockerfile = fs.readFileSync(path.join(ROOT, '.clusterfuzzlite', 'Dockerfile'), 'utf8');
  assert.match(dockerfile, /^FROM gcr\.io\/oss-fuzz-base\/base-builder-javascript@sha256:[0-9a-f]{64}$/m);
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '.clusterfuzzlite', 'package.json'), 'utf8'));
  assert.match(manifest.devDependencies['@jazzer.js/core'], /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.private, true);
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, '.clusterfuzzlite', 'package-lock.json'), 'utf8'));
  const unhashed = Object.entries(lock.packages).filter(([name, entry]) => name && !entry.integrity);
  assert.deepEqual(unhashed.map(([name]) => name), [], 'every package in the lock file has an integrity hash');
  assert.equal(lock.packages['node_modules/@jazzer.js/core'].version, manifest.devDependencies['@jazzer.js/core']);
  const shipped = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).files;
  assert.ok(!shipped.some((entry) => /clusterfuzzlite|fuzz/.test(entry)), 'the fuzz build is not part of the release file');
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).dependencies, undefined, 'the tool itself still has no dependencies');
});

for (const name of targets) {
  test(`${name} takes its seeds and the inputs that once broke it without failing`, async () => {
    const { fuzz } = await import(pathToFileURL(path.join(FUZZ, `${name}.js`)).href);
    assert.equal(typeof fuzz, 'function');
    const inputs = seedsOf(name);
    assert.ok(inputs.length > 0, 'there is something to start from');
    for (const input of inputs) fuzz(input);
    for (const input of [Buffer.alloc(0), Buffer.from([0xff, 0xfe, 0x00, 0x7f]), Buffer.from('{'), Buffer.from('null'), Buffer.from('[]'), Buffer.from('---\n---\n')]) fuzz(input);
  });
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { commands } from '../lib/commands/index.mjs';
import { PINS } from '../lib/pins.mjs';
import { ROOT } from './helpers.mjs';

const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
const doc = read('SECURITY.md');
const pkg = JSON.parse(read('package.json'));
const repo = pkg.repository?.url?.match(/github\.com[/:]([^/]+\/[^/.]+)/)?.[1] ?? 'DeadInternetStudios/100x-engineer-skill';

const slug = (heading) => heading.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
const anchors = (text) => new Set([...text.matchAll(/^#{1,6}\s+(.+?)\s*$/gm)].map((hit) => slug(hit[1])));

test('SECURITY.md opens with how to report, and has every section a reader looks for, in the order a short read needs', () => {
  const lines = doc.split('\n');
  assert.equal(lines[0], '# Security policy');
  const lead = lines.slice(1, 4).join(' ');
  assert.ok(lead.includes(`https://github.com/${repo}/security/advisories/new`), 'the report link is in the first lines');
  assert.match(lead, /privately/);
  const headings = [...doc.matchAll(/^## (.+)$/gm)].map((hit) => hit[1]);
  assert.deepEqual(headings, [
    'How to report',
    'Supported versions',
    'Scope',
    'Safe harbor',
    'What the tool does on your machine',
    'Checking a release',
    'Audit findings, and what changed',
    'The history of the SVG check',
    'What this file does not show',
  ]);
  assert.ok(lines.length <= 250, `${lines.length} lines, the file is read whole in one sitting`);
  const guide = read('skills', '100x', 'references', 'trust.md').split('\n').length;
  assert.ok(guide <= 150, `trust.md is ${guide} lines`);
});

test('the response targets are stated as targets, with the numbers the policy keeps', () => {
  assert.match(doc, /These are targets of a small project, not promises/);
  assert.match(doc, /within 7 days/);
  assert.match(doc, /within 14 days/);
  assert.match(doc, /within 90 days/);
});

test('every path, link and command the file names exists', () => {
  const missing = [];
  // Backticked paths. A path under `~`, a project-side folder, a placeholder or a glob is not in this repository.
  for (const [, token] of doc.matchAll(/`([^`\n]+)`/g)) {
    if (/[<>*\s=]|^~|^@|^\.100x\/|^https?:|^--|^\d/.test(token)) continue;
    if (!/[/]|\.(?:md|mjs|yml|sh|tsv|json)$/.test(token)) continue;
    if (token.startsWith('100x ')) continue;
    const bare = !token.includes('/');
    const found = bare
      ? ['skills/100x/assets', 'skills/100x/references', 'lib', 'scripts', 'bin', '.'].some((folder) => fs.existsSync(path.join(ROOT, folder, token)))
      : fs.existsSync(path.join(ROOT, token.replace(/\/+$/, '')));
    if (!found) missing.push(token);
  }
  assert.deepEqual(missing, [], 'paths named in backticks');

  const broken = [];
  for (const [, , target] of doc.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
    if (/^https?:/.test(target)) continue;
    const [file, anchor] = target.split('#');
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) broken.push(target);
    else if (anchor && !anchors(fs.readFileSync(full, 'utf8')).has(anchor)) broken.push(target);
  }
  assert.deepEqual(broken, [], 'links in the file');

  const names = new Set([...commands.map((command) => command.name), 'help']);
  const unknown = [...new Set([...doc.matchAll(/`100x ([a-z][a-z-]*)/g)].map((hit) => hit[1]))].filter((name) => !names.has(name));
  assert.deepEqual(unknown, [], 'commands named in backticks');
});

test('what the file says about downloads and defaults is what the code holds', () => {
  assert.ok(doc.includes(`Playwright ${PINS.playwright.version}`), 'the pinned Playwright');
  assert.ok(doc.includes(`@cursor/sdk\` ${PINS['@cursor/sdk'].version}`), 'the pinned Cursor SDK');
  const defaults = JSON.parse(read('lib', 'config.defaults.json'));
  assert.equal(defaults.deploy.preview, 'auto', 'deploy.preview is auto by default, as the findings table says');
  assert.match(doc, /`deploy\.preview` is still `auto`/);
  assert.ok(read('lib', 'config.mjs').includes('is a shell command, so it is read only from the global config'), 'a project file is never read for review.command');
});

test('the audit table names every finding the owner listed, and the limits are written down', () => {
  for (const finding of ['Snyk E004', 'Snyk W011', 'Snyk W012', 'Snyk W013', 'Hub: persistence', 'Hub: dynamic execution', 'Hub: briefs', 'Hub: command execution']) assert.ok(doc.includes(finding), `${finding} has a row`);
  const limits = doc.slice(doc.indexOf('## What this file does not show'));
  for (const limit of [/release workflow has not run/, /v0\.1\.3 and the releases before it were built by hand/, /no scanner was run again/, /keep flagging the skills/, /No person outside the project has reviewed/]) assert.match(limits, limit);
});

test('the file links are in the places a reader starts from', () => {
  assert.match(read('README.md'), /\]\(SECURITY\.md\)/, 'README');
  assert.match(read('CONTRIBUTING.md'), /\]\(SECURITY\.md\)/, 'CONTRIBUTING');
  assert.match(read('plugins', '100x', 'README.md'), /blob\/main\/SECURITY\.md/, 'the plugin README');
  assert.match(read('docs', 'install.md'), /\]\(\.\.\/SECURITY\.md\)/, 'the install page');
});

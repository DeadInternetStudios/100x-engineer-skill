// Read ordinary npm pack archives in memory. Never unpack or execute anything from a candidate.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { sha } from './files.mjs';

export const methodPath = 'docs/examples/benchmark-7-apps.md';
const privatePath = (file) => file.startsWith('scripts/benchmark/') || file === methodPath ||
  file === 'test/benchmark-kit.test.mjs' || file.startsWith('docs/examples/benchmark-7-apps/');
const product = /^(?:bin|lib|skills|vendor|evals|dsh)\//;
const other = ['package.json', 'LICENSE', 'NOTICE.md', 'README.md', 'docs/upstream.md', 'scripts/install.sh'];
const normalize = (s) => s.toLowerCase().replace(/[\W_]+/g, ' ').trim();

function probeStrings(method) {
  return [
    ...method.groups.slice(1).flatMap(({ brief, probes }) => [brief, probes.C1, probes.C8]),
    method.followup, method.disclosure, method.picture, 'the owner’s test cards', 'C8. Second task and exact pass condition',
  ].map(normalize);
}

// Keep concept matches separate from exact test leaks. Generic phrases require a human reading.
const concepts = [
  /round[ -]?robin|tournament schedul/i, /contact sheet|photo (?:grid|sheet)/i,
  /lend (?:my )?books?|book lend|book loans?|library loan/i, /(?:meeting.*time ?zone|time ?zone.*meeting|world clock)/i,
  /ranked[ -]?choice|instant[ -]?runoff/i, /four[ -]in[ -]a[ -]row|connect[ -]?four|connect ?4/i,
];

function inspectText(report, file, bytes, probes) {
  if (bytes.includes(0)) return;
  const text = bytes.toString('utf8');
  const cleaned = normalize(text);
  if (probes.some((needle) => cleaned.includes(needle))) report.exact.push(file);
  for (const [index, concept] of concepts.entries()) if (concept.test(text)) {
    report.related.push({ file, group: String(index + 1).padStart(2, '0') });
  }
}

export function scanTree(root, method) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trimEnd();
  assert.equal(git('status', '--porcelain', '--untracked-files=normal'), '', 'Review and commit the source before freezing');
  const report = { revision: git('rev-parse', 'HEAD'), inspected: 0, related: [], exact: [] };
  const needles = probeStrings(method);
  for (const file of git('ls-files', '-z').split('\0').filter(Boolean)) {
    if (privatePath(file)) continue;
    const target = path.join(root, file);
    if (!fs.lstatSync(target).isFile()) continue;
    inspectText(report, file, fs.readFileSync(target), needles);
    report.inspected++;
  }
  assert.deepEqual(report.exact, [], 'Scored briefs or probes in source outside the method and its tools');
  return report;
}

export function auditArchive(archive, method) {
  const packed = fs.readFileSync(archive);
  const bytes = gunzipSync(packed, { maxOutputLength: 128 * 1024 * 1024 });
  const files = [];
  const paths = new Set();
  const report = { related: [], exact: [] };
  const probes = probeStrings(method);
  let pkg;
  let offset = 0;
  while (offset + 512 <= bytes.length && bytes[offset] !== 0) {
    const header = bytes.subarray(offset, offset + 512);
    const read = (at, length) => header.toString('utf8', at, at + length).split('\0')[0].trim();
    const octal = (at, size) => {
      const field = read(at, size);
      assert.match(field, /^[0-7]+$/, 'Bad tar entry');
      return parseInt(field, 8);
    };
    const sum = header.reduce((n, byte, i) => n + (i >= 148 && i < 156 ? 32 : byte), 0);
    assert.equal(sum, octal(148, 8), 'Corrupt tar header');
    assert.ok([0, 48].includes(header[156]) && !read(345, 155), 'Only regular npm pack files with short paths are accepted');
    const name = read(0, 100);
    assert.match(name, /^package\//);
    const file = name.slice(8);
    assert.ok(!/[\\\r\n]/.test(file) && file.split('/').every((part) => part && part !== '.' && part !== '..'), 'Unsafe path');
    assert.ok(!paths.has(file.toLowerCase()), 'Duplicate archive path');
    paths.add(file.toLowerCase());
    assert.ok(!privatePath(file) && (product.test(file) || other.includes(file)), 'Unexpected archive path ' + file);
    const mode = octal(100, 8);
    const size = octal(124, 12);
    offset += 512;
    assert.ok(offset + size <= bytes.length, 'Truncated archive');
    const body = bytes.subarray(offset, offset + size);
    inspectText(report, file, body, probes);
    if (file === 'package.json') pkg = JSON.parse(body);
    files.push({ path: file, mode, size, sha256: sha(body) });
    offset += Math.ceil(size / 512) * 512;
  }
  assert.ok(offset + 1024 <= bytes.length && !bytes.subarray(offset).some(Boolean), 'Unexpected trailing data');
  assert.equal(pkg?.name, '100x-engineer-skill');
  assert.equal(path.basename(archive), pkg.name + '-' + pkg.version + '.tgz');
  for (const file of ['bin/100x.mjs', 'skills/100x/SKILL.md', 'skills/100x-setup/SKILL.md', 'skills/100x-cook/SKILL.md']) assert.ok(paths.has(file.toLowerCase()), 'Missing ' + file);
  assert.deepEqual(report.exact, [], 'A scored brief or probe occurs in the package');
  files.sort((a, b) => a.path < b.path ? -1 : Number(a.path !== b.path));
  return { name: path.basename(archive), version: pkg.version, sha256: sha(packed), files, ...report };
}

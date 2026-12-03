import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ANCHOR, BADGES, COPIES, ROWS, SLUG, SONAR_KEY, holds, rowOf, withBadges } from '../scripts/trust-badges.mjs';
import { ROOT } from './helpers.mjs';

const CI = `${ANCHOR}https://github.com/${SLUG}/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/${SLUG}/actions/workflows/ci.yml)`;
const PAGE = ['# title', '', CI, '[![release](x.svg)](y)', '', 'text'].join('\n');

test('the README and each of its 19 translations carry the main badges right under the ci badge, and the security row as a paragraph of its own under that line', () => {
  assert.ok(COPIES.length >= 20, 'the README and the 19 translations');
  const main = rowOf('main').map((badge) => badge.markdown);
  const security = rowOf('security').map((badge) => badge.markdown);
  for (const file of COPIES) {
    const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
    const at = lines.findIndex((line) => line.startsWith(ANCHOR));
    assert.ok(at >= 0, `${file} has the ci badge`);
    assert.deepEqual(lines.slice(at + 1, at + 1 + main.length), main, `${file} lacks the main badges. Run node scripts/trust-badges.mjs`);
    const end = lines.indexOf('', at);
    assert.ok(end > at + main.length, `${file}: the line of badges ends with a blank line`);
    assert.deepEqual(lines.slice(end + 1, end + 1 + security.length), security, `${file} lacks the security row. Run node scripts/trust-badges.mjs`);
    assert.equal(lines[end + 1 + security.length], '', `${file}: the security row is a paragraph of its own, with a blank line after it`);
    assert.ok(!lines.slice(at, end).some((line) => security.includes(line)), `${file}: no security badge sits in the line of the other badges`);
  }
});

test('the security row holds only badges of gates that are green on main, and each has a row that is known', () => {
  assert.deepEqual(rowOf('security').map((badge) => badge.alt), ['OpenSSF Scorecard', 'SonarCloud quality gate']);
  for (const badge of BADGES) assert.ok(ROWS.includes(badge.row), `${badge.alt} is in a known row`);
  assert.equal(rowOf('main').length + rowOf('security').length, BADGES.length, 'every badge is in one row');
  assert.ok(!rowOf('security').some((badge) => /skills\.sh|trust hub|socket|snyk/i.test(badge.alt)), 'the skills.sh audits wait until they pass, as docs/contributing.md says');
});

test('every badge belongs to this repository, and the repository is the one in package.json', () => {
  const { repository } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(String(repository.url).includes(SLUG), `package.json names ${SLUG}`);
  for (const badge of BADGES) {
    assert.ok(badge.markdown.includes(SLUG) || badge.markdown.includes(SONAR_KEY), `${badge.alt} points at ${SLUG}, or at ${SONAR_KEY} for SonarCloud`);
    assert.ok(badge.markdown.startsWith(`[![${badge.alt}](https://`), `${badge.alt} is a linked image from https`);
  }
  assert.equal(new Set(BADGES.map((badge) => badge.alt)).size, BADGES.length, 'no two badges share alt text');
});

test('the Scorecard badge reads the result the Scorecard gate reads', () => {
  const gate = fs.readFileSync(path.join(ROOT, 'scripts', 'scorecard-gate.mjs'), 'utf8');
  const scorecard = BADGES.find((badge) => badge.alt === 'OpenSSF Scorecard');
  assert.ok(scorecard, 'there is a Scorecard badge');
  assert.ok(gate.includes('api.scorecard.dev/projects/github.com/'), 'the gate reads api.scorecard.dev');
  assert.ok(scorecard.markdown.includes(`https://api.scorecard.dev/projects/github.com/${SLUG}/badge`));
});

test('the SonarCloud badge reads the project that SonarCloud analyses, and links to the page that shows its gate', () => {
  const sonar = BADGES.find((badge) => badge.alt === 'SonarCloud quality gate');
  assert.ok(sonar, 'there is a SonarCloud badge');
  assert.equal(SONAR_KEY, 'DeadInternetStudios_100x-engineer-skill', 'SonarCloud names an imported project <owner>_<repository>');
  assert.ok(sonar.markdown.includes(`https://sonarcloud.io/api/project_badges/measure?project=${SONAR_KEY}&metric=alert_status`));
  assert.ok(sonar.markdown.endsWith(`(https://sonarcloud.io/summary/new_code?id=${SONAR_KEY})`));
});

test('withBadges puts the main badges under the ci badge and the security row after that line, and a second run changes nothing', () => {
  const once = withBadges(PAGE);
  const lines = once.split('\n');
  const main = rowOf('main').map((badge) => badge.markdown);
  const security = rowOf('security').map((badge) => badge.markdown);
  assert.equal(lines[2], CI);
  assert.deepEqual(lines.slice(3, 3 + main.length), main);
  assert.equal(lines[3 + main.length], '[![release](x.svg)](y)');
  assert.equal(lines[4 + main.length], '', 'the line of badges ends');
  assert.deepEqual(lines.slice(5 + main.length, 5 + main.length + security.length), security);
  assert.equal(lines[5 + main.length + security.length], '', 'the security row is its own paragraph');
  assert.equal(lines[6 + main.length + security.length], 'text');
  assert.equal(withBadges(once), once);
  assert.equal(holds(once), true);
  assert.equal(holds(PAGE), false);
});

test('withBadges replaces an old copy of a badge wherever it is, and keeps every other line', () => {
  const stale = ['# title', '', '[![CodeRabbit reviews](https://old.example/badge)](https://old.example)', CI, 'text', '[![OpenSSF Scorecard](https://old.example/s)](https://old.example)'].join('\n');
  const fixed = withBadges(stale);
  assert.equal(holds(fixed), true);
  assert.ok(!fixed.includes('old.example'), 'the old lines are gone');
  assert.ok(fixed.includes('\ntext'), 'the other lines stay');
  assert.equal(fixed.split('\n').filter((line) => line.startsWith('[![CodeRabbit reviews](')).length, 1);
});

test('a security badge that sat in the line of the other badges moves to its own paragraph, and the blank lines do not pile up', () => {
  const old = ['# title', '', CI, '[![OpenSSF Scorecard](https://old.example/s)](https://old.example)', '[![release](x.svg)](y)', '', 'text'].join('\n');
  const fixed = withBadges(old);
  assert.equal(holds(fixed), true);
  assert.ok(!fixed.includes('old.example'));
  assert.ok(!fixed.includes('\n\n\n'), 'no two blank lines in a row');
  const again = ['# title', '', CI, '[![release](x.svg)](y)', '', ...rowOf('security').map((badge) => badge.markdown), '', 'text'].join('\n');
  assert.equal(withBadges(again), again.replace(CI, `${CI}\n${rowOf('main')[0].markdown}`), 'a page that has the security row keeps it, in the same place');
});

test('withBadges refuses a page with no ci badge, naming the line it looked for', () => {
  assert.throws(() => withBadges('# title\n\ntext'), (error) => error.message.includes(ANCHOR));
});

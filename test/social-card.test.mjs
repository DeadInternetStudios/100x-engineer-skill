// The social preview is uploaded by hand in Settings, so nothing in CI would notice it going stale or being the wrong
// size until someone shares a link. These tests hold the file to the two things GitHub checks and the words it says.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { CARD, page } from '../scripts/social-card.mjs';
import { ROOT } from './helpers.mjs';

const file = path.join(ROOT, 'docs', 'img', 'brand', 'social-preview.png');
const bytes = fs.readFileSync(file);

test('the social preview is the 1280 by 640 PNG GitHub asks for, and small enough to take', () => {
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'a PNG, not a JPEG renamed');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  assert.deepEqual([width, height], [CARD.width, CARD.height], 'the file matches the size the script draws');
  assert.deepEqual([width, height], [1280, 640], 'the size GitHub recommends for a social preview');
  assert.ok(bytes.length < 1000000, `GitHub takes up to 1 MB, this is ${bytes.length} bytes`);
});

test('the card carries the mask, the wordmark and one line in capitals with no full stop', () => {
  assert.equal(CARD.wordmark, '100\u00d7');
  assert.equal(CARD.label, 'ENGINEER SKILL');
  assert.equal(CARD.line, 'VERIFIED BY CONSTRUCTION');
  assert.match(CARD.line, /^[A-Z ]+$/, 'capitals only');
  assert.ok(!CARD.line.endsWith('.'), 'no full stop');
  const html = page('data:image/png;base64,AA==');
  for (const word of [CARD.wordmark, CARD.label, CARD.line]) assert.ok(html.includes(word), `the page draws ${word}`);
  assert.ok(!html.includes('ONE PROMPT'), 'nothing sits under the line');
  assert.ok(!html.includes('13 SKILLS'), 'no footer on the card');
});
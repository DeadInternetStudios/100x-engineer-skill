import assert from 'node:assert/strict';
import test from 'node:test';
import { pendingChecks, playJourney } from '../lib/journey.mjs';
import { resolvePlaywright } from '../lib/playwright.mjs';
import { browserSkip as skip } from './helpers.mjs';

const download = { label: 'Save the receipt', selector: '#save', extension: 'json' };
const journey = {
  steps: [{ download }],
  checks: [{ step: 1, kind: 'download', label: download.label }],
};

const waitForFile = (page, name) => page.waitForEvent('download', {
  predicate: (file) => file.suggestedFilename() === name,
});

async function enableAfterEarlierDownload(page) {
  const control = page.locator(download.selector);
  await Promise.all([
    waitForFile(page, 'earlier.json'),
    page.locator('#earlier').evaluate((link) => link.click()),
  ]);
  assert.equal(await control.isDisabled(), true);
  await control.evaluate((button) => { button.disabled = false; });
}

async function receiptCheck(browser, filename, earlierDownload = false) {
  const page = await browser.newPage({ acceptDownloads: true });
  page.setDefaultTimeout(5000);
  try {
    await page.setContent(`<!doctype html>
      <button id="save" ${earlierDownload ? 'disabled' : ''}>Save receipt</button>
      <a hidden id="earlier" download="earlier.json" href="data:application/octet-stream,%7B%7D"></a>
      <a hidden id="receipt" download="${filename}" href="data:application/octet-stream,%7B%7D"></a>
      <script>
        document.querySelector('#save').onclick = () => document.querySelector('#receipt').click();
      </script>`);

    const record = { checks: pendingChecks(journey), states: [] };
    const snap = async (name) => { record.states.push({ name }); };
    // Start the journey before the other download, and keep the button disabled until Chromium reports it.
    await Promise.all([
      waitForFile(page, filename),
      playJourney(page, journey, record, snap),
      earlierDownload && enableAfterEarlierDownload(page),
    ]);
    return record.checks[0];
  } finally {
    await page.close();
  }
}

test('a journey attributes each download to its requested control', { skip }, async (t) => {
  const browser = await resolvePlaywright().playwright.chromium.launch();
  t.after(() => browser.close());

  await t.test('a button that downloads the requested format passes', async () => {
    const check = await receiptCheck(browser, 'receipt.json');
    assert.equal(check.status, 'passed', check.detail);
    assert.equal(check.format, 'json');
  });

  await t.test('a download while the button is disabled cannot mask its wrong format', async () => {
    const check = await receiptCheck(browser, 'wrong.txt', true);
    assert.equal(check.status, 'failed', check.detail);
    assert.match(check.detail, /did not end in \.json/);
  });
});

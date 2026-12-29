import { CliError } from './errors.mjs';

// Do the browser's actionability checks before listening for a file. An
// unrelated download while the export control is disabled proves nothing.
export async function fileEvent(page, selector, touch, event) {
  const control = page.locator(selector);
  const action = touch ? 'tap' : 'click';
  await control[action]({ trial: true });
  const [file] = await Promise.all([
    page.waitForEvent(event, { timeout: event === 'download' ? 15000 : 10000 }),
    control[action](),
  ]);
  return file;
}

// A restore has no path, name or input data in the recipe. It consumes only
// the most recent download, and the next check must inspect the app.
export function backupSteps(steps, target) {
  const planned = [];
  let previous = -1;
  let needsCheck = false;
  for (const [i, step] of steps.entries()) {
    if (step.download) {
      if (needsCheck) throw new CliError('Check the result of restore with an expect step before another download.');
      previous = i;
    }
    if (step.expect) needsCheck = false;
    if (!step.restore) continue;
    const download = steps[previous]?.download;
    const formats = [download?.extension].flat();
    if (download?.open !== true || formats.length !== 1 || formats[0] !== 'json') {
      throw new CliError(`Journey step ${i + 1} needs a new JSON download with open set to true before restore.`);
    }
    planned.push(previous);
    previous = -1;
    needsCheck = true;
  }
  if (needsCheck) throw new CliError('Follow restore with an expect step that checks the result.');
  if (planned.length && target !== undefined && !local(target)) {
    throw new CliError('Restore needs a local file or a loopback web address without credentials.');
  }
  return planned;
}

function parse(address) {
  try {
    return new URL(address);
  } catch {
    return null;
  }
}

function local(address) {
  const url = parse(address);
  if (!url || url.username || url.password) return null;
  if (url.protocol === 'file:') return !url.host ? url : null;
  return ['http:', 'https:'].includes(url.protocol) && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) ? url : null;
}

// Scope is per viewport. A different file is a different app even though
// file URLs all have the same opaque origin. Never forward a local file URL.
export function backupFor(target) {
  const source = local(target);
  const sameApp = (address) => {
    const url = local(address);
    if (!source || !url || source.origin !== url.origin) return false;
    return source.protocol !== 'file:' || source.pathname === url.pathname;
  };
  const allowedDownload = (address) => {
    const url = parse(address);
    if (!url || !source) return false;
    if (url.protocol === 'blob:') return source.origin === url.origin;
    return source.protocol !== 'file:' && sameApp(address);
  };
  let saved;
  return {
    sameApp,
    accepts(page, file) {
      return sameApp(page.url()) && file.page() === page && allowedDownload(file.url());
    },
    keep(bytes) {
      saved = bytes;
    },
    async restore(page, selector, touch) {
      const error = 'Restore needs a file chooser in the original local app, outside any frame.';
      if (!saved || !sameApp(page.url())) return { error };
      const chooser = await fileEvent(page, selector, touch, 'filechooser');
      if (await chooser.element().ownerFrame() !== page.mainFrame() || !sameApp(page.url())) return { error };
      const buffer = saved;
      saved = undefined;
      await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer });
      return null;
    },
  };
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CliError, plainMessage } from './errors.mjs';
import { posix, REPO_ROOT } from './paths.mjs';

// `npx` unpacks a package into <npm cache>/_npx/<hash>/node_modules/<name> for one run. That folder is npm's private cache. `rm -rf ~/.npm`,
// a cleaner app or a fresh container removes it, and every link into it dangles. A clone and `npm install -g` are not there, and `pnpm dlx`
// runs the code from pnpm's own store, so those keep linking to where they are and `--copy` covers the other launchers.
const LAUNCHER_CACHE = /[\\/]_npx[\\/][^\\/]+[\\/]node_modules[\\/]/;
export const inLauncherCache = (root = REPO_ROOT) => LAUNCHER_CACHE.test(root);

// Where the copy lives: in the 100x home folder, which `X100_HOME` moves.
export const copyDir = (home) => path.join(home, 'pkg');

const SKIP = new Set(['.DS_Store', 'node_modules', '.git']);

const lstat = (p) => {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
};

function walk(root, rel, out) {
  if (!fs.statSync(path.join(root, rel)).isDirectory()) {
    out.push(rel);
    return;
  }
  for (const name of fs.readdirSync(path.join(root, rel)).sort()) if (!SKIP.has(name)) walk(root, path.join(rel, name), out);
}

// What npm would publish from this folder: package.json, the README, the LICENSE and each path of `files`. The same list is copied and hashed,
// so a copy from a clone is the package and not the clone's tests, benchmarks and pictures.
export function packageFiles(root) {
  const { files = [] } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const found = [];
  for (const entry of ['package.json', 'README.md', 'LICENSE', ...files]) if (fs.existsSync(path.join(root, entry))) walk(root, entry, found);
  return [...new Set(found)].sort();
}

export function packageHash(root) {
  const hash = crypto.createHash('sha256');
  for (const rel of packageFiles(root)) hash.update(`${posix(rel)}\0`).update(fs.readFileSync(path.join(root, rel))).update('\0');
  return hash.digest('hex');
}

function sameFolder(a, b) {
  try {
    return fs.realpathSync.native(a) === fs.realpathSync.native(b);
  } catch {
    return false;
  }
}

// True when this code is the copy in that home folder, so there is nothing to copy and the install can run as it is.
export const runsFromCopy = (home, root = REPO_ROOT) => sameFolder(copyDir(home), root);

function sameFiles(a, b) {
  try {
    return packageHash(a) === packageHash(b);
  } catch {
    return false;
  }
}

// A run that stopped between the two renames of a swap leaves no `pkg` and the old one beside it. Put it back, and drop what a copy left half made.
function recover(home) {
  const dir = copyDir(home);
  for (const name of fs.readdirSync(home).filter((entry) => /^pkg\.(new|old)-/.test(entry)).sort()) {
    const leftover = path.join(home, name);
    if (name.startsWith('pkg.old-') && !fs.existsSync(dir)) fs.renameSync(leftover, dir);
    else fs.rmSync(leftover, { recursive: true, force: true });
  }
}

// The hash folder of npm's cache says nothing to the person reading the line, so it is not printed.
const named = (from) => (inLauncherCache(from) ? "the package in npm's npx cache" : from);

const failure = (dir, error) => new CliError(`could not copy the package to ${dir}: ${plainMessage(error).replace(/\.?$/, '.')} The install that was there is untouched.`);

// Copies the package into <home>/pkg, as a new folder that is swapped in so `pkg` is the old package or the new one and never half of either.
// Returns the event to show and the folders this made, which the install record keeps so that uninstall gives them back.
export function copyPackage({ home, from = REPO_ROOT, dryRun = false }) {
  const dir = copyDir(home);
  const event = (status, detail) => ({ kind: 'copy', status, path: dir, detail });
  if (lstat(home) && !fs.statSync(home).isDirectory()) throw new CliError(`${home} is a file, so the 100x home folder cannot be made there. Move it aside, or name another folder with --home.`);
  if (!dryRun && fs.existsSync(home)) recover(home);
  const state = lstat(dir);
  if (state?.isSymbolicLink()) throw new CliError(`${dir} is a symbolic link, so the package would be copied through it. Remove the link and run again.`);
  if (state && !state.isDirectory()) throw new CliError(`${dir} is a file, so the package cannot be copied there. Move it aside and run again.`);
  if (state && sameFolder(dir, from)) return { event: event('unchanged', 'this is the copy that is running'), made: [] };
  if (state && sameFiles(dir, from)) return { event: event('unchanged', `the same files as ${named(from)}`), made: [] };
  if (dryRun) return { event: event(state ? 'would update' : 'would create', `a copy of ${named(from)}, so the links do not depend on it`), made: [] };

  const made = [];
  if (!fs.existsSync(home)) {
    fs.mkdirSync(home, { recursive: true });
    made.push(home);
  }
  const fresh = `${dir}.new-${process.pid}`;
  try {
    for (const rel of packageFiles(from)) {
      fs.mkdirSync(path.dirname(path.join(fresh, rel)), { recursive: true });
      fs.copyFileSync(path.join(from, rel), path.join(fresh, rel));
    }
  } catch (error) {
    fs.rmSync(fresh, { recursive: true, force: true });
    throw failure(dir, error);
  }
  const old = `${dir}.old-${process.pid}`;
  const replacing = fs.existsSync(dir);
  try {
    if (replacing) fs.renameSync(dir, old);
    try {
      fs.renameSync(fresh, dir);
    } catch (error) {
      if (replacing) fs.renameSync(old, dir);
      throw error;
    }
  } catch (error) {
    fs.rmSync(fresh, { recursive: true, force: true });
    throw failure(dir, error);
  }
  if (replacing) fs.rmSync(old, { recursive: true, force: true });
  return { event: event(replacing ? 'updated' : 'created', `a copy of ${named(from)}, so the links do not depend on it`), made };
}

// Uninstall takes the copy away when this install made it. The record is a file the owner can edit, so it is only believed for the one path this makes.
export function removeCopy({ recorded, home, dryRun = false }) {
  const dir = copyDir(home);
  const event = (status, detail = '') => ({ kind: 'copy', status, path: recorded, detail });
  if (path.resolve(recorded) !== path.resolve(dir)) return event('kept', `the record names it, but this install only makes ${dir}`);
  const state = lstat(dir);
  if (!state) return event('gone');
  if (state.isSymbolicLink() || !state.isDirectory()) return event('kept', 'is not a folder this install made');
  if (!dryRun) fs.rmSync(dir, { recursive: true, force: true });
  return event(dryRun ? 'would remove' : 'removed');
}

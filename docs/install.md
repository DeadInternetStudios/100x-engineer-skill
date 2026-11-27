# Install, in full

The short version is in the [README](../README.md#install). This page has every option and every file the installer touches.

100x is two parts. The skills are folders an agent reads. They call one command line tool, `100x`, for what a prompt cannot do: the clock, the screenshots, the judge, the checks and the report. Both parts are in this repo. You need Node 22 or newer. Playwright is found in the project or in `~/.100x`. If neither has it, `100x browsers` installs it into `~/.100x`.

There are four ways in. The first gives you everything and is the one this repo is tested on.

### From a clone

Clone or download this repo, `cd` into it, then run the installer:

```bash
./scripts/install.sh --dry-run   # preview
./scripts/install.sh
```

The installer makes symlinks, a few small files and the folders for them, and nothing else. It never writes through a symlink it finds in the way.

- `~/.100x/` with the CLI link in `bin/`, `repo` (where this checkout lives), `config.json`, `profile.md` and a record of what it made (`install.json`).
- `~/.local/bin/100x`, so `100x` works in any shell that has that folder on its PATH.
- One link for each skill in `~/.agents/skills`: `100x` and its modes `100x-mockup`, `100x-wrapup`, `100x-overnight`, `100x-report`, `100x-setup`, `100x-continue`, `100x-judge`, `100x-grind`, `100x-solo`, `100x-status`, `100x-adhd` and `100x-bakeoff`. Claude Code, Codex, OpenCode and Cursor read their own skills folders instead. When one is on your machine the installer says so at the end and prints the command that links the skills there too (`--also claude,codex,opencode,cursor`).
- One more link, for the helper skill `unslop-text`. It points at the pinned copy in `vendor/`, and the run uses it as `100x text`. A link you made to your own copy is kept unless you pass `--force`. Pass `--unslop-text <dir>` to link a checkout, or `--no-unslop` to skip it. An older install that linked `unslop-design` loses that link the next time you run the installer, and gets back the one you had made before.

Run it again any time. It reports `unchanged` for what is already right. It never replaces a real folder or file, and it replaces a link that points elsewhere only with `--force`. A `git pull` in this repo updates the install because everything is a link.

### With npx, no clone and nothing to keep

This works once the package is published to npm as `100x`.

```bash
npx 100x install
```

`npx` unpacks the package into npm's cache (`<npm cache>/_npx/<hash>/node_modules/100x`) for that one run. That folder is npm's, and `rm -rf ~/.npm` or a cleaner app empties it. Links into it would then point at nothing. So the installer notices where it is running from, copies the package to `~/.100x/pkg` (inside `X100_HOME` when you set one) and links from there. The skills, the `100x` command and `100x doctor` all read that copy, and they keep working after npm's cache is gone.

The copy holds what npm publishes (`package.json`, the README, the LICENSE and the folders listed in `files`) and nothing else. It is swapped in as a whole, so `pkg` is the old package or the new one and never half of either. If the copy fails, the install that was there stays as it was, and the message says why.

To update, run `npx 100x@latest install`. The copy is replaced in place and the links, which point at `~/.100x/pkg`, do not change. Run it again with the same package and everything reports `unchanged`. The copy is replaced as a whole, so a file you edit inside `~/.100x/pkg` is gone after the next update. Keep your own changes in `~/.100x/config.json` and `~/.100x/profile.md`, which an update leaves alone, or install from a clone, which you can edit and `git pull`.

To remove it, run `100x install --uninstall`. It removes the copy and, when the install made `~/.100x`, the folder too. A `pkg` the install did not make is left alone.

`npx` is the only launcher the installer detects by itself. `pnpm dlx` runs the code from pnpm's own store, at a path that does not say it is a cache (measured), so it needs `--copy`: `pnpm dlx 100x install --copy`. Pass `--copy` for `bunx` and `yarn dlx` too. `--copy` does the same from a clone, which links the skills to a copy of the package and not to the clone.

An install that an older `npx` run made links into npm's cache itself. `100x doctor` says so (`npx cache`, a warning), and `npx 100x@latest install --force` moves it to the copy. Without `--force` the installer leaves those links alone, as it does for any link that points somewhere else, and says `Not finished`. `100x install --uninstall` does not give a link into the cache back.

What has not been measured: Windows, `bunx` and `yarn dlx` were not run, and `npx 100x@latest` was run against an offline tarball, not against the registry.

### With npm, no clone

```bash
npm install -g github:DeadInternetStudios/100x-engineer-skill
100x install
```

The first line puts the tool on your PATH, with the skills inside the package. The second does what the installer above does, from there. `npm update -g` replaces the package, so run `100x install` again after it. This links to npm's global folder, which is not a cache and stays.

The package was called `100x-engineer-skill` before it was `100x`. A global install of the old name owns the `100x` command, so a global install of the new package (`npm install -g 100x` or the line above) stops with `EEXIST` until you run `npm uninstall -g 100x-engineer-skill`.

### On Windows

The same ways work in PowerShell, cmd and Git Bash. Three things differ.

- **A POSIX shell.** The commands you set for a judge or a prototype, such as `review.command`, are written for `sh` with `$VARIABLES`. 100x runs them with the `sh.exe` that Git for Windows installs. It looks on PATH and in the usual Git folders, and `X100_SH` names another one. Claude Code needs Git for Windows too, so you probably have it already.
- **Links.** Windows lets only an administrator, or a machine in Developer Mode, make a symlink. The installer tries one and, when Windows refuses, makes a junction for each skill folder, which the agent apps read the same way. The `100x` program is two small launchers that run `node` on this checkout, `100x.cmd` for cmd and PowerShell and `100x` for Git Bash. The installer says which kind it made. `100x doctor` counts all three as installed, and `--uninstall` removes them. `X100_NO_SYMLINK=1` asks for the junction and launcher path even where symlinks work.
- **Folders.** The launchers go to `%USERPROFILE%\.local\bin`, which is not on PATH until you add it in Windows Settings (search for "environment variables"). `npm install -g` puts `100x` on PATH by itself. Playwright keeps its browsers in `%LOCALAPPDATA%\ms-playwright`.

A `git pull` in this repo updates the install, because the junctions and launchers point at this checkout.

### With skills.sh

[skills.sh](https://skills.sh) is a directory of skills and a command line tool, `skills`, that copies them into the apps you use. There is nothing to submit: a repo is listed once people install it with that tool.

```bash
npx skills add DeadInternetStudios/100x-engineer-skill --skill '*' -g   # all thirteen skills, copied into your global skills folder (-g, or `100x install` does not see them)
npx skills add DeadInternetStudios/100x-engineer-skill --list         # what is in the repo, installing nothing
npx skills update -g                                                  # bring the copies up to date
```

The `skills` tool installs skills and nothing else, so the `100x` tool still has to come from one of the two ways above. Run `100x install` after it: it sees the copies, reports `present`, and does not touch them. `100x doctor` says whether each copy holds the same files as the checkout the tool runs from, because a skill written for a newer tool can call a command an older one does not have.

Every skill is complete in its own folder, so one installed alone is not broken. It names the other skills by their names and prints the guides they share with `100x ref <name>`, and `100x validate` fails on any skill that points at a file outside its own folder. The `skills` tool counts installs anonymously. `DISABLE_TELEMETRY=1` turns that off.

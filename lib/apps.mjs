import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Every coding agent harness that loads a `skills/<name>/SKILL.md` folder is in this one table. The installer, the closing
// lines, the compatibility page, the docs check and the tests all read it, so no page can name a folder the installer does
// not write, and no folder can be written that no page names.
//
// `own` is the app's own skills folder, relative to the home folder. `null` means the app has no global folder of its own
// and reads the shared `~/.agents/skills` folder, or a folder inside the repository only (`project`).
// `agents` says the app reads that shared folder, which every install writes, so a default install already reaches it.
// `call` is how a person invokes a skill there: `slash` for /100x, `dollar` for $100x, `skill` for Pi's /skill:100x,
// `name` for the apps whose docs say to say the skill name, and `null` when no source here states one. Nothing is
// guessed into this column.
// `source` is where the folder came from, and it is not decoration. `vendor` means the app's own documentation or help
// page names that folder. `table` means the folder is from the skills CLI agent table
// (https://github.com/vercel-labs/skills/blob/main/docs/agents.md) and no vendor page was read for this repository. The
// compatibility page prints which is which, because a documented path and a tested one are different claims.
export const APPS = {
  claude: { name: 'Claude Code', own: ['.claude', 'skills'], agents: false, call: 'slash', source: 'vendor' },
  codex: { name: 'Codex', own: ['.codex', 'skills'], agents: true, call: 'dollar', source: 'vendor' },
  cursor: { name: 'Cursor', own: ['.cursor', 'skills'], agents: true, call: 'slash', source: 'vendor' },
  grok: { name: 'Grok', own: ['.grok', 'skills'], agents: true, call: 'slash', source: 'table' },
  opencode: { name: 'OpenCode', own: ['.config', 'opencode', 'skills'], agents: true, call: 'name', source: 'vendor' },
  pi: { name: 'Pi', own: ['.pi', 'agent', 'skills'], agents: true, call: 'skill', source: 'table' },
  gemini: { name: 'Gemini CLI', own: ['.gemini', 'skills'], agents: true, call: 'name', source: 'vendor' },
  copilot: { name: 'GitHub Copilot', own: ['.copilot', 'skills'], agents: true, call: 'name', source: 'vendor' },
  windsurf: { name: 'Windsurf', own: ['.codeium', 'windsurf', 'skills'], agents: false, call: 'name', source: 'table' },
  amp: { name: 'Amp, Replit and Universal', own: ['.config', 'agents', 'skills'], agents: false, call: 'name', source: 'table' },
  antigravity: { name: 'Antigravity', own: ['.gemini', 'config', 'skills'], agents: false, call: 'name', source: 'table' },
  qwen: { name: 'Qwen Code', own: ['.qwen', 'skills'], agents: false, call: 'name', source: 'table' },
  kiro: { name: 'Kiro CLI', own: ['.kiro', 'skills'], agents: false, call: 'name', source: 'table' },
  junie: { name: 'Junie', own: ['.junie', 'skills'], agents: false, call: 'name', source: 'table' },
  roo: { name: 'Roo Code', own: ['.roo', 'skills'], agents: false, call: 'name', source: 'table' },
  kilo: { name: 'Kilo Code', own: ['.kilo', 'skills'], agents: true, call: 'name', source: 'table' },
  continue: { name: 'Continue', own: ['.continue', 'skills'], agents: false, call: 'name', source: 'table' },
  droid: { name: 'Droid', own: ['.factory', 'skills'], agents: true, call: 'name', source: 'table' },
  goose: { name: 'Goose', own: ['.config', 'goose', 'skills'], agents: false, call: 'name', source: 'table' },
  openhands: { name: 'OpenHands', own: ['.openhands', 'skills'], agents: false, call: 'name', source: 'table' },
  crush: { name: 'Crush', own: ['.config', 'crush', 'skills'], agents: false, call: 'name', source: 'table' },
  aider: { name: 'AiderDesk', own: ['.aider-desk', 'skills'], agents: false, call: 'name', source: 'table' },
  augment: { name: 'Augment', own: ['.augment', 'skills'], agents: false, call: 'name', source: 'table' },
  trae: { name: 'Trae', own: ['.trae', 'skills'], agents: false, call: 'name', source: 'table' },
  traecn: { name: 'Trae CN', own: ['.trae-cn', 'skills'], agents: false, call: 'name', source: 'table' },
  zencoder: { name: 'Zencoder and Zenflow', own: ['.zencoder', 'skills'], agents: false, call: 'name', source: 'table' },
  codebuddy: { name: 'CodeBuddy', own: ['.codebuddy', 'skills'], agents: false, call: 'name', source: 'table' },
  openclaw: { name: 'OpenClaw', own: ['.openclaw', 'skills'], agents: false, call: 'name', source: 'table' },
  tabnine: { name: 'Tabnine CLI', own: ['.tabnine', 'agent', 'skills'], agents: false, call: 'name', source: 'table' },
  qoder: { name: 'Qoder', own: ['.qoder', 'skills'], agents: false, call: 'name', source: 'table' },
  qodercn: { name: 'Qoder CN', own: ['.qoder-cn', 'skills'], agents: false, call: 'name', source: 'table' },
  commandcode: { name: 'Command Code', own: ['.commandcode', 'skills'], agents: false, call: 'name', source: 'table' },
  astrbot: { name: 'AstrBot', own: ['.astrbot', 'data', 'skills'], agents: false, call: 'name', source: 'table' },
  autohand: { name: 'Autohand Code', own: ['.autohand', 'skills'], agents: false, call: 'name', source: 'table' },
  bob: { name: 'Bob', own: ['.bob', 'skills'], agents: false, call: 'name', source: 'table' },
  codearts: { name: 'CodeArts Agent', own: ['.codeartsdoer', 'skills'], agents: false, call: 'name', source: 'table' },
  codemaker: { name: 'Codemaker', own: ['.codemaker', 'skills'], agents: false, call: 'name', source: 'table' },
  codestudio: { name: 'Code Studio', own: ['.codestudio', 'skills'], agents: false, call: 'name', source: 'table' },
  cortex: { name: 'Cortex', own: ['.snowflake', 'cortex', 'skills'], agents: false, call: 'name', source: 'table' },
  deepagents: { name: 'Deep Agents', own: ['.deepagents', 'agent', 'skills'], agents: false, call: 'name', source: 'table' },
  devin: { name: 'Devin for Terminal', own: ['.config', 'devin', 'skills'], agents: false, call: 'name', source: 'table' },
  firebender: { name: 'Firebender', own: ['.firebender', 'skills'], agents: false, call: 'name', source: 'table' },
  forge: { name: 'ForgeCode', own: ['.forge', 'skills'], agents: false, call: 'name', source: 'table' },
  hermes: { name: 'Hermes Agent', own: ['.hermes', 'skills'], agents: false, call: 'name', source: 'table' },
  inferencesh: { name: 'inference.sh', own: ['.inferencesh', 'skills'], agents: false, call: 'name', source: 'table' },
  jazz: { name: 'Jazz', own: ['.jazz', 'skills'], agents: false, call: 'name', source: 'table' },
  iflow: { name: 'iFlow CLI', own: ['.iflow', 'skills'], agents: false, call: 'name', source: 'table' },
  kimchi: { name: 'Kimchi', own: ['.config', 'kimchi', 'harness', 'skills'], agents: false, call: 'name', source: 'table' },
  kode: { name: 'Kode', own: ['.kode', 'skills'], agents: false, call: 'name', source: 'table' },
  lingma: { name: 'Lingma', own: ['.lingma', 'skills'], agents: false, call: 'name', source: 'table' },
  mcpjam: { name: 'MCPJam', own: ['.mcpjam', 'skills'], agents: false, call: 'name', source: 'table' },
  minimax: { name: 'MiniMax Code', own: ['.minimax', 'skills'], agents: false, call: 'name', source: 'table' },
  vibe: { name: 'Mistral Vibe', own: ['.vibe', 'skills'], agents: false, call: 'name', source: 'table' },
  moxby: { name: 'Moxby', own: ['.moxby', 'skills'], agents: false, call: 'name', source: 'table' },
  mux: { name: 'Mux', own: ['.mux', 'skills'], agents: false, call: 'name', source: 'table' },
  neovate: { name: 'Neovate', own: ['.neovate', 'skills'], agents: false, call: 'name', source: 'table' },
  ona: { name: 'Ona', own: ['.ona', 'skills'], agents: false, call: 'name', source: 'table' },
  pochi: { name: 'Pochi', own: ['.pochi', 'skills'], agents: false, call: 'name', source: 'table' },
  posit: { name: 'Posit Assistant', own: ['.posit', 'assistant', 'skills'], agents: false, call: 'name', source: 'table' },
  reasonix: { name: 'Reasonix', own: ['.reasonix', 'skills'], agents: false, call: 'name', source: 'table' },
  rovodev: { name: 'Rovo Dev', own: ['.rovodev', 'skills'], agents: false, call: 'name', source: 'table' },
  terramind: { name: 'Terramind', own: ['.terramind', 'skills'], agents: false, call: 'name', source: 'table' },
  tinycloud: { name: 'Tinycloud', own: ['.tinycloud', 'skills'], agents: false, call: 'name', source: 'table' },
  zcode: { name: 'ZCode', own: ['.zcode', 'skills'], agents: false, call: 'name', source: 'table' },
  adal: { name: 'Adal', own: ['.adal', 'skills'], agents: false, call: 'name', source: 'table' },
  // No global folder of their own: these read the shared ~/.agents/skills folder, which every install writes.
  cline: { name: 'Cline', own: null, agents: true, call: null, source: 'table' },
  dexto: { name: 'Dexto', own: null, agents: true, call: null, source: 'table' },
  fx: { name: 'fx', own: null, agents: true, call: null, source: 'table' },
  kimi: { name: 'Kimi Code CLI', own: null, agents: true, call: null, source: 'table' },
  loaf: { name: 'Loaf', own: null, agents: true, call: null, source: 'table' },
  sarvam: { name: 'Sarvam Code', own: null, agents: true, call: null, source: 'table' },
  warp: { name: 'Warp', own: null, agents: true, call: null, source: 'table' },
  zed: { name: 'Zed', own: null, agents: true, call: null, source: 'table' },
  // A folder inside the repository only, with no global one. `100x install --project` writes it.
  eve: { name: 'Eve', own: null, agents: false, call: null, source: 'table', project: true },
  promptscript: { name: 'PromptScript', own: null, agents: false, call: null, source: 'table', project: true },
};

// The order a person meets these apps in: the ones this repository is built around, then the apps with a folder of their
// own, then the ones that read only the shared folder.
export const APP_ORDER = Object.keys(APPS);

export const appIds = () => APP_ORDER.filter((id) => APPS[id]);
export const appName = (id) => APPS[id]?.name ?? id;
// The parent folder an app keeps its skills in, which is what an install checks for, so a plan names the app and not a file.
export const appFolder = (id, home = os.homedir()) => (APPS[id]?.own ? path.dirname(ownDir(id, home)) : home);
export const ownDir = (id, home = os.homedir()) => (APPS[id]?.own ? path.join(home, ...APPS[id].own) : null);
// The folder as the docs print it, with a leading ~ and forward slashes.
export const shownDir = (id) => (APPS[id]?.own ? '~/' + APPS[id].own.join('/') : '~/.agents/skills');
export const readsAgents = (id) => Boolean(APPS[id]?.agents);
export const isVendor = (id) => APPS[id]?.source === 'vendor';
// Every app the installer can link into: it has a folder of its own, or it reads the one folder every install writes.
export const installable = () => appIds().filter((id) => APPS[id].own || APPS[id].agents);
// The apps a default install already reaches, and the ones it has to be told about.
export const reachableByDefault = () => appIds().filter((id) => APPS[id].agents || APPS[id].project);
export const ownFolderApps = () => appIds().filter((id) => APPS[id].own);

// A list reads the way a sentence does: "A", "A and B", "A, B and C".
export const names = (ids) => {
  const list = ids.map((id) => appName(id));
  return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list.at(-1);
};

// How to call the skill in this app, as a person would type it, or null when no source states one.
export const callText = (id) => {
  const call = APPS[id]?.call;
  if (call === 'dollar') return '`$100x`';
  if (call === 'skill') return '`/skill:100x`';
  if (call === 'slash') return '`/100x`';
  if (call === 'name') return '`100x`';
  return null;
};

// The apps whose own folder is on this machine and that a default install therefore does not reach, because they do not
// read the shared folder. An app that reads both is reached already, so it is never listed as missing.
export const appsHere = (home = os.homedir()) => appIds().filter((id) => {
  const app = APPS[id];
  if (!app.own || app.agents) return false;
  return fs.existsSync(appFolder(id, home));
});

// Every app whose own folder is on this machine, whether a default install reaches it or not. An app with no folder of its
// own has no footprint to find, so it is never counted here: the shared folder it reads is what the install writes.
export const allAppsHere = (home = os.homedir()) => appIds().filter((id) => Boolean(APPS[id].own) && fs.existsSync(appFolder(id, home)));

// Two app ids may share one folder only when it is the shared folder every install writes; a second id on one own folder
// would make the closing line name an app whose skills are someone else's. The tests hold this.
export const sharedOwnDirs = () => {
  const seen = new Map();
  for (const id of appIds()) {
    const dir = shownDir(id);
    if (dir === '~/.agents/skills') continue;
    if (!seen.has(dir)) seen.set(dir, []);
    seen.get(dir).push(id);
  }
  return [...seen].filter(([, ids]) => ids.length > 1);
};

export const SOURCES = {
  vendor: 'the app\'s own documentation',
  table: 'https://github.com/vercel-labs/skills/blob/main/docs/agents.md',
};

# Harnesses

100x is skill folders plus one command line tool, so it runs in any app that loads `SKILL.md` folders and can run shell commands.
This page lists the 73 apps this repo installs into. It is generated from `lib/apps.mjs`, so a row cannot say one thing while the table says another.

Every one of them is reached by `100x install`: 17 read `~/.agents/skills`, which every install writes, and the other 56 take a link in their own folder with `--also <id>` or `--also all`.

## What compatibility means here

- **The folder.** A skill is a folder with a `SKILL.md` in it. The app either reads the shared `~/.agents/skills` folder or its own, and the tables below say which.
- **The call.** A skill starts with a slash, a dollar sign, a `/skill:` prefix or its name in words. The Call column gives the form a source states. Where no source states one, the row says so instead of guessing.
- **The format.** Every skill here is plain `SKILL.md`: `name` and `description` in the front matter, a body under 500 lines, and the first 200 characters of the description carrying the words that make it fire. No harness-specific key, and no `allowed-tools`, whose tool names differ from app to app and which some apps do not read.
- **The tool.** The skills call `100x`, which needs Node 22 or newer and git, and nothing an app injects. A judge or a helper is a separate process, so an app that cannot run commands cannot run 100x.

## How the install reaches an app

| Route | What it does | For |
|---|---|---|
| `100x install` | Links every skill into `~/.agents/skills` | an app that reads the shared folder |
| `100x install --also <id>` | Links them into that app's own folder too | an app that reads its own folder |
| `100x install --also all` | Every app whose folder is on this machine | a machine with several apps |
| `100x install --also-dir <folder>` | Any folder an app reads, by path | an app this table does not list |
| `100x install --project [<dir>]` | Copies them into `<dir>/.agents/skills` | a cloud or sandboxed agent that reads the repository |

The ids are the ones in the tables below. `100x install --dry-run` prints what it would link where, and a machine with thirty app folders gets a closing line that names three and counts the rest.

## Apps with their own skills folder

| App | Call | Skills folder | Folder from |
|---|---|---|---|
| Claude Code (`claude`) | `/100x` | `~/.claude/skills` | its own docs |
| Windsurf (`windsurf`) | `100x` | `~/.codeium/windsurf/skills` | the shared table |
| Amp, Replit and Universal (`amp`) | `100x` | `~/.config/agents/skills` | the shared table |
| Antigravity (`antigravity`) | `100x` | `~/.gemini/config/skills` | the shared table |
| Qwen Code (`qwen`) | `100x` | `~/.qwen/skills` | the shared table |
| Kiro CLI (`kiro`) | `100x` | `~/.kiro/skills` | the shared table |
| Junie (`junie`) | `100x` | `~/.junie/skills` | the shared table |
| Roo Code (`roo`) | `100x` | `~/.roo/skills` | the shared table |
| Continue (`continue`) | `100x` | `~/.continue/skills` | the shared table |
| Goose (`goose`) | `100x` | `~/.config/goose/skills` | the shared table |
| OpenHands (`openhands`) | `100x` | `~/.openhands/skills` | the shared table |
| Crush (`crush`) | `100x` | `~/.config/crush/skills` | the shared table |
| AiderDesk (`aider`) | `100x` | `~/.aider-desk/skills` | the shared table |
| Augment (`augment`) | `100x` | `~/.augment/skills` | the shared table |
| Trae (`trae`) | `100x` | `~/.trae/skills` | the shared table |
| Trae CN (`traecn`) | `100x` | `~/.trae-cn/skills` | the shared table |
| Zencoder and Zenflow (`zencoder`) | `100x` | `~/.zencoder/skills` | the shared table |
| CodeBuddy (`codebuddy`) | `100x` | `~/.codebuddy/skills` | the shared table |
| OpenClaw (`openclaw`) | `100x` | `~/.openclaw/skills` | the shared table |
| Tabnine CLI (`tabnine`) | `100x` | `~/.tabnine/agent/skills` | the shared table |
| Qoder (`qoder`) | `100x` | `~/.qoder/skills` | the shared table |
| Qoder CN (`qodercn`) | `100x` | `~/.qoder-cn/skills` | the shared table |
| Command Code (`commandcode`) | `100x` | `~/.commandcode/skills` | the shared table |
| AstrBot (`astrbot`) | `100x` | `~/.astrbot/data/skills` | the shared table |
| Autohand Code (`autohand`) | `100x` | `~/.autohand/skills` | the shared table |
| Bob (`bob`) | `100x` | `~/.bob/skills` | the shared table |
| CodeArts Agent (`codearts`) | `100x` | `~/.codeartsdoer/skills` | the shared table |
| Codemaker (`codemaker`) | `100x` | `~/.codemaker/skills` | the shared table |
| Code Studio (`codestudio`) | `100x` | `~/.codestudio/skills` | the shared table |
| Cortex (`cortex`) | `100x` | `~/.snowflake/cortex/skills` | the shared table |
| Deep Agents (`deepagents`) | `100x` | `~/.deepagents/agent/skills` | the shared table |
| Devin for Terminal (`devin`) | `100x` | `~/.config/devin/skills` | the shared table |
| Firebender (`firebender`) | `100x` | `~/.firebender/skills` | the shared table |
| ForgeCode (`forge`) | `100x` | `~/.forge/skills` | the shared table |
| Hermes Agent (`hermes`) | `100x` | `~/.hermes/skills` | the shared table |
| inference.sh (`inferencesh`) | `100x` | `~/.inferencesh/skills` | the shared table |
| Jazz (`jazz`) | `100x` | `~/.jazz/skills` | the shared table |
| iFlow CLI (`iflow`) | `100x` | `~/.iflow/skills` | the shared table |
| Kimchi (`kimchi`) | `100x` | `~/.config/kimchi/harness/skills` | the shared table |
| Kode (`kode`) | `100x` | `~/.kode/skills` | the shared table |
| Lingma (`lingma`) | `100x` | `~/.lingma/skills` | the shared table |
| MCPJam (`mcpjam`) | `100x` | `~/.mcpjam/skills` | the shared table |
| MiniMax Code (`minimax`) | `100x` | `~/.minimax/skills` | the shared table |
| Mistral Vibe (`vibe`) | `100x` | `~/.vibe/skills` | the shared table |
| Moxby (`moxby`) | `100x` | `~/.moxby/skills` | the shared table |
| Mux (`mux`) | `100x` | `~/.mux/skills` | the shared table |
| Neovate (`neovate`) | `100x` | `~/.neovate/skills` | the shared table |
| Ona (`ona`) | `100x` | `~/.ona/skills` | the shared table |
| Pochi (`pochi`) | `100x` | `~/.pochi/skills` | the shared table |
| Posit Assistant (`posit`) | `100x` | `~/.posit/assistant/skills` | the shared table |
| Reasonix (`reasonix`) | `100x` | `~/.reasonix/skills` | the shared table |
| Rovo Dev (`rovodev`) | `100x` | `~/.rovodev/skills` | the shared table |
| Terramind (`terramind`) | `100x` | `~/.terramind/skills` | the shared table |
| Tinycloud (`tinycloud`) | `100x` | `~/.tinycloud/skills` | the shared table |
| ZCode (`zcode`) | `100x` | `~/.zcode/skills` | the shared table |
| Adal (`adal`) | `100x` | `~/.adal/skills` | the shared table |

## Apps that read `~/.agents/skills`

These need no flag: every install writes that folder, and the tool says at the end that it reaches them already.

| App | Call | Skills folder | Folder from |
|---|---|---|---|
| Codex (`codex`) | `$100x` | `~/.agents/skills` | its own docs |
| Cursor (`cursor`) | `/100x` | `~/.agents/skills` | its own docs |
| Grok (`grok`) | `/100x` | `~/.agents/skills` | the shared table |
| OpenCode (`opencode`) | `100x` | `~/.agents/skills` | its own docs |
| Pi (`pi`) | `/skill:100x` | `~/.agents/skills` | the shared table |
| Gemini CLI (`gemini`) | `100x` | `~/.agents/skills` | its own docs |
| GitHub Copilot (`copilot`) | `100x` | `~/.agents/skills` | its own docs |
| Kilo Code (`kilo`) | `100x` | `~/.agents/skills` | the shared table |
| Droid (`droid`) | `100x` | `~/.agents/skills` | the shared table |
| Cline (`cline`) | not stated by a source | `~/.agents/skills` | the shared table |
| Dexto (`dexto`) | not stated by a source | `~/.agents/skills` | the shared table |
| fx (`fx`) | not stated by a source | `~/.agents/skills` | the shared table |
| Kimi Code CLI (`kimi`) | not stated by a source | `~/.agents/skills` | the shared table |
| Loaf (`loaf`) | not stated by a source | `~/.agents/skills` | the shared table |
| Sarvam Code (`sarvam`) | not stated by a source | `~/.agents/skills` | the shared table |
| Warp (`warp`) | not stated by a source | `~/.agents/skills` | the shared table |
| Zed (`zed`) | not stated by a source | `~/.agents/skills` | the shared table |

## Project and cloud agents

A cloud agent, a CI job or a container usually reads the repository and not the home folder. `100x install --project [<dir>]` copies every skill into `<dir>/.agents/skills`, the folder the shared-agents standard names, and writes a record so `100x install --uninstall --project` removes only what it copied. A copy and not a link, because a repository is opened on other machines, and an edited copy is kept rather than deleted.

Eve and PromptScript are project-only. Their row in the shared table has no global folder at all, so a project copy is the only way in.

## What is not claimed

- **Run here.** Cursor and Claude Code have had full 100x runs by the author. A folder on this machine proves the installer writes the right path, not that 100x was used inside the app. Where the folder comes from a document, the last column says which document.
- **Every app version.** A folder can move between releases. This page was checked against the sources below on 9 December 2026. When a row looks wrong, that app's own page is the one to read.
- **Windows and Linux.** Every path here is relative to the home folder, so the same path holds on each system. The link itself is the only app-specific part, and it already becomes a junction on Windows.

## Sources

The 6 rows marked "its own docs" were read from that app's own page. The rest come from the shared table, checked against the compatibility matrix where it has a row. All of them were read on 9 December 2026:

- https://raw.githubusercontent.com/vercel-labs/skills/main/docs/agents.md, the per-app folder table: every row not marked "its own docs"
- https://agentskills.io/specification, the `SKILL.md` contract every row depends on
- https://codylindley.github.io/ai-harness-engineering-compatibility-matrix/, which of the listed products read `.agents/skills`, `.claude/skills`, `.cursor/skills` and `.codex/skills`
- https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/creating-skills.md, Gemini CLI and its `.agents/skills` alias
- https://opencode.ai/docs/skills/, OpenCode and its compatibility folders

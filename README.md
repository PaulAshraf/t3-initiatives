# T3 Projects

A **Claude Projects**-style custom frontend overlay for [T3 Code](https://t3.codes) Desktop.

Instead of forking T3 Code or rewriting the chat interface from scratch, T3 Projects overlays a small set of project-workspace views directly onto T3 Code's official `apps/web` build and loads via **View → Use Custom Frontend…**.

Every chat runs in T3 Code's exact, unmodified `ChatView` — full composer (`@` mentions, voice, attachments, model/effort, worktree/branch), streaming, diffs, HTML renders, subagents, multi-environment/T3 Connect, themes, and shortcuts.

## What it adds

- **Memory Projects vs Code Projects** (clearly separated on **Projects Home**, with `All` / `Memory Projects` / `Code Projects` filters):
  - **+ New Memory Project** spins up a dedicated workspace via T3's `projectsCreateNew` RPC and pre-wires it with:
    - `AGENTS.md` (your custom instructions + persistent memory and thread-hygiene rules)
    - `CLAUDE.md` (`@AGENTS.md` bridge so Claude Code and Codex/Antigravity/Cursor all share the same rules)
    - `MEMORY.md` (persistent cross-thread memory editable directly in the right rail)
  - **Code Projects** keep your existing git repos clean (no unasked files) while bubbling projects with **unsettled threads** (`Needs you`, `In progress`, `Done`, `Snoozed`) to the top — with an opt-in **Enable Project Memory** button if you ever want cross-thread memory in a code repo too.
- **Project Workspace** (2-column Claude Projects layout):
  - **Main column:** Quick prompt box (`Enter` to send straight into T3's real `ChatView`, `⌘Enter` or **Full composer** for draft mode; `Local` / `Worktree` toggle on Code Projects), followed by the project's threads partitioned using T3's exact live state:
    1. **Needs you** (pending approval/input, failed, or rate-limited)
    2. **In progress** (currently running / preparing / waiting)
    3. **Done (unsettled)** (finished, not yet settled — with quick **Settle** / **Snooze** actions)
    4. **Snoozed** (with wake time + quick **Wake** / **Settle**)
    5. **Settled** (collapsed by default)
  - **Right column ("Project knowledge"):**
    - **Memory (`MEMORY.md`):** On Memory Projects, displays and edits persistent cross-thread memory directly over T3's workspace file RPC.
    - **Instructions (`AGENTS.md` / `CLAUDE.md`):** Reads and edits real project instructions (local or remote).
    - **Files:** Auto-surfaces key docs (`README.md`, `ARCHITECTURE.md`, etc.) and lets you pin any file in the project, preview/edit inline, or insert `@path` into the prompt box.
- **Native breadcrumb navigation:** Clicking the project name in any thread's header jumps straight back to that project's Workspace.

## Install

Requires [T3 Code Desktop](https://t3.codes/download), `git`, `node`, and [Vite+ (`vp`)](https://vite.plus).

```bash
git clone https://github.com/PaulAshraf/t3-projects.git ~/t3-projects
cd ~/t3-projects
./install.sh
```

`install.sh` auto-detects your installed T3 Code Desktop version (or pass a version explicitly, e.g. `./install.sh 0.1.18`), checks out upstream `pingdotgg/t3code` at that exact tag into `~/.t3-projects/t3code`, applies the overlay, builds `apps/web/dist`, and copies the path to your clipboard.

Then in **T3 Code Desktop**:

1. Choose **View → Use Custom Frontend…**
2. Press **⌘⇧G**, paste the path (`~/.t3-projects/t3code/apps/web/dist`), and select the folder.
3. Click **Trust and Use**.

### Revert or update

- **Revert anytime:** **View → Restore Bundled Frontend**
- **After a T3 Code Desktop update:** Re-run `./install.sh` to rebuild against the new tag.

## Safety & privacy

A custom frontend runs with the same desktop permissions as T3 Code's built-in UI. Review [`scripts/apply.mjs`](./scripts/apply.mjs) and [`overlay/`](./overlay/) before installing. T3 Projects does not add any telemetry, external network calls, or separate databases — instructions and files are read/written directly through T3 Code's own workspace RPCs, and only your list of pinned knowledge file paths is stored in `localStorage`.

## License

MIT. Unofficial project, not affiliated with or endorsed by T3 Tools, Inc.

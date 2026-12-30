# T3 Projects

A **Claude Projects**-style custom frontend overlay for [T3 Code](https://t3.codes) Desktop.

Instead of forking T3 Code or rewriting the chat interface from scratch, T3 Projects overlays a small set of project-workspace views directly onto T3 Code's official `apps/web` build and loads via **View → Use Custom Frontend…**.

Every chat runs in T3 Code's exact, unmodified `ChatView` — full composer (`@` mentions, voice, attachments, model/effort, worktree/branch), streaming, diffs, HTML renders, subagents, multi-environment/T3 Connect, themes, and shortcuts.

## What it adds

- **Projects Home** (boot screen when no thread is open + **Projects** button at the top of the sidebar):
  - Prioritizes projects with **unsettled threads** (`Done / Needs you`, `In progress`, `Snoozed`) so you immediately see what needs attention instead of landing on an empty draft.
  - Toggle to view quiet projects or filter by name/path.
- **Project Workspace** (2-column Claude Projects layout):
  - **Main column:** Quick prompt box to start a new chat straight into T3's real `ChatView` (Local or Worktree), followed by the project's threads cleanly organized into:
    1. **Needs you / Done** (pending approval/input, failed, or finished and not yet settled — with quick **Settle** / **Snooze** actions)
    2. **In progress** (currently running / preparing / waiting)
    3. **Snoozed** (with wake time + quick **Unsnooze** / **Settle**)
    4. **Settled** (collapsed by default)
  - **Right column ("Project knowledge"):**
    - **Instructions:** Reads and edits the project's real `CLAUDE.md` / `AGENTS.md` over T3's workspace file RPC (works on local and remote machines; 1-click create if missing).
    - **Knowledge files:** Auto-surfaces key docs (`README.md`, `CLAUDE.md`, `AGENTS.md`, `docs/`) and lets you pin any file in the repository, preview/edit it inline, or insert `@path` into the prompt box.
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

# T3 Initiatives

A **Claude Projects + persistent Lead Orchestrator** custom frontend overlay for [T3 Code](https://t3.codes) Desktop.

Instead of forking T3 Code or rewriting the chat interface from scratch, T3 Initiatives overlays a small set of Initiative views directly onto T3 Code's official `apps/web` build and loads via **View → Use Custom Frontend…**.

Every chat runs in T3 Code's exact, unmodified `ChatView` — full composer (`@` mentions, voice, attachments, model/effort, worktree/branch), streaming, diffs, HTML renders, subagents, multi-environment/T3 Connect, themes, and shortcuts.

## What it adds

- **Initiatives** (compass button at the top of T3's sidebar + boot home screen):
  - Pure, status-driven grid of your Initiatives — no thread clutter on the cards, no code project duplication (your code repos stay in T3's sidebar).
  - **New Initiative** spins up a dedicated workspace via T3's `projectsCreateNew` RPC and pre-wires it with:
    - `STATUS.md` (2–4 line live current status shown right on each Initiative card and workspace header, with a 1-click **Update status** trigger)
    - `AGENTS.md` (your custom instructions + Lead Orchestrator, status, memory, and thread-hygiene rules)
    - `CLAUDE.md` (`@AGENTS.md` bridge so Claude Code, Codex, Antigravity, and Cursor all share the same rules)
    - `MEMORY.md` (persistent cross-thread memory rendered as Markdown and editable in the right rail)
- **Clean sidebar for Initiatives:**
  - Only each Initiative's **Lead Orchestrator** shows in T3's left sidebar — side threads and threads spawned or forked out of an Initiative stay hidden from the sidebar (and remain accessible inside the Initiative Workspace).
  - The Lead Orchestrator thread's title is locked to the **Initiative's name** (T3's auto-title generation is disabled on Lead Orchestrator threads).
- **Initiative Workspace** (2-column layout):
  - **Main column:**
    - **Current status (`STATUS.md`)** card with a 1-click **Update status** button that asks the Lead Orchestrator to refresh it from active threads and memory.
    - Persistent **Lead Orchestrator** thread anchored right at the top of the composer — messaging it routes directly into that continuous coordinator thread, with **+ New side thread** for standalone chats and hover **Make Lead Orchestrator** to switch the lead anytime.
    - Below: side threads partitioned using T3's exact live state (`Needs you`, `In progress`, `Done (unsettled)`, `Snoozed`, collapsed `Settled`).
  - **Right column:**
    - **Memory (`MEMORY.md`):** Rendered Markdown with inline edit/save over T3's workspace file RPC.
    - **Instructions (`AGENTS.md` / `CLAUDE.md`):** Reads and edits real workspace instructions.
    - **Files:** Auto-surfaces key docs and lets you pin, preview/edit inline, or `@` mention any file.
- **Native breadcrumb navigation:** Clicking the project name in any thread's header jumps straight to that Initiative or Code Project workspace (where any Code Project can also opt in via **Convert to Initiative**).

## Install

Requires [T3 Code Desktop](https://t3.codes/download), `git`, `node`, and [Vite+ (`vp`)](https://vite.plus).

```bash
git clone https://github.com/PaulAshraf/t3-initiatives.git ~/t3-initiatives
cd ~/t3-initiatives
./install.sh
```

`install.sh` auto-detects your installed T3 Code Desktop version (or pass a version explicitly, e.g. `./install.sh 0.1.18`), checks out upstream `pingdotgg/t3code` at that exact tag into `~/.t3-initiatives/t3code`, applies the overlay, builds `apps/web/dist`, and copies the path to your clipboard.

Then in **T3 Code Desktop**:

1. Choose **View → Use Custom Frontend…**
2. Press **⌘⇧G**, paste the path (`~/.t3-initiatives/t3code/apps/web/dist`), and select the folder.
3. Click **Trust and Use**.

### Revert or update

- **Revert anytime:** **View → Restore Bundled Frontend**
- **After a T3 Code Desktop update:** Re-run `./install.sh` to rebuild against the new tag.

## Safety & privacy

A custom frontend runs with the same desktop permissions as T3 Code's built-in UI. Review [`scripts/apply.mjs`](./scripts/apply.mjs) and [`overlay/`](./overlay/) before installing. T3 Initiatives does not add any telemetry, external network calls, or separate databases — instructions and files are read/written directly through T3 Code's own workspace RPCs, and only your pinned file paths, Initiative flags, and Lead Orchestrator thread pointers are stored in `localStorage`.

## License

MIT. Unofficial project, not affiliated with or endorsed by T3 Tools, Inc.

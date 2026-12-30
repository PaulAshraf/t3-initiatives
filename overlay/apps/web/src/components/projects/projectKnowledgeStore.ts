const PINNED_FILES_KEY = "t3projects:pinned-files:v1";
// Predates the "Initiative" name. Renaming it would drop everyone's existing Initiatives.
const INITIATIVES_KEY = "t3projects:memory-projects:v1";
const INITIATIVE_LEADS_KEY = "t3projects:initiative-leads:v1";

type PinnedFilesMap = Record<string, string[]>;

function readPinnedMap(): PinnedFilesMap {
  try {
    const raw = localStorage.getItem(PINNED_FILES_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: PinnedFilesMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (Array.isArray(value)) {
        result[key] = value.filter((item): item is string => typeof item === "string");
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writePinnedMap(map: PinnedFilesMap): void {
  try {
    localStorage.setItem(PINNED_FILES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors.
  }
}

export function getPinnedKnowledgeFiles(projectKey: string): string[] {
  return readPinnedMap()[projectKey] ?? [];
}

export function pinKnowledgeFile(projectKey: string, relativePath: string): string[] {
  const normalized = relativePath.replace(/^\/+/, "").trim();
  if (!normalized) return getPinnedKnowledgeFiles(projectKey);
  const map = readPinnedMap();
  const current = map[projectKey] ?? [];
  if (current.includes(normalized)) return current;
  const next = [...current, normalized];
  map[projectKey] = next;
  writePinnedMap(map);
  return next;
}

export function unpinKnowledgeFile(projectKey: string, relativePath: string): string[] {
  const map = readPinnedMap();
  const current = map[projectKey] ?? [];
  const next = current.filter((item) => item !== relativePath);
  map[projectKey] = next;
  writePinnedMap(map);
  return next;
}

// Local cache of which projects have a MEMORY.md, so Projects Home can tell Initiatives from
// Code Projects without reading a file per project.
const initiativeListeners = new Set<() => void>();

function readInitiativeKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(INITIATIVES_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

function writeInitiativeKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(INITIATIVES_KEY, JSON.stringify([...keys]));
  } catch {
    // Ignore storage quota errors.
  }
  for (const listener of initiativeListeners) {
    listener();
  }
}

export function getInitiativeKeys(): Set<string> {
  return readInitiativeKeys();
}

export function isInitiativeKey(projectKey: string): boolean {
  return readInitiativeKeys().has(projectKey);
}

export function setInitiativeKey(projectKey: string, isInitiative: boolean): void {
  const keys = readInitiativeKeys();
  const had = keys.has(projectKey);
  if (had === isInitiative) return;
  if (isInitiative) {
    keys.add(projectKey);
  } else {
    keys.delete(projectKey);
  }
  writeInitiativeKeys(keys);
}

export function subscribeInitiatives(listener: () => void): () => void {
  initiativeListeners.add(listener);
  return () => {
    initiativeListeners.delete(listener);
  };
}

// Persistent mapping from Initiative projectKey -> designated Lead Orchestrator threadId.
const leadListeners = new Set<() => void>();

function readLeadMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(INITIATIVE_LEADS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.length > 0) {
        result[key] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeLeadMap(map: Record<string, string>): void {
  try {
    localStorage.setItem(INITIATIVE_LEADS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors.
  }
  for (const listener of leadListeners) {
    listener();
  }
}

export function getInitiativeLeadThreadId(projectKey: string): string | null {
  return readLeadMap()[projectKey] ?? null;
}

export function setInitiativeLeadThreadId(projectKey: string, threadId: string | null): void {
  const map = readLeadMap();
  const prev = map[projectKey] ?? null;
  if (prev === threadId) return;
  if (threadId) {
    map[projectKey] = threadId;
  } else {
    delete map[projectKey];
  }
  writeLeadMap(map);
}

export function subscribeInitiativeLeads(listener: () => void): () => void {
  leadListeners.add(listener);
  return () => {
    leadListeners.delete(listener);
  };
}

export const STATUS_FILE_NAME = "STATUS.md";

export const UPDATE_STATUS_PROMPT =
  "Review this initiative's active threads, MEMORY.md, and recent files, then update STATUS.md with a concise current status (2-4 short lines: where things stand, what is in progress, anything waiting on me, and the next step).";

export function buildInitiativeAgentsTemplate(name: string, customInstructions?: string): string {
  const trimmed = customInstructions?.trim();
  const goalBlock = trimmed
    ? `## Instructions\n\n${trimmed}\n\n`
    : `## Instructions\n\nDescribe the goal, domain context, tone, and constraints for **${name}** here.\n\n`;

  return `# ${name}

${goalBlock}## Current Status (\`STATUS.md\`)

\`STATUS.md\` in this folder powers the live status shown on the Initiatives screen and workspace header.

- **Keep \`STATUS.md\` up to date** whenever work starts, makes meaningful progress, gets blocked on the user, or finishes.
- **Keep it brief (2-4 short lines):** state where things stand right now, what is actively in progress, anything waiting on the user, and the immediate next step. Replace stale text rather than appending history.
- When asked to update the status, inspect active threads and \`MEMORY.md\`, then refresh \`STATUS.md\` cleanly.

## Memory (\`MEMORY.md\`)

\`MEMORY.md\` in this folder is this initiative's persistent cross-thread memory.

- **Read \`MEMORY.md\` and \`STATUS.md\` at the start of every new thread** before asking clarifying questions or proposing work.
- **Update \`MEMORY.md\` directly** whenever we make a durable decision, agree on a preference/convention, discover an important fact, or finish a meaningful piece of work.
- **Keep it concise and curated:** short bullets grouped by section, replace or remove outdated entries instead of appending raw transcripts.
- Do not modify \`AGENTS.md\` unless explicitly asked to change this initiative's rules.

## Lead Orchestrator & Threads

- **Lead Orchestrator role:** The main thread in this initiative acts as its persistent coordinator. Break complex work into parallel subagents or separate threads (\`delegate_task\`, \`t3_thread_launch\`), including across other T3 code projects when needed, and synthesize results back to the user.
- **Check prior threads before re-asking:** Use T3's thread tools (\`t3_thread_list\`, \`t3_thread_read\`) to inspect active workstreams and prior decisions in this initiative.
- **Keep side threads focused:** One topic or deliverable per side thread. When work wraps up, record durable takeaways into \`MEMORY.md\`, refresh \`STATUS.md\`, and offer to settle or snooze completed threads (\`t3_thread_organize\`).
- **Files:** Store reference docs, drafts, and artifacts in this folder so future threads can read and build on them directly.
`;
}

export function buildInitiativeStatusTemplate(): string {
  return `Not started yet — message the Lead Orchestrator to kick off this initiative and populate the live status.\n`;
}

export function buildInitiativeMemoryTemplate(name: string): string {
  return `# ${name} — Memory

_Persistent cross-thread memory maintained by you and your agents._

## Decisions & Preferences

- (Add durable decisions, style rules, and preferences here.)

## Key Context

- (Add recurring facts, links, people, or background knowledge here.)

## Open Items

- (Track ongoing goals, blockers, or follow-ups across threads.)
`;
}

export const CLAUDE_MD_BRIDGE_CONTENT = `@AGENTS.md\n`;

// One-shot handoffs so pressing Enter on a Project/Initiative page opens T3's real ChatView
// and immediately triggers T3's real useComposerSend pipeline (worktree prep, model selection, etc.).
let pendingAutoSendDraft: { projectKey: string; expiresAt: number } | null = null;
let pendingAutoSendThread: { threadKey: string; expiresAt: number } | null = null;

export function markProjectDraftForAutoSend(projectKey: string): void {
  pendingAutoSendDraft = { projectKey, expiresAt: Date.now() + 5_000 };
}

export function clearProjectDraftAutoSend(): void {
  pendingAutoSendDraft = null;
}

export function consumeProjectDraftAutoSend(projectKey: string): boolean {
  if (!pendingAutoSendDraft) return false;
  if (Date.now() > pendingAutoSendDraft.expiresAt) {
    pendingAutoSendDraft = null;
    return false;
  }
  if (pendingAutoSendDraft.projectKey === projectKey) {
    pendingAutoSendDraft = null;
    return true;
  }
  return false;
}

export function markThreadForAutoSend(threadKey: string): void {
  pendingAutoSendThread = { threadKey, expiresAt: Date.now() + 5_000 };
}

export function clearThreadAutoSend(): void {
  pendingAutoSendThread = null;
}

export function consumeThreadAutoSend(threadKey: string): boolean {
  if (!pendingAutoSendThread) return false;
  if (Date.now() > pendingAutoSendThread.expiresAt) {
    pendingAutoSendThread = null;
    return false;
  }
  if (pendingAutoSendThread.threadKey === threadKey) {
    pendingAutoSendThread = null;
    return true;
  }
  return false;
}

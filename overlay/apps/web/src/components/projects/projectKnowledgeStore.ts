const PINNED_FILES_KEY = "t3projects:pinned-files:v1";
const MEMORY_PROJECTS_KEY = "t3projects:memory-projects:v1";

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

// Memory Projects registry (local cache synced with MEMORY.md on disk so Projects Home
// can distinguish Memory Projects from normal Code Projects immediately without N file reads).
const memoryProjectListeners = new Set<() => void>();

function readMemoryProjectKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(MEMORY_PROJECTS_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

function writeMemoryProjectKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(MEMORY_PROJECTS_KEY, JSON.stringify([...keys]));
  } catch {
    // Ignore storage quota errors.
  }
  for (const listener of memoryProjectListeners) {
    listener();
  }
}

export function getMemoryProjectKeys(): Set<string> {
  return readMemoryProjectKeys();
}

export function isMemoryProjectKey(projectKey: string): boolean {
  return readMemoryProjectKeys().has(projectKey);
}

export function setMemoryProjectKey(projectKey: string, isMemory: boolean): void {
  const keys = readMemoryProjectKeys();
  const had = keys.has(projectKey);
  if (had === isMemory) return;
  if (isMemory) {
    keys.add(projectKey);
  } else {
    keys.delete(projectKey);
  }
  writeMemoryProjectKeys(keys);
}

export function subscribeMemoryProjects(listener: () => void): () => void {
  memoryProjectListeners.add(listener);
  return () => {
    memoryProjectListeners.delete(listener);
  };
}

export function buildMemoryProjectAgentsTemplate(
  projectName: string,
  customInstructions?: string,
): string {
  const trimmed = customInstructions?.trim();
  const goalBlock = trimmed
    ? `## Project Instructions\n\n${trimmed}\n\n`
    : `## Project Instructions\n\nDescribe the goal, domain context, tone, and constraints for **${projectName}** here.\n\n`;

  return `# ${projectName}

${goalBlock}## Memory (\`MEMORY.md\`)

\`MEMORY.md\` in this folder is this project's persistent cross-thread memory.

- **Read \`MEMORY.md\` at the start of every new thread** before asking clarifying questions or proposing work.
- **Update \`MEMORY.md\` directly** whenever we make a durable decision, agree on a preference/convention, discover an important fact, or finish a meaningful piece of work.
- **Keep it concise and curated:** short bullets grouped by section, replace or remove outdated entries instead of appending raw transcripts.
- Do not modify \`AGENTS.md\` unless explicitly asked to change project rules.

## Threads & Context Hygiene

- **Check prior threads before re-asking:** Use T3's thread tools (\`t3_thread_list\`, \`t3_thread_read\`) to look up relevant previous discussions in this project when context is missing.
- **Keep threads focused:** One topic or deliverable per thread. If a conversation shifts to a distinct task, suggest starting a new thread in this project.
- **Closing out work:** When a thread reaches a clear conclusion, summarize the outcome, persist any durable takeaways into \`MEMORY.md\`, and offer to settle or snooze the thread (\`t3_thread_organize\`).
- **Project files:** Store reference docs, drafts, and artifacts in this folder so future threads can read and build on them directly.
`;
}

export function buildMemoryProjectMemoryTemplate(projectName: string): string {
  return `# ${projectName} — Memory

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

// One-shot handoff so pressing Enter in a Project Workspace opens T3's real draft ChatView
// and immediately triggers T3's real useComposerSend pipeline (worktree prep, model selection, etc.).
let pendingAutoSend: { projectKey: string; expiresAt: number } | null = null;

export function markProjectDraftForAutoSend(projectKey: string): void {
  pendingAutoSend = { projectKey, expiresAt: Date.now() + 5_000 };
}

export function clearProjectDraftAutoSend(): void {
  pendingAutoSend = null;
}

export function consumeProjectDraftAutoSend(projectKey: string): boolean {
  if (!pendingAutoSend) return false;
  if (Date.now() > pendingAutoSend.expiresAt) {
    pendingAutoSend = null;
    return false;
  }
  if (pendingAutoSend.projectKey === projectKey) {
    pendingAutoSend = null;
    return true;
  }
  return false;
}

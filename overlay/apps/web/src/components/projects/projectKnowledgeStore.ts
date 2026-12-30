const PINNED_FILES_KEY = "t3projects:pinned-files:v1";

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

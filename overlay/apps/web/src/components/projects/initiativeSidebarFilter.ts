import {
  scopeProjectRef,
  scopeThreadRef,
  scopedProjectKey,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import {
  resolveProjectDisplayTitle,
  type ProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { useSyncExternalStore } from "react";

import {
  getInitiativeKeys,
  getInitiativeLeadThreadId,
  isInitiativeKey,
  setInitiativeLeadThreadId,
  subscribeInitiativeLeads,
  subscribeInitiatives,
} from "./projectKnowledgeStore";

function getInitiativesSnapshot(): string {
  return [...getInitiativeKeys()].sort().join("\n");
}

function getInitiativeLeadsSnapshot(initiativeKeys: ReadonlySet<string>): string {
  if (initiativeKeys.size === 0) return "";
  return [...initiativeKeys]
    .sort()
    .map((key) => `${key}=${getInitiativeLeadThreadId(key) ?? ""}`)
    .join("\n");
}

function resolveParentThreadId(thread: EnvironmentThreadShell): string | null {
  if (thread.lineage.parentThreadId) {
    return thread.lineage.parentThreadId;
  }
  if (thread.forkedFrom && thread.forkedFrom.type === "run") {
    return thread.forkedFrom.threadId;
  }
  return null;
}

/**
 * Sidebar policy for Initiatives:
 * 1. For each Initiative, only its Lead Orchestrator thread shows in the sidebar.
 * 2. Its displayed title in the sidebar is locked to the Initiative's name.
 * 3. Any other thread inside an Initiative — or any thread spawned/forked out of
 *    an Initiative thread (even in another project) — is hidden from the sidebar.
 */
export function filterSidebarThreadsForInitiatives(
  threads: readonly EnvironmentThreadShell[],
  projects: readonly EnvironmentProject[],
  projectGroupingSettings: ProjectGroupingSettings,
): readonly EnvironmentThreadShell[] {
  const initiativeKeys = getInitiativeKeys();
  if (initiativeKeys.size === 0) return threads;

  const projectByKey = new Map<string, EnvironmentProject>();
  for (const project of projects) {
    projectByKey.set(scopedProjectKey(scopeProjectRef(project.environmentId, project.id)), project);
  }

  const threadByScopedKey = new Map<string, EnvironmentThreadShell>();
  for (const thread of threads) {
    threadByScopedKey.set(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)), thread);
  }

  // Resolve the effective Lead Orchestrator thread ID for each Initiative.
  const leadIdByInitiativeKey = new Map<string, string>();
  for (const key of initiativeKeys) {
    const storedLeadId = getInitiativeLeadThreadId(key);
    if (storedLeadId) {
      leadIdByInitiativeKey.set(key, storedLeadId);
    }
  }
  for (const thread of threads) {
    const projectKey = scopedProjectKey(scopeProjectRef(thread.environmentId, thread.projectId));
    if (!initiativeKeys.has(projectKey)) continue;
    if (leadIdByInitiativeKey.has(projectKey)) continue;
    if (thread.settledAt == null && thread.pinnedAt != null) {
      leadIdByInitiativeKey.set(projectKey, thread.id);
    }
  }

  const isBornFromInitiative = (thread: EnvironmentThreadShell): boolean => {
    const visited = new Set<string>([thread.id]);
    let parentId = resolveParentThreadId(thread);
    while (parentId !== null && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = threadByScopedKey.get(
        scopedThreadKey(scopeThreadRef(thread.environmentId, parentId as EnvironmentThreadShell["id"])),
      );
      if (!parent) break;
      const parentProjectKey = scopedProjectKey(
        scopeProjectRef(parent.environmentId, parent.projectId),
      );
      if (initiativeKeys.has(parentProjectKey)) {
        return true;
      }
      parentId = resolveParentThreadId(parent);
    }
    return false;
  };

  const result: EnvironmentThreadShell[] = [];
  for (const thread of threads) {
    const projectKey = scopedProjectKey(scopeProjectRef(thread.environmentId, thread.projectId));
    if (initiativeKeys.has(projectKey)) {
      const leadId = leadIdByInitiativeKey.get(projectKey) ?? null;
      if (leadId !== thread.id) {
        continue;
      }
      const project = projectByKey.get(projectKey);
      const initiativeTitle = project
        ? resolveProjectDisplayTitle(project, projects, projectGroupingSettings)
        : null;
      if (initiativeTitle && (thread.title !== initiativeTitle || thread.titleRegeneration != null)) {
        result.push({
          ...thread,
          title: initiativeTitle,
          titleRegeneration: null,
        });
      } else {
        result.push(thread);
      }
      continue;
    }

    if (isBornFromInitiative(thread)) {
      continue;
    }

    result.push(thread);
  }

  return result;
}

export function useInitiativeFilteredSidebarThreads(
  threads: readonly EnvironmentThreadShell[],
  projects: readonly EnvironmentProject[],
  projectGroupingSettings: ProjectGroupingSettings,
): readonly EnvironmentThreadShell[] {
  const initiativesSerialized = useSyncExternalStore(
    subscribeInitiatives,
    getInitiativesSnapshot,
    () => "",
  );
  const initiativeKeys = new Set(initiativesSerialized ? initiativesSerialized.split("\n") : []);
  useSyncExternalStore(
    subscribeInitiativeLeads,
    () => getInitiativeLeadsSnapshot(initiativeKeys),
    () => "",
  );

  return filterSidebarThreadsForInitiatives(threads, projects, projectGroupingSettings);
}

/**
 * Called on first send of a local draft thread in `useComposerSend.ts`.
 * When the thread is an Initiative's Lead Orchestrator, returns the Initiative's
 * name so the thread is created with that exact title and `generateTitle: false`.
 */
export function resolveInitiativeLeadTitleForNewThread(
  project: EnvironmentProject | null | undefined,
  threadId: string,
): string | null {
  if (!project) return null;
  const projectKey = scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
  if (!isInitiativeKey(projectKey)) return null;
  const leadId = getInitiativeLeadThreadId(projectKey);
  if (leadId !== null && leadId !== threadId) {
    return null;
  }
  if (leadId === null) {
    setInitiativeLeadThreadId(projectKey, threadId);
  }
  const title = project.title.trim();
  return title.length > 0 ? title : null;
}

import { scopeProjectRef, scopedProjectKey } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { partitionThreadList } from "@t3tools/client-runtime/state/thread-list";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";

export type ProjectThreadBucket = "needsYou" | "inProgress" | "done" | "snoozed" | "settled";

export type ProjectStatusTone = "warning" | "error" | "info" | "success" | "muted";

export interface ProjectThreadBuckets {
  readonly needsYou: readonly EnvironmentThreadShell[];
  readonly inProgress: readonly EnvironmentThreadShell[];
  readonly done: readonly EnvironmentThreadShell[];
  readonly snoozed: readonly EnvironmentThreadShell[];
  readonly settled: readonly EnvironmentThreadShell[];
  readonly unsettledCount: number;
  readonly totalCount: number;
  readonly latestUnsettledAt: number;
  readonly latestActivityAt: number;
}

export interface ProjectSummary {
  readonly project: EnvironmentProject;
  readonly projectKey: string;
  readonly buckets: ProjectThreadBuckets;
}

const ATTENTION_STATUSES = new Set<ThreadListStatus>([
  "approval",
  "input",
  "action",
  "request",
  "failed",
  "limited",
]);

function threadTimestampMs(thread: EnvironmentThreadShell): number {
  const candidates = [
    thread.latestRun?.completedAt,
    thread.latestUserMessageAt,
    thread.updatedAt,
    thread.createdAt,
  ];
  for (const value of candidates) {
    if (!value) continue;
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function isAttentionStatus(status: ThreadListStatus): boolean {
  return ATTENTION_STATUSES.has(status);
}

export function getThreadRowStatus(thread: EnvironmentThreadShell): ThreadListStatus {
  return resolveThreadListRowStatus(thread);
}

export function describeThreadStatus(
  thread: EnvironmentThreadShell,
  bucket: ProjectThreadBucket,
): {
  readonly label: string;
  readonly tone: ProjectStatusTone;
} {
  if (bucket === "snoozed") {
    return { label: formatSnoozeUntil(thread.snoozedUntil), tone: "muted" };
  }
  if (bucket === "settled") {
    return { label: "Settled", tone: "muted" };
  }
  const status = resolveThreadListRowStatus(thread);
  switch (status) {
    case "approval":
      return { label: "Approval", tone: "warning" };
    case "input":
      return { label: "Needs input", tone: "warning" };
    case "action":
      return { label: "Needs action", tone: "warning" };
    case "request":
      return { label: "Guest request", tone: "warning" };
    case "failed":
      return { label: "Failed", tone: "error" };
    case "limited":
      return { label: "Rate limited", tone: "warning" };
    case "preparing":
      return { label: "Preparing", tone: "info" };
    case "working":
      return { label: "In progress", tone: "info" };
    case "waiting":
      return { label: "Waiting", tone: "info" };
    case "connecting":
    case "reconnecting":
      return { label: "Connecting", tone: "muted" };
    case "offline":
      return { label: "Offline", tone: "muted" };
    case "ready":
      return hasUnseenCompletion(thread)
        ? { label: "New reply", tone: "success" }
        : { label: "Done", tone: "success" };
  }
}

export function partitionProjectThreads(
  threads: readonly EnvironmentThreadShell[],
  project: Pick<EnvironmentProject, "environmentId" | "id">,
  nowIso: string,
): ProjectThreadBuckets {
  const projectKey = scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
  const scopedProjectKeys = new Set([projectKey]);
  const partition = partitionThreadList({
    threads,
    now: nowIso,
    scopedProjectKeys,
    workingShelfEnabled: true,
  });

  const needsYou: EnvironmentThreadShell[] = [];
  const done: EnvironmentThreadShell[] = [];

  for (const thread of [...partition.pinnedThreads, ...partition.activeThreads]) {
    const status = resolveThreadListRowStatus(thread);
    if (ATTENTION_STATUSES.has(status)) {
      needsYou.push(thread);
    } else {
      done.push(thread);
    }
  }

  const inProgress = [...partition.workingThreads];
  const snoozed = [...partition.snoozedThreads];
  const settled = [...partition.settledThreads];

  const unsettled = [...needsYou, ...inProgress, ...done, ...snoozed];
  const latestUnsettledAt = unsettled.reduce(
    (max, thread) => Math.max(max, threadTimestampMs(thread)),
    0,
  );
  const latestActivityAt = partition.visibleThreads.reduce(
    (max, thread) => Math.max(max, threadTimestampMs(thread)),
    0,
  );

  return {
    needsYou,
    inProgress,
    done,
    snoozed,
    settled,
    unsettledCount: unsettled.length,
    totalCount: partition.visibleThreads.length,
    latestUnsettledAt,
    latestActivityAt,
  };
}

export function buildProjectSummaries(
  projects: readonly EnvironmentProject[],
  threads: readonly EnvironmentThreadShell[],
  nowIso: string,
): ProjectSummary[] {
  const summaries: ProjectSummary[] = [];
  for (const project of projects) {
    if (project.archivedAt !== null || project.isScratch === true) continue;
    const projectKey = scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
    const buckets = partitionProjectThreads(threads, project, nowIso);
    summaries.push({ project, projectKey, buckets });
  }

  summaries.sort((a, b) => {
    // Projects with unsettled threads always come first.
    const aActive = a.buckets.unsettledCount > 0 ? 1 : 0;
    const bActive = b.buckets.unsettledCount > 0 ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;

    // Within active projects, prioritize ones needing user attention, then most recent activity.
    const aAttention = a.buckets.needsYou.length > 0 ? 1 : 0;
    const bAttention = b.buckets.needsYou.length > 0 ? 1 : 0;
    if (aAttention !== bAttention) return bAttention - aAttention;

    if (a.buckets.latestUnsettledAt !== b.buckets.latestUnsettledAt) {
      return b.buckets.latestUnsettledAt - a.buckets.latestUnsettledAt;
    }
    if (a.buckets.latestActivityAt !== b.buckets.latestActivityAt) {
      return b.buckets.latestActivityAt - a.buckets.latestActivityAt;
    }
    return a.project.title.localeCompare(b.project.title);
  });

  return summaries;
}

export function formatRelativeTime(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatThreadActivity(thread: EnvironmentThreadShell): string {
  return formatRelativeTime(
    thread.latestRun?.completedAt ??
      thread.latestUserMessageAt ??
      thread.updatedAt ??
      thread.createdAt,
  );
}

export function formatSnoozeUntil(snoozedUntil: string | null | undefined): string {
  if (!snoozedUntil) return "Snoozed";
  if (snoozedUntil.startsWith("9999-") || snoozedUntil.startsWith("2100-")) {
    return "Snoozed";
  }
  const ts = Date.parse(snoozedUntil);
  if (Number.isNaN(ts)) return "Snoozed";
  const now = new Date();
  const target = new Date(ts);
  const sameDay =
    now.getFullYear() === target.getFullYear() &&
    now.getMonth() === target.getMonth() &&
    now.getDate() === target.getDate();
  if (sameDay) {
    return `Until ${target.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }
  return `Until ${target.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

export function compactWorkspacePath(workspaceRoot: string): string {
  return workspaceRoot.replace(/^\/Users\/[^/]+/, "~").replace(/^\/home\/[^/]+/, "~");
}

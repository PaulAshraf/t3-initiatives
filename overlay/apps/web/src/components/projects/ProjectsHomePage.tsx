import {
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import {
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useNavigate } from "@tanstack/react-router";
import { RefreshCwIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { useProjectFileQuery } from "~/components/files/projectFilesQueryState";
import { useComposerDraftStore } from "~/composerDraftStore";
import { isElectron } from "~/env";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import {
  useAllEnvironmentShellsBootstrapped,
  useProjects,
  useVisibleThreadShells,
} from "~/state/entities";
import { useEnvironments } from "~/state/environments";
import { textDirection } from "~/textDirection";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarInset, SidebarTrigger } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { NewInitiativeDialog } from "./NewInitiativeDialog";
import {
  clearProjectDraftAutoSend,
  clearThreadAutoSend,
  getInitiativeKeys,
  getInitiativeLeadThreadId,
  markProjectDraftForAutoSend,
  markThreadForAutoSend,
  setInitiativeLeadThreadId,
  STATUS_FILE_NAME,
  subscribeInitiativeLeads,
  subscribeInitiatives,
  UPDATE_STATUS_PROMPT,
} from "./projectKnowledgeStore";
import { InitiativeIcon, STATUS_TEXT_CLASS, StatusDot } from "./projectPresentation";
import {
  buildProjectSummaries,
  compactWorkspacePath,
  describeThreadStatus,
  type ProjectStatusTone,
  type ProjectSummary,
  type ProjectThreadBucket,
} from "./projectStatus";

function getInitiativeKeysSnapshot(): string {
  return [...getInitiativeKeys()].sort().join("\n");
}

function summarizeStatusMarkdown(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleanedLines = raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) =>
      line
        .replace(/^[-*]\s+/, "")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/`([^`]+)`/g, "$1"),
    );
  if (cleanedLines.length === 0) return null;
  return cleanedLines.join(" · ");
}

function resolveInitiativeLead(
  summary: ProjectSummary,
  storedLeadThreadId: string | null,
): { readonly thread: EnvironmentThreadShell; readonly bucket: ProjectThreadBucket } | null {
  const ordered: ReadonlyArray<
    readonly [ProjectThreadBucket, readonly EnvironmentThreadShell[]]
  > = [
    ["needsYou", summary.buckets.needsYou],
    ["inProgress", summary.buckets.inProgress],
    ["done", summary.buckets.done],
    ["snoozed", summary.buckets.snoozed],
    ["settled", summary.buckets.settled],
  ];
  if (storedLeadThreadId) {
    for (const [bucket, list] of ordered) {
      const match = list.find((item) => item.id === storedLeadThreadId);
      if (match) return { thread: match, bucket };
    }
  }
  for (const [bucket, list] of ordered) {
    if (bucket === "settled") continue;
    const pinned = list.find((item) => item.pinnedAt != null);
    if (pinned) return { thread: pinned, bucket };
  }
  return null;
}

function resolveInitiativeLiveIndicator(
  summary: ProjectSummary,
  lead: { readonly thread: EnvironmentThreadShell; readonly bucket: ProjectThreadBucket } | null,
): { readonly label: string; readonly tone: ProjectStatusTone } | null {
  if (summary.buckets.needsYou.length > 0) {
    return { label: "Needs you", tone: "warning" };
  }
  if (summary.buckets.inProgress.length > 0) {
    return { label: "Working", tone: "info" };
  }
  if (lead) {
    const status = describeThreadStatus(lead.thread, lead.bucket);
    if (status.tone === "warning" || status.tone === "error" || status.tone === "info") {
      return { label: status.label, tone: status.tone };
    }
  }
  return null;
}

function InitiativeCard({
  summary,
  machineLabel,
}: {
  readonly summary: ProjectSummary;
  readonly machineLabel: string | undefined;
}) {
  const { project, projectKey } = summary;
  const navigate = useNavigate();
  const allProjects = useProjects();
  const handleNewThread = useNewThreadHandler();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const title = resolveProjectDisplayTitle(project, allProjects, projectGroupingSettings);

  const storedLeadId = useSyncExternalStore(
    subscribeInitiativeLeads,
    () => getInitiativeLeadThreadId(projectKey),
    () => null,
  );
  const lead = resolveInitiativeLead(summary, storedLeadId);
  const liveIndicator = resolveInitiativeLiveIndicator(summary, lead);

  const statusQuery = useProjectFileQuery(
    project.environmentId,
    project.workspaceRoot,
    STATUS_FILE_NAME,
    true,
  );
  const statusSummary = summarizeStatusMarkdown(statusQuery.data?.contents);
  const [refreshing, setRefreshing] = useState(false);

  const openInitiative = () =>
    void navigate({
      to: "/project/$environmentId/$projectId",
      params: { environmentId: project.environmentId, projectId: project.id },
    });

  const handleUpdateStatus = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      if (lead) {
        const threadRef = scopeThreadRef(lead.thread.environmentId, lead.thread.id);
        useComposerDraftStore.getState().setPrompt(threadRef, UPDATE_STATUS_PROMPT);
        markThreadForAutoSend(scopedThreadKey(threadRef));
        await navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(threadRef),
        });
      } else {
        const projectRef = scopeProjectRef(project.environmentId, project.id);
        markProjectDraftForAutoSend(`${project.environmentId}:${project.id}`);
        const opened = await handleNewThread(projectRef, {
          prompt: UPDATE_STATUS_PROMPT,
          envMode: "local",
        });
        if (opened) {
          setInitiativeLeadThreadId(projectKey, opened.threadId);
        } else {
          clearProjectDraftAutoSend();
        }
      }
    } catch (error) {
      clearThreadAutoSend();
      clearProjectDraftAutoSend();
      throw error;
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <article className="group relative flex flex-col rounded-xl border border-border/70 bg-card transition-colors hover:border-foreground/15 has-[[data-open-initiative]:focus-visible]:ring-2 has-[[data-open-initiative]:focus-visible]:ring-ring">
      <div className="flex items-center gap-3 px-3.5 pt-3.5 pb-2.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent">
          <InitiativeIcon className="size-4.5 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="flex">
            {/* The ::after covers the card, so clicking anywhere opens the Initiative. */}
            <button
              type="button"
              data-open-initiative
              onClick={openInitiative}
              className="min-w-0 truncate text-left text-sm font-medium text-foreground outline-none after:absolute after:inset-0 after:cursor-pointer after:rounded-xl after:content-['']"
            >
              <span dir={textDirection(title)}>{title}</span>
            </button>
          </h2>
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="truncate font-mono text-2xs">
              {compactWorkspacePath(project.workspaceRoot)}
            </span>
            {machineLabel ? (
              <>
                <span aria-hidden>·</span>
                <span className="shrink-0">{machineLabel}</span>
              </>
            ) : null}
          </p>
        </div>

        <div className="relative z-10 flex shrink-0 items-center gap-1.5">
          {liveIndicator ? (
            <span className="inline-flex items-center gap-1.5 pr-1 text-xs">
              <StatusDot tone={liveIndicator.tone} />
              <span className={cn(STATUS_TEXT_CLASS[liveIndicator.tone])}>
                {liveIndicator.label}
              </span>
            </span>
          ) : null}
          <SharedTooltipTrigger
            label="Ask Lead Orchestrator to update status"
            render={
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={`Update status for ${title}`}
                disabled={refreshing}
                className="opacity-0 transition-opacity group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 pointer-coarse:opacity-100"
                onClick={() => void handleUpdateStatus()}
              >
                <RefreshCwIcon className={cn(refreshing && "animate-spin")} />
              </Button>
            }
          />
        </div>
      </div>

      <div className="border-t border-border/50 px-3.5 py-2.5">
        <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
          {statusSummary ??
            (statusQuery.isPending
              ? "Loading status…"
              : "No status yet — open to message the Lead Orchestrator.")}
        </p>
      </div>
    </article>
  );
}

export function ProjectsHomePage() {
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const { environments } = useEnvironments();
  const [newInitiativeOpen, setNewInitiativeOpen] = useState(false);

  const initiativeKeysSerialized = useSyncExternalStore(
    subscribeInitiatives,
    getInitiativeKeysSnapshot,
    () => "",
  );
  const initiativeKeys = new Set(
    initiativeKeysSerialized ? initiativeKeysSerialized.split("\n") : [],
  );

  const environmentNameById = new Map(
    environments.map((env) => [env.environmentId, env.label ?? env.environmentId]),
  );
  const showMachine = environments.length > 1;

  const initiatives = buildProjectSummaries(
    projects,
    threads,
    new Date().toISOString(),
  ).filter((item) => initiativeKeys.has(item.projectKey));

  return (
    <SidebarInset
      role="main"
      className="flex h-dvh min-h-0 flex-col overflow-hidden overscroll-y-none bg-background"
    >
      <WorkspacePageHeader
        electron={isElectron}
        className="justify-between border-b border-border/60"
      >
        <div className="flex min-w-0 items-center gap-2">
          <SidebarTrigger className="md:hidden" aria-label="Toggle sidebar" />
          <h1 className="truncate text-sm font-semibold text-foreground">Initiatives</h1>
        </div>

        <Button size="xs" variant="default" onClick={() => setNewInitiativeOpen(true)}>
          <InitiativeIcon />
          New Initiative
        </Button>
      </WorkspacePageHeader>

      <ScrollArea className="flex-1">
        <div className="mx-auto w-full max-w-5xl px-5 py-6">
          {initiatives.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {initiatives.map((summary) => (
                <InitiativeCard
                  key={summary.projectKey}
                  summary={summary}
                  machineLabel={
                    showMachine ? environmentNameById.get(summary.project.environmentId) : undefined
                  }
                />
              ))}
            </div>
          ) : bootstrapped || projects.length > 0 ? (
            <div className="mx-auto flex max-w-md flex-col items-center py-20 text-center">
              <div className="flex size-11 items-center justify-center rounded-xl bg-accent">
                <InitiativeIcon className="size-5 text-muted-foreground" />
              </div>
              <h2 className="mt-4 text-base font-medium text-foreground">No Initiatives yet</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Each Initiative pairs a persistent Lead Orchestrator with shared instructions,
                memory, and a live status summary.
              </p>
              <Button
                size="sm"
                variant="default"
                className="mt-5"
                onClick={() => setNewInitiativeOpen(true)}
              >
                <InitiativeIcon />
                New Initiative
              </Button>
            </div>
          ) : null}
        </div>
      </ScrollArea>

      <NewInitiativeDialog open={newInitiativeOpen} onOpenChange={setNewInitiativeOpen} />
    </SidebarInset>
  );
}

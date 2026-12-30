import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  FolderKanbanIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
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
import { useProjectIconFallbacks } from "~/state/projects";
import { buildThreadRouteParams } from "~/threadRoutes";
import { NoProjectsHero } from "../NoProjectsHero";
import { ProjectFavicon } from "../ProjectFavicon";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarInset, SidebarTrigger } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import {
  buildProjectSummaries,
  compactWorkspacePath,
  describeThreadStatus,
  formatRelativeTime,
  type ProjectSummary,
  type ProjectThreadBucket,
} from "./projectStatus";

const DOT_TONE_CLASS: Record<"warning" | "error" | "info" | "success" | "muted", string> = {
  warning: "bg-warning",
  error: "bg-destructive",
  info: "bg-info",
  success: "bg-success",
  muted: "bg-muted-foreground/60",
};

function ProjectCard({
  summary,
  allProjects,
  environmentNameById,
  showMachineBadge,
  onOpenProject,
  onOpenThread,
  onNewChat,
}: {
  readonly summary: ProjectSummary;
  readonly allProjects: readonly EnvironmentProject[];
  readonly environmentNameById: ReadonlyMap<string, string>;
  readonly showMachineBadge: boolean;
  readonly onOpenProject: (project: EnvironmentProject) => void;
  readonly onOpenThread: (thread: EnvironmentThreadShell) => void;
  readonly onNewChat: (project: EnvironmentProject) => void;
}) {
  const { project, buckets } = summary;
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const iconFallbacks = useProjectIconFallbacks(project, projectGroupingSettings);
  const displayTitle = resolveProjectDisplayTitle(project, allProjects, projectGroupingSettings);
  const displayPath = compactWorkspacePath(project.workspaceRoot);
  const machineLabel = environmentNameById.get(project.environmentId);

  const previewThreads: Array<{
    readonly thread: EnvironmentThreadShell;
    readonly bucket: ProjectThreadBucket;
  }> = [
    ...buckets.needsYou.map((thread) => ({ thread, bucket: "needsYou" as const })),
    ...buckets.inProgress.map((thread) => ({ thread, bucket: "inProgress" as const })),
    ...buckets.done.map((thread) => ({ thread, bucket: "done" as const })),
    ...buckets.snoozed.map((thread) => ({ thread, bucket: "snoozed" as const })),
  ].slice(0, 3);

  const extraUnsettledCount = Math.max(0, buckets.unsettledCount - previewThreads.length);
  const hasAttention = buckets.needsYou.length > 0;

  return (
    <div
      className={cn(
        "group flex flex-col rounded-xl border bg-card transition-colors",
        hasAttention
          ? "border-warning/35 hover:border-warning/60"
          : "border-border/75 hover:border-border",
      )}
    >
      <div className="flex items-start gap-3 p-4 pb-3">
        <button
          type="button"
          onClick={() => onOpenProject(project)}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
        >
          <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background/70">
            <ProjectFavicon
              project={project}
              fallbackProjects={iconFallbacks}
              className="size-4.5"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-foreground">{displayTitle}</h3>
              {showMachineBadge && machineLabel ? (
                <Badge variant="outline" size="sm" className="text-muted-foreground">
                  {machineLabel}
                </Badge>
              ) : null}
            </div>
            <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
              {displayPath}
            </p>
          </div>
        </button>

        <SharedTooltipTrigger
          label={`New chat in ${displayTitle}`}
          render={
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label={`New chat in ${displayTitle}`}
              onClick={(event) => {
                event.stopPropagation();
                onNewChat(project);
              }}
            >
              <PlusIcon />
            </Button>
          }
        />
      </div>

      {/* Live status badges */}
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3">
        {buckets.needsYou.length > 0 ? (
          <Badge variant="warning" size="sm">
            {buckets.needsYou.length} needs you
          </Badge>
        ) : null}
        {buckets.inProgress.length > 0 ? (
          <Badge variant="info" size="sm">
            {buckets.inProgress.length} in progress
          </Badge>
        ) : null}
        {buckets.done.length > 0 ? (
          <Badge variant="success" size="sm">
            {buckets.done.length} done
          </Badge>
        ) : null}
        {buckets.snoozed.length > 0 ? (
          <Badge variant="secondary" size="sm">
            {buckets.snoozed.length} snoozed
          </Badge>
        ) : null}
        {buckets.unsettledCount === 0 ? (
          <span className="text-[11px] text-muted-foreground/80">
            {buckets.settled.length > 0
              ? `${buckets.settled.length} settled`
              : "No active threads"}
          </span>
        ) : null}
      </div>

      {/* Preview of unsettled threads */}
      {previewThreads.length > 0 ? (
        <div className="border-t border-border/50 px-2 py-2">
          <div className="space-y-0.5">
            {previewThreads.map(({ thread, bucket }) => {
              const status = describeThreadStatus(thread, bucket);
              const relative = formatRelativeTime(
                thread.latestRun?.completedAt ??
                  thread.latestUserMessageAt ??
                  thread.updatedAt ??
                  thread.createdAt,
              );
              return (
                <button
                  key={`${thread.environmentId}:${thread.id}`}
                  type="button"
                  onClick={() => onOpenThread(thread)}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent/55"
                >
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      DOT_TONE_CLASS[status.tone],
                      status.pulse && "ring-2 ring-info/30",
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate text-xs text-foreground/90">
                    {thread.title.trim() || "Untitled chat"}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {bucket === "snoozed" ? status.label : relative || status.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => onOpenProject(project)}
        className="mt-auto flex items-center justify-between border-t border-border/50 px-4 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent/35 hover:text-foreground cursor-pointer rounded-b-xl"
      >
        <span>
          {extraUnsettledCount > 0
            ? `+${extraUnsettledCount} more unsettled`
            : "Open project workspace"}
        </span>
        <ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" />
      </button>
    </div>
  );
}

function QuietProjectRow({
  summary,
  allProjects,
  onOpenProject,
}: {
  readonly summary: ProjectSummary;
  readonly allProjects: readonly EnvironmentProject[];
  readonly onOpenProject: (project: EnvironmentProject) => void;
}) {
  const { project, buckets } = summary;
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const iconFallbacks = useProjectIconFallbacks(project, projectGroupingSettings);
  const displayTitle = resolveProjectDisplayTitle(project, allProjects, projectGroupingSettings);
  const displayPath = compactWorkspacePath(project.workspaceRoot);

  return (
    <button
      type="button"
      onClick={() => onOpenProject(project)}
      className="group flex cursor-pointer items-center gap-3 rounded-xl border border-border/60 bg-card/50 px-3.5 py-3 text-left transition-colors hover:border-border hover:bg-card"
    >
      <ProjectFavicon
        project={project}
        fallbackProjects={iconFallbacks}
        className="size-4.5 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground">{displayTitle}</div>
        <div className="truncate font-mono text-[11px] text-muted-foreground">{displayPath}</div>
      </div>
      {buckets.settled.length > 0 ? (
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/80">
          {buckets.settled.length} settled
        </span>
      ) : null}
    </button>
  );
}

export function ProjectsHomePage() {
  const navigate = useNavigate();
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const { environments } = useEnvironments();
  const handleNewThread = useNewThreadHandler();
  const [query, setQuery] = useState("");

  const environmentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const env of environments) {
      map.set(env.environmentId, env.label ?? env.environmentId);
    }
    return map;
  }, [environments]);
  const showMachineBadge = environments.length > 1;

  const summaries = useMemo(
    () => buildProjectSummaries(projects, threads, new Date().toISOString()),
    [projects, threads],
  );

  const totals = useMemo(() => {
    let needsYou = 0;
    let inProgress = 0;
    let done = 0;
    let snoozed = 0;
    for (const item of summaries) {
      needsYou += item.buckets.needsYou.length;
      inProgress += item.buckets.inProgress.length;
      done += item.buckets.done.length;
      snoozed += item.buckets.snoozed.length;
    }
    return { needsYou, inProgress, done, snoozed };
  }, [summaries]);

  const filteredSummaries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter(
      (item) =>
        item.project.title.toLowerCase().includes(q) ||
        item.project.workspaceRoot.toLowerCase().includes(q),
    );
  }, [summaries, query]);

  const activeProjects = useMemo(
    () => filteredSummaries.filter((item) => item.buckets.unsettledCount > 0),
    [filteredSummaries],
  );
  const quietProjects = useMemo(
    () => filteredSummaries.filter((item) => item.buckets.unsettledCount === 0),
    [filteredSummaries],
  );

  if (summaries.length === 0) {
    return bootstrapped ? <NoProjectsHero /> : null;
  }

  const openProject = (project: EnvironmentProject) => {
    void navigate({
      to: "/project/$environmentId/$projectId",
      params: { environmentId: project.environmentId, projectId: project.id },
    });
  };

  const openThread = (thread: EnvironmentThreadShell) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
    });
  };

  const newChatInProject = (project: EnvironmentProject) => {
    void handleNewThread(scopeProjectRef(project.environmentId, project.id));
  };

  return (
    <SidebarInset
      role="main"
      className="flex h-dvh min-h-0 flex-col overflow-hidden overscroll-y-none bg-background"
    >
      <WorkspacePageHeader
        electron={isElectron}
        className="justify-between border-b border-border/60"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <SidebarTrigger className="md:hidden" aria-label="Toggle sidebar" />
          <FolderKanbanIcon className="size-4 shrink-0 text-muted-foreground" />
          <h1 className="truncate text-sm font-semibold text-foreground">Projects</h1>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="relative hidden w-56 sm:block">
            <Input
              size="compact"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter projects…"
            />
          </div>
          <Button
            size="xs"
            variant="outline"
            onClick={() => openCommandPalette({ open: "add-project" })}
          >
            <PlusIcon className="size-3.5" />
            Add project
          </Button>
        </div>
      </WorkspacePageHeader>

      <ScrollArea className="flex-1">
        <div className="mx-auto w-full max-w-5xl space-y-7 px-5 py-6 sm:px-8">
          {/* Top summary bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Open a project for its instructions, knowledge files, and unsettled threads.
            </p>

            <div className="flex flex-wrap items-center gap-1.5">
              {totals.needsYou > 0 ? (
                <Badge variant="warning" size="default">
                  {totals.needsYou} needs you
                </Badge>
              ) : null}
              {totals.inProgress > 0 ? (
                <Badge variant="info" size="default">
                  {totals.inProgress} in progress
                </Badge>
              ) : null}
              {totals.done > 0 ? (
                <Badge variant="success" size="default">
                  {totals.done} done
                </Badge>
              ) : null}
              {totals.snoozed > 0 ? (
                <Badge variant="secondary" size="default">
                  {totals.snoozed} snoozed
                </Badge>
              ) : null}
            </div>
          </div>

          {/* Mobile search input */}
          <div className="sm:hidden">
            <Input
              size="compact"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter projects…"
            />
          </div>

          {filteredSummaries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/70 px-6 py-12 text-center">
              <SearchIcon className="size-5 text-muted-foreground/70" />
              <p className="mt-2 text-sm font-medium text-foreground">No matching projects</p>
              <p className="mt-1 text-xs text-muted-foreground">
                No projects match “{query.trim()}”.
              </p>
            </div>
          ) : (
            <>
              {activeProjects.length > 0 ? (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-medium text-muted-foreground">
                      With unsettled threads
                    </h3>
                    <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] leading-none tabular-nums text-muted-foreground">
                      {activeProjects.length}
                    </span>
                    <span className="h-px flex-1 bg-border/60" />
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {activeProjects.map((summary) => (
                      <ProjectCard
                        key={summary.projectKey}
                        summary={summary}
                        allProjects={projects}
                        environmentNameById={environmentNameById}
                        showMachineBadge={showMachineBadge}
                        onOpenProject={openProject}
                        onOpenThread={openThread}
                        onNewChat={newChatInProject}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {quietProjects.length > 0 ? (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-medium text-muted-foreground">
                      {activeProjects.length > 0 ? "All settled / quiet" : "All projects"}
                    </h3>
                    <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] leading-none tabular-nums text-muted-foreground">
                      {quietProjects.length}
                    </span>
                    <span className="h-px flex-1 bg-border/60" />
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {quietProjects.map((summary) => (
                      <QuietProjectRow
                        key={summary.projectKey}
                        summary={summary}
                        allProjects={projects}
                        onOpenProject={openProject}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      </ScrollArea>
    </SidebarInset>
  );
}

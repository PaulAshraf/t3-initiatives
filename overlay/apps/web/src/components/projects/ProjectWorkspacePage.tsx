import {
  scopeProjectRef,
  scopeThreadRef,
  scopedProjectKey,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import {
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentProject, EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  CompassIcon,
  Maximize2Icon,
  PlusIcon,
  RefreshCwIcon,
  Settings2Icon,
} from "lucide-react";
import { useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";

import { useProjectFileQuery } from "~/components/files/projectFilesQueryState";
import { useComposerDraftStore, type DraftThreadEnvMode } from "~/composerDraftStore";
import { isElectron } from "~/env";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useClientSettings } from "~/hooks/useSettings";
import { useThreadActions } from "~/hooks/useThreadActions";
import { cn, isMacPlatform } from "~/lib/utils";
import { useProjects, useVisibleThreadShells } from "~/state/entities";
import { useProjectIconFallbacks } from "~/state/projects";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarInset, SidebarTrigger } from "../ui/sidebar";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { ProjectFileContent } from "./ProjectFileContent";
import { ProjectKnowledgePanel } from "./ProjectKnowledgePanel";
import {
  clearProjectDraftAutoSend,
  clearThreadAutoSend,
  getInitiativeLeadThreadId,
  isInitiativeKey,
  markProjectDraftForAutoSend,
  markThreadForAutoSend,
  setInitiativeLeadThreadId,
  STATUS_FILE_NAME,
  subscribeInitiativeLeads,
  subscribeInitiatives,
  UPDATE_STATUS_PROMPT,
} from "./projectKnowledgeStore";
import { ProjectGlyph, STATUS_TEXT_CLASS, StatusDot } from "./projectPresentation";
import {
  compactWorkspacePath,
  describeThreadStatus,
  formatThreadActivity,
  partitionProjectThreads,
  type ProjectThreadBucket,
} from "./projectStatus";
import { ProjectThreadList } from "./ProjectThreadList";

interface ProjectWorkspacePageProps {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
}

function InitiativeStatusCard({
  project,
  updating,
  onUpdateStatus,
}: {
  readonly project: EnvironmentProject;
  readonly updating: boolean;
  readonly onUpdateStatus: () => void;
}) {
  const statusQuery = useProjectFileQuery(
    project.environmentId,
    project.workspaceRoot,
    STATUS_FILE_NAME,
    true,
  );
  const content = statusQuery.data?.contents?.trim();

  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <header className="flex h-10 items-center justify-between gap-2 border-b border-border/50 pr-2 pl-3.5">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-medium text-foreground">Current status</h2>
          <span className="font-mono text-2xs text-muted-foreground">{STATUS_FILE_NAME}</span>
        </div>
        <Button size="xs" variant="ghost-muted" disabled={updating} onClick={onUpdateStatus}>
          <RefreshCwIcon className={cn(updating && "animate-spin")} />
          Update status
        </Button>
      </header>
      <div className="pt-3">
        {content ? (
          <ProjectFileContent project={project} path={STATUS_FILE_NAME} contents={content} />
        ) : statusQuery.isPending ? (
          <p className="px-3.5 pb-3.5 text-xs text-muted-foreground">Loading status…</p>
        ) : (
          <p className="px-3.5 pb-3.5 text-xs text-muted-foreground">
            No status yet. Click <span className="text-foreground">Update status</span> to have the
            Lead Orchestrator write a current briefing.
          </p>
        )}
      </div>
    </section>
  );
}

export function ProjectWorkspacePage({ environmentId, projectId }: ProjectWorkspacePageProps) {
  const navigate = useNavigate();
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const handleNewThread = useNewThreadHandler();
  const { pinThread } = useThreadActions();
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);

  const project = useMemo(
    () =>
      projects.find((item) => item.environmentId === environmentId && item.id === projectId) ??
      null,
    [projects, environmentId, projectId],
  );

  const projectKey = scopedProjectKey(scopeProjectRef(environmentId, projectId));
  const isInitiative = useSyncExternalStore(
    subscribeInitiatives,
    () => isInitiativeKey(projectKey),
    () => false,
  );
  const storedLeadThreadId = useSyncExternalStore(
    subscribeInitiativeLeads,
    () => getInitiativeLeadThreadId(projectKey),
    () => null,
  );

  const iconFallbacks = useProjectIconFallbacks(project, projectGroupingSettings);

  const [prompt, setPrompt] = useState("");
  const [envMode, setEnvMode] = useState<DraftThreadEnvMode>("local");
  const [starting, setStarting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const buckets = useMemo(() => {
    if (!project) return null;
    return partitionProjectThreads(threads, project, new Date().toISOString());
  }, [project, threads]);

  const leadEntry = useMemo<{
    readonly thread: EnvironmentThreadShell;
    readonly bucket: ProjectThreadBucket;
  } | null>(() => {
    if (!isInitiative || !buckets) return null;
    const orderedBuckets: ReadonlyArray<
      readonly [ProjectThreadBucket, readonly EnvironmentThreadShell[]]
    > = [
      ["needsYou", buckets.needsYou],
      ["inProgress", buckets.inProgress],
      ["done", buckets.done],
      ["snoozed", buckets.snoozed],
      ["settled", buckets.settled],
    ];
    if (storedLeadThreadId) {
      for (const [bucket, list] of orderedBuckets) {
        const match = list.find((item) => item.id === storedLeadThreadId);
        if (match) return { thread: match, bucket };
      }
    }
    for (const [bucket, list] of orderedBuckets) {
      if (bucket === "settled") continue;
      const pinned = list.find((item) => item.pinnedAt != null);
      if (pinned) return { thread: pinned, bucket };
    }
    return null;
  }, [isInitiative, buckets, storedLeadThreadId]);

  if (!project || !buckets) {
    return (
      <SidebarInset role="main" className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
        <WorkspacePageHeader electron={isElectron} className="border-b border-border/60">
          <SidebarTrigger className="md:hidden" aria-label="Toggle sidebar" />
          <Button size="xs" variant="ghost-muted" onClick={() => void navigate({ to: "/" })}>
            <ArrowLeftIcon />
            Initiatives
          </Button>
        </WorkspacePageHeader>
        <Empty className="flex-1">
          <EmptyHeader className="max-w-md">
            <EmptyTitle>Not found</EmptyTitle>
            <EmptyDescription>
              This workspace may still be connecting or was removed from this machine.
            </EmptyDescription>
            <div className="mt-4 flex justify-center">
              <Button size="sm" variant="outline" onClick={() => void navigate({ to: "/" })}>
                Back to Initiatives
              </Button>
            </div>
          </EmptyHeader>
        </Empty>
      </SidebarInset>
    );
  }

  const projectRef = scopeProjectRef(project.environmentId, project.id);
  const displayTitle = resolveProjectDisplayTitle(project, projects, projectGroupingSettings);
  const displayPath = compactWorkspacePath(project.workspaceRoot);

  const openLeadThread = () => {
    if (!leadEntry) return;
    const threadRef = scopeThreadRef(leadEntry.thread.environmentId, leadEntry.thread.id);
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(threadRef),
    });
  };

  const launchNewThread = async (
    autoSend: boolean,
    asLead: boolean,
    overridePrompt?: string,
  ) => {
    if (starting) return;
    const text = (overridePrompt ?? prompt).trim();
    if (autoSend && !text) return;
    setStarting(true);
    const autoSendKey = `${project.environmentId}:${project.id}`;
    if (autoSend && text) {
      markProjectDraftForAutoSend(autoSendKey);
    }
    try {
      const opened = await handleNewThread(projectRef, {
        ...(text ? { prompt: text } : {}),
        envMode: isInitiative ? "local" : envMode,
      });
      if (opened) {
        if (asLead && isInitiative) {
          setInitiativeLeadThreadId(projectKey, opened.threadId);
        }
        if (overridePrompt === undefined) setPrompt("");
      } else {
        clearProjectDraftAutoSend();
      }
    } catch (error) {
      clearProjectDraftAutoSend();
      throw error;
    } finally {
      setStarting(false);
    }
  };

  const sendToLeadOrchestrator = async (autoSend: boolean, overridePrompt?: string) => {
    if (!leadEntry || starting) return;
    const text = (overridePrompt ?? prompt).trim();
    if (autoSend && !text) return;
    const threadRef = scopeThreadRef(leadEntry.thread.environmentId, leadEntry.thread.id);
    const threadKey = scopedThreadKey(threadRef);
    setStarting(true);
    try {
      if (text) {
        useComposerDraftStore.getState().setPrompt(threadRef, text);
      }
      if (autoSend && text) {
        markThreadForAutoSend(threadKey);
      } else {
        clearThreadAutoSend();
      }
      if (overridePrompt === undefined) setPrompt("");
      await navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(threadRef),
      });
    } catch (error) {
      clearThreadAutoSend();
      throw error;
    } finally {
      setStarting(false);
    }
  };

  const handlePrimaryLaunch = (autoSend: boolean, overridePrompt?: string) => {
    if (isInitiative && leadEntry) {
      void sendToLeadOrchestrator(autoSend, overridePrompt);
    } else {
      void launchNewThread(autoSend, isInitiative, overridePrompt);
    }
  };

  const handlePromoteToLead = (thread: EnvironmentThreadShell) => {
    setInitiativeLeadThreadId(projectKey, thread.id);
    if (thread.pinnedAt == null) {
      void pinThread(scopeThreadRef(thread.environmentId, thread.id));
    }
    if (thread.title !== displayTitle) {
      void updateThreadMetadata({
        environmentId: thread.environmentId,
        input: { threadId: thread.id, title: displayTitle },
      });
    }
    toastManager.add({
      type: "success",
      title: "Updated Lead Orchestrator",
      description: displayTitle,
    });
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      handlePrimaryLaunch(false);
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handlePrimaryLaunch(true);
    }
  };

  const handleMentionFile = (relativePath: string) => {
    const token = `@${relativePath}`;
    setPrompt((current) => {
      const sep = current.length === 0 || /\s$/.test(current) ? "" : " ";
      return `${current}${sep}${token} `;
    });
    textareaRef.current?.focus();
  };

  const modKey = isMacPlatform(navigator.platform) ? "⌘" : "Ctrl+";
  const leadStatus = leadEntry ? describeThreadStatus(leadEntry.thread, leadEntry.bucket) : null;
  const leadActivity = leadEntry ? formatThreadActivity(leadEntry.thread) : "";
  const leadTitle = leadEntry?.thread.title.trim() || "Lead Orchestrator";

  return (
    <SidebarInset
      role="main"
      className="flex h-dvh min-h-0 flex-col overflow-hidden overscroll-y-none bg-background"
    >
      <WorkspacePageHeader
        electron={isElectron}
        className="justify-between border-b border-border/60"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <SidebarTrigger className="md:hidden" aria-label="Toggle sidebar" />
          <Button
            size="xs"
            variant="ghost-muted"
            className="md:-ml-2"
            onClick={() => void navigate({ to: "/" })}
          >
            <ArrowLeftIcon />
            Initiatives
          </Button>
          <span aria-hidden className="text-xs text-muted-foreground/50">
            /
          </span>
          <span className="min-w-0 truncate pl-1.5 text-sm font-medium text-foreground sm:text-xs">
            {displayTitle}
          </span>
        </div>

        <Button
          size="xs"
          variant="ghost-muted"
          onClick={() =>
            void navigate({
              to: "/settings/projects",
              search: { project: project.id, machine: project.environmentId },
            })
          }
        >
          <Settings2Icon />
          Settings
        </Button>
      </WorkspacePageHeader>

      <ScrollArea className="flex-1">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-8 lg:flex-row lg:items-start lg:gap-10">
          <div className="min-w-0 flex-1 space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent">
                <ProjectGlyph
                  isInitiative={isInitiative}
                  project={project}
                  fallbackProjects={iconFallbacks}
                  className="size-5"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-xl leading-7 font-semibold tracking-tight text-foreground">
                  {displayTitle}
                </h1>
                <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="shrink-0">{isInitiative ? "Initiative" : "Code project"}</span>
                  <span aria-hidden>·</span>
                  <span className="truncate font-mono text-2xs">{displayPath}</span>
                </p>
              </div>
            </div>

            {isInitiative ? (
              <InitiativeStatusCard
                project={project}
                updating={starting}
                onUpdateStatus={() => handlePrimaryLaunch(true, UPDATE_STATUS_PROMPT)}
              />
            ) : null}

            <div className="rounded-2xl border border-border bg-card shadow-xs/5 transition-colors focus-within:border-foreground/20">
              {isInitiative && leadEntry && leadStatus ? (
                <div className="flex items-center gap-2 border-b border-border/60 px-3.5 py-2">
                  <button
                    type="button"
                    onClick={openLeadThread}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left outline-none focus-visible:underline"
                  >
                    <StatusDot tone={leadStatus.tone} />
                    <span className="shrink-0 text-xs font-medium text-foreground">
                      Lead Orchestrator
                    </span>
                    {leadTitle !== displayTitle ? (
                      <>
                        <span aria-hidden className="text-xs text-muted-foreground/50">
                          ·
                        </span>
                        <span className="min-w-0 truncate text-xs text-muted-foreground">
                          {leadTitle}
                        </span>
                      </>
                    ) : null}
                    {leadStatus.label !== "Done" ? (
                      <>
                        <span aria-hidden className="text-xs text-muted-foreground/50">
                          ·
                        </span>
                        <span className={cn("shrink-0 text-xs", STATUS_TEXT_CLASS[leadStatus.tone])}>
                          {leadStatus.label}
                        </span>
                      </>
                    ) : leadActivity ? (
                      <>
                        <span aria-hidden className="text-xs text-muted-foreground/50">
                          ·
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {leadActivity}
                        </span>
                      </>
                    ) : null}
                  </button>
                  <SharedTooltipTrigger
                    label="Open Lead Orchestrator conversation"
                    render={
                      <Button size="xs" variant="ghost-muted" onClick={openLeadThread}>
                        Open
                        <ArrowUpRightIcon />
                      </Button>
                    }
                  />
                </div>
              ) : null}

              <textarea
                ref={textareaRef}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                disabled={starting}
                dir="auto"
                aria-label={
                  isInitiative
                    ? `Message Lead Orchestrator in ${displayTitle}`
                    : `Message ${displayTitle}`
                }
                placeholder={
                  isInitiative
                    ? leadEntry
                      ? "Message Lead Orchestrator…"
                      : `Start Lead Orchestrator for ${displayTitle}…`
                    : `Start a thread in ${displayTitle}…`
                }
                className="field-sizing-content block max-h-56 min-h-20 w-full resize-none rounded-t-2xl bg-transparent px-4 pt-3.5 pb-1 text-base leading-relaxed text-foreground outline-none placeholder:text-placeholder disabled:opacity-64 sm:text-sm"
              />

              <div className="flex items-center gap-2 px-2.5 pb-2.5">
                {isInitiative ? (
                  leadEntry ? (
                    <SharedTooltipTrigger
                      label="Start a separate side thread instead of messaging the Lead Orchestrator"
                      render={
                        <Button
                          size="xs"
                          variant="ghost-muted"
                          disabled={starting}
                          onClick={() => void launchNewThread(false, false)}
                        >
                          <PlusIcon />
                          New side thread
                        </Button>
                      }
                    />
                  ) : (
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate pl-1.5 text-xs text-muted-foreground">
                      <CompassIcon aria-hidden className="size-3.5 shrink-0" />
                      Starts persistent Lead Orchestrator
                    </span>
                  )
                ) : (
                  <ToggleGroup
                    aria-label="Where the thread works"
                    value={[envMode]}
                    onValueChange={(next) => {
                      const mode = next[0];
                      if (mode === "local" || mode === "worktree") setEnvMode(mode);
                    }}
                  >
                    <Toggle value="local" className="sm:text-xs">
                      Local
                    </Toggle>
                    <Toggle value="worktree" className="sm:text-xs">
                      Worktree
                    </Toggle>
                  </ToggleGroup>
                )}

                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  <SharedTooltipTrigger
                    label={
                      isInitiative && leadEntry
                        ? `Open Lead Orchestrator with draft (${modKey}Enter)`
                        : `Open as a draft with models, attachments, and voice (${modKey}Enter)`
                    }
                    render={
                      <Button
                        size="xs"
                        variant="ghost-muted"
                        disabled={starting}
                        onClick={() => handlePrimaryLaunch(false)}
                      >
                        <Maximize2Icon />
                        Full composer
                      </Button>
                    }
                  />
                  <SharedTooltipTrigger
                    label={
                      isInitiative && leadEntry
                        ? "Send to Lead Orchestrator (Enter)"
                        : "Send (Enter)"
                    }
                    render={
                      <Button
                        size="icon-sm-pill"
                        aria-label={
                          isInitiative && leadEntry
                            ? "Send to Lead Orchestrator"
                            : "Send message"
                        }
                        disabled={starting || !prompt.trim()}
                        onClick={() => handlePrimaryLaunch(true)}
                      >
                        <ArrowUpIcon />
                      </Button>
                    }
                  />
                </div>
              </div>
            </div>

            {/* Remounts per project, so collapsed sections do not carry over. */}
            <ProjectThreadList
              key={projectKey}
              buckets={buckets}
              excludeThreadId={leadEntry?.thread.id ?? null}
              hasLeadThread={leadEntry !== null}
              onSetLead={isInitiative ? handlePromoteToLead : undefined}
            />
          </div>

          <div className="w-full shrink-0 lg:w-80 xl:w-88">
            <ProjectKnowledgePanel
              key={projectKey}
              project={project}
              isInitiative={isInitiative}
              onMentionFile={handleMentionFile}
            />
          </div>
        </div>
      </ScrollArea>
    </SidebarInset>
  );
}

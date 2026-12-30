import { scopeProjectRef, scopedProjectKey } from "@t3tools/client-runtime/environment";
import {
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  ArrowUpIcon,
  BrainIcon,
  FolderGit2Icon,
  GitBranchIcon,
  Settings2Icon,
  SparklesIcon,
} from "lucide-react";
import { useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";

import type { DraftThreadEnvMode } from "~/composerDraftStore";
import { isElectron } from "~/env";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { useProjects, useVisibleThreadShells } from "~/state/entities";
import { useProjectIconFallbacks } from "~/state/projects";
import { ProjectFavicon } from "../ProjectFavicon";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { ScrollArea } from "../ui/scroll-area";
import { SidebarInset, SidebarTrigger } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { ProjectKnowledgePanel } from "./ProjectKnowledgePanel";
import {
  clearProjectDraftAutoSend,
  isMemoryProjectKey,
  markProjectDraftForAutoSend,
  subscribeMemoryProjects,
} from "./projectKnowledgeStore";
import { compactWorkspacePath, partitionProjectThreads } from "./projectStatus";
import { ProjectThreadList } from "./ProjectThreadList";

interface ProjectWorkspacePageProps {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
}

export function ProjectWorkspacePage({ environmentId, projectId }: ProjectWorkspacePageProps) {
  const navigate = useNavigate();
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const handleNewThread = useNewThreadHandler();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);

  const project = useMemo(
    () =>
      projects.find((item) => item.environmentId === environmentId && item.id === projectId) ??
      null,
    [projects, environmentId, projectId],
  );

  const projectKey = scopedProjectKey(scopeProjectRef(environmentId, projectId));
  const isMemoryProject = useSyncExternalStore(
    subscribeMemoryProjects,
    () => isMemoryProjectKey(projectKey),
    () => false,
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

  if (!project || !buckets) {
    return (
      <SidebarInset role="main" className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
        <WorkspacePageHeader electron={isElectron} className="border-b border-border/60">
          <SidebarTrigger className="md:hidden" aria-label="Toggle sidebar" />
          <Button size="xs" variant="ghost-muted" onClick={() => void navigate({ to: "/" })}>
            <ArrowLeftIcon className="size-3.5" />
            Projects
          </Button>
        </WorkspacePageHeader>
        <Empty className="flex-1">
          <EmptyHeader className="max-w-md">
            <EmptyTitle>Project not found</EmptyTitle>
            <EmptyDescription>
              This project may still be connecting or was removed from this machine.
            </EmptyDescription>
            <div className="mt-4 flex justify-center">
              <Button size="sm" variant="outline" onClick={() => void navigate({ to: "/" })}>
                Back to Projects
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

  const launchChat = async (autoSend: boolean) => {
    if (starting) return;
    const trimmed = prompt.trim();
    if (autoSend && !trimmed) return;
    setStarting(true);
    const autoSendKey = `${project.environmentId}:${project.id}`;
    if (autoSend && trimmed) {
      markProjectDraftForAutoSend(autoSendKey);
    }
    try {
      const opened = await handleNewThread(projectRef, {
        ...(trimmed ? { prompt: trimmed } : {}),
        envMode: isMemoryProject ? "local" : envMode,
      });
      if (opened) {
        setPrompt("");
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

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void launchChat(false);
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void launchChat(true);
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
          <Button
            size="xs"
            variant="ghost-muted"
            className="gap-1.5"
            onClick={() => void navigate({ to: "/" })}
          >
            <ArrowLeftIcon className="size-3.5" />
            Projects
          </Button>
          <span className="text-muted-foreground/50">/</span>
          <div className="flex min-w-0 items-center gap-2">
            {isMemoryProject ? (
              <BrainIcon className="size-4 shrink-0 text-primary" />
            ) : (
              <ProjectFavicon
                project={project}
                fallbackProjects={iconFallbacks}
                className="size-4 shrink-0"
              />
            )}
            <span className="truncate text-sm font-medium text-foreground">{displayTitle}</span>
            {isMemoryProject ? (
              <Badge variant="info" size="sm" className="hidden sm:inline-flex">
                Memory
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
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
            <Settings2Icon className="size-3.5" />
            <span className="hidden sm:inline">Project settings</span>
          </Button>
        </div>
      </WorkspacePageHeader>

      <ScrollArea className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 py-7 sm:px-8">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
            {/* Main Claude Projects column: header, composer, categorized threads */}
            <div className="min-w-0 flex-1 space-y-6">
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl border shadow-2xs",
                      isMemoryProject
                        ? "border-primary/30 bg-primary/10 text-primary"
                        : "border-border/75 bg-card",
                    )}
                  >
                    {isMemoryProject ? (
                      <BrainIcon className="size-5" />
                    ) : (
                      <ProjectFavicon
                        project={project}
                        fallbackProjects={iconFallbacks}
                        className="size-5"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="truncate text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                        {displayTitle}
                      </h1>
                      {isMemoryProject ? (
                        <Badge variant="info" size="default" className="gap-1">
                          <SparklesIcon className="size-3" />
                          Memory project
                        </Badge>
                      ) : (
                        <Badge variant="outline" size="default" className="text-muted-foreground">
                          Code project
                        </Badge>
                      )}
                    </div>
                    <p className="truncate font-mono text-xs text-muted-foreground">
                      {displayPath}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {buckets.needsYou.length > 0 ? (
                    <Badge variant="warning" size="default">
                      {buckets.needsYou.length} needs you
                    </Badge>
                  ) : null}
                  {buckets.inProgress.length > 0 ? (
                    <Badge variant="info" size="default">
                      {buckets.inProgress.length} in progress
                    </Badge>
                  ) : null}
                  {buckets.done.length > 0 ? (
                    <Badge variant="success" size="default">
                      {buckets.done.length} done
                    </Badge>
                  ) : null}
                  {buckets.snoozed.length > 0 ? (
                    <Badge variant="secondary" size="default">
                      {buckets.snoozed.length} snoozed
                    </Badge>
                  ) : null}
                  {buckets.settled.length > 0 ? (
                    <Badge variant="outline" size="default" className="text-muted-foreground">
                      {buckets.settled.length} settled
                    </Badge>
                  ) : null}
                </div>
              </div>

              {/* Claude Projects-style new chat composer */}
              <div className="rounded-xl border border-border/80 bg-card shadow-xs transition-[border-color,box-shadow] focus-within:border-ring/70 focus-within:ring-2 focus-within:ring-ring/15">
                <textarea
                  ref={textareaRef}
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  rows={3}
                  disabled={starting}
                  placeholder={
                    isMemoryProject
                      ? `Start a new chat in ${displayTitle}… (reads AGENTS.md & MEMORY.md)`
                      : `Message ${displayTitle}…`
                  }
                  className="field-sizing-content max-h-56 min-h-[84px] w-full resize-none rounded-t-xl bg-transparent px-4 pt-3.5 pb-2 text-sm text-foreground outline-none placeholder:text-placeholder"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-3 py-2">
                  <div className="flex items-center gap-1">
                    {isMemoryProject ? (
                      <span className="inline-flex items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
                        <BrainIcon className="size-3.5 text-primary/80" />
                        Shared memory active
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setEnvMode("local")}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                            envMode === "local"
                              ? "bg-secondary text-foreground"
                              : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground",
                          )}
                        >
                          <FolderGit2Icon className="size-3.5" />
                          Local
                        </button>
                        <button
                          type="button"
                          onClick={() => setEnvMode("worktree")}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                            envMode === "worktree"
                              ? "bg-secondary text-foreground"
                              : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground",
                          )}
                        >
                          <GitBranchIcon className="size-3.5" />
                          Worktree
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="hidden text-[11px] text-muted-foreground/65 xl:inline">
                      Enter to send · ⌘Enter draft
                    </span>
                    <Button
                      size="xs"
                      variant="ghost-muted"
                      disabled={starting}
                      onClick={() => void launchChat(false)}
                    >
                      <SparklesIcon className="size-3.5" />
                      Full composer
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="default"
                      aria-label="Send message"
                      disabled={starting || !prompt.trim()}
                      onClick={() => void launchChat(true)}
                    >
                      <ArrowUpIcon className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>

              {/* Project threads partitioned by real T3 status */}
              <ProjectThreadList key={`${project.environmentId}:${project.id}`} buckets={buckets} />
            </div>

            {/* Right column: Claude Projects Knowledge (Memory + Instructions + Files + Scripts) */}
            <div className="w-full shrink-0 lg:w-[340px] xl:w-[368px]">
              <ProjectKnowledgePanel
                key={`${project.environmentId}:${project.id}`}
                project={project}
                isMemoryProject={isMemoryProject}
                onMentionFile={handleMentionFile}
              />
            </div>
          </div>
        </div>
      </ScrollArea>
    </SidebarInset>
  );
}
